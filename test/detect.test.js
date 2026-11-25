import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findCli, findSkill, inspect } from '../src/detect.js'

/**
 * @param {Partial<import('../src/detect.js').Probe>} over
 * @param {string[]} files - Files that exist; all of them can run.
 */
function probe(over, files) {
  const set = new Set(files)
  return {
    env: {},
    platform: 'linux',
    home: '/home/u',
    isCommand: file => set.has(file),
    isFile: file => set.has(file),
    ...over,
  }
}

test('finds ewo on PATH before the install folder', () => {
  const p = probe({ env: { PATH: '/usr/bin:/opt/ewo' } }, ['/opt/ewo/ewo', '/home/u/.ewo/bin/ewo'])
  assert.equal(findCli(p), '/opt/ewo/ewo')
})

test('finds ewo in ~/.ewo/bin when PATH predates the install', () => {
  const p = probe({ env: { PATH: '/usr/bin' } }, ['/home/u/.ewo/bin/ewo'])
  assert.equal(findCli(p), '/home/u/.ewo/bin/ewo')
})

test('honors EWO_INSTALL_DIR', () => {
  const p = probe({ env: { PATH: '', EWO_INSTALL_DIR: '/srv/tools' } }, ['/srv/tools/ewo'])
  assert.equal(findCli(p), '/srv/tools/ewo')
})

test('reads Path case-insensitively and finds ewo.exe on Windows', () => {
  const p = probe({
    platform: 'win32',
    home: 'C:\\Users\\u',
    env: { Path: 'C:\\Windows;"C:\\Tools"' },
  }, ['C:\\Tools\\ewo.exe'])
  assert.equal(findCli(p), 'C:\\Tools\\ewo.exe')
})

test('finds ewo.exe in %USERPROFILE%\\.ewo\\bin on Windows', () => {
  const p = probe({ platform: 'win32', home: 'C:\\Users\\u', env: { Path: 'C:\\Windows' } }, ['C:\\Users\\u\\.ewo\\bin\\ewo.exe'])
  assert.equal(findCli(p), 'C:\\Users\\u\\.ewo\\bin\\ewo.exe')
})

test('finds the skill in ~/.agents/skills, then ~/.dsh/skills', () => {
  assert.equal(findSkill(probe({}, ['/home/u/.agents/skills/ewo/SKILL.md'])), '/home/u/.agents/skills/ewo/SKILL.md')
  assert.equal(findSkill(probe({}, ['/home/u/.dsh/skills/ewo/SKILL.md'])), '/home/u/.dsh/skills/ewo/SKILL.md')
  assert.equal(findSkill(probe({}, ['/home/u/.ewo/skills/deepseek-harness/SKILL.md'])), undefined)
})

test('honors DSH_AGENTS_HOME and DSH_HOME', () => {
  const env = { DSH_AGENTS_HOME: '/x/agents', DSH_HOME: '/x/dsh' }
  assert.equal(findSkill(probe({ env }, ['/x/dsh/skills/ewo/SKILL.md'])), '/x/dsh/skills/ewo/SKILL.md')
  assert.equal(findSkill(probe({ env }, ['/home/u/.agents/skills/ewo/SKILL.md'])), undefined)
})

test('ready only when both the command and the skill are there', () => {
  assert.equal(inspect(probe({}, ['/home/u/.ewo/bin/ewo'])).ready, false)
  assert.equal(inspect(probe({}, ['/home/u/.agents/skills/ewo/SKILL.md'])).ready, false)
  const both = inspect(probe({}, ['/home/u/.ewo/bin/ewo', '/home/u/.agents/skills/ewo/SKILL.md']))
  assert.deepEqual(both, { cli: '/home/u/.ewo/bin/ewo', skill: '/home/u/.agents/skills/ewo/SKILL.md', ready: true })
})
