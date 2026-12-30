// Answers the dashboard in the browser, as the server would, from the made-up shop. Nothing is sent anywhere.
import * as shop from './shop.js'
import { asData, errorText, listText, opensWith } from './text.js'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const HOURS = 14 * 24
const PAGE = 50
const now = Date.now()
const HOST = 'https://errors.example.com'
const STARTED = now - 12 * DAY

const projects = shop.projects.map((project) => ({ ...project, created: now - 40 * DAY, upload: null, dsn: `https://${project.key}@errors.example.com/${project.id}` }))
const people = shop.people.map(({ invited, ...person }) => ({ ...person, joined: !invited, invited_until: invited ? now + invited : null, created: now - person.created, used: person.used && now - person.used }))
const ME = people[0]
const alerts = shop.alerts.map((alert) => ({ ...alert, sent: now - alert.sent }))
const agents = shop.agents.map((agent) => ({ ...agent, created: now - agent.created, used: now - agent.used }))
/** Everything that was done, about issues and not. */
const history = []
/** Releases that somebody told: { project, name, at }. */
const told = shop.releases.map(({ ago, ...release }) => ({ ...release, at: now - ago * HOUR }))
/** Releases that somebody removed, as “project name”. Errors don't bring them back, only a deploy does. */
const withdrawn = new Set()
const issues = []
const errors = []
let events = 0
let tell = () => {}
/** The release of the shop that is running. */
let running = shop.fresh.release

const random = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => byte.toString(16).padStart(2, '0')).join('')
const personOf = (name) => people.find((person) => person.name === name)
const projectOf = (id) => projects.find((project) => project.id === id)
const nameOf = (issue) => projectOf(issue.project)?.name ?? ''

/** Without a name it was Hematoma. */
function log({ at = Date.now(), who = '', agent = '', kind, did, text = '', issue = 0, project = 0 }) {
  history.push({ id: 0, at, member: who ? personOf(who).id : -1, who, agent, kind, did, text, issue, project })
}

// Issues. One that was merged has the one it went into as `home`.

function addIssue({ project, error, title, message, place, earlier }) {
  const issue = {
    id: issues.length + 1, project, title, message, place, level: error.level, first_seen: 0, last_seen: 0, count: 0, skipped: 0, resolved: null, fixed: 0, fixed_in: null, came_back: null,
    ignored: null, ignored_until: null, ignored_count: null, spiked: null, merged: 0, assignee: null, assigned_to: null, link: '', link_by_agent: 0,
  }
  issues.push({ issue, error, earlier, home: null, kept: [] })
  return issues.at(-1)
}

const homeOf = (id) => { const entry = issues[id - 1]; return entry?.home ?? entry }
const partsOf = (home) => issues.filter((entry) => entry === home || entry.home === home)
const keptOf = (home) => partsOf(home).flatMap((entry) => entry.kept).sort((a, b) => a.at - b.at || a.id - b.id)
const stepsOf = (home) => { const ids = partsOf(home).map((entry) => entry.issue.id); return history.filter((step) => ids.includes(step.issue)) }

/** As the server counts it: together with what was merged into it. */
function shown(home) {
  const parts = partsOf(home)
  return { ...home.issue, first_seen: Math.min(...parts.map((entry) => entry.issue.first_seen)), last_seen: Math.max(...parts.map((entry) => entry.issue.last_seen)), count: parts.reduce((sum, entry) => sum + entry.issue.count, 0), merged: parts.length - 1 }
}

const stateOf = ({ resolved, ignored }) => (resolved ? 'resolved' : ignored ? 'ignored' : 'open')
const open = { resolved: null, fixed: 0, fixed_in: null, came_back: null, ignored: null, ignored_until: null, ignored_count: null }

function addError(entry, at, release = entry.error.release) {
  const { issue } = entry
  issue.first_seen ||= at
  issue.last_seen = at
  issue.count += 1
  entry.kept.push({ entry, at, release })
}

// Releases

/** 1 if `a` is the newer version, -1 if `b` is, 0 if they are the same. */
function compare(a, b) {
  const [left, right] = [a, b].map((name) => name.match(/\d+/g).map(Number))
  const i = left.findIndex((part, at) => part !== right[at])
  return i < 0 ? 0 : Math.sign(left[i] - (right[i] ?? 0))
}

function labels(project, kind) {
  const found = new Map()
  const see = (name, at) => { const label = found.get(name) ?? { name, first_seen: at, last_seen: at }; found.set(name, { name, first_seen: Math.min(label.first_seen, at), last_seen: Math.max(label.last_seen, at) }) }
  for (const { entry, at, release } of errors) if (!entry.gone && (!project || entry.issue.project === project) && !(kind === 'release' && withdrawn.has(`${entry.issue.project} ${release}`))) see(kind === 'release' ? release : entry.error.environment, at)
  if (kind === 'release') for (const release of told) if (!project || release.project === project) see(release.name, release.at)
  return [...found.values()].sort((a, b) => b.first_seen - a.first_seen)
}
/** Whoever has the public key can send an error from a release 999, so once a deploy tells releases only those count. */
function newestRelease(project) {
  const names = told.filter((release) => release.project === project).map((release) => release.name)
  return (names.length ? names : labels(project, 'release').map((label) => label.name)).sort(compare).at(-1) ?? null
}

function seen(kept, valueOf) {
  const found = new Map()
  for (const error of kept) {
    const row = found.get(valueOf(error)) ?? { name: valueOf(error), first_seen: error.at, last_seen: error.at, count: 0 }
    found.set(row.name, { ...row, last_seen: error.at, count: row.count + 1 })
  }
  return [...found.values()].sort((a, b) => b.last_seen - a.last_seen)
}

// What is done to an issue: by `by`, at `at`.

const onGithub = ({ project, link, link_by_agent }) => { const { repo, github, github_sync } = projectOf(project); return github && github_sync && !link_by_agent && link.startsWith(`https://github.com/${repo}/issues/`) }
const span = (minutes) => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? 'an hour' : minutes < 48 * 60 ? `${Math.round(minutes / 60)} hours` : `${Math.round(minutes / 1440)} days`)

const ACTS = {
  comment: (home, { text }) => ({ kind: 'comment', did: 'wrote', text }),
  assign: ({ issue }, { to }, by) => {
    const person = to === 'me' ? personOf(by.who) : people.find((one) => String(one.id) === String(to) || one.name.toLowerCase() === String(to).toLowerCase())
    Object.assign(issue, { assignee: person?.id ?? null, assigned_to: person?.name ?? null })
    return { kind: 'assigned', did: !person ? 'assigned this to nobody' : person.name === by.who && !by.agent ? 'took this on' : `assigned this to ${person.name}` }
  },
  link: ({ issue }, { url }, by) => {
    Object.assign(issue, { link: url, link_by_agent: by.agent && url ? 1 : 0 })
    return { kind: 'linked', did: url ? `linked this to ${url}` : 'removed the link' }
  },
  resolve: (home, { in: wanted = '' }, { at }) => {
    const { issue } = home
    const newest = newestRelease(issue.project)
    const [fixed, fixed_in] = wanted === 'now' || (['', 'next'].includes(wanted) && !newest) ? [0, null]
      : wanted === 'next' ? [2, newest] : wanted ? [1, wanted]
        : [keptOf(home).some((error) => error.release === newest) ? 2 : 1, newest]
    Object.assign(issue, open, { resolved: at, fixed, fixed_in })
    return { kind: 'resolved', did: ['resolved this', `resolved this in ${fixed_in}`, `resolved this in the release after ${fixed_in}`][fixed], github: 'closed it on GitHub too' }
  },
  reopen: ({ issue }) => {
    const github = issue.resolved && 'opened it on GitHub too'
    Object.assign(issue, open)
    return { kind: 'reopened', did: 'opened this again', github }
  },
  ignore: (home, { minutes, count }, { at }) => {
    Object.assign(home.issue, open, { ignored: at, ignored_until: minutes ? at + minutes * MINUTE : null, ignored_count: count ? shown(home).count + count : null })
    return { kind: 'ignored', did: `ignored this${count ? ` until ${count} more errors` : minutes ? ` for ${span(minutes)}` : ''}` }
  },
  split: (_, __, ___, part) => { part.home = null; return { kind: 'split', did: 'made this an issue of its own again' } },
}

function act(id, what, body, { at = Date.now(), who = ME.name, agent } = {}) {
  const home = homeOf(id)
  if (!home || home.gone) return false
  const { github, ...step } = ACTS[what](home, body, { at, who, agent }, issues[id - 1])
  const about = { at, issue: what === 'split' ? id : home.issue.id, project: home.issue.project }
  log({ ...step, ...about, who, agent })
  if (github && onGithub(home.issue)) log({ ...about, kind: 'github', did: github })
  return true
}

function comeBack(home, release, at) {
  Object.assign(home.issue, open, { came_back: at })
  const about = { at, issue: home.issue.id, project: home.issue.project }
  log({ ...about, kind: 'came_back', did: `opened this again, because it came back in ${release}` })
  if (onGithub(home.issue)) log({ ...about, kind: 'github', did: 'opened it on GitHub too' })
}

// The shop until now

const all = shop.issues.map((made) => {
  const entry = addIssue(made)
  for (let hour = HOURS; hour >= 0; hour--) {
    const count = made.pattern(hour)
    const release = made.earlier && hour >= made.earlier[1] ? made.earlier[0] : made.error.release
    for (let i = 0; i < count; i++) addError(entry, Math.min(now - hour * HOUR - 90_000 + ((i * 7919) % 3000) * 100, now - 40_000), release)
  }
  entry.kept.sort((a, b) => a.at - b.at)
  Object.assign(entry.issue, { first_seen: entry.kept[0].at, last_seen: entry.kept.at(-1).at })
  return entry.kept
}).flat().sort((a, b) => a.at - b.at)
for (const error of all) error.id = errors.push(error)
for (const { ago, ...step } of shop.log) log({ ...step, at: now - ago * HOUR })
for (const [i, { steps, error }] of shop.issues.entries()) {
  for (const { ago, what, who, agent, ...body } of steps) {
    const at = now - ago * HOUR
    if (what === 'came_back') comeBack(issues[i], error.release, at)
    else act(i + 1, what, body, { at, who, agent })
  }
}
const inOrder = () => { history.sort((a, b) => a.at - b.at); history.forEach((step, i) => { step.id = i + 1 }) }
inOrder()

/** Ids stay, so that a comment can be removed by its own. */
const number = () => { for (const [i, step] of history.entries()) step.id ||= i + 1 }

function infoOf(error) {
  const home = error.entry.home ?? error.entry
  const kept = keptOf(home)
  const at = kept.indexOf(error)
  return { id: error.id, issue: home.issue.id, project: home.issue.project, at: error.at, newer: kept[at + 1]?.id ?? null, older: kept[at - 1]?.id ?? null }
}
/** Agents get it between marks, as from the server. The dashboard asks without them. */
function textOf(error, query) {
  const home = error.entry.home ?? error.entry
  const text = errorText(shown(home), stepsOf(home), nameOf(home.issue), infoOf(error), { ...error.entry.error, release: error.release })
  return query.get('marks') === 'no' ? text : asData(text)
}

function announce(event, issue) {
  tell({ id: ++events + 40, event, at: issue.last_seen, issue: issue.id, project: nameOf(issue), title: issue.title, level: issue.level, link: `${HOST}/#/issues/${issue.id}` })
}

function receive() {
  const known = issues.find((entry) => entry.error === shop.fresh)
  const entry = known ?? addIssue({ project: 1, error: shop.fresh, title: 'TypeError', message: 'shipping.zones is not iterable', place: 'costOf in src/shipping.ts' })
  const home = entry.home ?? entry
  const { resolved, fixed, fixed_in } = home.issue
  addError(entry, Date.now(), running)
  entry.kept.at(-1).id = errors.push(entry.kept.at(-1))
  if (!known) announce('issue.new', entry.issue)
  // An error of an old copy of the app says nothing about the fix.
  else if (resolved && (!fixed || compare(running, fixed_in) >= (fixed === 1 ? 0 : 1))) {
    comeBack(home, running, Date.now())
    number()
    announce('issue.came_back', shown(home))
  }
  return entry.issue
}

// Backups: one each night, and one when the button is pressed.

const backups = Array.from({ length: 7 }, (_, i) => {
  const at = new Date(now).setUTCHours(3, 0, 0, 0) - (new Date(now).getUTCHours() < 3 ? DAY : 0) - i * DAY
  return { at, size: 48_234_496 - i * 1_310_720 }
}).filter(({ at }) => at > STARTED).map(backup)
let backingUp = 0

function backup({ at, size }) {
  const [date, time] = new Date(at).toISOString().split(/[T.]/)
  return { at, name: `hematoma-${date}-${time.replaceAll(':', '')}.db`, size, place: 'folder', error: null }
}

function status() {
  if (backingUp && Date.now() > backingUp + 1500) {
    backups.unshift(backup({ at: backingUp, size: 48_234_496 }))
    backups.splice(7)
    backingUp = 0
  }
  return {
    version: '0.4.2', started: STARTED, database: { size: 48_234_496, free: 91_268_055_040 }, errors: { saved: errors.length, counted: 0, refused: 0 }, warnings: [],
    backups: { on: true, to: ['folder'], keep: 7, running: backingUp > 0, last: backups },
  }
}

const byName = (list) => list.toSorted((a, b) => a.name.localeCompare(b.name))
const missing = () => ({ status: 404, body: { error: 'There is no such thing' } })
const refused = (status, error) => ({ status, body: { error } })
const done = () => ({ status: 204 })
const ok = (body) => ({ status: 200, body })
function drop(list, id) {
  const at = list.findIndex((one) => one.id === id)
  if (at < 0) return missing()
  list.splice(at, 1)
  return done()
}
const forMe = (step) => log({ who: ME.name, ...step })
const acted = (what) => (id, body) => (act(id, what, body) ? done() : missing())
const invitation = (person) => {
  person.invited_until = Date.now() + 7 * DAY
  return { status: 201, body: { id: person.id, link: `/#/join/hmi_${random(24)}`, ends: person.invited_until } }
}

const ROUTES = {
  'GET me': () => ok({ owner: true, password: true, version: '0.4.2', id: ME.id, name: ME.name, agent: false, all: true }),
  'GET projects': () => ok(byName(projects)),
  'POST projects': (_, body) => {
    const known = projects.find((project) => project.name === body.name)
    if (known) return ok(known)
    const id = Math.max(0, ...projects.map((project) => project.id)) + 1
    const key = random(16)
    projects.push({ id, name: body.name, key, repo: '', hide: [], hide_usual: true, github: false, github_sync: true, created: Date.now(), upload: null, dsn: `https://${key}@errors.example.com/${id}` })
    forMe({ kind: 'project', did: `added the project ${body.name}`, project: id })
    return { status: 201, body: projects.at(-1) }
  },
  'DELETE projects/ID': (id) => {
    const project = projectOf(id)
    if (!project) return missing()
    for (const entry of issues) if (entry.issue.project === id) entry.gone = true
    forMe({ kind: 'project', did: `deleted the project ${project.name}`, project: id })
    return drop(projects, id)
  },
  'POST projects/ID/repo': (id, { repo }) => { projectOf(id).repo = repo; forMe({ kind: 'project', did: repo ? `set the repository to ${repo}` : 'removed the repository of the project', project: id }); return done() },
  'POST projects/ID/hide': (id, { names, usual }) => { Object.assign(projectOf(id), { hide: names, hide_usual: usual }); forMe({ kind: 'project', did: 'changed what is hidden in new errors', project: id }); return done() },
  'POST projects/ID/github': (id, { token, sync }) => {
    const project = projectOf(id)
    if (token !== undefined) project.github = token !== ''
    if (sync !== undefined) project.github_sync = sync
    forMe({ kind: 'project', did: token === undefined ? 'changed what goes to GitHub' : token ? 'set a token for GitHub' : 'removed the token for GitHub', project: id })
    return done()
  },
  'POST projects/ID/upload-key': (id) => { projectOf(id).upload = random(32); return { status: 201, body: { key: projectOf(id).upload } } },
  'GET projects/ID/uploads': () => ok([]),
  'DELETE projects/ID/releases': (id, _, query) => {
    const version = query.get('version')
    if (!labels(id, 'release').some((release) => release.name === version)) return missing()
    withdrawn.add(`${id} ${version}`)
    const at = told.findIndex((release) => release.project === id && release.name === version)
    if (at >= 0) told.splice(at, 1)
    // Any error opens again what was fixed in it.
    for (const { issue } of issues) if (issue.project === id && issue.fixed_in === version) Object.assign(issue, { fixed: 0, fixed_in: null })
    forMe({ kind: 'release', did: `removed the release ${version}`, project: id })
    return done()
  },
  'GET labels': (_, __, query) => ok({ releases: labels(Number(query.get('project')), 'release'), environments: labels(Number(query.get('project')), 'environment') }),
  'GET issues': (_, __, query) => {
    const wanted = (name) => query.get(name) ?? ''
    const project = Number(wanted('project'))
    const assignee = { '': () => true, me: (id) => id === ME.id, nobody: (id) => id === null }[wanted('assignee')] ?? ((id) => id === Number(wanted('assignee')))
    const found = issues.filter((entry) => !entry.gone && !entry.home).filter((home) => {
      const parts = partsOf(home)
      return stateOf(home.issue) === (wanted('state') || 'open') && (!project || home.issue.project === project) && assignee(home.issue.assignee)
        && (!wanted('environment') || parts.some((entry) => entry.error.environment === wanted('environment'))) && (!wanted('release') || keptOf(home).some((error) => error.release === wanted('release')))
        && parts.some(({ issue }) => `${issue.title} ${issue.message} ${issue.place}`.toLowerCase().includes(wanted('words').trim().toLowerCase()))
    })
    return ok({ issues: found.map(shown).sort((a, b) => b.last_seen - a.last_seen), more: false })
  },
  'GET issues/ID': (id) => {
    const home = homeOf(id)
    if (!home || home.gone) return missing()
    const kept = keptOf(home)
    const hours = new Map()
    for (const { at } of kept) hours.set(Math.floor(at / HOUR), (hours.get(Math.floor(at / HOUR)) ?? 0) + 1)
    const parts = partsOf(home).filter((entry) => entry !== home).map(({ issue }) => ({ id: issue.id, title: issue.title, message: issue.message, place: issue.place, count: issue.count }))
    return ok({
      issue: shown(home), hours: [...hours].map(([hour, count]) => ({ hour, count })), newest: kept.at(-1).id, parts, releases: seen(kept, (error) => error.release), newest_release: newestRelease(home.issue.project),
      environments: seen(kept, (error) => error.entry.error.environment), timeline: stepsOf(home),
    })
  },
  'GET issues/ID/text': (id, _, query) => ({ status: 200, text: textOf(keptOf(homeOf(id)).at(-1), query) }),
  'POST issues/ID/resolve': (id, body) => (act(id, 'resolve', body) ? ok({ note: opensWith(homeOf(id).issue) }) : missing()),
  'POST issues/ID/reopen': acted('reopen'),
  'POST issues/ID/ignore': acted('ignore'),
  'POST issues/ID/assign': acted('assign'),
  'POST issues/ID/comments': acted('comment'),
  'POST issues/ID/split': acted('split'),
  'POST issues/ID/link': (id, body) => (act(id, 'link', body) ? ok({ link: body.url }) : missing()),
  'POST issues/ID/github': (id) => {
    const { issue } = homeOf(id)
    const link = `https://github.com/${projectOf(issue.project).repo}/issues/${20 + id}`
    Object.assign(issue, { link, link_by_agent: 0 })
    forMe({ kind: 'linked', did: `made ${link}`, issue: issue.id, project: issue.project })
    return ok({ link })
  },
  'POST merge': (_, { issues: ids }) => {
    const homes = [...new Set(ids.map(homeOf))]
    if (new Set(homes.map((entry) => entry.issue.project)).size > 1) return refused(409, 'Only issues of the same project can be merged')
    const oldest = homes.reduce((first, entry) => (entry.issue.first_seen < first.issue.first_seen ? entry : first))
    const isOpen = homes.some((entry) => stateOf(entry.issue) === 'open')
    for (const home of homes) {
      if (home === oldest) continue
      if (!oldest.issue.link) Object.assign(oldest.issue, { link: home.issue.link, link_by_agent: home.issue.link_by_agent })
      if (!oldest.issue.assignee) Object.assign(oldest.issue, { assignee: home.issue.assignee, assigned_to: home.issue.assigned_to })
      for (const part of partsOf(home)) part.home = oldest
    }
    // An open one must not vanish into one that is resolved.
    if (isOpen && stateOf(oldest.issue) !== 'open') Object.assign(oldest.issue, open)
    forMe({ kind: 'merged', did: `merged the issues ${ids.join(', ')}`, issue: oldest.issue.id, project: oldest.issue.project })
    return ok({ id: oldest.issue.id })
  },
  'DELETE issues/ID': (id) => {
    const home = homeOf(id)
    for (const entry of partsOf(home)) entry.gone = true
    forMe({ kind: 'deleted', did: `deleted the issue ${id}`, issue: id, project: home.issue.project })
    return done()
  },
  'DELETE comments/ID': (id) => {
    const step = history.find((one) => one.id === id && one.kind === 'comment')
    if (!step) return missing()
    Object.assign(step, { kind: 'comment_removed', did: 'wrote a comment that was removed', text: '' })
    return done()
  },
  'GET errors/ID': (id) => {
    const error = errors[id - 1]
    if (!error || error.entry.gone) return missing()
    const trail = error.entry.error.breadcrumbs
    // What happened just before has to be just before.
    const breadcrumbs = trail && { values: trail.values.map((crumb, i, list) => ({ timestamp: (error.at - (list.length - i) * 4200) / 1000, ...crumb })) }
    return ok({ info: infoOf(error), error: { ...error.entry.error, release: error.release, ...(breadcrumbs && { breadcrumbs }) } })
  },
  'GET errors/ID/text': (id, _, query) => ({ status: 200, text: textOf(errors[id - 1], query) }),
  'GET search': (_, __, query) => {
    const who = query.get('for')
    const found = errors.filter(({ entry }) => !entry.gone && entry.error.user && [entry.error.user.id, entry.error.user.email].includes(who)).reverse()
    return ok({ errors: found.slice(0, PAGE).map((error) => ({ id: error.id, issue: (error.entry.home ?? error.entry).issue.id, at: error.at, title: error.entry.issue.title, message: error.entry.issue.message })), more: found.length > PAGE })
  },
  'GET people': (_, __, query) => ok(byName(people).filter((person) => person.joined && (person.all || person.projects.includes(Number(query.get('project'))) || !Number(query.get('project')))).map(({ id, name }) => ({ id, name }))),
  'GET members': () => ok(byName(people)),
  'POST members': (_, { name, owner = false, all: every = false, projects: some = [] }) => {
    if (personOf(name)) return refused(409, 'Somebody has this name already')
    people.push({ id: Math.max(...people.map((person) => person.id)) + 1, name, owner, joined: false, invited_until: null, created: Date.now(), used: null, all: owner || every, projects: owner || every ? [] : some })
    forMe({ kind: 'member', did: `invited ${name}${owner ? ' as an owner' : ''}` })
    return invitation(people.at(-1))
  },
  'POST members/ID': (id, { owner = false, all: every = false, projects: some = [] }) => {
    const person = people.find((one) => one.id === id)
    Object.assign(person, { owner, all: owner || every, projects: owner || every ? [] : some })
    forMe({ kind: 'member', did: `changed what ${person.name} may do` })
    return done()
  },
  'POST members/ID/invite': (id) => { const person = people.find((one) => one.id === id); forMe({ kind: 'member', did: `made a new link for ${person.name}` }); return invitation(person) },
  'DELETE members/ID': (id) => {
    const { name } = people.find((one) => one.id === id)
    for (const { issue } of issues) if (issue.assignee === id) Object.assign(issue, { assignee: null, assigned_to: null })
    for (const list of [agents, alerts]) for (const one of list.filter((each) => each.member === id)) drop(list, one.id)
    forMe({ kind: 'member', did: `removed ${name}` })
    return drop(people, id)
  },
  'POST invited': () => ok({ id: 4, name: 'Noor' }),
  'POST join': done,
  'POST login': done,
  'POST logout': done,
  'POST me/password': () => { forMe({ kind: 'member', did: 'changed their password' }); return done() },
  'GET log': (_, __, query) => {
    const before = Number(query.get('before')) || Infinity
    const project = Number(query.get('project'))
    const found = history.filter((step) => step.member >= 0 && step.id < before && (!project || step.project === project)).reverse()
    return ok({ entries: found.slice(0, PAGE).map((step) => ({ ...step, text: '' })), more: found.length > PAGE })
  },
  'GET status': () => ok(status()),
  'POST backup': () => {
    if (backingUp) return refused(409, 'A backup is running')
    backingUp = Date.now()
    forMe({ kind: 'backup', did: 'started a backup' })
    return { status: 202 }
  },
  'GET agents': () => ok(agents),
  'POST agents': () => ({ status: 201, body: { code: `hmc_${random(16)}`, ends: Date.now() + HOUR } }),
  'DELETE agents/ID': (id) => { forMe({ kind: 'agent', did: `removed the agent ${agents.find((agent) => agent.id === id).name}` }); return drop(agents, id) },
  'POST connect': (_, body) => {
    const token = `hma_${random(32)}`
    agents.push({ id: agents.length + 10, name: body.name, end: token.slice(-4), created: Date.now(), used: null, member: ME.id, who: ME.name })
    forMe({ kind: 'agent', did: `connected the agent ${body.name}` })
    return { status: 201, body: { token, address: HOST } }
  },
  'GET alerts': () => ok(alerts),
  'POST alerts': (_, body) => {
    const { host } = new URL(body.url)
    alerts.push({ id: alerts.length + 10, project: body.project, to: `${host}/…${body.url.slice(-4)}`, waiting: false, sent: Date.now(), error: null, by_agent: false, member: ME.id, who: ME.name })
    forMe({ kind: 'alert', did: `added an alert to ${host}`, project: body.project })
    return done()
  },
  'POST alerts/ID/test': (id) => { alerts.find((alert) => alert.id === id).sent = Date.now(); return done() },
  'DELETE alerts/ID': (id) => { forMe({ kind: 'alert', did: 'removed an alert', project: alerts.find((alert) => alert.id === id)?.project }); return drop(alerts, id) },
}

export function answer(method, path, body = {}) {
  const [name, query = ''] = path.split('?')
  const id = Number(name.match(/\d+/)?.[0] ?? 0)
  const route = ROUTES[`${method} ${name.replace(/\d+/, 'ID')}`]
  const said = route ? route(id, body, new URLSearchParams(query)) : missing()
  number()
  return said
}

if (typeof document !== 'undefined') {
  window.fetch = async (address, { method = 'GET', body } = {}) => {
    const { status, body: json, text } = answer(method, String(address).replace(/^\/v1\//, ''), body ? JSON.parse(body) : {})
    if (json === undefined && text === undefined) return new Response(null, { status })
    return new Response(text ?? JSON.stringify(json), { status, headers: { 'Content-Type': text ? 'text/plain; charset=utf-8' : 'application/json' } })
  }
  // The dashboard opens a coding agent with a link that has no page. Here the page around it shows the prompt instead.
  const click = HTMLAnchorElement.prototype.click
  let opened = () => {}
  HTMLAnchorElement.prototype.click = function () {
    if (this.protocol.startsWith('http')) return click.call(this)
    const { searchParams } = new URL(this.href)
    opened(searchParams.get('prompt') ?? searchParams.get('q') ?? searchParams.get('text'))
  }
  const redraw = () => {
    document.querySelector('#search')?.dispatchEvent(new Event('input'))
    if (location.hash.startsWith('#/issues/')) dispatchEvent(new HashChangeEvent('hashchange'))
  }
  const { name, who } = agents[0]
  window.demo = {
    throwError() { const issue = receive(); redraw(); return issue },
    release(version) { running = version; withdrawn.delete(`1 ${version}`); told.push({ project: 1, name: version, at: Date.now() }) },
    /** By the agent beside the dashboard. Says what opens it again. */
    resolve(id) { act(id, 'resolve', {}, { who, agent: name }); number(); redraw(); return opensWith(homeOf(id).issue) },
    list: (project) => listText(answer('GET', `issues?project=${projects.find((one) => one.name === project).id}`).body.issues),
    text: (id) => answer('GET', `issues/${id}/text`).text,
    show: (id) => { location.hash = `#/issues/${id}` },
    onEvent(listener) { tell = listener },
    onOpen(listener) { opened = listener },
  }
}
