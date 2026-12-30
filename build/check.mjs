// Check the installed program, before tar or an image layer compresses it.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const binary = resolve(process.argv[2])
const bytes = statSync(binary).size
const target = process.argv.indexOf('--target')
const platform = target < 0 ? process.platform + '-' + process.arch : {
  'x86_64-unknown-linux-musl': 'linux-x64',
  'aarch64-unknown-linux-musl': 'linux-arm64',
}[process.argv[target + 1]]
const limit = { 'darwin-arm64': 6_000_000, 'linux-x64': 7_050_000, 'linux-arm64': 6_200_000 }[platform]
console.log(platform, bytes, 'bytes, limit', limit)
// Enforce the budget in CI. A release still has to pass the diagnostic checks.
if (!process.argv.includes('--report-size')) assert(bytes <= limit, 'Check what grew in the release build')

const directory = mkdtempSync(join(tmpdir(), 'hematoma-trap-'))
try {
  // Use the actual release command and give the tiny app its own profile.
  cpSync(new URL('../build.mjs', import.meta.url), join(directory, 'build.mjs'))
  cpSync(new URL('./', import.meta.url), join(directory, 'build'), { recursive: true })
  const profile = join(directory, 'build/hot.txt')
  writeFileSync(profile, 'std.os.args\n')
  const app = join(directory, 'apps/hematoma')
  mkdirSync(app, { recursive: true })
  writeFileSync(join(directory, 'workspace.blood'), 'Workspace {\n    members: ["apps/*"]\n    toolchain: "0.0.26"\n}\n')
  writeFileSync(join(app, 'package.blood'), 'Package {\n    name: "hematoma.app"\n    entry: "hematoma.app.main"\n}\n')
  const source = `namespace hematoma.app

pub fn main() -> u8 {
    provide { std.sys.Host } {
        let args = std.os.args()
        assert args.len() != 0
        assert args.len() != 1
        0
    }
}
`
  writeFileSync(join(app, 'main.blood'), source)
  const probe = join(directory, 'probe')
  const flags = process.argv.slice(3).filter(arg => arg !== '--report-size')
  const build = () => spawnSync(process.execPath, ['build.mjs', ...flags, '-o', probe], { cwd: directory, encoding: 'utf8' })
  const fresh = build()
  assert.equal(fresh.status, 0, fresh.stderr)
  // Check the function, file and line at two different assertions.
  for (const [args, line] of [[[], 6], [['one'], 7]]) {
    const trap = spawnSync(probe, args, { encoding: 'utf8', cwd: directory })
    assert.notEqual(trap.status, 0)
    assert.equal(trap.stderr.split('\n')[0], 'blood trap: assertion_failed in hematoma.app:hematoma.app.main at apps/hematoma/main.blood:' + line)
  }
  // Same workspace, sources and output. Neither a cached executable nor
  // cached LTO objects may hide an edit to the profile.
  writeFileSync(profile, 'std.os.args\nmissing.function\n')
  const stale = build()
  assert.notEqual(stale.status, 0)
  assert.match(stale.stderr, /No definition matched in build\/hot\.txt for missing\.function/)
} finally {
  rmSync(directory, { recursive: true, force: true })
}
