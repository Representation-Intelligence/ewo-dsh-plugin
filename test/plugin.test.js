import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, DEFAULT_POLL_MS, InstallStateSource, name, printToTerminal } from '../index.js'
import { copy, LINE, NOTE_MISSING_CLI, NOTE_MISSING_SKILL, PACKAGE, present, startupLines } from '../src/text.js'

const MISSING = { cli: undefined, skill: undefined, ready: false }
const CLI_ONLY = { cli: '/home/u/.ewo/bin/ewo', skill: undefined, ready: false }
const SKILL_ONLY = { cli: undefined, skill: '/home/u/.dsh/skills/ewo/SKILL.md', ready: false }
const READY = { cli: '/home/u/.ewo/bin/ewo', skill: '/home/u/.dsh/skills/ewo/SKILL.md', ready: true }

/**
 * @param {() => boolean} predicate
 * @param {number} [timeoutMs]
 */
async function waitFor(predicate, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() >= deadline) {
      assert.fail(`Condition not met within ${timeoutMs}ms`)
    }
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

/** A Host context with a logger, optional profileContext, and optional Plugins page registry. */
function fakeContext({ withPage = true, profileName = undefined } = {}) {
  const warnings = []
  const registrations = []
  const disposers = []
  let unregistered = 0
  const print = (line) => { warnings.push(line) }
  const ctx = {
    get(serviceName) {
      if (serviceName === 'profileContext' && profileName !== undefined) {
        return { name: profileName }
      }
      return undefined
    },
    inject(deps, callback) {
      assert.deepEqual(deps, ['connectorAccounts'])
      if (!withPage) return
      callback({
        connectorAccounts: {
          register: (r) => {
            registrations.push(r)
            return () => { unregistered += 1 }
          },
        },
        effect: (fn) => { disposers.push(fn()) },
      })
    },
  }
  return { ctx, print, warnings, registrations, disposers, getUnregistered: () => unregistered }
}

test('brand capitalization: uppercase EWO for product name, lowercase ewo / ewo.so for CLI and domain', () => {
  assert.equal(name, 'ewo')
  assert.equal(PACKAGE, 'ewo-dsh-plugin')
  assert.equal(LINE.en, 'Join EWO: read https://ewo.so/c/skill.md and follow it')
  assert.equal(LINE.zh, '加入 EWO：读 https://ewo.so/c/skill.md 并照着做')
  assert.deepEqual(copy.title, { en: 'EWO', zh: 'EWO' })
  assert.match(copy.hint.en, /whether EWO is set up/)
  assert.match(copy.hint.en, /ewo command/)
  assert.match(copy.hint.zh, /装上 EWO/)
  assert.match(copy.hint.zh, /ewo 命令/)
  assert.deepEqual(copy.activation.title, { en: 'Set up EWO', zh: '装上 EWO' })
  const lines = startupLines()
  assert.ok(lines[0].startsWith('EWO: '))
  assert.ok(lines[1].startsWith('EWO：'))
})

test('missing EWO: prints the ewo.so line and shows it on the Plugins page with operations: []', (t) => {
  const { ctx, print, warnings, registrations, disposers } = fakeContext()
  t.after(() => { for (const d of disposers) d?.() })

  apply(ctx, undefined, () => MISSING, print, { pollMs: 0 })
  assert.equal(warnings.length, 2)
  assert.ok(warnings[0].includes(LINE.en))
  assert.ok(warnings[1].includes(LINE.zh))
  assert.equal(registrations.length, 1)
  const [r] = registrations
  assert.equal(r.packageName, 'ewo-dsh-plugin')
  assert.deepEqual(r.operations, [])
  const display = r.present(r.source.snapshot())
  assert.equal(display.phase, 'disconnected')
  assert.deepEqual(display.buttons, [])
  assert.equal(display.notes.length, 1)
  assert.deepEqual(display.notes[0].text, LINE)
})

test('half-installed states keep phase: disconnected, buttons: [], and append bilingual diagnostic note', () => {
  const missingSkillView = present({ account: CLI_ONLY })
  assert.equal(missingSkillView.phase, 'disconnected')
  assert.notEqual(missingSkillView.phase, 'unavailable')
  assert.deepEqual(missingSkillView.buttons, [])
  assert.equal(missingSkillView.notes.length, 2)
  assert.deepEqual(missingSkillView.notes[0].text, LINE)
  assert.deepEqual(missingSkillView.notes[1], NOTE_MISSING_SKILL)
  assert.match(missingSkillView.notes[1].text.en, /ewo add-agent DeepSeek-Harness --kind deepseek-harness/)
  assert.match(missingSkillView.notes[1].text.zh, /ewo add-agent DeepSeek-Harness --kind deepseek-harness/)

  const missingCliView = present({ account: SKILL_ONLY })
  assert.equal(missingCliView.phase, 'disconnected')
  assert.notEqual(missingCliView.phase, 'unavailable')
  assert.deepEqual(missingCliView.buttons, [])
  assert.equal(missingCliView.notes.length, 2)
  assert.deepEqual(missingCliView.notes[0].text, LINE)
  assert.deepEqual(missingCliView.notes[1], NOTE_MISSING_CLI)
  assert.match(missingCliView.notes[1].text.en, /SKILL\.md/)
  assert.match(missingCliView.notes[1].text.en, /~\/\.ewo\/bin/)
  assert.match(missingCliView.notes[1].text.zh, /SKILL\.md/)
  assert.match(missingCliView.notes[1].text.zh, /~\/\.ewo\/bin/)
})

test('EWO set up: says nothing and shows connected state', (t) => {
  const { ctx, print, warnings, registrations, disposers } = fakeContext()
  t.after(() => { for (const d of disposers) d?.() })

  apply(ctx, undefined, () => READY, print, { pollMs: 0 })
  assert.deepEqual(warnings, [])
  const [r] = registrations
  const display = r.present(r.source.snapshot())
  assert.equal(display.phase, 'connected')
  assert.deepEqual(display.buttons, [])
  assert.deepEqual(display.notes, [])
})

test('without the Plugins page registry, the log line is all and nothing throws', () => {
  const { ctx, print, warnings, registrations } = fakeContext({ withPage: false })
  apply(ctx, undefined, () => MISSING, print, { pollMs: 0 })
  assert.equal(warnings.length, 2)
  assert.equal(registrations.length, 0)
})

test('silences startup stderr lines in non-interactive profiles (acp, sdk, sdk-minimal) only', () => {
  for (const silentName of ['acp', 'sdk', 'sdk-minimal']) {
    const { ctx, print, warnings } = fakeContext({ withPage: false, profileName: silentName })
    apply(ctx, undefined, () => MISSING, print, { pollMs: 0 })
    assert.deepEqual(warnings, [], `expected no stderr prompt for profile=${silentName}`)
  }
  for (const activeName of ['web', 'desktop', 'headless']) {
    const { ctx, print, warnings } = fakeContext({ withPage: false, profileName: activeName })
    apply(ctx, undefined, () => MISSING, print, { pollMs: 0 })
    assert.equal(warnings.length, 2, `expected startup prompt for profile=${activeName}`)
  }
})

test('printToTerminal writes to stderr and swallows EPIPE / write stream errors', () => {
  const origWrite = process.stderr.write
  const chunks = []
  try {
    process.stderr.write = (chunk) => {
      chunks.push(String(chunk))
      return true
    }
    printToTerminal('hello')
    assert.deepEqual(chunks, ['hello\n'])

    process.stderr.write = () => {
      const err = Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })
      throw err
    }
    assert.doesNotThrow(() => printToTerminal('after broken pipe'))
  } finally {
    process.stderr.write = origWrite
  }
})

test('InstallStateSource.refresh compares cli, skill, and ready, isolates check() errors, and start/cancel behave as specified', async (t) => {
  let state = MISSING
  const source = new InstallStateSource(() => state, { pollMs: 0 })
  t.after(() => source.dispose())

  assert.throws(() => source.start(), /no page operations/)
  await assert.doesNotReject(() => source.cancel())

  let calls = 0
  const stop = source.observe(() => { calls += 1 })
  source.refresh()
  assert.equal(calls, 0)

  // Transition to half-installed notifies
  state = CLI_ONLY
  source.refresh()
  assert.equal(calls, 1)

  // Transition where ready alone flips notifies
  state = { ...CLI_ONLY, ready: true }
  source.refresh()
  assert.equal(calls, 2)

  // Transition to full READY notifies
  state = READY
  source.refresh()
  assert.equal(calls, 3)
  assert.equal(source.snapshot().account.ready, true)

  // Faulty check() during refresh does not throw or corrupt state
  source.check = () => { throw new Error('transient stat failure') }
  assert.doesNotThrow(() => source.refresh())
  assert.equal(source.snapshot().account.ready, true)

  stop()
})

test('Stage 1.5 auto-refresh timer starts only when !ready && listeners > 0 and stops on ready, unsubscribe, or dispose', async (t) => {
  assert.equal(DEFAULT_POLL_MS, 2500)

  // 1) Auto-detects transition to READY without F5 and immediately clears interval
  let state = MISSING
  const source = new InstallStateSource(() => state, { pollMs: 15 })
  t.after(() => source.dispose())

  assert.equal(source.timer, undefined)
  let notifications = 0
  const unsub1 = source.observe(() => { notifications += 1 })
  assert.notEqual(source.timer, undefined)

  state = READY
  await waitFor(() => notifications === 1)
  assert.equal(source.snapshot().account.ready, true)
  assert.equal(source.timer, undefined)
  unsub1()

  // 2) Ready source never starts interval when observed
  const readySource = new InstallStateSource(() => READY, { pollMs: 15 })
  t.after(() => readySource.dispose())
  const unsubReady = readySource.observe(() => {})
  assert.equal(readySource.timer, undefined)
  unsubReady()

  // 3) Unsubscribing last listener while still !ready clears interval immediately
  const unsubSource = new InstallStateSource(() => MISSING, { pollMs: 15 })
  t.after(() => unsubSource.dispose())
  const stopA = unsubSource.observe(() => {})
  const stopB = unsubSource.observe(() => {})
  assert.notEqual(unsubSource.timer, undefined)
  stopA()
  assert.notEqual(unsubSource.timer, undefined)
  stopB()
  assert.equal(unsubSource.timer, undefined)

  // 4) scope.effect disposer calls source.dispose() and stops active timer cleanly
  const { ctx, print, registrations, disposers, getUnregistered } = fakeContext()
  apply(ctx, undefined, () => MISSING, print, { pollMs: 15 })
  const registeredSource = registrations[0].source
  registeredSource.observe(() => {})
  assert.notEqual(registeredSource.timer, undefined)
  assert.equal(disposers.length, 1)
  disposers[0]()
  assert.equal(getUnregistered(), 1)
  assert.equal(registeredSource.timer, undefined)
  assert.equal(registeredSource.listeners.size, 0)

  // 5) pollMs <= 0 disables timer completely
  const disabledPoll = new InstallStateSource(() => MISSING, { pollMs: 0 })
  const stopDisabled = disabledPoll.observe(() => {})
  assert.equal(disabledPoll.timer, undefined)
  stopDisabled()
})

test('abnormal or hostile host ctx / check / register / PromiseLike rejections never crash or leak unhandledRejection', async () => {
  const unhandled = []
  const onUnhandled = (reason) => { unhandled.push(reason) }
  process.on('unhandledRejection', onUnhandled)
  try {
    // Missing or primitive ctx
    assert.doesNotThrow(() => apply(/** @type {any} */ (null), undefined, () => MISSING, () => {}))
    assert.doesNotThrow(() => apply(/** @type {any} */ (undefined), undefined, () => MISSING, () => {}))
    assert.doesNotThrow(() => apply(/** @type {any} */ ({}), undefined, () => MISSING, () => {}))

    // check() and print() throwing synchronously
    assert.doesNotThrow(() => apply(
      /** @type {any} */ ({}),
      undefined,
      () => { throw new Error('check failed') },
      () => { throw new Error('print failed') },
    ))

    // ctx.get throwing, ctx.inject throwing
    assert.doesNotThrow(() => apply(
      /** @type {any} */ ({
        get() { throw new Error('get failed') },
        inject() { throw new Error('inject failed') },
      }),
      undefined,
      () => MISSING,
      () => {},
    ))

    // scope missing effect / connectorAccounts, or register throwing
    assert.doesNotThrow(() => apply(
      /** @type {any} */ ({
        inject(_deps, cb) {
          cb(null)
          cb({})
          cb({ connectorAccounts: { register() { throw new Error('already registered') } } })
          cb({
            effect() { throw new Error('effect failed') },
            connectorAccounts: { register() { return () => {} } },
          })
        },
      }),
      undefined,
      () => MISSING,
      () => {},
    ))

    // ctx.inject returning a rejected Promise and a pure PromiseLike (without .catch)
    assert.doesNotThrow(() => apply(
      /** @type {any} */ ({
        inject() {
          return Promise.reject(new Error('async fiber failure'))
        },
      }),
      undefined,
      () => READY,
      () => {},
    ))
    assert.doesNotThrow(() => apply(
      /** @type {any} */ ({
        inject() {
          return {
            then(_onFulfilled, onRejected) {
              if (typeof onRejected === 'function') onRejected(new Error('thenable rejection'))
              return this
            },
          }
        },
      }),
      undefined,
      () => READY,
      () => {},
    ))

    await new Promise(resolve => setTimeout(resolve, 30))
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})
