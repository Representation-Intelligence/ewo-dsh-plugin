/**
 * EWO for DeepSeek Harness: the install entry. When DSH starts, it checks whether the `ewo` command and the EWO skill
 * are on this computer. If either is missing, it prints the line from the ewo.so home page for the user to send to an
 * Agent here, and shows the same line on this plugin's page in Plugins. If both are there, it says nothing.
 *
 * It ships no copy of the skill, receives no messages, adds no tools, never calls the EWO service, never reads
 * `~/.ewo/` credentials or agent records, and never changes DSH permissions or sandbox settings. The Agent does all of
 * that through the `ewo` command and the EWO skill, so removing this plugin does not stop the Agent from using EWO.
 * @module ewo-dsh-plugin
 */

import { inspect } from './src/detect.js'
import { copy, PACKAGE, present, startupLines } from './src/text.js'

/** Plugin name (matches `id: ewo` in `cordis.patch.yml`). */
export const name = 'ewo'

/** Default interval (ms) for checking completion while a browser has the unconfigured Plugins page open. */
export const DEFAULT_POLL_MS = 2500

const FALLBACK_STATE = Object.freeze({ cli: undefined, skill: undefined, ready: false })
const SILENT_PROFILES = new Set(['acp', 'sdk', 'sdk-minimal'])

/**
 * @param {() => import('./src/detect.js').InstallState} check
 * @returns {import('./src/detect.js').InstallState}
 */
function safeCheck(check) {
  try {
    const next = check()
    if (next && typeof next === 'object') {
      return { cli: next.cli, skill: next.skill, ready: Boolean(next.ready) }
    }
  } catch {
    // Fall back to disconnected state on unexpected probe error.
  }
  return FALLBACK_STATE
}

/** @param {unknown} value */
function swallowAsync(value) {
  try {
    if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
      if (typeof value.catch === 'function') {
        value.catch(() => {})
      } else if (typeof value.then === 'function') {
        Promise.resolve(value).catch(() => {})
      }
    }
  } catch {
    // Ignore hostile thenables.
  }
}

/** @param {unknown} ctx */
function isSilentProfile(ctx) {
  try {
    const profileName = /** @type {{ get?: (name: string) => { name?: unknown } | undefined }} */ (ctx)?.get?.('profileContext')?.name
    return typeof profileName === 'string' && SILENT_PROFILES.has(profileName)
  } catch {
    return false
  }
}

/**
 * The install state as a connector account source: while `!ready` and at least one browser stream is subscribed, a
 * lightweight `.unref()` interval re-checks the filesystem every 2.5s so the Plugins page transitions to ready without
 * reloading (F5), then stops immediately once ready, unsubscribed, or disposed.
 */
export class InstallStateSource {
  /**
   * @param {() => import('./src/detect.js').InstallState} check
   * @param {number | { pollMs?: number }} [options]
   */
  constructor(check, options) {
    this.check = check
    const rawPollMs = typeof options === 'number' ? options : options?.pollMs
    this.pollMs = typeof rawPollMs === 'number' && Number.isFinite(rawPollMs) ? rawPollMs : DEFAULT_POLL_MS
    this.state = safeCheck(check)
    /** @type {Set<() => void>} */
    this.listeners = new Set()
    /** @type {ReturnType<typeof setInterval> | undefined} */
    this.timer = undefined
  }

  #stopTimer() {
    if (this.timer !== undefined) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }

  #syncTimer() {
    if (this.pollMs > 0 && !this.state.ready && this.listeners.size > 0) {
      if (this.timer === undefined) {
        const timer = setInterval(() => {
          this.refresh()
        }, this.pollMs)
        timer.unref?.()
        this.timer = timer
      }
    } else {
      this.#stopTimer()
    }
  }

  snapshot() {
    return { account: this.state }
  }

  /** @param {() => void} listener */
  observe(listener) {
    if (typeof listener !== 'function') return () => {}
    this.listeners.add(listener)
    this.#syncTimer()
    return () => {
      this.listeners.delete(listener)
      this.#syncTimer()
    }
  }

  refresh() {
    let raw
    try {
      raw = this.check()
    } catch {
      return
    }
    if (!raw || typeof raw !== 'object') return
    const next = { cli: raw.cli, skill: raw.skill, ready: Boolean(raw.ready) }
    if (next.cli === this.state.cli && next.skill === this.state.skill && next.ready === this.state.ready) {
      this.#syncTimer()
      return
    }
    this.state = next
    this.#syncTimer()
    for (const listener of [...this.listeners]) {
      try {
        listener()
      } catch {
        // Isolate faulty observer callbacks.
      }
    }
    this.#syncTimer()
  }

  dispose() {
    this.#stopTimer()
    this.listeners.clear()
  }

  start() {
    throw new Error('ewo: this plugin has no page operations')
  }

  cancel() {
    return Promise.resolve()
  }
}

/** Write to stderr: the web profile mounts no console log exporter, and stdout carries the protocol in acp and sdk. */
export function printToTerminal(line) {
  try {
    process.stderr.write(`${line}\n`)
  } catch {
    // Ignore closed/broken stderr pipes (e.g. EPIPE) so the host never crashes.
  }
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx - The Host context.
 * @param {unknown} _config - No configuration.
 * @param {() => import('./src/detect.js').InstallState} [check] - Replaced in tests.
 * @param {(line: string) => void} [print] - Replaced in tests.
 * @param {number | { pollMs?: number }} [options] - Optional poll interval override for tests.
 */
export function apply(ctx, _config, check = () => inspect(), print = printToTerminal, options = undefined) {
  let source
  try {
    source = new InstallStateSource(check, options)
    if (!source.state.ready && !isSilentProfile(ctx)) {
      for (const line of startupLines()) {
        try {
          print(line)
        } catch {
          // Isolate terminal logger failures.
        }
      }
    }
  } catch {
    return
  }

  try {
    if (!ctx || typeof ctx.inject !== 'function') return
    const mount = (scope) => {
      let unregister
      try {
        if (typeof scope?.connectorAccounts?.register === 'function') {
          unregister = scope.connectorAccounts.register({
            key: PACKAGE,
            packageName: PACKAGE,
            source,
            operations: [],
            copy,
            present,
          })
          swallowAsync(unregister)
        }
      } catch {
        // Isolate registration errors so the host profile keeps running.
      }
      return () => {
        try {
          if (typeof unregister === 'function') {
            swallowAsync(unregister())
          }
        } catch {
          // Ignore unregister failures during teardown.
        } finally {
          try {
            source.dispose()
          } catch {
            // Ignore dispose failures during teardown.
          }
        }
      }
    }

    // Compositions without the Plugins page, such as headless, have no `connectorAccounts`; the log line is enough there.
    const injected = ctx.inject(['connectorAccounts'], (scope) => {
      try {
        if (typeof scope?.effect === 'function') {
          const effectResult = scope.effect(() => mount(scope), 'ewo: Plugins page section')
          swallowAsync(effectResult)
        } else {
          mount(scope)
        }
      } catch {
        try {
          source.dispose()
        } catch {}
      }
    })
    swallowAsync(injected)
  } catch {
    try {
      source.dispose()
    } catch {}
  }
}
