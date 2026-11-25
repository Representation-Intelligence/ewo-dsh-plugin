import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { apply, InstallStateSource } from '../index.js'
import { LINE } from '../src/text.js'

const MISSING = { cli: undefined, skill: undefined, ready: false }
const READY = { cli: '/home/u/.ewo/bin/ewo', skill: '/home/u/.agents/skills/ewo/SKILL.md', ready: true }

/** A Host context with a logger and, optionally, the Plugins page registry. */
function fakeContext({ withPage = true } = {}) {
  const warnings = []
  const registrations = []
  const disposers = []
  const print = (line) => { warnings.push(line) }
  const ctx = {
    inject(deps, callback) {
      assert.deepEqual(deps, ['connectorAccounts'])
      if (!withPage) return
      callback({
        connectorAccounts: { register: (r) => { registrations.push(r); return () => {} } },
        effect: (fn) => { disposers.push(fn()) },
      })
    },
  }
  return { ctx, print, warnings, registrations, disposers }
}

test('missing ewo: prints the ewo.so line and shows it on the Plugins page', () => {
  const { ctx, print, warnings, registrations } = fakeContext()
  apply(ctx, undefined, () => MISSING, print)
  assert.equal(warnings.length, 2)
  assert.ok(warnings[0].includes(LINE.en))
  assert.ok(warnings[1].includes(LINE.zh))
  assert.equal(registrations.length, 1)
  const [r] = registrations
  assert.equal(r.packageName, 'ewo-dsh-plugin')
  assert.deepEqual(r.operations, [])
  const display = r.present(r.source.snapshot())
  assert.equal(display.phase, 'disconnected')
  assert.deepEqual(display.notes[0].text, LINE)
})

test('ewo set up: says nothing and shows it set up', () => {
  const { ctx, print, warnings, registrations } = fakeContext()
  apply(ctx, undefined, () => READY, print)
  assert.deepEqual(warnings, [])
  const [r] = registrations
  assert.equal(r.present(r.source.snapshot()).phase, 'connected')
})

test('without the Plugins page registry, the log line is all and nothing throws', () => {
  const { ctx, print, warnings, registrations } = fakeContext({ withPage: false })
  apply(ctx, undefined, () => MISSING, print)
  assert.equal(warnings.length, 2)
  assert.equal(registrations.length, 0)
})

test('refresh notifies only when the install state changes', () => {
  let state = MISSING
  const source = new InstallStateSource(() => state)
  let calls = 0
  const stop = source.observe(() => { calls += 1 })
  source.refresh()
  assert.equal(calls, 0)
  state = READY
  source.refresh()
  assert.equal(calls, 1)
  assert.equal(source.snapshot().account.ready, true)
  stop()
  state = MISSING
  source.refresh()
  assert.equal(calls, 1)
})

test('the package declares a DSH bundle and the DSH versions it supports', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(typeof pkg.engines.dsh, 'string')
  assert.equal(pkg.dependencies, undefined)
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  assert.match(patch, /name: ewo-dsh-plugin/)
})
