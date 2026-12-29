// node bench/upgrade.mjs ./previous ./current
// Open copies of the same database, continue the same errors, then compare after a crash.
import assert from 'node:assert/strict'
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gzipSync } from 'node:zlib'
import { addProject, newFolder, start } from '../apps/hematoma/tests/server.mjs'

const [previous, current] = process.argv.slice(2)
assert.ok(previous && current, 'Expected two binaries')
const folder = newFolder()
const seed = join(folder, 'seed.db')

function event(n, kind, release) {
  const id = 'adef'.repeat(6) + n.toString(16).padStart(8, '0')
  const frames = [{ filename: 'cart.js', function: 'pay', lineno: n + 1, in_app: true, context_line: 'return order.total' }]
  const cases = [
    { exception: { values: [{ type: 'TypeError', value: 'panier ô ' + n, stacktrace: { frames } }] } },
    { type: 'NoStock', message: 'missing part ' + n, stack: '  at check (/stock.js:14:7)' },
    { logentry: { message: 'missing %s', formatted: 'missing ' + n }, logger: 'service' },
    { type: 'MissingTax', group: 'tax', message: 'untaxed ' + n },
  ]
  const body = JSON.stringify({
    event_id: id, release, environment: n % 2 ? 'live' : 'preview',
    user: { id: n % 7, email: 'sample' + (n % 3) + '@example.com' }, ...cases[kind],
    extra: { password: 'fake-password', cart_code: 'custom-private', ok: '☀'.repeat(n === 79 ? 7000 : 1) },
  })
  // Keep these bytes. Re-encoding the object would lose whitespace, escapes and repeated keys.
  const raw = body.slice(0, -1) + ', "u\\u0073er":"unused","rele\\u0061se":null,"mess\\u0061ge":"late","except\\u0069on":null}'
  return { id, raw: n % 6 ? raw : raw.replace('{', '{\n   ') }
}

async function post(server, path, body = {}) {
  const response = await server.api('/v1/' + path, { method: 'POST', body: JSON.stringify(body) })
  assert.ok(response.ok, await response.text())
}

async function send(server, project, events, gzip) {
  const body = '{}\n{"type":"transaction"}\n{}\n' + events.map(({ raw }) =>
    JSON.stringify({ type: 'event', length: Buffer.byteLength(raw) }) + '\n' + raw + '\n').join('')
  const headers = { 'x-sentry-auth': 'Sentry sentry_key=' + project.key }
  if (gzip) headers['content-encoding'] = 'gzip'
  const response = await fetch(server.url + '/api/' + project.id + '/envelope/', {
    method: 'POST', body: gzip ? gzipSync(body) : body, headers,
  })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).id, events[0].id)
}

function tables(file) {
  const db = new DatabaseSync(file, { readOnly: true })
  const rows = (query) => db.prepare(query).all()
  try {
    assert.equal(rows('PRAGMA integrity_check')[0].integrity_check, 'ok')
    // Ignore wall clock times and the B-tree layout.
    return {
      issues: rows('SELECT id, home, project, hex(fingerprint), title, message, place, level, count, skipped, resolved IS NULL, ignored IS NULL, came_back IS NULL FROM issues ORDER BY id'),
      errors: rows('SELECT id, hex(uuid), issue, slot FROM errors ORDER BY id'),
      people: rows('SELECT name, error FROM people ORDER BY name, error'),
      hours: rows('SELECT issue, sum(count) FROM hours GROUP BY issue ORDER BY issue'),
      labels: rows('SELECT id, project, kind, name, told FROM labels ORDER BY id'),
      seen: rows('SELECT issue, release, environment, count FROM seen ORDER BY issue, release, environment'),
      events: rows('SELECT id, issue, came_back FROM events ORDER BY id'),
      packs: rows('SELECT count(*) AS n FROM packs')[0].n,
    }
  } finally {
    db.close()
  }
}

async function read(server, expected) {
  const links = []
  for (const [index, raw] of expected.entries()) {
    const response = await server.api('/v1/errors/' + (index + 1))
    assert.equal(response.status, 200)
    const body = await response.text()
    const marker = ',"error":'
    const pos = body.indexOf(marker)
    assert.ok(pos > 0)
    assert.equal(body.slice(pos + marker.length, -1), raw, 'bytes of error ' + (index + 1))
    const { id, project, issue, older, newer } = JSON.parse(body).info
    links.push({ id, project, issue, older, newer })
  }
  return links
}

const original = await start(previous, seed)
const shop = await addProject(original, 'cart')
const other = await addProject(original, 'other')
await post(original, 'projects/1/hide', { usual: true, names: ['cart_code'] })
const first = Array.from({ length: 39 }, (_, n) => event(n, n < 4 ? n : 0, 'cart@1.2.0'))
for (let i = 0; i < first.length; i += 8) await send(original, shop, first.slice(i, i + 8), i % 16 === 0)
await send(original, other, [first[0]])
await post(original, 'projects/1/releases', { version: 'cart@2.0.0', environment: 'live' })
await post(original, 'issues/1/resolve')
await post(original, 'issues/2/ignore', { count: 3 })
await post(original, 'merge', { issues: [3, 4] })
assert.equal(await original.stop(), 0)

const initial = tables(seed)
assert.ok(initial.packs > 0)
const hidden = ({ raw }) => raw.replace('fake-password', '[hidden]').replace('custom-private', '[hidden]')
const old = [...first.map(hidden), first[0].raw.replace('fake-password', '[hidden]')]
const more = Array.from({ length: 88 }, (_, i) => event(i + 39, i % 8 < 5 ? 0 : i % 8 - 4, i < 8 ? 'cart@1.2.0' : 'cart@2.0.0'))
const all = [...old, ...more.map(hidden)]

async function check(binary, file) {
  const data = join(folder, file)
  copyFileSync(seed, data)
  let server = await start(binary, data)
  const opened = await read(server, old)
  assert.equal(await server.stop(), 0)
  assert.deepEqual(tables(data), initial)

  server = await start(binary, data)
  for (let i = 0; i < more.length; i += 8) {
    const batch = more.slice(i, i + 8)
    await send(server, shop, [...batch, first[0], batch[0]], i % 16 === 0)
  }
  await server.stop('SIGKILL')
  assert.equal(server.child.signalCode, 'SIGKILL')
  server = await start(binary, data)
  const recovered = await read(server, all)
  assert.equal(await server.stop(), 0)
  const final = tables(data)
  assert.equal(final.errors.length, all.length)
  assert.ok(final.packs > initial.packs)
  return { opened, recovered, final }
}

const reference = await check(previous, 'old.db')
assert.deepEqual(await check(current, 'new.db'), reference)
console.log('Opening the file preserved all %d errors. All %d matched after restart.', old.length, all.length)
