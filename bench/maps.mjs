// node bench/maps.mjs BINARY. An upload, errors from the same 16 stacks, then the dashboard reading them.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { bundle, upload, vlq } from '../apps/hematoma/tests/bundle.mjs'
import { addProject, newFolder, start } from '../apps/hematoma/tests/server.mjs'

const debugId = '45c91285-4c87-504c-89ac-006bff858d1a'
const filename = 'https://shop.test/app.js'
const sources = Array.from({ length: 96 }, (_, i) => `src/shop${i}.ts`)
const functions = 768
const line = (i, n) => `  return calc(x) + ${i * functions + n}`
const sourcesContent = sources.map((_, i) => Array.from({ length: functions }, (_, n) =>
  `export function pay${n}(x: number) {\n${line(i, n)}\n}\n`).join(''))

// One generated line per source. Six places per function, three columns apart.
const rest = [7, 4, 1, 1, 2].map((by) => ',' + vlq(3, 0, 0, by)).join('')
const tail = (',' + vlq(3, 0, 3, -15) + rest).repeat(functions - 1)
const mappings = sources.map((_, i) =>
  (i ? vlq(0, 1, -3 * (functions - 1), -15) : vlq(0, 0, 1, 2)) + rest + tail).join(';')
const map = JSON.stringify({ version: 3, sources, sourcesContent, mappings })
const bytes = bundle([{ debugId, map }])
const server = await start(process.argv[2], join(newFolder(), 'maps.db'))
const project = await addProject(server, 'shop')
const { key } = await (await server.api(`/v1/projects/${project.id}/upload-key`, { method: 'POST' })).json()
const from = performance.now()
const answer = await upload(server, key, bytes)
const uploadMs = Math.round(performance.now() - from)
assert.equal(answer.state, 'ok', answer.detail)

const stacks = Array.from({ length: 16 }, (_, i) => Array.from({ length: 8 }, (_, j) => ({
  filename, function: 't', lineno: j * 11 + 1, colno: ((i * 59 + j * 113) % functions) * 18 + 1, in_app: true,
})))
const bodies = Array.from({ length: 3072 }, (_, i) => `{}\n{"type":"event"}\n${JSON.stringify({
  event_id: (i + 1).toString(16).padStart(32, '0'),
  exception: { values: [{ type: 'Error', value: 'no', stacktrace: { frames: stacks[i % stacks.length] } }] },
  debug_meta: { images: [{ type: 'sourcemap', code_file: filename, debug_id: debugId }] },
})}\n`)
const headers = { 'x-sentry-auth': `Sentry sentry_key=${project.key}` }
let next = 0
const startSend = performance.now()
await Promise.all(Array.from({ length: 32 }, async () => {
  while (next < bodies.length) {
    const response = await fetch(`${server.url}/api/${project.id}/envelope/`, { method: 'POST', headers, body: bodies[next++] })
    await response.arrayBuffer()
    assert.equal(response.status, 200)
  }
}))
const stored = Math.round(bodies.length * 1000 / (performance.now() - startSend))
const { issues } = await (await server.api('/v1/issues')).json()
assert.deepEqual(issues.map((x) => x.place).sort(), stacks.map((frames) => {
  const frame = frames.at(-1)
  return `pay${(frame.colno - 1) / 18} in ${sources[frame.lineno - 1]}`
}).sort())
for (const issue of issues) assert.equal(issue.count, bodies.length / stacks.length)

// The dashboard resolves frames independently of the workers' remembered places.
const times = []
for (let i = 1; i <= 512; i++) {
  const startRead = performance.now()
  const { error, readable } = await (await server.api(`/v1/errors/${i}`)).json()
  times.push(performance.now() - startRead)
  const frames = readable.exception.values[0].stacktrace.frames
  const sent = stacks[(parseInt(error.event_id, 16) - 1) % stacks.length]
  assert.deepEqual(error.exception.values[0].stacktrace.frames, sent)
  assert.equal(frames.length, sent.length)
  for (const [j, frame] of frames.entries()) {
    const source = sent[j].lineno - 1
    const n = (sent[j].colno - 1) / 18
    assert.equal(frame.filename, sources[source])
    assert.equal(frame.function, `pay${n}`)
    assert.equal(frame.lineno, 3 * n + 2)
    assert.equal(frame.context_line, line(source, n))
  }
}
times.sort((a, b) => a - b)
assert.equal(await server.stop(), 0)
console.log(`${map.length} B map, upload to ready ${uploadMs} ms, stored ${stored}/s, read 8 mapped frames p50 ${times[255].toFixed(3)} ms p99 ${times[506].toFixed(3)} ms`)
