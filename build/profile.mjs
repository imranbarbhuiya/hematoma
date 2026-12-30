// macOS sample reports from a --symbols build, writes first, then reads.
// node build/profile.mjs write-*.txt --read read-*.txt > build/hot.txt
import { readFileSync } from 'node:fs'

const hot = new Set()
const frames = new Map()
const callers = new Map()
let reading = false
function count(map, text) {
  for (const [, hits, name] of text.matchAll(/(\d+) +blood\$([^$\n]+)\$[a-f0-9]{32} /g)) {
    const family = name.replace(/_[a-f0-9]{7,}$/, '')
    map.set(family, (map.get(family) || 0) + Number(hits))
  }
}

for (const path of process.argv.slice(2)) {
  if (path === '--read') {
    reading = true
    continue
  }
  const [tree, summary] = readFileSync(path, 'utf8').split('Total number in stack')
  const [stacks, leaves] = summary.split('Sort by top of stack')
  if (!reading) {
    count(frames, tree)
    count(callers, stacks)
  }
  for (const [, name] of leaves.matchAll(/blood\$([^$\n]+)\$[a-f0-9]{32}  \(in .+?\) +\d+/g)) {
    hot.add(name.replace(/_[a-f0-9]{7,}$/, ''))
  }
}
if (!hot.size || !reading || !frames.size) throw new Error('Expected write and read samples with Blood symbols')
// The writer does much of its work in small helpers. Keep their common
// callers fast too, including sites in the JSON and compression loops.
for (const [name, hits] of callers) if (hits >= 10) hot.add(name)
for (const [name, hits] of frames) {
  if (hits >= 30 && /^(std\.compress\.|std\.json\.|hematoma\.core_)/.test(name)) hot.add(name)
}
// Linux goes straight to fsync and waits in its own way.
const darwin = new Set(['std.fcntl_or_fsync', 'std.sys.darwin_wait'])
for (const name of [...hot].sort()) console.log(darwin.has(name) ? 'darwin:' + name : name)
