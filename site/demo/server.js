// Answers the dashboard in the browser, as the server would, from the made-up shop. Nothing is sent anywhere.
import * as shop from './shop.js'
import { asData, errorText, listText } from './text.js'

const HOUR = 3_600_000
const HOURS = 14 * 24
const now = Date.now()
const HOST = 'https://errors.example.com'

const projects = shop.projects.map((project) => ({ ...project, created: now - 40 * 24 * HOUR, upload: null, dsn: `https://${project.key}@errors.example.com/${project.id}` }))
const alerts = shop.alerts.map((alert) => ({ ...alert, sent: now - alert.sent }))
const agents = shop.agents.map((agent) => ({ ...agent, created: now - agent.created, used: now - agent.used }))
const issues = []
const errors = []
let events = 0
let tell = () => {}

const random = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => byte.toString(16).padStart(2, '0')).join('')

function addIssue({ project, error, title, message, place, resolved = false, back = 0 }) {
  const issue = { id: issues.length + 1, project, title, message, place, level: error.level, first_seen: 0, last_seen: 0, count: 0, skipped: 0, resolved: resolved ? now - 2 * 24 * HOUR : null, came_back: back ? now - back * HOUR : null }
  issues.push({ issue, error, hours: new Map(), kept: [] })
  return issues.at(-1)
}

function addError(entry, at) {
  const { issue } = entry
  issue.first_seen ||= at
  issue.last_seen = at
  issue.count += 1
  const hour = Math.floor(at / HOUR)
  entry.hours.set(hour, (entry.hours.get(hour) ?? 0) + 1)
  entry.kept.push({ entry, at })
}

const all = shop.issues.map((made) => {
  const entry = addIssue(made)
  for (let hour = HOURS; hour >= 0; hour--) {
    const count = made.pattern(hour)
    for (let i = 0; i < count; i++) addError(entry, Math.min(now - hour * HOUR - 90_000 + ((i * 7919) % 3000) * 100, now - 40_000))
  }
  entry.kept.sort((a, b) => a.at - b.at)
  Object.assign(entry.issue, { first_seen: entry.kept[0].at, last_seen: entry.kept.at(-1).at })
  return entry.kept
}).flat().sort((a, b) => a.at - b.at)
for (const error of all) error.id = errors.push(error)

const projectOf = (id) => projects.find((project) => project.id === id)
const nameOf = (issue) => projectOf(issue.project)?.name ?? ''

function infoOf(error) {
  const { kept, issue } = error.entry
  const at = kept.indexOf(error)
  return { id: error.id, issue: issue.id, project: issue.project, at: error.at, newer: kept[at + 1]?.id ?? null, older: kept[at - 1]?.id ?? null }
}
/** Agents get it between marks, as from the server. The dashboard asks without them. */
function textOf(error, query) {
  const text = errorText(error.entry.issue, nameOf(error.entry.issue), infoOf(error), error.entry.error)
  return query.get('marks') === 'no' ? text : asData(text)
}

function announce(event, issue) {
  tell({ id: ++events + 40, event, at: issue.last_seen, issue: issue.id, project: nameOf(issue), title: issue.title, level: issue.level, link: `${HOST}/#/issues/${issue.id}` })
}

function receive() {
  const known = issues.find((entry) => entry.error === shop.fresh)
  const entry = known ?? addIssue({ project: 1, error: shop.fresh, title: 'TypeError', message: 'shipping.zones is not iterable', place: 'costOf in src/shipping.ts' })
  addError(entry, Date.now())
  entry.kept.at(-1).id = errors.push(entry.kept.at(-1))
  if (!known) announce('issue.new', entry.issue)
  else if (entry.issue.resolved) {
    Object.assign(entry.issue, { resolved: null, came_back: Date.now() })
    announce('issue.came_back', entry.issue)
  }
  return entry.issue
}

const missing = () => ({ status: 404, body: { error: 'There is no such thing' } })
const done = () => ({ status: 204 })
const ok = (body) => ({ status: 200, body })
function drop(list, id) {
  const at = list.findIndex((one) => one.id === id)
  if (at < 0) return missing()
  list.splice(at, 1)
  return done()
}

const ROUTES = {
  'GET me': () => ok({ owner: true, password: true, version: '0.3.0' }),
  'GET projects': () => ok(projects),
  'POST projects': (_, body) => {
    const known = projects.find((project) => project.name === body.name)
    if (known) return ok(known)
    const id = Math.max(0, ...projects.map((project) => project.id)) + 1
    const key = random(16)
    projects.push({ id, name: body.name, key, created: Date.now(), upload: null, repo: '', dsn: `https://${key}@errors.example.com/${id}` })
    return { status: 201, body: projects.at(-1) }
  },
  'DELETE projects/ID': (id) => {
    for (const entry of issues) if (entry.issue.project === id) entry.gone = true
    return drop(projects, id)
  },
  'POST projects/ID/repo': (id, body) => { projectOf(id).repo = body.repo; return done() },
  'POST projects/ID/upload-key': (id) => { projectOf(id).upload = random(32); return { status: 201, body: { key: projectOf(id).upload } } },
  'GET projects/ID/uploads': () => ok([]),
  'GET issues': (_, __, query) => {
    const words = (query.get('words') ?? '').toLowerCase().split(/\s+/).filter(Boolean)
    const project = Number(query.get('project'))
    const found = issues.filter(({ issue, gone }) => !gone && (issue.resolved !== null) === (query.get('resolved') === 'true') && (!project || issue.project === project)
      && words.every((word) => `${issue.title} ${issue.message} ${issue.place}`.toLowerCase().includes(word)))
    return ok({ issues: found.map((entry) => entry.issue).sort((a, b) => b.last_seen - a.last_seen), more: false })
  },
  'GET issues/ID': (id) => {
    const entry = issues[id - 1]
    if (!entry || entry.gone) return missing()
    return ok({ issue: entry.issue, hours: [...entry.hours].map(([hour, count]) => ({ hour, count })), newest: entry.kept.at(-1).id })
  },
  'GET issues/ID/text': (id, _, query) => ({ status: 200, text: textOf(issues[id - 1].kept.at(-1), query) }),
  'POST issues/ID/resolve': (id) => { issues[id - 1].issue.resolved = Date.now(); return done() },
  'POST issues/ID/reopen': (id) => { issues[id - 1].issue.resolved = null; return done() },
  'DELETE issues/ID': (id) => { issues[id - 1].gone = true; return done() },
  'GET errors/ID': (id) => {
    const error = errors[id - 1]
    if (!error) return missing()
    const trail = error.entry.error.breadcrumbs
    // What happened just before has to be just before.
    const breadcrumbs = trail && { values: trail.values.map((crumb, i, list) => ({ timestamp: (error.at - (list.length - i) * 4200) / 1000, ...crumb })) }
    return ok({ info: infoOf(error), error: { ...error.entry.error, ...(breadcrumbs && { breadcrumbs }) } })
  },
  'GET errors/ID/text': (id, _, query) => ({ status: 200, text: textOf(errors[id - 1], query) }),
  'GET search': (_, __, query) => {
    const who = query.get('for')
    const found = errors.filter(({ entry }) => !entry.gone && entry.error.user && [entry.error.user.id, entry.error.user.email].includes(who)).reverse()
    return ok({ errors: found.slice(0, 50).map((error) => ({ id: error.id, issue: error.entry.issue.id, at: error.at, title: error.entry.issue.title, message: error.entry.issue.message })), more: found.length > 50 })
  },
  'GET agents': () => ok(agents),
  'POST agents': () => ({ status: 201, body: { code: `hmc_${random(16)}`, ends: Date.now() + HOUR } }),
  'DELETE agents/ID': (id) => drop(agents, id),
  'POST connect': (_, body) => {
    const token = `hma_${random(32)}`
    agents.push({ id: agents.length + 10, name: body.name, end: token.slice(-4), created: Date.now(), used: null })
    return { status: 201, body: { token, address: HOST } }
  },
  'GET alerts': () => ok(alerts),
  'POST alerts': (_, body) => {
    alerts.push({ id: alerts.length + 10, project: body.project, to: `${new URL(body.url).hostname}/…`, waiting: false, sent: Date.now(), error: null, by_agent: false })
    return { status: 201, body: {} }
  },
  'POST alerts/ID/test': (id) => { alerts.find((alert) => alert.id === id).sent = Date.now(); return done() },
  'DELETE alerts/ID': (id) => drop(alerts, id),
}

export function answer(method, path, body = {}) {
  const [name, query = ''] = path.split('?')
  const id = Number(name.match(/\d+/)?.[0] ?? 0)
  const route = ROUTES[`${method} ${name.replace(/\d+/, 'ID')}`]
  return route ? route(id, body, new URLSearchParams(query)) : missing()
}

if (typeof document !== 'undefined') {
  window.fetch = async (address, { method = 'GET', body } = {}) => {
    const { status, body: json, text } = answer(method, String(address).replace(/^\/v1\//, ''), body ? JSON.parse(body) : {})
    if (status === 204) return new Response(null, { status })
    return new Response(text ?? JSON.stringify(json), { status, headers: { 'Content-Type': text ? 'text/plain; charset=utf-8' : 'application/json' } })
  }
  // The dashboard opens a coding agent with a link that has no page. Here the page around it shows the prompt instead.
  const click = HTMLAnchorElement.prototype.click
  let open = () => {}
  HTMLAnchorElement.prototype.click = function () {
    if (this.protocol.startsWith('http')) return click.call(this)
    const { searchParams } = new URL(this.href)
    open(searchParams.get('prompt') ?? searchParams.get('q') ?? searchParams.get('text'))
  }
  const redraw = () => {
    document.querySelector('#search')?.dispatchEvent(new Event('input'))
    if (location.hash.startsWith('#/issues/')) dispatchEvent(new HashChangeEvent('hashchange'))
  }
  window.demo = {
    throwError() { const issue = receive(); redraw(); return issue },
    resolve(id) { answer('POST', `issues/${id}/resolve`); redraw() },
    list: (project) => listText(answer('GET', `issues?project=${projects.find((one) => one.name === project).id}`).body.issues),
    text: (id) => answer('GET', `issues/${id}/text`).text,
    show: (id) => { location.hash = `#/issues/${id}` },
    onEvent(listener) { tell = listener },
    onOpen(listener) { open = listener },
  }
}
