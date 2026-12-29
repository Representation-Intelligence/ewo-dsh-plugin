import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const pkgRoot = realpathSync(fileURLToPath(new URL('..', import.meta.url)))

/** @param {string} rel */
function readRepoText(rel) {
  return readFileSync(resolve(pkgRoot, rel), 'utf8')
}

test('package.json satisfies DSH 0.2.x-0.x, 1024 catalog rules, and uppercase EWO brand rules', () => {
  const pkg = JSON.parse(readRepoText('package.json'))

  assert.equal(pkg.name, 'ewo-dsh-plugin')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.main, 'index.js')
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.devDependencies, undefined)
  assert.equal(pkg.peerDependencies, undefined)

  // Brand casing: EWO uppercase, no lowercase product prefix
  assert.ok(pkg.description.startsWith('EWO for DeepSeek Harness:'))
  assert.match(pkg.description, /whether EWO is set up/)

  // Engines: -0 prerelease bounds cover 0.2.0-rc.x .. 0.4.0-rc.1 .. 0.9.x while blocking 1.0.0-alpha.1
  assert.equal(pkg.engines.dsh, '>=0.2.0-0 <1.0.0-0')
  assert.equal(pkg.engines.node, '>=20')
  assert.ok(!pkg.engines.dsh.includes('workspace:'))

  // DSH bundle manifest (1024 requires patch to be a single relative POSIX string)
  assert.equal(pkg.dsh.manifestVersion, 1)
  assert.equal(typeof pkg.dsh.bundle.patch, 'string')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(!pkg.dsh.bundle.patch.includes('\\'))
  assert.ok(!pkg.dsh.bundle.patch.includes('..'))

  // Subpath exports including ./icon and ./icon.svg
  assert.deepEqual(pkg.exports, {
    '.': './index.js',
    './cordis.patch.yml': './cordis.patch.yml',
    './locale/*.json': './locale/*.json',
    './icon': './icon.svg',
    './icon.svg': './icon.svg',
    './package.json': './package.json',
  })

  // Homepage URL validity
  const homepage = new URL(pkg.homepage)
  assert.equal(homepage.protocol, 'https:')
  assert.equal(homepage.hash, '#readme')

  // Cordis patch target exists and references plugin id + package name
  const patch = readRepoText('cordis.patch.yml')
  assert.match(patch, /id:\s*ewo\b/)
  assert.match(patch, /name:\s*ewo-dsh-plugin\b/)
})

test('icon.svg and locale/*.json satisfy DSH market index size, path containment, and metadata rules', () => {
  const pkg = JSON.parse(readRepoText('package.json'))
  const iconPath = resolve(pkgRoot, pkg.icon)
  assert.ok(existsSync(iconPath))
  const realIcon = realpathSync(iconPath)
  assert.ok(realIcon.startsWith(pkgRoot), 'icon must not escape package root')

  const iconStat = statSync(realIcon)
  assert.ok(iconStat.isFile())
  assert.ok(iconStat.size > 0 && iconStat.size <= 32 * 1024, `icon size ${iconStat.size} exceeds 32 KiB inline limit`)
  assert.match(readFileSync(realIcon, 'utf8'), /<svg\b/)

  for (const lang of ['en', 'zh']) {
    const locale = JSON.parse(readRepoText(`locale/${lang}.json`))
    assert.equal(locale.meta.title, 'EWO')
    assert.equal(typeof locale.meta.description, 'string')
    assert.ok(locale.meta.description.includes('EWO'))
  }
})

test('constitutional four-no static guard: no child_process, no network calls, no ~/.ewo credential/agent reads', () => {
  for (const rel of ['index.js', 'src/detect.js', 'src/text.js']) {
    const src = readRepoText(rel)
    assert.doesNotMatch(src, /node:(?:child_process|http|https|http2|net|tls|dgram)\b/)
    assert.doesNotMatch(src, /\bfetch\s*\(/)
    assert.doesNotMatch(src, /credential-[0-9a-f*]/i)
    assert.doesNotMatch(src, /agent-id-/i)
  }
})

test('npm pack --json --dry-run packs exact runtime whitelist, stays compact, and excludes test/ and SKILL.md', () => {
  const cmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const raw = execFileSync(cmd, ['pack', '--json', '--dry-run'], {
    cwd: pkgRoot,
    encoding: 'utf8',
    env: { ...process.env, npm_config_loglevel: 'silent' },
    shell: process.platform === 'win32',
  })
  const match = raw.match(/[\[{]/)
  assert.ok(match && match.index !== undefined, `Expected JSON output from npm pack, got: ${raw}`)
  const parsed = JSON.parse(raw.slice(match.index).trim())
  const packInfo = Array.isArray(parsed) ? parsed[0] : (parsed['ewo-dsh-plugin'] ?? Object.values(parsed)[0])
  assert.ok(packInfo && Array.isArray(packInfo.files), `Unexpected npm pack JSON structure: ${raw}`)

  const packedPaths = packInfo.files.map((f) => f.path).sort()
  const expectedPaths = [
    'LICENSE',
    'README.md',
    'README.zh.md',
    'cordis.patch.yml',
    'icon.svg',
    'index.js',
    'locale/en.json',
    'locale/zh.json',
    'package.json',
    'src/detect.js',
    'src/text.js',
  ].sort()

  assert.deepEqual(packedPaths, expectedPaths)
  assert.ok(!packedPaths.some((p) => p.startsWith('test/') || p.startsWith('.github/')))
  assert.ok(!packedPaths.some((p) => /skill\.md$/i.test(p)), 'INV-15: must never bundle a copy of SKILL.md')
  assert.ok(packInfo.unpackedSize <= 64 * 1024, `Unpacked size ${packInfo.unpackedSize} exceeds 64 KiB budget`)
})
