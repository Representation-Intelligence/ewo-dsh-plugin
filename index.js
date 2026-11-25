/**
 * ewo for DeepSeek Harness: the install entry. When DSH starts, it checks whether the ewo command and the ewo skill are
 * on this computer. If either is missing, it prints the line from the ewo.so home page for the user to send to an Agent
 * here, and shows the same line on this plugin's page in Plugins. If both are there, it says nothing.
 *
 * It ships no copy of the skill, receives no messages, adds no tools, never calls the ewo service, and never changes
 * DSH permissions or sandbox settings. The Agent does all of that through the `ewo` command and the ewo skill, so
 * removing this plugin does not stop the Agent from using ewo.
 * @module ewo-dsh-plugin
 */

import { inspect } from './src/detect.js'
import { copy, PACKAGE, present, startupLines } from './src/text.js'

/** Plugin name. */
export const name = 'ewo'

/**
 * The install state as a connector account source: the Plugins page re-checks it each time a browser connects, so after
 * the Agent sets ewo up, reloading the page shows it set up. It has no page operations.
 */
export class InstallStateSource {
  /** @param {() => import('./src/detect.js').InstallState} check */
  constructor(check) {
    this.check = check
    this.state = check()
    /** @type {Set<() => void>} */
    this.listeners = new Set()
  }

  snapshot() {
    return { account: this.state }
  }

  /** @param {() => void} listener */
  observe(listener) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  refresh() {
    const next = this.check()
    if (next.cli === this.state.cli && next.skill === this.state.skill) return
    this.state = next
    for (const listener of [...this.listeners]) listener()
  }

  start() {
    throw new Error('ewo: this plugin has no page operations')
  }

  cancel() {
    return Promise.resolve()
  }
}

/** Write to stderr: the web profile mounts no console log exporter, and stdout carries the protocol in acp and sdk. */
function printToTerminal(line) {
  process.stderr.write(`${line}\n`)
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx - The Host context.
 * @param {unknown} _config - No configuration.
 * @param {() => import('./src/detect.js').InstallState} [check] - Replaced in tests.
 * @param {(line: string) => void} [print] - Replaced in tests.
 */
export function apply(ctx, _config, check = () => inspect(), print = printToTerminal) {
  const source = new InstallStateSource(check)
  if (!source.state.ready) {
    for (const line of startupLines()) print(line)
  }
  // Compositions without the Plugins page, such as headless, have no `connectorAccounts`; the log line is enough there.
  ctx.inject(['connectorAccounts'], (scope) => {
    scope.effect(() => scope.connectorAccounts.register({
      key: PACKAGE,
      packageName: PACKAGE,
      source,
      operations: [],
      copy,
      present,
    }), 'ewo: Plugins page section')
  })
}
