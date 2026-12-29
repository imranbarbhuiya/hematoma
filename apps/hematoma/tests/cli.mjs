// node cli.mjs BINARY. Tests the commands against a server made of paper, which can fail in every way.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createServer as createTlsServer } from 'node:https'
import { join, resolve } from 'node:path'
import nodeTest from 'node:test'
import { newFolder } from './server.mjs'

const binary = resolve(process.argv[2])
const PASSWORD = 'correct horse battery'
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const evil = 'a\u001b[31mb\u0007\u009b2J\u202ec'
let nextPort = 17950
const test = (name, body) => nodeTest(name, { timeout: 30_000 }, body)

/** Follows the contract. `trouble(request, response)` can answer first, and then returns true. */
async function mock({ password = PASSWORD, port = nextPort++ } = {}) {
  const state = {
    url: `http://127.0.0.1:${port}`,
    port,
    trouble: null,
    seen: [],
    events: [],
    tokens: new Set(['hma_good']),
    codes: new Set(['hmc_good']),
    projects: [{ id: 1, name: 'shop', key: 'k1', created: 1, upload: null, repo: '', dsn: 'http://k1@h/1' }, { id: 2, name: evil, key: 'k2', created: 1, upload: null, repo: 'a/b', dsn: 'http://k2@h/2' }],
    waiting: new Set(),
  }
  const answer = (response, status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(body === undefined ? '' : JSON.stringify(body))
  }
  const matching = (query) => state.events.filter((e) => e.id > Number(query.get('after')) && (!query.get('event') || e.event === query.get('event')) && (!query.get('issue') || e.issue === Number(query.get('issue'))) && (!query.get('project') || e.project === state.projects.find((p) => p.id === Number(query.get('project'))).name))
  const newest = () => state.events.at(-1)?.id ?? 0
  const handle = async (request, response) => {
    let text = ''
    for await (const part of request) text += part
    const { pathname: path, searchParams: query } = new URL(request.url, state.url)
    const given = request.headers.authorization?.replace('Bearer ', '') ?? ''
    state.seen.push({ method: request.method, path, query, given, body: text && JSON.parse(text), origin: request.headers.origin, at: Date.now() })
    if (state.trouble?.(request, response, { path, query })) return
    const route = `${request.method} ${path}`
    if (route === 'POST /v1/connect') {
      const { code, name } = JSON.parse(text)
      if (!state.codes.delete(code)) return answer(response, 401, { error: 'The code is wrong' })
      const token = `hma_${name}`
      state.tokens.add(token)
      return answer(response, 201, { token, address: state.url })
    }
    const owner = !password || given === password
    if (!owner && !state.tokens.has(given)) return answer(response, 401, { error: 'Log in first' })
    if (route === 'POST /v1/agents') {
      state.codes.add('hmc_made')
      return answer(response, 201, { code: 'hmc_made', ends: Date.now() + 3_600_000 })
    }
    if (route === 'GET /v1/me') return answer(response, 200, { owner, password: !!password, version: '0.3.0' })
    if (route === 'GET /v1/projects') return answer(response, 200, state.projects)
    if (route === 'POST /v1/projects') {
      const { name, repo = '' } = JSON.parse(text)
      const there = state.projects.find((p) => p.name === name)
      if (there) return answer(response, 200, there)
      state.projects.push({ id: state.projects.length + 1, name, key: 'new', created: 1, upload: null, repo, dsn: 'http://new@h/3' })
      return answer(response, 201, state.projects.at(-1))
    }
    if (route === 'POST /v1/projects/1/upload-key') return answer(response, 201, { key: 'abc123' })
    if (route === 'POST /v1/alerts') return answer(response, 201, { id: 1 })
    if (route === 'GET /v1/alerts') return answer(response, 200, [{ id: 1, project: 0, to: 'hooks.example/…x7Qd', waiting: false, sent: 1, error: null, by_agent: false }, { id: 2, project: 1, to: evil, waiting: true, sent: null, error: 'it answered 500', by_agent: true }])
    if (route === 'DELETE /v1/alerts/2') return answer(response, 204)
    if (route === 'GET /v1/issues') return answer(response, 200, { issues: [{ id: 3, project: 1, title: evil, message: 'x\ny', place: 'pay.js', level: 'error', first_seen: 1, last_seen: Date.now() - 3_600_000, count: 41 }], more: false })
    if (route === 'GET /v1/search') return answer(response, 200, { errors: [{ id: 9, issue: 3, at: Date.now(), title: 'Oops', message: evil }], more: false })
    if (route === 'GET /v1/issues/3' || route === 'GET /v1/errors/9') return answer(response, 200, { title: evil })
    if (route === 'GET /v1/issues/3/text' || route === 'GET /v1/errors/9/text') return response.end(`Issue\n\t${evil}\n`)
    if (/^POST .v1.issues.3.(resolve|reopen|ignore|comments|link)$/.test(route)) return answer(response, 204)
    if (route === 'POST /v1/issues/3/assign') return answer(response, 200, { assignee: { id: 2, name: 'Kim' } })
    if (route === 'GET /v1/events') {
      if (!query.has('after')) return answer(response, 200, { events: [], cursor: newest() })
      if (Number(query.get('after')) > newest()) query.set('after', newest())
      const until = Date.now() + Number(query.get('wait') ?? 0) * 1000
      const look = () => {
        const events = matching(query).slice(0, 100)
        if (!events.length && Date.now() < until) return
        state.waiting.delete(look)
        answer(response, 200, { events, cursor: events.at(-1)?.id ?? newest() })
      }
      state.waiting.add(look)
      request.on('close', () => response.writableEnded || state.waiting.delete(look))
      return look()
    }
    answer(response, 404, { error: 'There is no such thing' })
  }
  let server
  state.start = async () => {
    server = createServer((request, response) => void handle(request, response)).listen(port, '127.0.0.1')
    await once(server, 'listening')
  }
  state.stop = async () => {
    state.waiting.clear()
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
  state.add = (more = {}) => {
    state.events.push({ id: newest() + 1, event: 'issue.new', at: 1, issue: 3, project: 'shop', title: 'Oops', place: '', level: 'error', link: 'http://h/#/issues/3', ...more })
    for (const look of [...state.waiting]) look()
  }
  /** Until a request for events waits here. */
  state.listener = async () => {
    for (let i = 0; i < 1000 && !state.waiting.size; i++) await sleep(10)
    assert.ok(state.waiting.size, 'nobody listens')
  }
  await state.start()
  process.on('exit', () => server.close())
  return state
}

const environment = (more) => ({ PATH: process.env.PATH, HOME: '/nowhere', USER: 'kim', ...more })
const as = (server, token = 'hma_good') => ({ HEMATOMA_URL: server.url, HEMATOMA_TOKEN: token })

/** `ended` resolves with the exit code and what was printed. */
function run(args, env, command = binary) {
  const child = spawn(command, args, { env: environment(env), stdio: ['ignore', 'pipe', 'pipe'] })
  process.on('exit', () => child.kill('SIGKILL'))
  const result = { child, out: '', err: '', began: Date.now() }
  child.stdout.setEncoding('utf8').on('data', (text) => (result.out += text))
  child.stderr.setEncoding('utf8').on('data', (text) => (result.err += text))
  result.ended = once(child, 'close').then(([code, signal]) => ({ code, signal, out: result.out, err: result.err, ms: Date.now() - result.began }))
  result.lines = async (n) => {
    for (let i = 0; i < 1500 && result.out.split('\n').length <= n; i++) await sleep(10)
    return result.out.split('\n').filter(Boolean).map((line) => JSON.parse(line).id)
  }
  return result
}
const failed = (result, sentence) => {
  assert.equal(result.code, 1, result.err)
  assert.match(result.err, sentence)
  assert.equal(result.err.trim().split('\n').length, 1, result.err)
}

test('connects with a code, and keeps the token where nobody else can read it', async () => {
  const server = await mock()
  const home = newFolder()
  // With this umask, whatever the program doesn't say itself is open to all.
  const connect = (...args) => run(['-c', 'umask 000; exec "$0" "$@"', binary, 'connect', server.url + '/', ...args], { HOME: home }, '/bin/sh').ended
  const result = await connect('hmc_good', '--name', 'laptop')
  assert.deepEqual([result.code, result.out, result.err], [0, `Connected to ${server.url}\n`, ''])
  const folder = join(home, '.config/hematoma')
  const file = join(folder, 'server.json')
  assert.equal(statSync(folder).mode & 0o777, 0o700)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { url: server.url, token: 'hma_laptop' })
  assert.equal((await run(['projects'], { HOME: home }).ended).code, 0)
  assert.equal(server.seen.at(-1).given, 'hma_laptop')
  // A code works once. What was there stays, and nothing is left over.
  failed(await connect('hmc_good'), /The code is wrong, used or too old/)
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).token, 'hma_laptop')
  assert.deepEqual(readdirSync(folder), ['server.json'])
  server.codes.add('hmc_two')
  assert.equal((await connect('hmc_two')).code, 0)
  assert.match(server.seen.at(-1).body.name, /^kim@./)
  await server.stop()
})

test('a code is not used up when its token can not be saved', async () => {
  const server = await mock()
  const home = newFolder()
  writeFileSync(join(home, '.config'), '')
  failed(await run(['connect', server.url, 'hmc_good'], { HOME: home }).ended, /can't be written to/)
  assert.ok(server.codes.has('hmc_good'))
  await server.stop()
})

test('connects with the password, and to a server without one', async () => {
  const server = await mock()
  const connect = (url, env = {}) => run(['connect', url], { XDG_CONFIG_HOME: newFolder(), ...env }).ended
  const result = await connect(server.url, { HEMATOMA_PASSWORD: PASSWORD })
  assert.equal(result.code, 0, result.err)
  assert.doesNotMatch(result.out + result.err, /hma_|hmc_/)
  assert.deepEqual(server.seen.map((r) => [r.path, r.given]), [['/v1/agents', PASSWORD], ['/v1/connect', '']])
  failed(await connect(server.url, { HEMATOMA_PASSWORD: 'wrong' }), /did not accept the password in HEMATOMA_PASSWORD/)
  failed(await connect(server.url), /has a password. Make a code/)
  failed(await connect('errors.example.com'), /not an address/)
  const open = await mock({ password: '' })
  assert.equal((await connect(open.url)).code, 0)
  const far = await connect('http://nowhere.invalid')
  assert.equal(far.code, 1)
  assert.match(far.err, /it is not https\n.*can't be found/)
  // Blood's client speaks nothing older than TLS 1.3.
  const old = createTlsServer({ maxVersion: 'TLSv1.2' }).listen(nextPort++, '127.0.0.1')
  await once(old, 'listening')
  failed(await connect(`https://127.0.0.1:${old.address().port}`), /needs TLS 1\.3/)
  old.close()
  await server.stop()
  await open.stop()
})

test('the environment wins over the file, and a token only goes to its own server', async () => {
  const server = await mock()
  const other = await mock()
  const config = newFolder()
  mkdirSync(join(config, 'hematoma'))
  writeFileSync(join(config, 'hematoma/server.json'), JSON.stringify({ url: server.url, token: 'hma_good' }))
  const ask = (env) => run(['projects'], { XDG_CONFIG_HOME: config, ...env }).ended
  assert.equal((await ask({})).code, 0)
  failed(await ask({ HEMATOMA_URL: other.url }), /has a password/)
  assert.equal(other.seen[0].given, '')
  assert.equal((await ask(as(other))).code, 0)
  failed(await ask({ HEMATOMA_TOKEN: 'hma_bad' }), /did not accept the token/)
  writeFileSync(join(config, 'hematoma/server.json'), '{"url":')
  failed(await ask({}), /damaged/)
  failed(await run(['projects'], { XDG_CONFIG_HOME: newFolder() }).ended, /not connected.*hematoma connect/)
  await server.stop()
  await other.stop()
})

test('listen ends after the first event that is new', async () => {
  const server = await mock()
  server.add()
  const listen = run(['listen'], as(server))
  await server.listener()
  assert.equal(listen.out, '')
  server.add({ title: 'é "quoted"\n\u009b\u202e' })
  const { code, out } = await listen.ended
  assert.equal(code, 0)
  assert.equal(out.split('\n').length, 2)
  assert.deepEqual(JSON.parse(out), server.events[1])
  assert.doesNotMatch(out, /[\u009b\u202e]/)
  // With --after, what came before counts, and the rest is for the next time.
  const next = await run(['listen', '--after', '0'], as(server)).ended
  assert.deepEqual([next.code, JSON.parse(next.out).id], [0, 1])
  await server.stop()
})

test('listen takes a number of events, a project, a kind and an issue', async () => {
  const server = await mock()
  const listen = run(['listen', '--count', '2', '--project', 'SHOP', '--event', 'came_back', '--issue', '3'], as(server))
  await server.listener()
  server.add()
  server.add({ event: 'issue.came_back' })
  assert.deepEqual(await listen.lines(1), [2])
  server.add({ event: 'issue.came_back', project: evil })
  server.add({ event: 'issue.came_back', issue: 4 })
  assert.equal(listen.child.exitCode, null)
  server.add({ event: 'issue.came_back' })
  server.add({ event: 'issue.came_back' })
  const { code } = await listen.ended
  assert.deepEqual([code, await listen.lines(2)], [0, [2, 5]])
  failed(await run(['listen', '--project', 'shoe'], as(server)).ended, /There is no project shoe. There is: shop, a\[31mb2Jc/)
  await server.stop()
})

test('listen --follow goes on until a signal, or until nobody reads', async () => {
  const server = await mock()
  const listen = run(['listen', '--follow'], as(server))
  await server.listener()
  for (let i = 1; i <= 3; i++) {
    server.add()
    assert.equal((await listen.lines(i)).length, i)
  }
  listen.child.kill('SIGINT')
  assert.equal((await listen.ended).code, 130)
  // The reader has gone, and no event comes that could show it.
  const headed = run(['-c', '"$0" listen --follow --after 2 | head -1', binary], as(server), '/bin/sh')
  const { out, err, ms } = await headed.ended
  assert.equal(JSON.parse(out).id, 3)
  assert.equal(err.trim(), `Listening to ${server.url}`)
  assert.ok(ms < 5000, `${ms} ms`)
  await server.stop()
})

test('--timeout ends with 8, also while the server hangs or is away', async () => {
  const server = await mock()
  const listen = () => run(['listen', '--timeout', '2s'], as(server)).ended
  server.add()
  const quiet = await listen()
  assert.equal(quiet.out, '')
  assert.match(quiet.err, /To go on from here: --after 1\n$/)
  server.trouble = () => true
  const hanging = await listen()
  assert.match(hanging.err, /never answered/)
  await server.stop()
  const away = await listen()
  assert.match(away.err, /Nothing answers/)
  for (const { code, ms } of [quiet, hanging, away]) {
    assert.equal(code, 8)
    assert.ok(ms >= 2000 && ms < 3500, `${ms} ms`)
  }
})

test('no event is lost or doubled when the server restarts and answers break off', async () => {
  const server = await mock()
  await server.stop()
  // The server is down when it begins.
  const listen = run(['listen', '--count', '6'], as(server))
  await sleep(500)
  await server.start()
  await server.listener()
  server.add()
  await listen.lines(1)
  await server.listener()
  await server.stop()
  server.add()
  server.add()
  await server.start()
  assert.deepEqual(await listen.lines(3), [1, 2, 3])
  // Half of an answer, a page of the proxy, and an answer that repeats an old event.
  let broken = 0
  server.trouble = (request, response, { query }) => {
    if (!query.get('after')) return false
    broken++
    if (broken === 1) {
      const body = JSON.stringify({ events: server.events.slice(3), cursor: 4 })
      response.writeHead(200, { 'content-length': body.length })
      response.write(body.slice(0, -5), () => response.destroy())
    } else if (broken === 2) response.writeHead(404).end('<h1>Not found</h1>')
    else if (broken === 3) response.end('<h1>Back soon</h1>')
    else if (broken === 4) response.end(JSON.stringify({ events: server.events.slice(1, 5), cursor: 5 }))
    else return false
    return true
  }
  server.add()
  server.add()
  // The request that waited since before the trouble gets 4 whole. The broken answers are for 5.
  assert.deepEqual(await listen.lines(5), [1, 2, 3, 4, 5])
  assert.ok(broken >= 4)
  server.add()
  const { code, err } = await listen.ended
  assert.equal(code, 0, err)
  assert.deepEqual(await listen.lines(6), [1, 2, 3, 4, 5, 6])
  assert.match(err, /answers again/)
  await server.stop()
})

test('a server that was set back to a backup is still heard', async () => {
  const server = await mock()
  for (let i = 0; i < 9; i++) server.add()
  const listen = run(['listen', '--count', '3'], as(server))
  await server.listener()
  await server.stop()
  server.events.length = 5
  await server.start()
  await server.listener()
  for (const id of [6, 7, 8]) {
    await server.listener()
    server.add()
    assert.equal((await listen.lines(id - 5)).at(-1), id)
  }
  assert.equal((await listen.ended).code, 0)
  await server.stop()
})

test('what comes while the first request breaks off is not missed', async () => {
  const server = await mock()
  const listen = run(['listen'], as(server))
  await server.listener()
  const [first] = server.seen
  assert.ok(!first.query.has('after') && !Number(first.query.get('wait')), 'the first request must not wait')
  await server.stop()
  server.add()
  await server.start()
  assert.deepEqual([(await listen.ended).code, await listen.lines(1)], [0, [1]])
  await server.stop()
})

test('listen waits as long as it is told to, and stops when it is refused', async () => {
  const server = await mock()
  const answers = [[429, { 'retry-after': '3' }], [503, {}]]
  server.trouble = (request, response) => {
    const next = answers.shift()
    if (next) response.writeHead(...next).end('{"error":"Too many wait"}')
    return !!next
  }
  const listen = run(['listen', '--follow'], as(server))
  await server.listener()
  const [a, b, c] = server.seen.map((r) => r.at)
  assert.ok(b - a >= 2900 && b - a < 4500, `${b - a} ms after the 429`)
  assert.ok(c - b >= 1900 && c - b < 3500, `${c - b} ms after the 503`)
  server.tokens.clear()
  server.add()
  const { code, err } = await listen.ended
  assert.equal(code, 1)
  assert.match(err, /did not accept the token.*hematoma connect/)
  server.trouble = (request, response) => response.writeHead(400).end('{"error":"That is no \\u001b[1missue"}')
  failed(await run(['listen'], as(server)).ended, /^That is no \[1missue\n$/)
  await server.stop()
})

test('text of strangers can not steer the terminal, and JSON stays as it is', async () => {
  const server = await mock()
  const clean = 'a[31mb2Jc'
  for (const args of [['issues'], ['issue', '3'], ['error', '9'], ['find', 'kim@example.com'], ['projects']]) {
    const plain = await run(args, as(server)).ended
    assert.equal(plain.code, 0, plain.err)
    assert.ok(plain.out.includes(clean), plain.out)
    assert.doesNotMatch(plain.out, /[\0-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e]/)
    const { out } = await run([...args, '--json'], as(server)).ended
    assert.ok(JSON.stringify(JSON.parse(out)).includes(JSON.stringify(evil).slice(1, -1)), out)
    assert.doesNotMatch(out, /[\0-\x09\x0b-\x1f\x7f-\x9f]/)
  }
  assert.match((await run(['issues'], as(server)).ended).out, /^3 {2}1h ago {2}41× {2}a\[31mb2Jc: x y {2}pay\.js\n$/)
  await server.stop()
})

test('the other commands', async () => {
  const server = await mock()
  const ask = (...args) => run(args, as(server)).ended
  const added = await ask('project', 'api', '--repo', 'me/api')
  assert.equal(added.out, 'ID    3\nDSN   http://new@h/3\nKey   new\nRepo  me/api\n')
  assert.deepEqual(server.seen.at(-1).body, { name: 'api', repo: 'me/api' })
  assert.match((await ask('project', 'api', '--repo', 'you/api')).err, /had the repository me\/api already/)
  assert.equal((await ask('project', 'api', '--repo', 'https://github.com/Me/api.git')).err, '')
  const exports = (await ask('upload-key', 'shop')).out
  assert.deepEqual(server.seen.at(-1).body, { keep: true })
  const shell = spawnSync('/bin/sh', ['-c', `${exports}echo $SENTRY_URL $SENTRY_AUTH_TOKEN $SENTRY_ORG $SENTRY_PROJECT`], { encoding: 'utf8' })
  assert.equal(shell.stdout, `${server.url} abc123 hematoma 1\n`)
  for (const command of ['resolve', 'reopen']) {
    assert.equal((await ask(command, '3')).code, 0)
    assert.equal(server.seen.at(-1).path, `/v1/issues/3/${command}`)
    failed(await ask(command, '4'), /^There is no issue 4\n$/)
  }
  failed(await ask('issue', '4'), /^There is no issue 4\n$/)
  assert.equal((await ask('alert', 'https://hooks.example/x?a=b', '--project', '1')).code, 0)
  assert.deepEqual([server.seen.at(-1).body, server.seen.at(-1).origin], [{ project: 1, url: 'https://hooks.example/x?a=b' }, server.url])
  assert.equal((await ask('alerts')).out, '1  hooks.example/…x7Qd  all projects\n2  a[31mb2Jc            shop          failed: it answered 500\n')
  assert.equal(JSON.parse((await ask('alerts', '--json')).out).length, 2)
  assert.equal((await ask('delete-alert', '2')).out, 'Alert 2 is deleted\n')
  assert.deepEqual([server.seen.at(-1).method, server.seen.at(-1).path], ['DELETE', '/v1/alerts/2'])
  failed(await ask('delete-alert', '3'), /^There is no alert 3\n$/)
  await ask('issues', '--words', 'a&b é', '--resolved', '--project', 'shop')
  assert.deepEqual([...server.seen.at(-1).query], [['resolved', 'true'], ['state', 'resolved'], ['words', 'a&b é'], ['project', '1']])
  await ask('issues', '--ignored', '--environment', 'live', '--release', 'shop@1', '--assignee', 'me')
  assert.deepEqual([...server.seen.at(-1).query], [['resolved', 'false'], ['state', 'ignored'], ['environment', 'live'], ['release', 'shop@1'], ['assignee', 'me']])
  for (const [args, path, body] of [
    [['resolve', '3', '--in', 'next'], 'resolve', { in: 'next' }],
    [['ignore', '3', '--for', '2d'], 'ignore', { minutes: 2880, count: 0 }],
    [['ignore', '3', '--errors', '50'], 'ignore', { minutes: 0, count: 50 }],
    [['assign', '3', 'Kim'], 'assign', { to: 'Kim' }],
    [['comment', '3', 'It is null'], 'comments', { text: 'It is null' }],
    [['link', '3', 'https://a.example/1'], 'link', { url: 'https://a.example/1' }],
  ]) {
    assert.equal((await ask(...args)).code, 0, args.join(' '))
    assert.deepEqual([server.seen.at(-1).path, server.seen.at(-1).body], [`/v1/issues/3/${path}`, body])
  }
  failed(await ask('ignore', '3', '--for', '2d', '--errors', '5'), /Choose one/)
  failed(await ask('comment', '3'), /Use it like this/)
  failed(await ask('dance'), /no command dance/)
  server.trouble = (request, response) => response.writeHead(302, { location: 'https://b.example/' }).end()
  failed(await ask('projects'), /sends this on to https:\/\/b.example/)
  server.trouble = (request, response) => response.end('[{"id":"x"}, 5')
  failed(await ask('projects'), /can't be read/)
  server.trouble = (request, response) => response.end('['.repeat(200_000))
  failed(await ask('projects', '--json'), /can't be read/)
  await server.stop()
  failed(await ask('projects'), /Nothing answers/)
})
