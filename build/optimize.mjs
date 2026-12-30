import { readFileSync } from 'node:fs'

const target = process.argv.find(arg => arg.startsWith('--target='))
const darwin = target ? target.includes('-apple-') : process.platform === 'darwin'
const hot = new Set()
for (const name of readFileSync(new URL('hot.txt', import.meta.url), 'utf8').trim().split('\n')) {
  if (name.startsWith('darwin:') && !darwin) continue
  hot.add(name.replace(/^darwin:/, ''))
}

// Blood includes definitions from other shards so Clang can inline small
// helpers. Keep their inline hints when they are called on a sampled path.
function speedFunctions(ir, matched) {
  const speed = new Set()
  const helpers = new Set()
  const functions = new Map()
  for (const [body, header, key] of ir.matchAll(/^(define [^@\n]+(@[^\n(]+)\([^\n]*)\n[\s\S]*?^}/gm)) {
    functions.set(key, body)
    const imported = header.startsWith('define available_externally ')
    if (imported || / (?:inlinehint|alwaysinline|noinline) /.test(header)) helpers.add(key)
    const name = key.match(/^@blood\$([^$]+)\$/)?.[1]?.replace(/_[a-f0-9]{7,}$/, '')
    if (!imported && hot.has(name)) {
      matched.add(name)
      speed.add(key)
    }
  }
  // Iteration also visits newly added helpers and stops on cycles.
  for (const key of speed) {
    for (const [, callee] of functions.get(key).matchAll(/(@[-a-zA-Z0-9._$]+)\(/g)) {
      if (helpers.has(callee)) speed.add(callee)
    }
  }
  return speed
}

// Apply Blood 0.0.25's --opt z policy to the remaining functions. A single
// shard can contain hundreds of unrelated bodies, so do this per definition.
export function optimize(ir) {
  const matched = new Set()
  const speed = speedFunctions(ir, matched)
  ir = ir.replace(/^define .+$/gm, line => {
    if (!/ #[06] \{$/.test(line) || line.includes('optnone')) return line
    if (speed.has(line.match(/@[^\n(]+/)[0])) return line
    // Leave parameter alignments alone. Only the suffix describes code.
    const end = line.lastIndexOf(') ') + 1
    const attrs = line.slice(end).replace(/ (?:inlinehint|alwaysinline|align 64)(?= )/g, '')
    return line.slice(0, end) + ' minsize optsize' + attrs
  })
  if (!speed.size) ir = ir.replace(/(call fastcc .*?) alwaysinline/g, '$1')
  // Named metadata survives in the LTO object, even if Clang inlines
  // a function completely. It adds no data to the executable.
  if (matched.size) {
    let id = 0
    for (const [, n] of ir.matchAll(/^!(\d+) =/gm)) id = Math.max(id, Number(n) + 1)
    ir += `\n!hematoma.hot = !{!${id}}\n!${id} = !{!"hematoma.hot:${[...matched].join(',')};"}\n`
  }
  return { speed: speed.size > 0, ir }
}

// Count the actual inputs to this link, including cached objects. Blood
// writes one path per line and quotes paths containing spaces.
export function checkHot(args) {
  const missing = new Set(hot)
  for (const [index, arg] of args.entries()) {
    if (args[index - 1] === '-o') continue
    const inputs = arg.startsWith('@') ? readFileSync(arg.slice(1), 'utf8').trimEnd().split('\n') : [arg]
    for (const input of inputs) {
      const path = input.startsWith('"') ? JSON.parse(input) : input
      if (!path.endsWith('.o')) continue
      const names = readFileSync(path, 'latin1').match(/hematoma\.hot:([a-zA-Z0-9_.,-]+);/)
      if (names) for (const name of names[1].split(',')) missing.delete(name)
    }
  }
  if (missing.size) throw new Error('No definition matched in build/hot.txt for ' + [...missing].join(', '))
}
