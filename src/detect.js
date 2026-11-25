/**
 * Whether ewo is set up on this computer, read from the file system only. The plugin never runs `ewo` and never calls
 * the ewo service: it looks for the command and for the skill where DeepSeek Harness reads skills.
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
 * @property {string | undefined} skill - Path of the ewo skill's SKILL.md found, if any.
 * @property {boolean} ready - Both were found.
 */

/** @param {string} file */
function isFile(file) {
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
function isCommand(file, platform) {
  if (!isFile(file)) return false
  // Windows decides by extension; elsewhere the file must be executable.
  if (platform === 'win32') return true
  try {
    accessSync(file, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** @returns {Probe} */
export function defaultProbe() {
  return { env: process.env, platform: process.platform, home: homedir(), isCommand, isFile }
}

/**
 * Read an environment variable case-insensitively on Windows, where PATH is often spelled `Path`.
 * @param {Record<string, string | undefined>} env
 * @param {string} key
 * @param {NodeJS.Platform} platform
 */
function envValue(env, key, platform) {
  if (platform !== 'win32') return env[key]
  const match = Object.keys(env).find(name => name.toUpperCase() === key)
  return match === undefined ? undefined : env[match]
}

/**
 * Find the ewo command: on PATH, then where the ewo installer puts it (`EWO_INSTALL_DIR`, else `~/.ewo/bin`). The
 * installer's default folder is checked too because a DSH started before the install keeps the old PATH.
 * @param {Probe} probe
 * @returns {string | undefined}
 */
export function findCli(probe) {
  const { env, platform, home } = probe
  const path = platform === 'win32' ? win32 : posix
  const names = platform === 'win32' ? ['ewo.exe', 'ewo.cmd', 'ewo.bat'] : ['ewo']
  const dirs = (envValue(env, 'PATH', platform) ?? '').split(path.delimiter).filter(dir => dir.trim() !== '')
  const installDir = envValue(env, 'EWO_INSTALL_DIR', platform)
  if (installDir) dirs.push(installDir)
  dirs.push(path.join(home, '.ewo', 'bin'))
  for (const dir of dirs) {
    for (const name of names) {
      const file = path.join(dir.replace(/^"(.*)"$/, '$1'), name)
      if (probe.isCommand(file, platform)) return file
    }
  }
  return undefined
}

/**
 * Find the ewo skill in the two folders DeepSeek Harness scans: `$DSH_AGENTS_HOME/skills` (default `~/.agents/skills`,
 * shared with Codex) and `$DSH_HOME/skills` (default `~/.dsh/skills`).
 * @param {Probe} probe
 * @returns {string | undefined}
 */
export function findSkill(probe) {
  const { env, platform, home } = probe
  const path = platform === 'win32' ? win32 : posix
  const agentsHome = envValue(env, 'DSH_AGENTS_HOME', platform) || path.join(home, '.agents')
  const dshHome = envValue(env, 'DSH_HOME', platform) || path.join(home, '.dsh')
  for (const root of [agentsHome, dshHome]) {
    const file = path.join(root, 'skills', 'ewo', 'SKILL.md')
    if (probe.isFile(file)) return file
  }
  return undefined
}

/**
 * @param {Probe} [probe]
 * @returns {InstallState}
 */
export function inspect(probe = defaultProbe()) {
  const cli = findCli(probe)
  const skill = findSkill(probe)
  return { cli, skill, ready: cli !== undefined && skill !== undefined }
}
