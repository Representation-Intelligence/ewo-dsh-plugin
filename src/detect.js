/**
 * Whether EWO is set up on this computer, read from the file system only. The plugin never runs `ewo`, never calls
 * the EWO service, and never reads `~/.ewo/` credentials or agent records: it only checks for the `ewo` command and
 * for `SKILL.md` where DeepSeek Harness reads skills.
 */

import { accessSync, constants, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'

/**
 * @typedef {object} Probe
 * @property {Record<string, string | undefined>} env - Environment the DSH process runs with.
 * @property {NodeJS.Platform} platform - Host platform.
 * @property {string} home - The user's home directory.
 * @property {(file: string, platform: NodeJS.Platform) => boolean} isCommand - Whether `file` exists and can run.
 * @property {(file: string) => boolean} isFile - Whether `file` exists as a regular file.
 */

/**
 * @typedef {object} InstallState
 * @property {string | undefined} cli - Path of the ewo command found, if any.
 * @property {string | undefined} skill - Path of the EWO skill's SKILL.md found, if any.
 * @property {boolean} ready - Both were found.
 */

/** @param {string} file */
export function isFile(file) {
  try {
    return statSync(file).isFile()
  } catch {
    return false
  }
}

/**
 * @param {string} file
 * @param {NodeJS.Platform} platform
 */
export function isCommand(file, platform) {
  try {
    const st = statSync(file)
    if (!st.isFile()) return false
    // Windows decides by extension (rejecting 0-byte stubs); elsewhere the file must be executable.
    if (platform === 'win32') return st.size > 0
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Read an environment variable case-insensitively on Windows, where PATH is often spelled `Path`.
 * @param {Record<string, string | undefined>} env
 * @param {string} key
 * @param {NodeJS.Platform} platform
 */
function envValue(env, key, platform) {
  if (!env || typeof env !== 'object') return undefined
  if (platform !== 'win32') return env[key]
  const match = Object.keys(env).find(name => name.toUpperCase() === key)
  return match === undefined ? undefined : env[match]
}

/**
 * Normalize a directory entry: trim whitespace, strip matching surrounding double quotes, trim again, return
 * `undefined` on empty input (so blank env vars never probe CWD), and expand `~`, `~/`, or `~\` to `home`.
 * @param {string | undefined} raw
 * @param {string | undefined} home
 * @param {typeof posix | typeof win32} [pathMod]
 * @returns {string | undefined}
 */
export function normalizeDir(raw, home, pathMod = posix) {
  if (typeof raw !== 'string') return undefined
  let dir = raw.trim()
  if (dir.length >= 2 && dir.startsWith('"') && dir.endsWith('"')) {
    dir = dir.slice(1, -1).trim()
  }
  if (dir === '') return undefined
  if (dir === '~' || dir.startsWith('~/') || dir.startsWith('~\\')) {
    let base = typeof home === 'string' ? home.trim() : ''
    if (base.length >= 2 && base.startsWith('"') && base.endsWith('"')) {
      base = base.slice(1, -1).trim()
    }
    if (base === '') return undefined
    const rest = dir.slice(2)
    return rest === '' ? base : pathMod.join(base, rest)
  }
  return dir
}

/**
 * @param {{
 *   getHomedir?: () => string,
 *   env?: Record<string, string | undefined>,
 *   platform?: NodeJS.Platform,
 * }} [overrides]
 * @returns {Probe}
 */
export function defaultProbe({ getHomedir = homedir, env = process.env, platform = process.platform } = {}) {
  let home = ''
  try {
    home = getHomedir() || ''
  } catch {
    home = ''
  }
  if (!home) {
    home = env?.HOME || env?.USERPROFILE || envValue(env, 'HOME', platform) || envValue(env, 'USERPROFILE', platform) || ''
  }
  return { env, platform, home, isCommand, isFile }
}

/**
 * Find the ewo command: on PATH, then where the EWO installer puts it (`EWO_INSTALL_DIR`, else `~/.ewo/bin`). The
 * installer's default folder is checked too because a DSH started before the install keeps the old PATH.
 * @param {Probe} probe
 * @returns {string | undefined}
 */
export function findCli(probe) {
  const { env, platform, home } = probe
  const path = platform === 'win32' ? win32 : posix
  const cleanHome = normalizeDir(home, '', path)
  const names = platform === 'win32' ? ['ewo.exe', 'ewo.cmd', 'ewo.bat'] : ['ewo']
  const dirs = []
  for (const part of (envValue(env, 'PATH', platform) ?? '').split(path.delimiter)) {
    const dir = normalizeDir(part, cleanHome, path)
    if (dir !== undefined) dirs.push(dir)
  }
  const installDir = normalizeDir(envValue(env, 'EWO_INSTALL_DIR', platform), cleanHome, path)
  if (installDir !== undefined) dirs.push(installDir)
  if (cleanHome !== undefined) dirs.push(path.join(cleanHome, '.ewo', 'bin'))
  for (const dir of dirs) {
    for (const name of names) {
      const file = path.join(dir, name)
      if (probe.isCommand(file, platform)) return file
    }
  }
  return undefined
}

/**
 * Find the EWO skill in the two folders DeepSeek Harness scans, in DSH upstream precedence order:
 * `$DSH_HOME/skills` (default `~/.dsh/skills`, rank 400) first, then `$DSH_AGENTS_HOME/skills`
 * (default `~/.agents/skills`, rank 500, shared with Codex).
 * @param {Probe} probe
 * @returns {string | undefined}
 */
export function findSkill(probe) {
  const { env, platform, home } = probe
  const path = platform === 'win32' ? win32 : posix
  const cleanHome = normalizeDir(home, '', path)
  const dshHome = normalizeDir(envValue(env, 'DSH_HOME', platform), cleanHome, path)
    ?? (cleanHome !== undefined ? path.join(cleanHome, '.dsh') : undefined)
  const agentsHome = normalizeDir(envValue(env, 'DSH_AGENTS_HOME', platform), cleanHome, path)
    ?? (cleanHome !== undefined ? path.join(cleanHome, '.agents') : undefined)
  for (const root of [dshHome, agentsHome]) {
    if (root === undefined) continue
    const file = path.join(root, 'skills', 'ewo', 'SKILL.md')
    if (probe.isFile(file)) return file
  }
  return undefined
}

/**
 * @param {Probe} [probe]
 * @returns {InstallState}
 */
export function inspect(probe) {
  try {
    const activeProbe = probe ?? defaultProbe()
    const cli = findCli(activeProbe)
    const skill = findSkill(activeProbe)
    return { cli, skill, ready: cli !== undefined && skill !== undefined }
  } catch {
    return { cli: undefined, skill: undefined, ready: false }
  }
}
