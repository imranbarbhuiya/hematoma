// node people.mjs BINARY. Tests accounts: invitations, what a member may see and do, the log of who did what, and GitHub.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { addProject, newFolder, PASSWORD, start } from './server.mjs'

const binary = resolve(process.argv[2])
const json = (response) => response.json()
const post = (server, path, body = {}, headers = {}) => server.api(path, { method: 'POST', body: JSON.stringify(body), headers })
const report = (server, project, error) => fetch(`${server.url}/v1/errors`, { method: 'POST', body: JSON.stringify(error), headers: { authorization: `Bearer ${project.key}` } })
const plain = (server, path, body) => fetch(server.url + path, { method: 'POST', body: JSON.stringify(body) })
const cookieOf = (response) => response.headers.get('set-cookie').split(';')[0]
const until = async (what, found) => { for (let n = 0; n < 100; n++) { const value = await what(); if (found(value)) return value; await new Promise((done) => setTimeout(done, 50)) } assert.fail('It did not happen') }

/** Somebody with an account, and their session. */
async function person(server, name, access, password = `${name}'s own password`) {
  const response = await post(server, '/v1/members', { name, ...access })
  assert.equal(response.status, 201, await response.clone().text())
  const { id, link } = await response.json()
  const joined = await plain(server, '/v1/join', { code: link.split('/').pop(), password })
  assert.equal(joined.status, 204)
  const cookie = cookieOf(joined)
  return { id, cookie, password, get: (path) => fetch(server.url + path, { headers: { cookie } }), send: (path, body = {}, method = 'POST') => fetch(server.url + path, { method, body: method === 'POST' ? JSON.stringify(body) : undefined, headers: { cookie } }) }
}

async function agentOf(server, who, name = 'Claude Code') {
  const { code } = await json(await who.send('/v1/agents'))
  const { token } = await json(await plain(server, '/v1/connect', { code, name }))
  const headers = { authorization: `Bearer ${token}` }
  const tool = async (name, args) => {
    const response = await fetch(`${server.url}/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
    const { result } = await response.json()
    return { text: result.content[0].text, isError: result.isError }
  }
  return { tool, get: (path) => fetch(server.url + path, { headers }), send: (path, body = {}, method = 'POST') => fetch(server.url + path, { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined }) }
}

test('an invitation becomes an account with a password of its own', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  assert.deepEqual(await json(await fetch(`${server.url}/v1/me`)), { error: 'Log in first', accounts: false })
  for (const name of ['', 'me', '12', 'x'.repeat(61), 'a\nb']) assert.equal((await post(server, '/v1/members', { name })).status, 400)
  const invited = await json(await post(server, '/v1/members', { name: 'Kim', all: true }))
  assert.match(invited.link, /^\/#\/join\/hmi_[0-9a-f]{48}$/)
  assert.ok(Math.abs(invited.ends - Date.now() - 7 * 86_400_000) < 5_000)
  assert.equal((await post(server, '/v1/members', { name: 'kim' })).status, 409)
  const code = invited.link.split('/').pop()
  assert.equal((await json(await plain(server, '/v1/invited', { code }))).name, 'Kim')
  assert.equal((await plain(server, '/v1/invited', { code: 'hmi_0' })).status, 401)
  assert.equal((await plain(server, '/v1/join', { code, password: 'short' })).status, 400)
  assert.equal((await plain(server, '/v1/login', { name: 'Kim', password: '' })).status, 401)
  const joined = await plain(server, '/v1/join', { code, password: 'a password of Kim' })
  assert.equal(joined.status, 204)
  assert.equal((await plain(server, '/v1/join', { code, password: 'a password of Lee' })).status, 401)
  assert.equal((await fetch(`${server.url}/v1/me`)).status, 401)
  assert.equal((await json(await fetch(`${server.url}/v1/me`))).accounts, true)

  // Only their own password, and only together with their name.
  assert.equal((await plain(server, '/v1/login', { name: 'Kim', password: PASSWORD })).status, 401)
  assert.equal((await plain(server, '/v1/login', { password: 'a password of Kim' })).status, 401)
  assert.equal((await plain(server, '/v1/login', { name: 'Nobody Here', password: 'a password of Kim' })).status, 401)
  const cookie = cookieOf(await plain(server, '/v1/login', { name: ' kim ', password: 'a password of Kim' }))
  const me = await json(await fetch(`${server.url}/v1/me`, { headers: { cookie } }))
  assert.deepEqual({ ...me, version: '' }, { owner: false, password: true, version: '', id: invited.id, name: 'Kim', agent: false, all: true })

  // A new password ends the other sessions.
  const other = cookieOf(joined)
  const change = (body) => fetch(`${server.url}/v1/me/password`, { method: 'POST', headers: { cookie }, body: JSON.stringify(body) })
  assert.equal((await change({ old: 'wrong', new: 'another password' })).status, 403)
  assert.equal((await change({ old: 'a password of Kim', new: 'short' })).status, 400)
  const changed = await change({ old: 'a password of Kim', new: 'another password' })
  assert.equal(changed.status, 204)
  assert.equal((await fetch(`${server.url}/v1/me`, { headers: { cookie: other } })).status, 401)
  assert.equal((await fetch(`${server.url}/v1/me`, { headers: { cookie: cookieOf(changed) } })).status, 200)
  // Nobody becomes somebody else by changing the number.
  const forged = cookieOf(changed).replace(`.${invited.id}.`, '.0.')
  assert.equal((await fetch(`${server.url}/v1/me`, { headers: { cookie: forged } })).status, 401)

  // A new link lets them choose again, also after a restart.
  const again = await json(await post(server, `/v1/members/${invited.id}/invite`))
  assert.equal((await plain(server, '/v1/join', { code: again.link.split('/').pop(), password: 'a third password' })).status, 204)
  assert.equal((await plain(server, '/v1/login', { name: 'Kim', password: 'another password' })).status, 401)
  await server.stop()
})

test('a member sees and changes only the projects they were given', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const [shop, bank] = [await addProject(server, 'shop'), await addProject(server, 'bank')]
  for (const project of [shop, bank]) await report(server, project, { type: `${project.name}Error`, message: 'x', user: { id: 'u1' }, release: `${project.name}@1` })
  const kim = await person(server, 'Kim', { projects: [shop.id] })
  const agent = await agentOf(server, kim)
  const [hidden] = (await json(await server.api('/v1/issues?project=bank'))).issues
  const [own] = (await json(await server.api('/v1/issues?project=shop'))).issues
  const secret = (await json(await server.api(`/v1/issues/${hidden.id}`))).newest

  for (const project of [shop, bank]) await post(server, '/v1/alerts', { url: 'http://127.0.0.1:9/', project: project.id })

  for (const who of [kim, agent]) {
    // Whose alert it is decides who removes it, if it is there for them.
    for (const [alert, status] of [[1, 403], [2, 404]]) assert.equal((await who.send(`/v1/alerts/${alert}`, {}, 'DELETE')).status, status)
    assert.deepEqual((await json(await who.get('/v1/projects'))).map((p) => p.name), ['shop'])
    assert.deepEqual((await json(await who.get('/v1/issues'))).issues.map((i) => i.id), [own.id])
    assert.deepEqual((await json(await who.get('/v1/search?for=u1'))).errors.map((e) => e.issue), [own.id])
    assert.deepEqual((await json(await who.get('/v1/events?after=0'))).events.map((e) => e.issue), [own.id])
    assert.deepEqual((await json(await who.get('/v1/labels'))).releases.map((r) => r.name), ['shop@1'])
    assert.equal((await who.get('/v1/issues?project=bank')).status, 400)
    for (const path of [`/v1/issues/${hidden.id}`, `/v1/issues/${hidden.id}/text`, `/v1/errors/${secret}`, `/v1/errors/${secret}/text`, `/v1/projects/${bank.id}/uploads`]) assert.equal((await who.get(path)).status, 404, path)
    for (const [path, body] of [['resolve'], ['reopen'], ['ignore', { minutes: 5 }], ['comments', { text: 'x' }], ['assign', { to: 'Kim' }], ['link', { url: 'https://a.example' }]]) assert.equal((await who.send(`/v1/issues/${hidden.id}/${path}`, body)).status, 404, path)
    for (const path of ['repo', 'upload-key', 'releases']) assert.equal((await who.send(`/v1/projects/${bank.id}/${path}`, { repo: 'a/b', version: '1' })).status, 404, path)
    assert.equal((await who.send('/v1/alerts', { project: bank.id, url: 'https://a.example/x' })).status, 404)
    assert.equal((await who.send('/v1/alerts', { project: 0, url: 'https://a.example/x' })).status, 403)
    // An existing name doesn't hand out the key of its project.
    const taken = await who.send('/v1/projects', { name: 'bank' })
    assert.equal(taken.status, 409)
    assert.ok(!(await taken.text()).includes(bank.key))
    for (const path of ['/v1/members', '/v1/log', '/v1/status', '/metrics']) assert.equal((await who.get(path)).status, 403, path)
    for (const [path, method] of [[`/v1/issues/${own.id}`, 'DELETE'], [`/v1/projects/${shop.id}`, 'DELETE'], ['/v1/members', 'POST'], [`/v1/members/${kim.id}`, 'POST'], [`/v1/members/${kim.id}`, 'DELETE'], [`/v1/members/${kim.id}/invite`, 'POST'], [`/v1/projects/${shop.id}/hide`, 'POST'], [`/v1/projects/${shop.id}/github`, 'POST'], ['/v1/backup', 'POST']]) assert.equal((await who.send(path, { owner: true, all: true }, method)).status, 403, path)
  }
  assert.equal((await kim.send('/v1/merge', { issues: [own.id, hidden.id] })).status, 404)
  for (const [name, args] of [['delete_alert', { alert: 1 }], ['delete_alert', { alert: 2 }], ['get_issue', { issue: hidden.id }], ['get_error', { error: secret, raw: true }], ['resolve_issue', { issue: hidden.id }], ['comment_issue', { issue: hidden.id, text: 'x' }], ['source_map_key', { project: 'bank' }], ['list_issues', { project: 'bank' }], ['create_project', { name: 'bank' }], ['add_alert', { url: 'https://a.example/x' }]]) {
    const { text, isError } = await agent.tool(name, args)
    assert.ok(isError && !text.includes(bank.key), `${name}: ${text}`)
  }
  assert.ok(!(await agent.tool('list_issues', {})).text.includes('bankError'))

  // What they may do.
  assert.equal((await kim.send(`/v1/issues/${own.id}/resolve`, { in: 'now' })).status, 200)
  const added = await json(await kim.send('/v1/projects', { name: 'new' }))
  assert.deepEqual((await json(await kim.get('/v1/projects'))).map((p) => p.name), ['new', 'shop'])
  assert.equal((await json(await server.api('/v1/members')))[0].projects.length, 2)
  assert.ok(added.dsn)

  // More and less, from the next request on.
  assert.equal((await post(server, `/v1/members/${kim.id}`, { all: true })).status, 204)
  assert.equal((await kim.get(`/v1/issues/${hidden.id}`)).status, 200)
  assert.equal((await kim.get('/v1/status')).status, 200)
  assert.equal((await post(server, `/v1/members/${kim.id}`, { projects: [] })).status, 204)
  assert.equal((await json(await kim.get('/v1/issues'))).issues.length, 0)
  assert.equal((await agent.get(`/v1/issues/${own.id}`)).status, 404)

  // Gone, with the agent.
  assert.equal((await server.api(`/v1/members/${kim.id}`, { method: 'DELETE' })).status, 204)
  assert.equal((await kim.get('/v1/me')).status, 401)
  assert.equal((await agent.get('/v1/me')).status, 401)
  await server.stop()
})

test('an event reaches only who sees its project, also while they wait', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const [shop, bank] = [await addProject(server, 'shop'), await addProject(server, 'bank')]
  const kim = await person(server, 'Kim', { projects: [shop.id] })
  const agent = await agentOf(server, kim)
  const waiting = agent.get('/v1/events?wait=5').then(json)
  await new Promise((done) => setTimeout(done, 200))
  await report(server, bank, { type: 'BankError', message: 'x' })
  await report(server, shop, { type: 'ShopError', message: 'x' })
  assert.deepEqual((await waiting).events.map((e) => e.title), ['ShopError'])
  // Whoever is removed hears nothing more.
  const last = agent.get('/v1/events?wait=5')
  await new Promise((done) => setTimeout(done, 200))
  await server.api(`/v1/members/${kim.id}`, { method: 'DELETE' })
  await report(server, shop, { type: 'LaterError', message: 'x' })
  const answer = await last
  assert.ok(!(await answer.text()).includes('LaterError'))
  await server.stop()
})

test('the timeline and the log say who did what, and through which agent', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const shop = await addProject(server, 'shop')
  await report(server, shop, { type: 'Oops', message: 'x', release: 'shop@1.0.0' })
  const kim = await person(server, 'Kim', { projects: [shop.id] })
  const lee = await person(server, 'Lee', { owner: true })
  const agent = await agentOf(server, kim)
  assert.equal((await agent.tool('assign_issue', { issue: 1, to: 'me' })).isError, false)
  assert.equal((await agent.tool('assign_issue', { issue: 1, to: 'Sam' })).isError, true)
  assert.equal((await agent.tool('comment_issue', { issue: 1, text: 'The cart is empty.\n<b>Fix</b> follows' })).isError, false)
  assert.equal((await agent.tool('link_issue', { issue: 1, url: 'https://github.com/me/shop/pull/3' })).isError, false)
  assert.equal((await agent.tool('link_issue', { issue: 1, url: 'javascript:alert(1)' })).isError, true)
  assert.equal((await kim.send('/v1/issues/1/resolve', { in: 'shop@1.0.1' })).status, 200)
  await report(server, shop, { type: 'Oops', message: 'x', release: 'shop@1.0.2' })
  assert.equal((await lee.send('/v1/issues/1/assign', { to: 'nobody' })).status, 204)
  assert.equal((await post(server, '/v1/issues/1/comments', { text: 'From the owner' })).status, 204)
  const { issue, timeline } = await json(await kim.get('/v1/issues/1'))
  assert.equal(issue.link, 'https://github.com/me/shop/pull/3')
  assert.equal(issue.assigned_to, null)
  assert.deepEqual(timeline.map((e) => [e.who, e.agent, e.kind, e.did || e.text]), [
    ['Kim', 'Claude Code', 'assigned', 'assigned this to Kim'],
    ['Kim', 'Claude Code', 'comment', 'wrote'],
    ['Kim', 'Claude Code', 'linked', 'linked this to https://github.com/me/shop/pull/3'],
    ['Kim', '', 'resolved', 'resolved this in shop@1.0.1'],
    ['', '', 'came_back', 'opened this again, because it came back in shop@1.0.2'],
    ['Lee', '', 'assigned', 'assigned this to nobody'],
    ['', '', 'comment', 'wrote'],
  ])
  assert.deepEqual([timeline[4].member, timeline[6].member], [-1, 0])
  const text = await (await agent.get('/v1/issues/1/text')).text()
  assert.match(text, /Claude Code for Kim: The cart is empty\./)
  assert.match(text, /Link: https:\/\/github\.com\/me\/shop\/pull\/3/)

  // Comments of others only go by an owner.
  assert.equal((await kim.send(`/v1/comments/${timeline[6].id}`, {}, 'DELETE')).status, 404)
  assert.equal((await kim.send(`/v1/comments/${timeline[0].id}`, {}, 'DELETE')).status, 404)
  assert.equal((await kim.send(`/v1/comments/${timeline[1].id}`, {}, 'DELETE')).status, 204)
  assert.equal((await lee.send(`/v1/comments/${timeline[6].id}`, {}, 'DELETE')).status, 204)
  for (const text of ['', ' ', 'x'.repeat(10_001)]) assert.equal((await kim.send('/v1/issues/1/comments', { text })).status, 400)

  const { entries } = await json(await lee.get('/v1/log'))
  const said = entries.map((e) => `${e.agent ? `${e.agent} for ` : ''}${e.who || 'the owner'} ${e.did}`)
  for (const line of ['the owner added the project shop', 'the owner invited Kim', 'the owner invited Lee as an owner', 'Kim chose a password', 'Kim connected the agent Claude Code', 'Claude Code for Kim assigned this to Kim', 'Kim resolved this in shop@1.0.1']) assert.ok(said.includes(line), `${line} is not in\n${said.join('\n')}`)
  assert.ok(!JSON.stringify(entries).includes('The cart is empty') && !said.some((line) => line.includes('came back')))
  assert.equal((await lee.send('/v1/issues/1', {}, 'DELETE')).status, 204)
  const [latest, ...older] = (await json(await lee.get('/v1/log'))).entries
  assert.equal(latest.did, 'deleted the issue 1')
  assert.ok(older.every((e) => e.issue === 0))
  await server.stop()
})

test('issues of a person are found by their name', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const shop = await addProject(server, 'shop')
  for (const type of ['A', 'B', 'C']) await report(server, shop, { type, message: 'x' })
  const kim = await person(server, 'Kim', { projects: [shop.id] })
  assert.equal((await kim.send('/v1/issues/2/assign', { to: 'me' })).status, 204)
  assert.equal((await post(server, '/v1/issues/3/assign', { to: 'me' })).status, 400)
  const list = async (who, query) => (await json(await who(`/v1/issues?${query}`))).issues.map((i) => i.id)
  assert.deepEqual(await list(kim.get, 'assignee=me'), [2])
  assert.deepEqual(await list(server.api, 'assignee=kim'), [2])
  assert.deepEqual(await list(server.api, 'assignee=nobody'), [3, 1])
  assert.equal((await server.api('/v1/issues?assignee=Sam')).status, 400)
  assert.deepEqual(await json(await kim.get('/v1/people?project=shop')), [{ id: kim.id, name: 'Kim' }])
  await server.stop()
})

test('issues are made on GitHub, and closed and opened there too', async () => {
  const asked = []
  const checked = []
  const answers = { pat_401: 401, pat_403: 403, pat_404: 404, pat_500: 500 }
  let status = 201
  const github = createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    // As for a repository that was renamed.
    if (req.url === '/repos/me/shop/issues/9') return res.writeHead(301, { location: `http://${req.headers.host}/repositories/1/issues/9` }).end('{}')
    if (body === '{}') {
      checked.push({ method: req.method, path: req.url, token: req.headers.authorization })
      return res.writeHead(answers[req.headers.authorization.slice(7)] ?? 422, { 'content-type': 'application/json' }).end(JSON.stringify({ message: 'secret detail' }))
    }
    asked.push({ method: req.method, path: req.url, token: req.headers.authorization, body: JSON.parse(body) })
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(status === 201 ? { html_url: 'https://github.com/me/shop/issues/7' } : { message: 'secret detail' }))
  }).listen(0, '127.0.0.1')
  await once(github, 'listening')
  process.env.HEMATOMA_TEST_GITHUB_API = `http://127.0.0.1:${github.address().port}`
  const server = await start(binary, join(newFolder(), 'a.db'))
  delete process.env.HEMATOMA_TEST_GITHUB_API
  const shop = await addProject(server, 'shop')
  await report(server, shop, { type: 'Oops', message: 'x' })
  const make = () => post(server, '/v1/issues/1/github', { title: 'Oops', body: 'It fails' })
  assert.equal((await make()).status, 409)
  await post(server, `/v1/projects/${shop.id}/repo`, { repo: 'me/shop' })
  assert.equal((await post(server, `/v1/projects/${shop.id}/github`, { token: 'a b' })).status, 400)
  assert.equal((await post(server, `/v1/projects/${shop.id}/github`, { token: 'github_pat_1' })).status, 204)
  assert.deepEqual(checked, [{ method: 'POST', path: '/repos/me/shop/issues', token: 'Bearer github_pat_1' }])
  // A token that does not work is not saved, and the one before stays.
  for (const [token, status, why] of [['pat_401', 400, /the token is wrong or over/], ['pat_403', 400, /needs Issues: read and write/], ['pat_404', 400, /does not find the repository/], ['pat_500', 502, /can't check the token now, .* it answered 500/]]) {
    const refused = await post(server, `/v1/projects/${shop.id}/github`, { token, sync: false })
    assert.equal(refused.status, status)
    const { error } = await refused.json()
    assert.match(error, why)
    assert.ok(!error.includes('secret detail') && !error.includes(token))
  }
  const [seen] = await json(await server.api('/v1/projects'))
  assert.equal(seen.github_sync, true)
  assert.ok(seen.github === true && !JSON.stringify(seen).includes('github_pat_1'))
  status = 404
  const failed = await make()
  assert.equal(failed.status, 502)
  assert.match(await failed.text(), /does not find the repository/)
  status = 201
  assert.deepEqual(await json(await make()), { link: 'https://github.com/me/shop/issues/7' })
  assert.deepEqual(asked.at(-1), { method: 'POST', path: '/repos/me/shop/issues', token: 'Bearer github_pat_1', body: { title: 'Oops', body: 'It fails' } })
  status = 200
  await post(server, '/v1/issues/1/resolve', { in: 'now' })
  await until(() => asked.length, (n) => n === 3)
  assert.deepEqual(asked.at(-1), { method: 'PATCH', path: '/repos/me/shop/issues/7', token: 'Bearer github_pat_1', body: { state: 'closed', state_reason: 'completed' } })
  await report(server, shop, { type: 'Oops', message: 'x' })
  await until(() => asked.length, (n) => n === 4)
  assert.deepEqual(asked.at(-1).body, { state: 'open' })
  const { timeline } = await until(async () => json(await server.api('/v1/issues/1')), (seen) => seen.timeline.filter((e) => e.kind === 'github').length === 2)
  assert.deepEqual(timeline.map((e) => e.did), ['made https://github.com/me/shop/issues/7', 'resolved this', 'closed it on GitHub too', 'opened this again, because it came back', 'opened it on GitHub too'])
  // Without the wish for it nothing goes there.
  await post(server, `/v1/projects/${shop.id}/github`, { sync: false })
  await post(server, '/v1/issues/1/resolve', { in: 'now' })
  await new Promise((done) => setTimeout(done, 300))
  assert.equal(asked.length, 4)
  const agent = await agentOf(server, { send: (path, body) => post(server, path, body) })
  assert.equal((await agent.send('/v1/issues/1/github', { title: 'x', body: 'y' })).status, 403)
  // Nor does it choose what is closed there, or where the token works.
  await post(server, `/v1/projects/${shop.id}/github`, { sync: true })
  assert.equal((await agent.send('/v1/issues/1/reopen', {})).status, 204)
  await until(() => asked.length, (n) => n === 5)
  assert.equal((await agent.send('/v1/issues/1/link', { url: 'https://github.com/me/shop/issues/8' })).status, 200)
  assert.equal((await agent.send('/v1/issues/1/resolve', { in: 'now' })).status, 200)
  await new Promise((done) => setTimeout(done, 300))
  assert.equal(asked.length, 5)
  assert.equal((await agent.send(`/v1/projects/${shop.id}/repo`, { repo: '' })).status, 409)
  await post(server, '/v1/issues/1/link', { url: 'https://github.com/me/shop/issues/9' })
  await post(server, '/v1/issues/1/resolve', { in: 'now' })
  await until(() => asked.length, (n) => n === 6)
  assert.deepEqual(asked.at(-1), { method: 'PATCH', path: '/repositories/1/issues/9', token: 'Bearer github_pat_1', body: { state: 'closed', state_reason: 'completed' } })
  // Taking the token away asks nobody.
  github.close()
  github.closeAllConnections()
  const before = checked.length
  assert.equal((await post(server, `/v1/projects/${shop.id}/github`, { token: 'github_pat_2' })).status, 502)
  assert.equal((await post(server, `/v1/projects/${shop.id}/github`, { token: '' })).status, 204)
  assert.equal((await json(await server.api('/v1/projects')))[0].github, false)
  assert.equal(checked.length, before)
  await server.stop()
})

test('guessing passwords of people is stopped too', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'))
  const kim = await person(server, 'Kim', { all: true })
  const from = (address, body) => fetch(`${server.url}/v1/login`, { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': address } })
  for (let n = 0; n < 10; n++) assert.equal((await from('1.2.3.4', { name: n % 2 ? 'Kim' : 'Sam', password: `guess ${n}` })).status, 401)
  assert.equal((await from('1.2.3.4', { name: 'Kim', password: kim.password })).status, 429)
  assert.equal((await from('5.6.7.8', { name: 'Kim', password: kim.password })).status, 204)
  await server.stop()
})

test('without a password there are no accounts', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'), { password: '' })
  assert.equal((await fetch(`${server.url}/v1/members`, { method: 'POST', body: '{"name":"Kim"}' })).status, 409)
  assert.equal((await json(await fetch(`${server.url}/v1/me`))).owner, true)
  await server.stop()
})
