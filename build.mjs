// Same flags for the program and the small crashing program in CI.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readlinkSync, realpathSync, symlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Blood keys LTO objects on --version. Its fast path for an existing
// executable can skip that query, so also put the key in the driver path.
export function compiler(clang) {
  const version = execFileSync(clang, ['--version'], { encoding: 'utf8' })
  const key = createHash('sha256').update(version)
  for (const input of ['build.mjs', 'build/clang', 'build/hot.txt', 'build/optimize.mjs']) {
    key.update(input).update('\0').update(readFileSync(new URL(input, import.meta.url))).update('\0')
  }
  return { version, hash: key.digest('hex') }
}

function driver(clang) {
  const directory = resolve('.blood')
  mkdirSync(directory, { recursive: true })
  const path = resolve(directory, 'clang-' + compiler(clang).hash)
  const target = fileURLToPath(new URL('./build/clang', import.meta.url))
  try {
    symlinkSync(target, path)
  } catch (error) {
    if (error.code !== 'EEXIST' || readlinkSync(path) !== target) throw error
  }
  return path
}

function release(args) {
  const version = execFileSync('blood', ['--version'], { encoding: 'utf8' })
  if (!version.startsWith('blood 0.0.26 ')) throw new Error('The release build needs Blood 0.0.26')
  const clang = process.env.BLOOD_CC || 'clang'
  execFileSync('blood', ['--frozen', 'build', 'apps/hematoma', '--release', '--lto', 'full', ...args], {
    stdio: 'inherit',
    env: {
      ...process.env,
      MACOSX_DEPLOYMENT_TARGET: '15.0',
      BLOOD_CPU: 'generic',
      BLOOD_DIRECT_LD: '0',
      BLOOD_OBJ_CACHE: 'off',
      HEMATOMA_CLANG: clang,
      BLOOD_CC: driver(clang),
    },
  })
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) release(process.argv.slice(2))
