import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, win32 } from 'node:path'
import { test } from 'node:test'
import { defaultProbe, findCli, findSkill, inspect, isCommand, isFile, normalizeDir } from '../src/detect.js'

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

test('normalizeDir trims, strips paired quotes, rejects blanks (never CWD), and expands ~', () => {
  assert.equal(normalizeDir(undefined, '/home/u', posix), undefined)
  assert.equal(normalizeDir('', '/home/u', posix), undefined)
  assert.equal(normalizeDir('   ', '/home/u', posix), undefined)
  assert.equal(normalizeDir('""', '/home/u', posix), undefined)
  assert.equal(normalizeDir('  "   "  ', '/home/u', posix), undefined)
  assert.equal(normalizeDir('  " /opt/ewo/bin "  ', '/home/u', posix), '/opt/ewo/bin')
  assert.equal(normalizeDir(' "C:\\Program Files\\ewo" ', 'C:\\Users\\u', win32), 'C:\\Program Files\\ewo')
  assert.equal(normalizeDir('"', '/home/u', posix), '"')
  assert.equal(normalizeDir('~', '/home/u', posix), '/home/u')
  assert.equal(normalizeDir('~/', '/home/u', posix), '/home/u')
  assert.equal(normalizeDir('~/bin/ewo', '/home/u', posix), '/home/u/bin/ewo')
  assert.equal(normalizeDir(' " ~/.dsh-alt " ', '/home/u', posix), '/home/u/.dsh-alt')
  assert.equal(normalizeDir('~\\.dsh-alt', 'C:\\Users\\u', win32), 'C:\\Users\\u\\.dsh-alt')
  assert.equal(normalizeDir('~/.dsh-alt', 'C:\\Users\\u', win32), 'C:\\Users\\u\\.dsh-alt')
  // If home itself is blank/unavailable, ~ expansion returns undefined instead of falling back to CWD.
  assert.equal(normalizeDir('~', '', posix), undefined)
  assert.equal(normalizeDir('~/bin', '   ', posix), undefined)
})

test('finds ewo on PATH before the install folder', () => {
  const p = probe({ env: { PATH: '/usr/bin:/opt/ewo' } }, ['/opt/ewo/ewo', '/home/u/.ewo/bin/ewo'])
  assert.equal(findCli(p), '/opt/ewo/ewo')
})

test('finds ewo in ~/.ewo/bin when PATH predates the install', () => {
  const p = probe({ env: { PATH: '/usr/bin' } }, ['/home/u/.ewo/bin/ewo'])
  assert.equal(findCli(p), '/home/u/.ewo/bin/ewo')
})

test('honors EWO_INSTALL_DIR with ~ and surrounding quotes, and ignores blank overrides', () => {
  const p = probe({ env: { PATH: '', EWO_INSTALL_DIR: ' " ~/custom-ewo " ' } }, ['/home/u/custom-ewo/ewo'])
  assert.equal(findCli(p), '/home/u/custom-ewo/ewo')

  // Blank PATH segments and blank EWO_INSTALL_DIR must never probe relative CWD ('ewo').
  const blankProbe = probe({ env: { PATH: ' : "" :   ', EWO_INSTALL_DIR: '   ' } }, ['ewo', './ewo'])
  assert.equal(findCli(blankProbe), undefined)
})

test('reads Path case-insensitively and finds ewo.exe on Windows (including spaced quoted paths and ~\\)', () => {
  const p = probe({
    platform: 'win32',
    home: 'C:\\Users\\u',
    env: { Path: 'C:\\Windows; "C:\\Program Files\\EWO\\bin" ; ~\\tools' },
  }, ['C:\\Program Files\\EWO\\bin\\ewo.exe'])
  assert.equal(findCli(p), 'C:\\Program Files\\EWO\\bin\\ewo.exe')

  const tildeWin = probe({
    platform: 'win32',
    home: 'C:\\Users\\u',
    env: { Path: ' ~\\tools ' },
  }, ['C:\\Users\\u\\tools\\ewo.cmd'])
  assert.equal(findCli(tildeWin), 'C:\\Users\\u\\tools\\ewo.cmd')
})

test('finds ewo.exe in %USERPROFILE%\\.ewo\\bin on Windows', () => {
  const p = probe({ platform: 'win32', home: 'C:\\Users\\u', env: { Path: 'C:\\Windows' } }, ['C:\\Users\\u\\.ewo\\bin\\ewo.exe'])
  assert.equal(findCli(p), 'C:\\Users\\u\\.ewo\\bin\\ewo.exe')
})

test('scans skill in [DSH_HOME, DSH_AGENTS_HOME] order (~/.dsh/skills before ~/.agents/skills)', () => {
  // Precedence: ~/.dsh/skills/ewo/SKILL.md (rank 400) wins over ~/.agents/skills/ewo/SKILL.md (rank 500)
  const both = probe({}, ['/home/u/.agents/skills/ewo/SKILL.md', '/home/u/.dsh/skills/ewo/SKILL.md'])
  assert.equal(findSkill(both), '/home/u/.dsh/skills/ewo/SKILL.md')

  assert.equal(findSkill(probe({}, ['/home/u/.agents/skills/ewo/SKILL.md'])), '/home/u/.agents/skills/ewo/SKILL.md')
  assert.equal(findSkill(probe({}, ['/home/u/.dsh/skills/ewo/SKILL.md'])), '/home/u/.dsh/skills/ewo/SKILL.md')
  assert.equal(findSkill(probe({}, ['/home/u/.ewo/skills/deepseek-harness/SKILL.md'])), undefined)
})

test('honors DSH_HOME and DSH_AGENTS_HOME (~ expansion, quotes, blank fallback without probing CWD)', () => {
  const env = { DSH_HOME: ' "~/.dsh-custom" ', DSH_AGENTS_HOME: '/x/agents' }
  assert.equal(
    findSkill(probe({ env }, ['/home/u/.dsh-custom/skills/ewo/SKILL.md', '/x/agents/skills/ewo/SKILL.md'])),
    '/home/u/.dsh-custom/skills/ewo/SKILL.md',
  )
  assert.equal(findSkill(probe({ env }, ['/home/u/.agents/skills/ewo/SKILL.md'])), undefined)

  // Blank DSH_HOME / DSH_AGENTS_HOME must fall back to home defaults rather than probing CWD ('skills/ewo/SKILL.md').
  const blankEnv = { DSH_HOME: '   ', DSH_AGENTS_HOME: ' "" ' }
  assert.equal(findSkill(probe({ env: blankEnv }, ['skills/ewo/SKILL.md'])), undefined)
  assert.equal(
    findSkill(probe({ env: blankEnv }, ['/home/u/.dsh/skills/ewo/SKILL.md'])),
    '/home/u/.dsh/skills/ewo/SKILL.md',
  )
})

test('ready only when both the command and the skill are there', () => {
  assert.deepEqual(inspect(probe({}, ['/home/u/.ewo/bin/ewo'])), {
    cli: '/home/u/.ewo/bin/ewo',
    skill: undefined,
    ready: false,
  })
  assert.deepEqual(inspect(probe({}, ['/home/u/.dsh/skills/ewo/SKILL.md'])), {
    cli: undefined,
    skill: '/home/u/.dsh/skills/ewo/SKILL.md',
    ready: false,
  })
  const both = inspect(probe({}, ['/home/u/.ewo/bin/ewo', '/home/u/.dsh/skills/ewo/SKILL.md']))
  assert.deepEqual(both, { cli: '/home/u/.ewo/bin/ewo', skill: '/home/u/.dsh/skills/ewo/SKILL.md', ready: true })
})

test('defaultProbe falls back cleanly when homedir() throws, and empty home never probes CWD', () => {
  const throwHome = () => { throw new Error('ERR_SYSTEM_ERROR') }

  const fromHome = defaultProbe({ getHomedir: throwHome, env: { HOME: '/fallback/home' }, platform: 'linux' })
  assert.equal(fromHome.home, '/fallback/home')

  const fromUserProfile = defaultProbe({
    getHomedir: throwHome,
    env: { UserProfile: 'C:\\Users\\fallback' },
    platform: 'win32',
  })
  assert.equal(fromUserProfile.home, 'C:\\Users\\fallback')

  const emptyHome = defaultProbe({ getHomedir: throwHome, env: {}, platform: 'linux' })
  assert.equal(emptyHome.home, '')
  const noHomeProbe = probe({ home: '', env: {} }, ['.ewo/bin/ewo', '.dsh/skills/ewo/SKILL.md', '.agents/skills/ewo/SKILL.md'])
  assert.deepEqual(inspect(noHomeProbe), { cli: undefined, skill: undefined, ready: false })
})

test('inspect() catches unexpected probe errors and falls back to disconnected state', () => {
  const brokenProbe = {
    env: {},
    platform: 'linux',
    home: '/home/u',
    isCommand() { throw new Error('EIO') },
    isFile() { throw new Error('EIO') },
  }
  assert.deepEqual(inspect(brokenProbe), { cli: undefined, skill: undefined, ready: false })
})

test('real filesystem isFile & isCommand: rejects 0-byte win32 .exe, directories, and non-executable POSIX files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ewo-dsh-detect-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const subDir = join(dir, 'folder.exe')
  mkdirSync(subDir)
  assert.equal(isFile(subDir), false)
  assert.equal(isCommand(subDir, 'win32'), false)
  assert.equal(isCommand(subDir, 'linux'), false)

  const zeroExe = join(dir, 'zero.exe')
  writeFileSync(zeroExe, '')
  assert.equal(isFile(zeroExe), true)
  assert.equal(isCommand(zeroExe, 'win32'), false)

  const validExe = join(dir, 'ewo.exe')
  writeFileSync(validExe, 'MZ-stub')
  assert.equal(isCommand(validExe, 'win32'), true)

  const posixBin = join(dir, 'ewo')
  writeFileSync(posixBin, '#!/bin/sh\nexit 0\n')
  chmodSync(posixBin, 0o755)
  assert.equal(isCommand(posixBin, 'linux'), true)

  if (process.platform !== 'win32') {
    const nonExec = join(dir, 'not-exec')
    writeFileSync(nonExec, 'plain text')
    chmodSync(nonExec, 0o644)
    assert.equal(isCommand(nonExec, 'linux'), false)
  }
})
