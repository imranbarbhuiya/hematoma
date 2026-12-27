// node http.mjs BINARY. Tests the server over HTTP.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { join, resolve } from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'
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
  const page = await fetch(server.url)
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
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
  assert.equal((await server.api(`/v1/issues/${id}/resolve`, { method: 'POST' })).status, 204)
  assert.equal((await issues(server)).length, 0)
  assert.equal((await issues(server, 'resolved=true')).length, 1)
  await send(server, project, envelope(event()))
  assert.ok((await issues(server))[0].came_back > 0)
  assert.equal((await server.api('/v1/issues/999/resolve', { method: 'POST' })).status, 404)
  await server.stop()
})

test('an error that was answered survives kill -9', async () => {
  const data = join(newFolder(), 'a.db')
  const answered = []
  let project
  for (let round = 0; round < 4; round++) {
    const server = await start(binary, data)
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
  const server = await start(binary, data)
  assert.ok(answered.length > 200, `only ${answered.length} were answered`)
  for (let i = 0; i < answered.length; i += 20) {
    await Promise.all(answered.slice(i, i + 20).map(async (error) => {
      const { errors } = await (await server.api(`/v1/search?for=${error.event_id}`)).json()
      assert.equal(errors.length, 1)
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
  const statuses = await Promise.all(Array.from({ length: 300 }, () => send(server, project, ...gzip(envelope(event({ note: 'x'.repeat(1_000_000) })))).then((response) => response.status)))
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
