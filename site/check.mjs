// Compares the website with the program. Usage: node check.mjs [PROGRAM]. Without the program it only reads the source.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { newFolder, start } from '../apps/hematoma/tests/server.mjs'
import { groups, others, schemas } from './api.mjs'
import { answer } from './demo/server.js'
import { listText } from './demo/text.js'
import { agents, fresh, issues, people, releases } from './demo/shop.js'

const read = (path) => readFileSync(join(import.meta.dirname, path), 'utf8')
const operations = groups.flatMap((group) => group.operations)
const same = (found, wanted) => assert.deepEqual([...new Set(found)].sort(), [...new Set(wanted)].sort())

test('the API page has every route', () => {
  const routes = [...read('../apps/hematoma/api.blood').matchAll(/add_with_plan\(\.(Get|Post|Delete), "(\/[^"]*)"/g)].map(([, method, path]) => `${method.toLowerCase()} ${path}`)
  assert.ok(routes.length > 30)
  same(operations.map(({ method, path }) => `${method} ${path}`), routes.filter((route) => !(route.split(' ')[1] in others)))
})

test('the command line page has every command and option', () => {
  const page = read('pages/agents/cli.md')
  const usage = read('../apps/hematoma/cli.blood').match(/pub const COMMANDS: str = """([\s\S]*?)"""/)[1].trim().split('\n').map((line) => line.trim())
  assert.ok(usage.length > 10)
  same([...page.matchAll(/hematoma ([a-z-]+)/g)].map((found) => found[1]), usage.map((line) => line.split(' ')[1]))
  for (const option of usage.join(' ').match(/--[a-z]+/g)) assert.ok(page.includes(option), `the page has no ${option}`)
})

test('the MCP page has every tool', () => {
  const [, tools] = read('../apps/hematoma/mcp.blood').match(/const TOOLS: str = r##"([\s\S]*?)"##/)
  same([...read('pages/agents/mcp.md').matchAll(/^\| `([a-z_]+)` \|/gm)].map((found) => found[1]), JSON.parse(tools).map((tool) => tool.name))
})

test('the numbers are those of the README', () => {
  const rows = (text) => text.match(/^\| (Node|Python), [^|]*\|[^|]*\|[^|]*\|/gm)
  const mine = rows(read('pages/index.md'))
  assert.deepEqual(mine, rows(read('../README.md')))
  const shown = JSON.parse(read('home.mjs').match(/const SPACE = (.+)/)[1].replaceAll("'", '"'))
  same(shown.map(([app, count, ...bytes]) => `| ${app}, ${count} | ${bytes.map((n) => `${n.toLocaleString('en-US')} B each`).join(' | ')} |`), mine)
})

/** The part of JSON Schema that api.mjs uses. */
function fits(schema, value, at) {
  if (schema.$ref) return fits(schemas[schema.$ref.split('/').at(-1)], value, at)
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value
  assert.ok([schema.type].flat().includes(type), `${at} is ${type}, and not ${schema.type}`)
  if (schema.enum) assert.ok(schema.enum.includes(value), `${at} is ${value}`)
  if (type === 'array') value.forEach((item, i) => fits(schema.items, item, `${at}[${i}]`))
  if (type !== 'object' || !schema.properties) return
  for (const name of schema.required) assert.ok(name in value, `${at} has no ${name}`)
  for (const [name, part] of Object.entries(value)) {
    assert.ok(schema.properties[name], `${at}.${name} is not on the page`)
    fits(schema.properties[name], part, `${at}.${name}`)
  }
}

/** GitHub, as far as Hematoma asks it for something. */
async function fakeGithub() {
  const asked = []
  const github = createServer(async (request, response) => {
    let body = ''
    for await (const part of request) body += part
    // How a token is tried.
    if (body === '{}') return response.writeHead(422, { 'content-type': 'application/json' }).end('{}')
    asked.push(request.method + ' ' + request.url)
    response.writeHead(request.method === 'POST' ? 201 : 200, { 'content-type': 'application/json' }).end(JSON.stringify({ html_url: 'https://github.com/example/shop/issues/21' }))
  }).listen(0, '127.0.0.1')
  await once(github, 'listening')
  github.unref()
  return { asked, url: 'http://127.0.0.1:' + github.address().port }
}

async function until(what) {
  for (let n = 0; n < 200; n++) {
    if (await what()) return
    await new Promise((done) => setTimeout(done, 50))
  }
  assert.fail('It did not happen: ' + what)
}

const program = process.argv[2]
test('a real server answers as the page and the demo say', { skip: !program && 'no program was given' }, async () => {
  const folder = newFolder()
  const github = await fakeGithub()
  process.env.HEMATOMA_TEST_GITHUB_API = github.url
  const server = await start(program, join(folder, 'site.db'), { args: ['--backups', join(folder, 'backups')] })
  const asked = new Set()

  /** Asks the server, and holds the answer against what the page says about it. */
  async function ask(name, { id = '', query = '', body, status, headers } = {}) {
    const operation = operations.find((one) => one.name === name)
    asked.add(name)
    const path = operation.path.replace('{id}', id) + query
    const options = { method: operation.method.toUpperCase(), headers, ...(body && { body: JSON.stringify(body) }) }
    const response = await (headers ? fetch(server.url + path, options) : server.api(path, options))
    const text = await response.text()
    const wanted = status ?? Number(Object.keys(operation.answers)[0])
    assert.equal(response.status, wanted, name + ': ' + text)
    const said = operation.answers[wanted]
    if (!said) assert.ok(wanted === 401 || (wanted === 403 && ['all', 'person', 'owner'].includes(operation.who)) || wanted in (operation.problems ?? {}), name + ' does not say ' + wanted)
    if (!said) return fits(schemas.Error, JSON.parse(text), name)
    if (said.plain) return text
    if (!said.schema) { assert.equal(text, ''); return response }
    const json = JSON.parse(text)
    fits(said.schema, json, name)
    if (said.example) fits(said.schema, said.example, 'the example of ' + name)
    return json
  }

  const projects = {}
  for (const [id, name] of [[1, 'shop'], [2, 'mailer']]) projects[id] = await ask('addProject', { body: { name, repo: 'example/' + name }, status: 201 })
  await ask('addProject', { body: { name: 'shop' }, status: 200 })
  await ask('addProject', { body: { name: '' }, status: 400 })
  assert.equal((await ask('addProject', { body: { name: 'shop', repo: 'https://git.example.com/shop.git' }, status: 200 })).repo, 'example/shop')
  const send = (made, more) => ask('sendError', { body: made.error, headers: { authorization: 'Bearer ' + projects[made.project].key }, ...more })

  // Everybody of the demo, with their agents.
  const sessions = {}
  const tokens = {}
  for (const { name, owner, all, projects: some, invited } of people) {
    const { id, link } = await ask('invite', { body: { name, owner, all, projects: some } })
    const code = link.split('/').at(-1)
    assert.deepEqual(await ask('invited', { body: { code } }), { id, name })
    if (invited) continue
    await ask('join', { body: { code, password: 'short' }, status: 400 })
    const joined = await ask('join', { body: { code, password: name + ' has a long one' } })
    await ask('join', { body: { code, password: name + ' has a long one' }, status: 401 })
    sessions[name] = { cookie: joined.headers.get('set-cookie').split(';')[0] }
  }
  await ask('invite', { body: { name: 'Mira' }, status: 409 })
  await ask('invite', { body: { name: 'nobody' }, status: 400 })
  await ask('invited', { body: { code: 'hmi_no' }, status: 401 })
  for (const { name, who } of agents) {
    const { code } = await ask('makeCode', { body: {}, headers: sessions[who] })
    tokens[name] = { authorization: 'Bearer ' + (await ask('connect', { body: { code, name } })).token }
    await ask('connect', { body: { code }, status: 401 })
  }
  const by = ({ who, agent }) => (agent ? tokens[agent] : sessions[who])

  const before = await ask('getEvents')
  for (const made of issues) await send(made)
  await ask('sendError', { body: {}, headers: { authorization: 'Bearer wrong' }, status: 401 })
  for (const { project, name } of releases) await ask('addRelease', { id: project, body: { version: name } })
  await ask('addRelease', { id: 1, body: { version: '' }, status: 400 })

  // The history of the demo is made by hand too, so the same is done here.
  const names = { comment: 'commentIssue', assign: 'assignIssue', link: 'linkIssue', resolve: 'resolveIssue', ignore: 'ignoreIssue' }
  const steps = issues.flatMap((made, i) => made.steps.map((step) => ({ made, id: i + 1, ...step }))).sort((a, b) => b.ago - a.ago)
  for (const { made, id, ago, what, who, agent, ...body } of steps) {
    if (what === 'came_back') await send(made)
    else await ask(names[what], { id, body, headers: by({ who, agent }) })
  }
  await send({ project: 1, error: fresh })

  // The titles, places and texts of the demo are made by hand, so the server has to come to the same ones.
  const found = (await Promise.all(['open', 'resolved', 'ignored'].map((state) => ask('listIssues', { query: '?state=' + state })))).flatMap((page, i) => page.issues.map((issue) => ({ ...issue, state: ['open', 'resolved', 'ignored'][i] })))
  assert.equal(found.length, issues.length + 1)
  const inDemo = (state) => answer('GET', 'issues?project=0&state=' + state).body.issues.map((issue) => issue.id).sort()
  for (const state of ['open', 'resolved', 'ignored']) assert.deepEqual(inDemo(state), found.filter((issue) => issue.state === state && issue.id <= issues.length).map((issue) => issue.id).sort())
  for (const [i, made] of issues.entries()) {
    const real = found.find((issue) => issue.id === i + 1)
    for (const part of ['title', 'message', 'place']) assert.equal(real[part], made[part])
  }
  const withoutTimes = (text) => text.replace(/\d{4}-[\d-]+T[\d:]+Z/g, 'TIME').replace(/^(\d+ errors?|Error \d+)[^\n]*/gm, '').replace(/data-[0-9a-f]{12}/g, 'MARK')
  for (const [i] of issues.entries()) {
    for (const query of ['', '?marks=no']) {
      const real = await ask('getIssueText', { id: i + 1, query })
      assert.equal(withoutTimes(answer('GET', 'issues/' + (i + 1) + '/text' + query).text), withoutTimes(real))
    }
  }
  for (const [i] of issues.entries()) assert.equal(answer('GET', 'issues/' + (i + 1)).body.newest_release, (await ask('getIssue', { id: i + 1 })).newest_release)
  await ask('setHidden', { id: 1, body: { names: ['iban'], usual: true } })
  await ask('setHidden', { id: 1, body: { names: [''], usual: true }, status: 400 })
  await until(async () => { const { running, last } = (await ask('getStatus')).backups; return !running && last.length === 1 })
  await ask('backUp')
  await until(async () => (await ask('getStatus')).backups.last.length === 2)
  await ask('addAlert', { headers: tokens[agents[0].name], body: { url: 'https://127.0.0.1:9/hook' } })

  const alex = sessions.Alex
  const shape = (value) => (Array.isArray(value) ? value.slice(0, 1).map(shape) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, key === 'error' || typeof value[key] !== 'object' ? 0 : shape(value[key])])) : 0)
  for (const [path, name, options] of [
    ['issues?project=0&state=open&words=', 'listIssues'], ['issues/1', 'getIssue', { id: 1 }], ['errors/1', 'getError', { id: 1 }], ['projects', 'listProjects'], ['search?for=kim@example.com', 'findErrors', { query: '?for=kim@example.com' }], ['me', 'me'],
    ['labels?project=1', 'listLabels', { query: '?project=1' }], ['people?project=0', 'listPeople', { query: '?project=0' }], ['members', 'listMembers'], ['log?project=0&before=0', 'getLog'], ['status', 'getStatus'], ['agents', 'listAgents'], ['alerts', 'listAlerts'],
  ]) assert.deepEqual(shape(answer('GET', path).body), shape(await ask(name, { headers: alex, ...options })), 'the demo answers ' + path + ' in another shape')
  assert.deepEqual(answer('GET', 'me').body.name, (await ask('me', { headers: alex })).name)
  assert.deepEqual(answer('GET', 'log').body.entries.filter((step) => step.issue).map((step) => step.did), (await ask('getLog')).entries.filter((step) => step.issue).map((step) => step.did))

  // One that errors told, and one that a deploy told and an issue is fixed in.
  const known = (all) => all.releases.map((release) => release.name).filter((name) => name !== fresh.release).sort()
  for (const version of ['shop@2.7.9', 'shop@2.8.0']) {
    for (const status of [204, 404]) {
      await ask('removeRelease', { id: 1, query: '?version=' + encodeURIComponent(version), status })
      assert.equal(answer('DELETE', 'projects/1/releases?version=' + encodeURIComponent(version)).status, status)
    }
    assert.deepEqual(known(answer('GET', 'labels?project=1').body), known(await ask('listLabels', { query: '?project=1' })))
  }
  const { fixed, fixed_in } = (await ask('getIssue', { id: 6 })).issue
  assert.deepEqual([answer('GET', 'issues/6').body.issue.fixed, answer('GET', 'issues/6').body.issue.fixed_in], [fixed, fixed_in])

  assert.deepEqual((await ask('listIssues', { query: '?project=mailer' })).issues.map((issue) => issue.project), [2])
  await ask('listIssues', { query: '?state=no', status: 400 })
  const { events, cursor } = await ask('getEvents', { query: '?after=' + before.cursor })
  assert.deepEqual(events.map((event) => event.event), [...issues.map(() => 'issue.new'), 'issue.came_back', 'issue.new'])
  await ask('getErrorText', { id: 1 })
  await ask('getError', { id: 999, status: 404 })

  // What the console of the demo tells: the fix is released and resolved, and the error comes back in it.
  await ask('addRelease', { id: 1, body: { version: 'shop@2.9.1', environment: 'production' } })
  assert.equal((await ask('resolveIssue', { id: 7, headers: tokens[agents[0].name], body: {} })).note, 'It opens again with an error from shop@2.9.1 or a newer release')
  await send({ project: 1, error: fresh })
  assert.equal((await ask('getIssue', { id: 7 })).issue.came_back, null)
  await send({ project: 1, error: { ...fresh, release: 'shop@2.9.1' } })
  assert.equal((await ask('getEvents', { query: '?after=' + cursor + '&wait=5' })).events[0].event, 'issue.came_back')
  await ask('getEvents', { query: '?event=nothing', status: 400 })
  await ask('resolveIssue', { id: 1, body: { in: 'shop@77' }, headers: tokens[agents[0].name], status: 400 })
  for (const [body, note] of [[{}, 'a release after shop@2.9.1, or in a week if there is none'], [{ in: 'next' }, 'a release after shop@2.9.1, or in a week if there is none'], [{ in: 'shop@3.0.0' }, 'shop@3.0.0 or a newer release']]) {
    await ask('reopenIssue', { id: 7 })
    assert.equal((await ask('resolveIssue', { id: 7, body })).note, 'It opens again with an error from ' + note)
  }
  assert.equal((await ask('resolveIssue', { id: 7, body: { in: 'now' } })).note, 'It opens again with the next error')
  await ask('reopenIssue', { id: 7 })
  await ask('ignoreIssue', { id: 7, headers: tokens[agents[0].name], body: {}, status: 400 })
  await ask('ignoreIssue', { id: 7, headers: tokens[agents[0].name], body: { minutes: 10_081 }, status: 400 })
  await ask('ignoreIssue', { id: 7, headers: tokens[agents[0].name], body: { minutes: 10_080 } })
  await ask('reopenIssue', { id: 7 })
  await ask('assignIssue', { id: 7, body: { to: 'Kim' }, status: 400 })
  await ask('commentIssue', { id: 7, body: { text: '' }, status: 400 })

  const { timeline } = await ask('getIssue', { id: 5 })
  await ask('removeComment', { id: timeline[0].id, headers: sessions.Mira, status: 404 })
  await ask('removeComment', { id: timeline[0].id, headers: sessions.Jonas })
  assert.equal((await ask('getIssue', { id: 5 })).timeline[0].kind, 'comment_removed')
  assert.deepEqual(await ask('mergeIssues', { body: { issues: [4, 5] } }), { id: 4 })
  assert.deepEqual((await ask('getIssue', { id: 5 })).parts.map((part) => part.id), [5])
  await ask('mergeIssues', { body: { issues: [1, 4] }, status: 409 })
  await ask('splitIssue', { id: 5 })
  await ask('splitIssue', { id: 5, status: 404 })

  await ask('makeGithubIssue', { id: 1, body: { title: 'x', body: 'y' }, status: 409 })
  await ask('setGithub', { id: 1, body: { token: 'github_pat_1', sync: true } })
  await ask('setRepo', { id: 1, headers: sessions.Mira, body: { repo: 'example/other' }, status: 409 })
  assert.match((await ask('makeGithubIssue', { id: 1, body: { title: 'x', body: 'y' } })).link, /issues\/21$/)
  await ask('resolveIssue', { id: 1, body: {} })
  await until(() => github.asked.length === 2)
  assert.deepEqual(github.asked, ['POST /repos/example/shop/issues', 'PATCH /repos/example/shop/issues/21'])
  await until(async () => (await ask('getIssue', { id: 1 })).timeline.at(-1).did === 'closed it on GitHub too')
  await ask('reopenIssue', { id: 1 })

  await ask('setRepo', { id: 1, body: { repo: 'git@github.com:example/shop.git' } })
  await ask('setRepo', { id: 1, body: { repo: 'no' }, status: 400 })
  await ask('uploadKey', { id: 1, body: { keep: true }, status: 201 })
  await ask('uploadKey', { id: 1, body: { keep: true }, status: 200 })
  await ask('listUploads', { id: 1 })
  // Port 9 takes nothing, so no message leaves this computer.
  await ask('addAlert', { body: { url: 'http://127.0.0.1:9/hook', project: 1 } })
  const owned = (await ask('listAlerts')).find((alert) => !alert.by_agent)
  await ask('testAlert', { id: owned.id })
  await ask('addAlert', { headers: sessions.Jonas, body: { url: 'https://hooks.example.com/x' }, status: 403 })

  // Who may not.
  const { code } = await ask('makeCode', { body: {} })
  const { token } = await ask('connect', { body: { code, name: 'check' } })
  const agent = { authorization: 'Bearer ' + token }
  for (const { name, who, method, path, problems } of operations) {
    if (['project', 'anyone'].includes(who)) continue
    for (const [headers, closed] of [[agent, ['person', 'owner']], [sessions.Jonas, ['all', 'owner']]]) {
      if (closed.includes(who)) { await ask(name, { id: 1, headers, status: 403, ...(method === 'post' && { body: {} }) }); continue }
      const { status } = await fetch(server.url + path.replace('{id}', 999), { method: method.toUpperCase(), headers, ...(method === 'post' && { body: '{}' }) })
      assert.ok(status !== 403 || problems?.[403], name + ' is for ' + who + ', and was refused')
    }
  }
  await ask('getStatus', { headers: agent })
  assert.equal((await ask('me', { headers: agent })).owner, false)
  await ask('getIssue', { id: 1, headers: sessions.Jonas, status: 404 })
  await ask('setRepo', { id: 1, headers: agent, body: { repo: 'example/other' }, status: 409 })
  await ask('deleteAlert', { id: owned.id, headers: sessions.Mira, status: 403 })
  await ask('deleteAlert', { id: owned.id, headers: agent })
  await ask('deleteAlert', { id: owned.id, headers: agent, status: 404 })

  // The pages name what is hidden and counted.
  const told = read('pages/docs/hidden-data.md').match(/## By the name of a field([\s\S]*?)\n## /)[1].match(/^\|.*$/gm).join('\n')
  const hidden = [...told.matchAll(/`([^`]+)`/g)].map((one) => one[1])
  assert.ok(hidden.length > 10)
  await send({ project: 1, error: { type: 'Hidden', message: 'x', extra: Object.fromEntries([...hidden, 'iban', 'colour'].map((name) => [name, 'plain words'])) } })
  const [{ id: newest }] = (await ask('listIssues', { query: '?words=Hidden' })).issues
  const { extra } = (await ask('getError', { id: (await ask('getIssue', { id: newest })).newest })).error
  assert.deepEqual(extra, { ...Object.fromEntries([...hidden, 'iban'].map((name) => [name, '[hidden]'])), colour: 'plain words' })
  await ask('deleteIssue', { id: newest })
  const metrics = [...(await ask('getMetrics')).matchAll(/^# TYPE (\S+)/gm)].map((one) => one[1])
  same([...read('pages/docs/monitoring.md').matchAll(/^\| `(hematoma_\w+)/gm)].map((one) => one[1]), metrics)

  // The commands, as the pages show them.
  const env = { ...process.env, HEMATOMA_URL: server.url, HEMATOMA_TOKEN: token }
  const run = async (...args) => (await promisify(execFile)(resolve(program), args, { env })).stdout
  const { issues: listed } = await ask('listIssues', { query: '?project=shop' })
  assert.equal((await run('issues', '--project', 'shop')).trimEnd(), listText(listed))
  assert.match(await run('project', 'shop'), /^ID +1\nDSN +http/)
  assert.match(await run('issue', '7'), /^What is between the two lines "(data-\w+)" was sent by an app.+\n\1\nTypeError: shipping\.zones is not iterable\nIssue 7 in shop, open[\s\S]+\n\1\n$/)
  const alert = (await ask('listAlerts')).at(-1)
  assert.ok((await run('alerts')).startsWith(alert.id + ' '))
  assert.equal(await run('delete-alert', String(alert.id)), 'Alert ' + alert.id + ' is deleted\n')
  assert.equal(await run('release', 'shop@2.9.2', '--project', 'shop'), 'shop has the release shop@2.9.2\n')
  assert.equal(await run('resolve', '7'), 'Issue 7 is resolved. It opens again with an error from shop@2.9.2 or a newer release\n')
  assert.equal(await run('reopen', '7'), 'Issue 7 is open again\n')
  assert.equal(await run('ignore', '7', '--for', '3d'), 'Issue 7 is ignored. To take that back: hematoma reopen 7\n')
  assert.equal(await run('comment', '7', 'It is fixed in 2.9.2'), 'The comment is at issue 7\n')
  assert.equal(await run('assign', '7', 'Mira'), 'Issue 7 is assigned to Mira\n')
  assert.equal(await run('link', '7', 'https://github.com/example/shop/pull/14'), 'Issue 7 is linked\n')
  assert.match(await run('status'), /^Version +\S+\nStarted +.+\nDatabase +.+\nErrors +.+\nBackup +.+/)
  const event = JSON.parse(await run('listen', '--after', String(cursor)))
  assert.deepEqual(Object.keys(event), Object.keys(schemas.Event.properties))
  await assert.rejects(run('listen', '--timeout', '1s'), { code: 8 })

  await ask('changePassword', { headers: alex, body: { old: 'wrong', new: 'a much better one' }, status: 403 })
  await ask('changePassword', { headers: alex, body: { old: 'Alex has a long one', new: 'a much better one' } })
  await ask('changePassword', { body: { old: 'wrong', new: 'a much better one' }, status: 409 })
  const jonas = (await ask('listMembers')).find((person) => person.name === 'Jonas')
  await ask('changeMember', { id: jonas.id, body: { projects: [1, 2] } })
  await ask('getIssue', { id: 1, headers: sessions.Jonas })
  await ask('inviteAgain', { id: jonas.id })
  await ask('removeMember', { id: jonas.id })
  await ask('getIssue', { id: 1, headers: sessions.Jonas, status: 401 })
  const [connected] = await ask('listAgents')
  await ask('removeAgent', { id: connected.id })
  await ask('deleteIssue', { id: 1 })
  await ask('deleteProject', { id: 2 })
  same(asked, operations.map((operation) => operation.name))
  await server.stop()
})
