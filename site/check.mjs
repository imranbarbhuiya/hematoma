// Compares the website with the program. Usage: node check.mjs [PROGRAM]. Without the program it only reads the source.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { newFolder, start } from '../apps/hematoma/tests/server.mjs'
import { groups, others, schemas } from './api.mjs'
import { answer } from './demo/server.js'
import { listText } from './demo/text.js'
import { fresh, issues } from './demo/shop.js'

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

const program = process.argv[2]
test('a real server answers as the page and the demo say', { skip: !program && 'no program was given' }, async () => {
  const folder = newFolder()
  const server = await start(program, join(folder, 'site.db'))
  const asked = new Set()

  /** Asks the server, and holds the answer against what the page says about it. */
  async function ask(name, { id = '', query = '', body, status, headers } = {}) {
    const operation = operations.find((one) => one.name === name)
    asked.add(name)
    const response = await server.api(operation.path.replace('{id}', id) + query, { method: operation.method.toUpperCase(), headers, ...(body && { body: JSON.stringify(body) }) })
    const text = await response.text()
    const wanted = status ?? Number(Object.keys(operation.answers)[0])
    assert.equal(response.status, wanted, `${name}: ${text}`)
    const said = operation.answers[wanted]
    if (!said) assert.ok(wanted in { 401: 1, 403: 1, ...operation.problems }, `${name} does not say ${wanted}`)
    if (!said) return fits(schemas.Error, JSON.parse(text), name)
    if (said.plain) return text
    if (!said.schema) return assert.equal(text, '')
    const json = JSON.parse(text)
    fits(said.schema, json, name)
    if (said.example) fits(said.schema, said.example, `the example of ${name}`)
    return json
  }

  const projects = {}
  for (const [id, name] of [[1, 'shop'], [2, 'mailer']]) projects[id] = await ask('addProject', { body: { name, repo: `example/${name}` }, status: 201 })
  await ask('addProject', { body: { name: 'shop' }, status: 200 })
  await ask('addProject', { body: { name: '' }, status: 400 })
  assert.equal((await ask('addProject', { body: { name: 'shop', repo: 'https://git.example.com/shop.git' }, status: 200 })).repo, 'example/shop')
  const send = (made, more) => ask('sendError', { body: made.error, headers: { authorization: `Bearer ${projects[made.project].key}` }, ...more })

  const before = await ask('getEvents')
  for (const made of issues) await send(made)
  await send({ project: 1, error: fresh })
  await ask('sendError', { body: {}, headers: { authorization: 'Bearer wrong' }, status: 401 })

  // The titles, places and texts of the demo are made by hand, so the server has to come to the same ones.
  const { issues: found } = await ask('listIssues', { query: '?resolved=false' })
  for (const [i, made] of issues.entries()) {
    const real = found.find((issue) => issue.id === i + 1)
    for (const part of ['title', 'message', 'place']) assert.equal(real[part], made[part])
  }
  const withoutTimes = (text) => text.replace(/\d{4}-[\d-]+T[\d:]+Z/g, 'TIME').replace(/^(\d+ errors?|Error \d+|Issue \d+)[^\n]*/gm, '').replace(/data-[0-9a-f]{12}/g, 'MARK')
  for (const [i] of issues.entries()) {
    for (const query of ['', '?marks=no']) {
      const real = await ask('getIssueText', { id: i + 1, query })
      assert.equal(withoutTimes(answer('GET', `issues/${i + 1}/text${query}`).text), withoutTimes(real))
    }
  }
  const shape = (value) => (Array.isArray(value) ? value.slice(0, 1).map(shape) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, key === 'error' || typeof value[key] !== 'object' ? 0 : shape(value[key])])) : 0)
  for (const [path, name, options] of [['issues?project=0&resolved=false&words=', 'listIssues'], ['issues/1', 'getIssue', { id: 1 }], ['errors/1', 'getError', { id: 1 }], ['projects', 'listProjects'], ['search?for=kim@example.com', 'findErrors', { query: '?for=kim@example.com' }], ['me', 'me']]) {
    assert.deepEqual(shape(answer('GET', path).body), shape(await ask(name, options)), `the demo answers ${path} in another shape`)
  }

  assert.deepEqual((await ask('listIssues', { query: '?project=mailer' })).issues.map((issue) => issue.project), [2, 2])
  const { events, cursor } = await ask('getEvents', { query: `?after=${before.cursor}` })
  assert.equal(events.length, issues.length + 1)
  await ask('getErrorText', { id: 1 })
  await ask('getError', { id: 999, status: 404 })
  await ask('resolveIssue', { id: 7 })
  await send({ project: 1, error: fresh })
  assert.equal((await ask('getEvents', { query: `?after=${cursor}&wait=5` })).events[0].event, 'issue.came_back')
  await ask('getEvents', { query: '?event=nothing', status: 400 })
  await ask('resolveIssue', { id: 1 })
  await ask('reopenIssue', { id: 1 })
  await ask('setRepo', { id: 1, body: { repo: 'git@github.com:example/shop.git' } })
  await ask('setRepo', { id: 1, body: { repo: 'no' }, status: 400 })
  await ask('uploadKey', { id: 1, body: { keep: true }, status: 201 })
  await ask('uploadKey', { id: 1, body: { keep: true }, status: 200 })
  await ask('listUploads', { id: 1 })
  // Port 9 takes nothing, so no message leaves this computer.
  await ask('addAlert', { body: { url: 'http://127.0.0.1:9/hook', project: 1 } })
  const [alert] = await ask('listAlerts')
  await ask('testAlert', { id: alert.id })

  const { code } = await ask('makeCode', { body: {} })
  const { token } = await ask('connect', { body: { code, name: 'check' } })
  await ask('connect', { body: { code }, status: 401 })
  const agent = { authorization: `Bearer ${token}` }
  for (const operation of operations) {
    if (operation.who !== 'owner') continue
    await ask(operation.name, { id: 1, headers: agent, status: 403, ...(operation.method === 'post' && { body: {} }) })
  }
  assert.equal((await ask('me', { headers: agent })).owner, false)
  await ask('setRepo', { id: 1, headers: agent, body: { repo: 'example/other' }, status: 409 })
  await ask('addAlert', { headers: agent, body: { url: 'http://127.0.0.1:9/hook' } })
  assert.deepEqual((await ask('listAlerts')).map((one) => one.by_agent), [false, true])

  await ask('deleteAlert', { id: alert.id, headers: agent })
  await ask('deleteAlert', { id: alert.id, headers: agent, status: 404 })

  // The commands, as the pages show them.
  const env = { ...process.env, HEMATOMA_URL: server.url, HEMATOMA_TOKEN: token }
  const run = async (...args) => (await promisify(execFile)(resolve(program), args, { env })).stdout
  const { issues: listed } = await ask('listIssues', { query: '?project=shop' })
  assert.equal((await run('issues', '--project', 'shop')).trimEnd(), listText(listed))
  assert.match(await run('project', 'shop'), /^ID +1\nDSN +http/)
  assert.match(await run('issue', '7'), /^What is between the two lines "(data-\w+)" was sent by an app.+\n\1\nTypeError: shipping\.zones is not iterable\nIssue 7 in shop, came back[\s\S]+\n\1\n$/)
  assert.match(await run('alerts'), /^2 +127\.0\.0\.1:9\S* +all projects/)
  assert.equal(await run('delete-alert', '2'), 'Alert 2 is deleted\n')
  assert.equal(await run('resolve', '7'), 'Issue 7 is resolved\n')
  const event = JSON.parse(await run('listen', '--after', String(cursor)))
  assert.deepEqual(Object.keys(event), Object.keys(schemas.Event.properties))
  await assert.rejects(run('listen', '--timeout', '1s'), { code: 8 })

  const [connected] = await ask('listAgents')
  await ask('removeAgent', { id: connected.id })
  await ask('deleteIssue', { id: 1 })
  await ask('deleteProject', { id: 2 })
  same(asked, operations.map((operation) => operation.name))
  await server.stop()
})
