// node http.mjs BINARY. Tests the server over HTTP.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { join, resolve } from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'
import { bundle, upload, vlq, zip } from './bundle.mjs'
import { addProject, newFolder, PASSWORD, start } from './server.mjs'

const binary = resolve(process.argv[2])
const hex = (bytes) => randomBytes(bytes).toString('hex')
const event = (more = {}) => ({
  event_id: hex(16),
  exception: { values: [{ type: 'TypeError', value: 'x is null', stacktrace: { frames: [{ function: 'pay', filename: '/app/pay.js', in_app: true }] } }] },
  ...more,
})
const envelope = (...events) => `{}\n${events.map((e) => `{"type":"event"}\n${JSON.stringify(e)}\n`).join('')}`
const send = (server, project, body, headers = {}) =>
  fetch(`${server.url}/api/${project.id}/envelope/`, { method: 'POST', body, headers: { 'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${project.key}`, ...headers } })
const issues = async (server, query = '') => (await (await server.api(`/v1/issues?${query}`)).json()).issues

test('takes errors, groups them, and gives them back as they were sent', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const first = event({ user: { email: 'kim@example.com' }, odd: 'é\u2028 "' })
  const response = await send(server, project, envelope(first))
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { id: first.event_id })
  assert.equal(response.headers.get('access-control-allow-origin'), '*')
  for (let i = 0; i < 40; i++) assert.equal((await send(server, project, envelope(event()))).status, 200)
  const [issue, ...others] = await issues(server)
  assert.equal(others.length, 0)
  assert.equal(issue.title, 'TypeError')
  assert.equal(issue.count, 41)
  const { errors } = await (await server.api('/v1/search?for=kim@example.com')).json()
  assert.equal(errors.length, 1)
  const { error, info } = await (await server.api(`/v1/errors/${errors[0].id}`)).json()
  assert.deepEqual(error, first)
  assert.equal(info.older, null)
  assert.equal(await server.stop(), 0)
})

test('every way to send an error', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const encoders = { gzip: zlib.gzipSync, br: zlib.brotliCompressSync, deflate: zlib.deflateSync, zstd: zlib.zstdCompressSync }
  for (const [name, encode] of Object.entries(encoders)) {
    assert.equal((await send(server, project, encode(envelope(event())), { 'content-encoding': name })).status, 200, name)
  }
  assert.equal((await fetch(`${server.url}/api/${project.id}/store/?sentry_key=${project.key}`, { method: 'POST', body: JSON.stringify(event()) })).status, 200)
  const report = await fetch(`${server.url}/v1/errors`, { method: 'POST', body: '{"type":"Oops",\n "message":"plain"}', headers: { authorization: `Bearer ${project.key}` } })
  assert.equal(report.status, 200)
  assert.match((await report.json()).id, /^[0-9a-f]{32}$/)
  assert.equal((await send(server, project, '{}\n{"type":"session"}\n{}\n')).status, 200)
  assert.deepEqual((await issues(server)).map((i) => [i.title, i.count]).sort(), [['Oops', 1], ['TypeError', 5]])
  const preflight = await fetch(`${server.url}/api/${project.id}/envelope/`, { method: 'OPTIONS' })
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers.get('access-control-allow-headers'), /x-sentry-auth/)
  await server.stop()
})

test('refuses what is wrong, and goes on', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const other = await addProject(server, 'other')
  assert.equal((await send(server, { ...project, key: hex(16) }, envelope(event()))).status, 401)
  assert.equal((await send(server, { ...project, id: other.id }, envelope(event()))).status, 401)
  assert.equal((await send(server, project, '{}\n{"type":"event"}\nnot json')).status, 400)
  assert.equal((await send(server, project, '{}\n{"type":"event","length":999}\n{}')).status, 400)
  assert.equal((await send(server, project, 'junk', { 'content-encoding': 'gzip' })).status, 400)
  assert.equal((await send(server, project, 'junk', { 'content-encoding': 'rot13' })).status, 415)
  const big = zlib.gzipSync(envelope(event({ extra: 'x'.repeat(1_100_000) })))
  assert.equal((await send(server, project, big, { 'content-encoding': 'gzip' })).status, 413)
  const bomb = zlib.gzipSync(Buffer.alloc(20_000_000))
  assert.equal((await send(server, project, bomb, { 'content-encoding': 'gzip' })).status, 413)
  const deep = `{}\n{"type":"event"}\n${'['.repeat(100_000)}`
  assert.equal((await send(server, project, deep)).status, 400)
  const same = event()
  for (let i = 0; i < 3; i++) assert.equal((await send(server, project, envelope(same))).status, 200)
  assert.deepEqual((await issues(server)).map((i) => i.count), [1])
  for (const path of ['/v1/issues/999', '/v1/issues/x', '/v1/errors/999', '/v1/errors/-1']) assert.equal((await server.api(path)).status, 404, path)
  await server.stop()
})

test('the dashboard needs the password', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  for (const path of ['/v1/issues', '/v1/projects', '/v1/errors/1', '/v1/search?for=x']) assert.equal((await fetch(server.url + path)).status, 401, path)
  assert.equal((await fetch(`${server.url}/v1/projects`, { method: 'POST', body: '{"name":"x"}' })).status, 401)
  const login = (password, headers) => fetch(`${server.url}/v1/login`, { method: 'POST', body: JSON.stringify({ password }), headers })
  assert.equal((await login('wrong')).status, 401)
  assert.equal((await login(PASSWORD, { origin: 'https://evil.example' })).status, 403)
  const cookie = (await login(PASSWORD)).headers.get('set-cookie')
  assert.match(cookie, /HttpOnly; SameSite=Strict/)
  const session = cookie.split(';')[0]
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { cookie: session } })).status, 200)
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { cookie: session, origin: 'https://evil.example' } })).status, 401)
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { cookie: `${session}0` } })).status, 401)
  const own = server.url.replace('http:', 'https:')
  assert.match((await fetch(`${server.url}/v1/login`, { method: 'POST', body: JSON.stringify({ password: PASSWORD }), headers: { origin: own } })).headers.get('set-cookie'), /; Secure/)
  for (const [origin, status] of [['https://evil.example', 403], [server.url, 204]]) {
    const out = await fetch(`${server.url}/v1/logout`, { method: 'POST', headers: { origin } })
    assert.equal(out.status, status)
    assert.equal(out.headers.has('set-cookie'), status === 204)
    assert.equal(out.headers.get('cache-control'), 'no-store')
  }
  for (const [path, file] of [['/', 'index.html'], ['/app.js', 'app.js'], ['/app.css', 'app.css']]) {
    const page = await fetch(server.url + path)
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
    assert.deepEqual(Buffer.from(await page.arrayBuffer()), readFileSync(new URL('../web/' + file, import.meta.url)), path)
  }
  await server.stop()
})

test('without a password only this computer gets in', async () => {
  const data = join(newFolder(), 'a.db')
  await assert.rejects(start(binary, data, { password: '', args: ['--address', '0.0.0.0'] }), /Set HEMATOMA_PASSWORD/)
  await assert.rejects(start(binary, data, { password: 'short' }), /at least 12/)
  const server = await start(binary, data, { password: '' })
  assert.equal((await fetch(`${server.url}/v1/issues`)).status, 200)
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { 'x-forwarded-for': '203.0.113.9' } })).status, 401)
  // A site that points its own name at this computer. fetch can't set the Host header.
  const answer = await new Promise((done) => {
    const socket = connect(new URL(server.url).port, '127.0.0.1', () => socket.write('GET /v1/issues HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n'))
    let text = ''
    socket.on('data', (data) => (text += data)).on('close', () => done(text))
  })
  assert.match(answer, /^HTTP\/1.1 401/)
  await assert.rejects(start(binary, data, { password: '' }), /Another Hematoma/)
  assert.equal(statSync(data).mode & 0o077, 0)
  await server.stop()
})

test('resolve, and it came back', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  await send(server, project, envelope(event()))
  const [{ id }] = await issues(server)
  assert.deepEqual(await (await server.api(`/v1/issues/${id}/resolve`, { method: 'POST' })).json(), { note: 'It opens again with the next error' })
  assert.equal((await issues(server)).length, 0)
  assert.equal((await issues(server, 'resolved=true')).length, 1)
  await send(server, project, envelope(event()))
  assert.ok((await issues(server))[0].came_back > 0)
  assert.equal((await server.api('/v1/issues/999/resolve', { method: 'POST' })).status, 404)
  await server.stop()
})

test('a fix knows its release, and old servers do not open the issue again', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const post = (path, body = {}) => server.api(path, { method: 'POST', body: JSON.stringify(body) })
  const fail = (release, environment = 'live', type = 'Oops') => send(server, project, envelope({ ...event(), exception: { values: [{ type, value: 'x' }] }, release, environment }))
  await fail('shop@1.4.1')
  assert.equal((await post('/v1/projects/1/releases', { version: 'shop@1.4.2', environment: 'live' })).status, 204)
  assert.equal((await post('/v1/projects/9/releases', { version: 'shop@1.4.2' })).status, 404)
  assert.match((await (await post('/v1/issues/1/resolve')).json()).note, /from shop@1\.4\.2 or a newer/)
  await fail('shop@1.4.1')
  assert.equal((await issues(server)).length, 0)
  await fail('shop@1.4.2', 'test')
  assert.ok((await issues(server))[0].came_back > 0)
  const seen = await (await server.api('/v1/issues/1')).json()
  assert.deepEqual([seen.releases.map((r) => [r.name, r.count]), seen.environments.map((e) => [e.name, e.count])], [[['shop@1.4.2', 1], ['shop@1.4.1', 2]], [['live', 2], ['test', 1]]])
  await fail('shop@1.4.2', 'test', 'Other')
  assert.deepEqual((await issues(server, 'environment=live')).map((i) => i.title), ['Oops'])
  assert.equal((await issues(server, 'environment=test&release=shop@1.4.2')).length, 2)
  assert.equal((await issues(server, 'environment=nowhere')).length, 0)
  const labels = await (await server.api('/v1/labels?project=shop')).json()
  assert.deepEqual([labels.releases.map((r) => r.name), labels.environments.map((e) => e.name).sort()], [['shop@1.4.2', 'shop@1.4.1'], ['live', 'test']])
  // The next release is not there yet.
  assert.match((await (await post('/v1/issues/1/resolve', { in: 'next' })).json()).note, /after shop@1\.4\.2/)
  await fail('shop@1.4.2')
  assert.equal((await issues(server)).length, 1)
  await fail('shop@1.4.3')
  assert.equal((await issues(server)).length, 2)
  await server.stop()
})

test('issues are ignored for a while, merged and split', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const post = async (path, body = {}) => { const answer = await server.api(path, { method: 'POST', body: JSON.stringify(body) }); return [answer.status, await answer.json().catch(() => null)] }
  const fail = (type) => send(server, project, envelope({ ...event(), exception: { values: [{ type, value: 'x' }] } }))
  for (const type of ['A', 'B', 'C']) await fail(type)
  assert.equal((await post('/v1/issues/1/ignore', { count: 2 }))[0], 204)
  await fail('A')
  assert.deepEqual([(await issues(server)).length, (await issues(server, 'state=ignored')).length], [2, 1])
  await fail('A')
  assert.equal((await issues(server)).length, 3)
  for (const body of [{ minutes: -1 }, { minutes: 5, count: 5 }, { minutes: 999_999_999 }]) assert.equal((await post('/v1/issues/1/ignore', body))[0], 400)
  assert.equal((await server.api('/v1/issues?state=odd')).status, 400)

  assert.deepEqual(await post('/v1/merge', { issues: [3, 2] }), [200, { id: 2 }])
  for (const issues of [[], [1], [1, 99], Array(101).fill(1)]) assert.ok((await post('/v1/merge', { issues }))[0] >= 400)
  await fail('C')
  const merged = await (await server.api('/v1/issues/3')).json()
  assert.deepEqual([merged.issue.id, merged.issue.count, merged.issue.merged, merged.parts.map((p) => p.id)], [2, 3, 1, [3]])
  assert.equal((await post('/v1/issues/3/split'))[0], 204)
  assert.equal((await post('/v1/issues/3/split'))[0], 404)
  assert.equal((await (await server.api('/v1/issues/3')).json()).issue.count, 2)
  await server.stop()
})

test('secrets are hidden before anything is stored', async () => {
  const data = join(newFolder(), 'a.db')
  const server = await start(binary, data)
  const project = await addProject(server, 'shop')
  const hide = (body) => server.api('/v1/projects/1/hide', { method: 'POST', body: JSON.stringify(body) })
  assert.equal((await hide({ names: ['iban'], usual: true })).status, 204)
  assert.equal((await hide({ names: [''] })).status, 400)
  const [seen] = await (await server.api('/v1/projects')).json()
  assert.deepEqual([seen.hide, seen.hide_usual], [['iban'], true])
  await send(server, project, envelope({ ...event(), extra: { password: 'hunter2-hunter2', iban: 'NL00BANK0123456789', cart: 'three-apples' } }))
  const { error } = await (await server.api('/v1/errors/1')).json()
  assert.deepEqual(error.extra, { password: '[hidden]', iban: '[hidden]', cart: 'three-apples' })
  assert.equal((await hide({ names: [], usual: false })).status, 204)
  await send(server, project, envelope({ ...event(), extra: { password: 'hunter2-hunter2' } }))
  assert.equal((await (await server.api('/v1/errors/2')).json()).error.extra.password, 'hunter2-hunter2')
  await server.stop()
})

test('every worker uses the latest hiding rules and forgets a deleted project', async () => {
  const server = await start(binary, join(newFolder(), 'settings.db'))
  const project = await addProject(server, 'shop')
  const post = () => send(server, project, envelope(event({ extra: { colour: 'red' } })))
  const burst = () => Promise.all(Array.from({ length: 16 }, post))
  for (const response of await burst()) assert.equal(response.status, 200)
  assert.equal((await server.api('/v1/projects/1/hide', { method: 'POST', body: JSON.stringify({ names: ['colour'] }) })).status, 204)
  for (const response of await burst()) assert.equal(response.status, 200)
  for (let id = 1; id <= 32; id++) {
    const { error } = await (await server.api(`/v1/errors/${id}`)).json()
    assert.equal(error.extra.colour, id <= 16 ? 'red' : '[hidden]')
  }
  await gone(server, '/v1/projects/1')
  for (const response of await burst()) assert.equal(response.status, 401)
  await server.stop()
})

test('concurrent envelopes keep their answers and order across a crash and restart', async () => {
  const data = join(newFolder(), 'ordered.db')
  // To exercise an upgrade, write the first, incomplete pack with an older release.
  let server = await start(process.env.HEMATOMA_PREVIOUS || binary, data)
  const project = await addProject(server, 'shop')
  const original = event({ note: 'first' })
  assert.equal((await send(server, project, envelope(original))).status, 200)
  assert.equal(await server.stop(), 0)

  server = await start(binary, data)
  const batches = Array.from({ length: 24 }, (_, sender) =>
    Array.from({ length: 4 }, (_, n) => event({ sender, n, note: 'é'.repeat(n + 1) })))
  await Promise.all(batches.map(async ([a, b, c, d]) => {
    const response = await send(server, project, envelope(a, b, a, original, c, d))
    assert.equal(response.status, 200)
    assert.equal((await response.json()).id, a.event_id)
  }))
  await server.stop('SIGKILL')

  server = await start(binary, data)
  const [issue] = await issues(server)
  assert.equal(issue.count, 1 + batches.length * 4)
  const remaining = new Map(batches.map((items) => [items[0].event_id, items]))
  let batch
  for (let id = 1; id <= issue.count; id++) {
    const { info, error } = await (await server.api(`/v1/errors/${id}`)).json()
    assert.equal(info.older, id === 1 ? null : id - 1)
    assert.equal(info.newer, id === issue.count ? null : id + 1)
    if (id === 1) {
      assert.deepEqual(error, original)
      continue
    }
    const slot = (id - 2) % 4
    if (slot === 0) {
      batch = remaining.get(error.event_id)
      assert.ok(remaining.delete(error.event_id))
    }
    assert.deepEqual(error, batch[slot])
  }
  assert.equal(remaining.size, 0)
  assert.equal(await server.stop(), 0)
})

test('an error that was answered survives kill -9', async () => {
  const data = join(newFolder(), 'a.db')
  const answered = []
  let project
  // A fast computer sends more than the limit of an hour.
  const args = ['--limit', '0']
  for (let round = 0; round < 4; round++) {
    const server = await start(binary, data, { args })
    project ??= await addProject(server, 'shop')
    let running = true
    const senders = Array.from({ length: 16 }, async () => {
      while (running) {
        const error = event({ note: hex(200) })
        const response = await send(server, project, envelope(error)).catch(() => null)
        if (response?.ok) answered.push(error)
      }
    })
    await new Promise((done) => setTimeout(done, 700 + Math.random() * 300))
    await server.stop('SIGKILL')
    running = false
    await Promise.all(senders)
  }
  const server = await start(binary, data, { args })
  assert.ok(answered.length > 200, `only ${answered.length} were answered`)
  for (let i = 0; i < answered.length; i += 20) {
    await Promise.all(answered.slice(i, i + 20).map(async (error) => {
      const { errors } = await (await server.api(`/v1/search?for=${error.event_id}`)).json()
      assert.equal(errors.length, 1, `${error.event_id}, one of ${answered.length} that were answered, was found ${errors.length} times`)
      assert.deepEqual((await (await server.api(`/v1/errors/${errors[0].id}`)).json()).error, error)
    }))
  }
  const [issue] = await issues(server)
  assert.ok(issue.count >= answered.length)
  console.log(`${answered.length} answered errors over 4 kills, all found, ${issue.count} stored`)
  assert.equal(await server.stop(), 0)
})

const gone = async (server, path) => assert.equal((await server.api(path, { method: 'DELETE' })).status, 204, path)
const pause = (ms) => new Promise((done) => setTimeout(done, ms))
async function until(what, check) {
  for (const end = Date.now() + 10_000; Date.now() < end; await pause(20)) if (await check()) return
  assert.fail(`${what} did not happen`)
}

/** Takes the messages of alerts, and answers each with the status it is told to. */
async function receiver() {
  const got = []
  const state = { status: 200 }
  const http = createServer(async (request, response) => {
    got.push(JSON.parse(Buffer.concat(await request.toArray())))
    response.writeHead(state.status).end()
  }).listen(0, '127.0.0.1')
  await new Promise((done) => http.once('listening', done))
  return { got, state, url: `http://127.0.0.1:${http.address().port}/hooks/a-long-and-secret-address`, close: () => http.close() }
}

test('a deleted issue and project are gone, from the file too', async () => {
  const data = join(newFolder(), 'a.db')
  let server = await start(binary, data)
  const project = await addProject(server, 'shop')
  const other = await addProject(server, 'other')
  for (let i = 0; i < 1100; i += 50) await Promise.all(Array.from({ length: 50 }, () => send(server, project, envelope(event({ user: { email: 'kim@example.com' }, note: hex(300) })))))
  await send(server, other, envelope(event({ user: { email: 'lee@example.com' } })))
  const { id } = (await issues(server, `project=${project.id}`))[0]
  await gone(server, `/v1/issues/${id}`)
  assert.equal((await server.api(`/v1/issues/${id}`)).status, 404)
  assert.equal((await server.api(`/v1/issues/${id}`, { method: 'DELETE' })).status, 404)
  assert.deepEqual((await (await server.api('/v1/search?for=kim@example.com')).json()).errors, [])
  assert.equal((await fetch(`${server.url}/v1/issues/${id}`, { method: 'DELETE' })).status, 401)
  await gone(server, `/v1/projects/${other.id}`)
  assert.equal((await send(server, other, envelope(event()))).status, 401)
  assert.deepEqual(await issues(server), [])
  // It is still alive, and what it was deleting goes on after a restart.
  assert.equal(await server.stop(), 0)
  server = await start(binary, data)
  await pause(500)
  assert.equal(await server.stop(), 0)
  const before = statSync(data).size
  assert.equal(spawnSync(binary, ['--data', data, '--compact']).status, 0)
  assert.ok(statSync(data).size < before / 3, `${before} became ${statSync(data).size}`)
  assert.ok(!readFileSync(data).includes('example.com'))
  server = await start(binary, data)
  assert.equal((await send(server, project, envelope(event()))).status, 200)
  await server.stop()
})

test('an alert arrives, waits for a receiver that is down, and survives a restart', async () => {
  const data = join(newFolder(), 'a.db')
  let server = await start(binary, data)
  const project = await addProject(server, 'shop')
  const chat = await receiver()
  const add = (url, more = {}) => server.api('/v1/alerts', { method: 'POST', body: JSON.stringify({ url, ...more }), headers: { origin: server.url } })
  assert.equal((await add('http://169.254.169.254/latest')).status, 400)
  assert.equal((await add(chat.url, { project: 99 })).status, 404)
  assert.equal((await add(chat.url, { project: project.id })).status, 204)
  await until('The test', () => chat.got.length === 1)
  assert.equal(chat.got[0].trial, true)
  const alerts = async () => (await server.api('/v1/alerts')).json()
  await until('The note that it arrived', async () => (await alerts())[0].sent > 0)
  assert.ok(!JSON.stringify(await alerts()).includes('secret'))
  // Within the gap after the first message, so both go into one.
  await send(server, project, envelope(event()))
  await send(server, project, envelope({ ...event(), exception: { values: [{ type: 'RangeError', value: '<!channel>' }] } }))
  await pause(300)
  assert.equal(chat.got.length, 1)
  await server.stop()
  chat.state.status = 500
  server = await start(binary, data)
  // Asking for a test takes along what waits.
  await server.api('/v1/alerts/1/test', { method: 'POST' })
  await until('The failure', async () => (await alerts())[0].error === 'it answered 500')
  assert.ok(!server.log().includes('secret'))
  chat.state.status = 204
  await server.api('/v1/alerts/1/test', { method: 'POST' })
  await until('The message', async () => !(await alerts())[0].waiting)
  const last = chat.got.at(-1)
  assert.equal(last.total, 2)
  assert.deepEqual(last.issues.map((issue) => [issue.kind, issue.title]), [['new', 'RangeError'], ['new', 'TypeError']])
  assert.match(last.issues[0].link, /^http:\/\/127\.0\.0\.1:\d+\/#\/issues\/2$/)
  await gone(server, '/v1/alerts/1')
  assert.deepEqual(await alerts(), [])
  chat.close()
  assert.equal(await server.stop(), 0)
})

test('a receiver that never answers holds up neither errors nor stopping', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  let asked = false
  const silent = createServer(() => (asked = true)).listen(0, '127.0.0.1')
  await new Promise((done) => silent.once('listening', done))
  await server.api('/v1/alerts', { method: 'POST', body: JSON.stringify({ url: `http://127.0.0.1:${silent.address().port}/` }) })
  await until('The request', () => asked)
  const from = Date.now()
  for (let i = 0; i < 20; i++) assert.equal((await send(server, project, envelope(event()))).status, 200)
  assert.equal(await server.stop(), 0)
  assert.ok(Date.now() - from < 3_000, `took ${Date.now() - from} ms`)
  silent.closeAllConnections()
  silent.close()
})

test('guessing the password is stopped, for one address and then for all', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const login = (password, from) => fetch(`${server.url}/v1/login`, { method: 'POST', body: JSON.stringify({ password }), headers: { 'x-forwarded-for': from } }).then((response) => response.status)
  const session = (await fetch(`${server.url}/v1/login`, { method: 'POST', body: JSON.stringify({ password: PASSWORD }) })).headers.get('set-cookie').split(';')[0]
  for (let i = 0; i < 9; i++) assert.equal(await login(`wrong ${i}`, `made up, 9.9.9.9`), 401)
  // A token counts too.
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { authorization: 'Bearer wrong', 'x-forwarded-for': '9.9.9.9' } })).status, 401)
  assert.equal(await login(PASSWORD, '9.9.9.9'), 429)
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { authorization: `Bearer ${PASSWORD}`, 'x-forwarded-for': '9.9.9.9' } })).status, 429)
  assert.equal(await login(PASSWORD, '8.8.8.8'), 204)
  const statuses = await Promise.all(Array.from({ length: 60 }, (_, i) => login('wrong', `7.7.7.${i}`)))
  assert.equal(statuses.filter((status) => status === 401).length, 20)
  assert.equal(await login(PASSWORD, '8.8.8.8'), 429)
  // Who is in stays in.
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { cookie: session } })).status, 200)
  await server.stop()
})

test('options', () => {
  const run = (...args) => { const { status, stdout, stderr } = spawnSync(binary, args); return [status, `${stdout}${stderr}`] }
  assert.match(run('--version')[1], /^hematoma \d+\.\d+\.\d+\n$/)
  assert.match(run('--help')[1], /--keep DAYS/)
  for (const args of [['--keep', '0'], ['--keep', 'x'], ['--keep'], ['--port', '99999'], ['--what']]) assert.equal(run(...args)[0], 1, args.join(' '))
  assert.match(run('--compact', '--data', join(newFolder(), 'none.db'))[1], /There is no file/)
})

test('a copy that SQLite makes of a busy server has every error that was answered', async () => {
  const folder = newFolder()
  const [data, copy] = [join(folder, 'a.db'), join(folder, 'copy.db')]
  const server = await start(binary, data, { args: ['--limit', '0'] })
  const project = await addProject(server, 'shop')
  let answered = 0
  let busy = true
  const senders = Array.from({ length: 8 }, async () => {
    while (busy) {
      assert.equal((await send(server, project, envelope(event()))).status, 200)
      answered++
    }
  })
  await pause(500)
  const before = answered
  // As the README says, but with the SQLite of Node, which every machine that runs this has.
  const code = `new (require('node:sqlite').DatabaseSync)(process.argv[1]).exec("VACUUM INTO '" + process.argv[2] + "'")`
  assert.equal(await new Promise((done) => spawn(process.execPath, ['-e', code, data, copy], { stdio: 'inherit' }).on('exit', done)), 0)
  busy = false
  await Promise.all(senders)
  assert.equal(await server.stop(), 0)
  const restored = await start(binary, copy)
  const [{ count }] = await issues(restored, `project=${project.id}`)
  assert.ok(count >= before && count <= answered, `${before} <= ${count} <= ${answered}`)
  assert.equal((await send(restored, project, envelope(event()))).status, 200)
  await restored.stop()
})

test('small requests stay small in memory and on disk', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const memory = () => Number(spawnSync('ps', ['-o', 'rss=', '-p', server.child.pid]).stdout) / 1024
  const gzip = (text) => [zlib.gzipSync(text), { 'content-encoding': 'gzip' }]
  let most = 0
  const watch = setInterval(() => (most = Math.max(most, memory())), 50)
  // Each of the 40,000 used to copy the stack.
  const copies = event({ fingerprint: Array(40_000).fill('{{default}}') })
  copies.exception.values[0].stacktrace.frames[0].context_line = 'x'.repeat(400_000)
  assert.equal((await send(server, project, envelope(copies))).status, 200)
  assert.equal((await send(server, project, ...gzip(`{}\n${'{"type":"event"}\n{}\n'.repeat(400_000)}`))).status, 400)
  // A megabyte each, from about one kilobyte.
  // On a busy Mac the system turns some of so many connections away before the server sees them.
  const turnedAway = (error) => { if (error.cause?.code === 'ECONNRESET' && error.cause.syscall === 'connect') return { status: 503 }; throw error }
  const statuses = await Promise.all(Array.from({ length: 300 }, () => send(server, project, ...gzip(envelope(event({ note: 'x'.repeat(1_000_000) })))).catch(turnedAway).then((response) => response.status)))
  clearInterval(watch)
  assert.ok(statuses.every((status) => status === 200 || status === 503), [...new Set(statuses)].join())
  assert.ok(most < 400, `used ${most} MB`)
  console.log(`at most ${Math.round(most)} MB of memory, ${statuses.filter((status) => status === 503).length} of 300 were sent away`)
  assert.equal((await send(server, project, envelope(event()))).status, 200)
  await server.stop()
})

test('a session needs more than the password', async () => {
  const data = join(newFolder(), 'a.db')
  let server = await start(binary, data)
  const session = (await fetch(`${server.url}/v1/login`, { method: 'POST', body: JSON.stringify({ password: PASSWORD }) })).headers.get('set-cookie').split(';')[0]
  const get = (cookie) => fetch(`${server.url}/v1/issues`, { headers: { cookie } }).then((response) => response.status)
  await server.stop()
  server = await start(binary, data)
  assert.equal(await get(session), 200)
  await server.stop()
  // The same password with another database.
  server = await start(binary, join(newFolder(), 'b.db'))
  assert.equal(await get(session), 401)
  await server.stop()
})

const uploadKey = async (server, project) => (await (await server.api(`/v1/projects/${project.id}/upload-key`, { method: 'POST' })).json()).key
const uploads = async (server, project) => (await server.api(`/v1/projects/${project.id}/uploads`)).json()
const ID = '45c91285-4c87-504c-89ac-006bff858d1a'
/** The first character of the minified file is the `throw` of `pay`. */
const payMap = { version: 3, sources: ['../src/pay.ts'], sourcesContent: ['export const pay = (cart: Cart) => {\n  throw new Error()\n}\n'], mappings: vlq(0, 0, 1, 2) }
const minified = (debugId = ID, name = 't') => ({
  event_id: hex(16),
  exception: { values: [{ type: 'Error', value: 'no', stacktrace: { frames: [{ filename: 'https://shop.test/a.js', function: name, lineno: 1, colno: 1, in_app: true }] } }] },
  debug_meta: { images: [{ type: 'sourcemap', code_file: 'https://shop.test/a.js', debug_id: debugId }] },
})

test('an uploaded source map makes errors readable, and leaves them as they were sent', async () => {
  const data = join(newFolder(), 'a.db')
  let server = await start(binary, data)
  const project = await addProject(server, 'shop')
  const other = await addProject(server, 'blog')
  const key = await uploadKey(server, project)
  assert.deepEqual(await upload(server, key, bundle([{ debugId: ID, map: payMap }])), { state: 'ok', missingChunks: [], detail: null })
  assert.deepEqual((await uploads(server, project)).map(({ state, maps, note }) => ({ state, maps, note })), [{ state: 'done', maps: 1, note: '' }])
  const sent = minified()
  await send(server, project, envelope(sent))
  await send(server, other, envelope(minified()))
  const [theirs, ours] = await issues(server)
  assert.equal(ours.place, 'pay in src/pay.ts')
  assert.equal(theirs.place, 't in https://shop.test/a.js')
  // The next build has other names and another map.
  const next = hex(16)
  await upload(server, key, bundle([{ debugId: next, map: { ...payMap, version: 4 } }]))
  await send(server, project, envelope(minified(next, 'q')))
  assert.equal((await issues(server, `project=${project.id}`)).length, 1)
  assert.equal(await server.stop(), 0)
  server = await start(binary, data)
  const { error, readable } = await (await server.api('/v1/errors/1')).json()
  assert.deepEqual(error, sent)
  const [frame] = readable.exception.values[0].stacktrace.frames
  assert.deepEqual(frame, { filename: 'src/pay.ts', lineno: 2, colno: 3, in_app: true, pre_context: ['export const pay = (cart: Cart) => {'], context_line: '  throw new Error()', post_context: ['}', ''], function: 'pay' })
  assert.equal((await (await server.api('/v1/errors/2')).json()).readable, undefined)
  await server.stop()
})

test('a big upload comes in pieces, and what is wrong with it is said', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const key = await uploadKey(server, project)
  // Text that hardly gets smaller, so that the zip file needs several pieces.
  const big = { ...payMap, sources: ['big.ts'], sourcesContent: [randomBytes(2_500_000).toString('base64')] }
  const maps = [{ debugId: hex(16), map: big }, { debugId: ID, map: payMap }, { debugId: hex(16), map: '{"mappings":"?"}' }, { debugId: '', map: payMap }]
  assert.equal((await upload(server, key, bundle(maps))).state, 'ok')
  const [first] = await uploads(server, project)
  assert.equal(first.maps, 2)
  assert.equal(first.note, "1 could not be read. ~/2.js.map: Its mappings are cut off or damaged. 1 have no debug id, so they can't be used")
  await send(server, project, envelope(minified()))
  assert.equal((await issues(server))[0].place, 'pay in src/pay.ts')
  const refusals = [
    [bundle([{ debugId: '', map: payMap }]), /no debug id.*inject/],
    [bundle([]), /no source maps/],
    [bundle([{ debugId: ID, map: 'x' }]), /0\.js\.map: It has no mappings/],
    [zip([['a', 'b']]), /no file manifest\.json/],
    [randomBytes(3_000_000), /not a zip file/],
    [Buffer.from('x'), /not a zip file/],
    [bundle([{ debugId: ID, map: payMap }]).subarray(100), /./],
    [zip([['a.map', '{"mappings":1}'], ['manifest.json', JSON.stringify({ files: { 'a.map': { type: 'source_map', url: 'x'.repeat(1e6), headers: { 'debug-id': ID } } } })]]), /^x{1,1000}[^x]{0,3}: Its mappings are no text/],
  ]
  for (const [bytes, why] of refusals) {
    const answer = await upload(server, key, bytes)
    assert.equal(answer.state, 'error', String(why))
    assert.match(answer.detail, why)
  }
  // A file that is named twice is read once.
  const named = { type: 'source_map', url: '~/a.map', headers: { 'debug-id': ID } }
  const twice = `{"files":{"a.map":${JSON.stringify(named)},"a.map":${JSON.stringify(named)}}}`
  assert.equal((await upload(server, key, zip([['a.map', JSON.stringify(payMap)], ['manifest.json', twice]]))).state, 'ok')
  const [last] = await uploads(server, project)
  assert.equal(last.maps, 1)
  assert.match(last.note, /^1 could not be read/)
  // Who asks again after a failure can try again.
  assert.equal((await upload(server, key, refusals[0][0])).state, 'error')
  assert.equal((await upload(server, key, randomBytes(2_000_000), { skip: (chunk) => chunk.length < 1_048_576 })).state, 'not_found')
  assert.equal((await fetch(`${server.url}/health`)).status, 200)
  await server.stop()
})

test('crashes of native code become readable', async () => {
  const data = join(newFolder(), 'a.db')
  let server = await start(binary, data)
  const project = await addProject(server, 'shop')
  const key = await uploadKey(server, project)
  // The tests of the reader have a small program with its debug information.
  const inTests = readFileSync(join(import.meta.dirname, '../../../pkg/core/symbols_tests.blood'), 'utf8')
  const dSYM = zlib.gunzipSync(Buffer.from(inTests.match(/const APPLE: str = "([^"]+)"/)[1], 'base64'))
  const native = '0896c854-4adf-311a-8473-94802f31e798'
  assert.equal((await upload(server, key, dSYM, { debugFile: { name: 'Shop', debug_id: native } })).state, 'ok')
  const mapping = Buffer.from('com.shop.Cart -> a.b:\n    1:3:int total(int):20:22 -> a\n')
  assert.equal((await upload(server, key, mapping, { debugFile: { name: `/proguard/${ID}.txt` } })).state, 'ok')
  assert.deepEqual((await uploads(server, project)).map(({ state, maps, note }) => ({ state, maps, note })), [{ state: 'done', maps: 1, note: '' }, { state: 'done', maps: 1, note: '' }])
  assert.deepEqual(await upload(server, key, Buffer.from('no program'), { debugFile: { name: 'x', debug_id: native } }), { state: 'error', missingChunks: [], detail: (await uploads(server, project))[0].note })
  assert.match((await upload(server, key, dSYM, { debugFile: { name: 'x' } })).detail, /no debug id/)
  // Plugins send these too, and one that fails would stop the build.
  for (const more of [zip([['files/cart.cpp', 'int x;']]), Buffer.concat([Buffer.from('\x7fELF\x01\x01\x01', 'latin1'), Buffer.alloc(100)])]) {
    assert.equal((await upload(server, key, more, { debugFile: { name: 'more', debug_id: native } })).state, 'ok')
    assert.match((await uploads(server, project))[0].note, /^It was left out/)
  }
  const ios = {
    event_id: hex(16),
    platform: 'cocoa',
    exception: { values: [{ type: 'EXC_BAD_ACCESS', value: 'no', stacktrace: { frames: [{ instruction_addr: '0x104a0033c', package: '/app/Shop', in_app: true }, { instruction_addr: '0x104a00314', package: '/app/Shop', in_app: true }] } }] },
    debug_meta: { images: [{ type: 'macho', debug_id: native, image_addr: '0x104a00000', image_size: 16384, image_vmaddr: '0x0', code_file: '/app/Shop' }] },
  }
  const android = {
    event_id: hex(16),
    platform: 'java',
    exception: { values: [{ type: 'IllegalStateException', module: 'java.lang', value: 'no', stacktrace: { frames: [{ module: 'a.b', function: 'a', filename: 'SourceFile', lineno: 2, in_app: true }] } }] },
    debug_meta: { images: [{ type: 'proguard', uuid: ID }] },
  }
  await send(server, project, envelope(ios))
  await send(server, project, envelope(android))
  assert.deepEqual((await issues(server)).map((issue) => issue.place), ['total in Cart.java', 'shop::price in src/cart.cpp'])
  assert.equal(await server.stop(), 0)
  server = await start(binary, data)
  const { error, readable } = await (await server.api('/v1/errors/1')).json()
  assert.deepEqual(error, ios)
  assert.deepEqual(readable.exception.values[0].stacktrace.frames.map((frame) => `${frame.function} ${frame.filename}:${frame.lineno}`), ['start src/cart.cpp:16', 'shop::Cart::total src/cart.cpp:11', 'shop::price src/cart.cpp:7'])
  await server.stop()
})

test('only the upload key uploads, and it does nothing else', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const project = await addProject(server, 'shop')
  const options = (key, headers = {}) => fetch(`${server.url}/api/0/organizations/any/chunk-upload/`, { headers: { authorization: `Bearer ${key}`, ...headers } })
  assert.equal((await options('')).status, 401)
  assert.equal((await options(project.key)).status, 401)
  assert.equal((await options(PASSWORD)).status, 401)
  const key = await uploadKey(server, project)
  assert.match(key, /^[0-9a-f]{64}$/)
  const told = await options(key)
  assert.equal(told.status, 200)
  // Version 2 of `sentry-cli` uploads nothing without the first of these.
  assert.deepEqual((await told.json()).accept, ['release_files', 'artifact_bundles', 'artifact_bundles_v2', 'debug_files', 'proguard'])
  assert.equal((await fetch(`${server.url}/v1/issues`, { headers: { authorization: `Bearer ${key}` } })).status, 401)
  assert.equal((await fetch(`${server.url}/v1/projects/${project.id}/upload-key`, { method: 'POST' })).status, 401)
  assert.equal((await fetch(`${server.url}/v1/errors`, { method: 'POST', body: '{}', headers: { authorization: `Bearer ${key}` } })).status, 401)
  const address = async (headers) => new URL((await (await options(key, headers)).json()).url).protocol
  assert.equal(await address({}), 'http:')
  assert.equal(await address({ 'x-forwarded-for': '10.0.0.1' }), 'https:')
  assert.equal(await address({ 'x-forwarded-for': '10.0.0.1', 'x-forwarded-proto': 'http' }), 'http:')
  const second = await uploadKey(server, project)
  assert.equal((await options(key)).status, 401)
  assert.equal((await options(second)).status, 200)
  assert.equal((await server.api('/v1/projects/99/upload-key', { method: 'POST' })).status, 404)
  await server.stop()
})

test('an app that crashes in a loop is counted, not kept', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'), { args: ['--limit', '5'] })
  const project = await addProject(server, 'shop')
  for (let i = 0; i < 8; i++) assert.equal((await send(server, project, envelope(event()))).status, 200)
  const [issue] = await issues(server)
  assert.deepEqual([issue.count, issue.skipped], [8, 3])
  await server.stop()
})
