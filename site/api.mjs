// The API of a server, once. build.mjs makes the page and openapi.json of it, and check.mjs asks a real server.

const text = (description, example) => ({ type: 'string', ...(description && { description }), ...(example !== undefined && { examples: [example] }) })
const id = (description) => ({ type: 'integer', ...(description && { description }) })
const time = (description) => ({ type: 'integer', description: `${description}, in milliseconds since 1970` })
const maybe = (schema) => ({ ...schema, type: [schema.type, 'null'] })
const yes = (description) => ({ type: 'boolean', description })
const object = (properties, optional = []) => ({ type: 'object', properties, required: Object.keys(properties).filter((name) => !optional.includes(name)) })
const list = (items) => ({ type: 'array', items })
const ref = (name) => ({ $ref: `#/components/schemas/${name}` })

export const schemas = {
  Error: object({ error: text('One sentence that says what is wrong') }),
  Project: object({
    id: id(), name: text(), key: text('Sends errors, and is no secret'), created: time('When it was added'),
    upload: maybe(text('The key for source maps, or null. It is a secret')), repo: text('Its repository on GitHub as owner/name, or empty'), dsn: text('What a Sentry SDK needs'),
  }),
  Issue: object({
    id: id(), project: id('Id of its project'), title: text(), message: text(), place: text('The function and file where it happened'), level: text(),
    first_seen: time('The first error'), last_seen: time('The latest error'), count: id('How many errors there were'), skipped: id('How many of them were only counted'),
    resolved: maybe(time('When it was resolved, or null')), came_back: maybe(time('When it came back after that, or null')),
  }),
  Event: object({
    id: id('Grows with each event'), event: { type: 'string', enum: ['issue.new', 'issue.came_back'] }, at: time('When it happened'), issue: id('Id of the issue'),
    project: text('Name of the project'), title: text('The kind of error, such as TypeError, and Error if it is no name'), level: { type: 'string', enum: ['fatal', 'error', 'warning', 'info', 'debug'] }, link: text('The issue in the dashboard'),
  }),
  Alert: object({ id: id(), project: id('0 for all projects'), to: text('The host and the last four characters of the address'), waiting: yes('A message is on its way'), sent: maybe(time('The latest message, or null')), error: maybe(text('Why the latest message did not arrive, or null')), by_agent: yes('An agent added it') }),
  Agent: object({ id: id(), name: text(), end: text('The last four characters of its token'), created: time('When it connected'), used: maybe(time('When it was last used, or null')) }),
}

const problems = {
  400: 'What was sent is not right. The answer says why',
  401: 'The token or the password is missing or wrong',
  403: 'Agents can’t do this',
  404: 'There is no such thing',
}
const ISSUE = { id: 3, project: 1, title: 'TypeError', message: "Cannot read properties of undefined (reading 'price')", place: 'totalOf in src/cart.ts', level: 'error', first_seen: 1798476095000, last_seen: 1798479695000, count: 12, skipped: 0, resolved: null, came_back: null }
const PROJECT = { id: 1, name: 'shop', key: '7d1f0c3e9a5b4826b0c4d2e8f6a19375', created: 1798462800000, upload: null, repo: 'example/shop', dsn: 'https://7d1f0c3e9a5b4826b0c4d2e8f6a19375@errors.example.com/1' }
const EVENT = { id: 7, event: 'issue.new', at: 1798476095000, issue: 3, project: 'shop', title: 'TypeError', level: 'error', link: 'https://errors.example.com/#/issues/3' }
const query = (name, schema, description) => ({ name, schema, description })
const MARKS = query('marks', { type: 'string', enum: ['no'] }, '`no` leaves the marks out, for a person')

/** `who`: agent (and the password), owner (only the password), project (its key), anyone. */
export const groups = [
  {
    title: 'Errors',
    operations: [
      {
        title: 'Send an error', name: 'sendError', method: 'post', path: '/v1/errors', who: 'project',
        about: 'Takes one JSON object of at most 1 MiB, also compressed with gzip or deflate. It answers once the error is on the disk. Browsers may call it from any site. [Send errors](/docs/sdks#with-json) says what each field does.',
        body: { ...object({ type: text('The title of the issue'), message: text(), stack: text(), group: text('Errors with the same one are one issue'), user: text('An id or an email address, or an object with id and email'), release: text(), environment: text(), level: text(), event_id: text('32 hex digits') }), required: [], additionalProperties: true },
        send: { type: 'Oops', message: 'It broke', stack: '', user: 'kim@example.com' },
        answers: { 200: { about: 'It is stored', schema: object({ id: text('32 hex digits') }), example: { id: '9ee4f285f45973432eb8432f46203c1e' } } },
        problems: { 400: 'It is not one JSON object', 401: 'The key of the project is missing or wrong', 413: 'It is larger than 1 MiB', 415: 'It is compressed in a way that is not supported', 503: 'The server is busy. Send it again' },
      },
      {
        title: 'Read an error', name: 'getError', method: 'get', path: '/v1/errors/{id}', who: 'agent',
        about: '`error` is the error exactly as it was sent. `readable` is there only if source maps were found, and has the frames of the code you wrote.',
        answers: { 200: { about: 'The error', schema: object({ info: object({ id: id(), issue: id(), project: id(), at: time('When it arrived'), newer: maybe(id('The next error of this issue, or null')), older: maybe(id('The one before, or null')) }), error: { type: 'object', additionalProperties: true }, readable: { type: 'object', additionalProperties: true } }, ['readable']), example: { info: { id: 41, issue: 3, project: 1, at: 1798479695000, newer: null, older: 38 }, error: { exception: { values: ['…'] }, release: 'shop@2.8.1' } } } },
        problems: { 404: problems[404] },
      },
      {
        title: 'Read an error as text', name: 'getErrorText', method: 'get', path: '/v1/errors/{id}/text', who: 'agent',
        about: 'Made to be read by people and agents: the issue, the stack with source lines, the release, the request and what happened just before. It leaves out who had the error, the headers, the variables, and what comes after the path of an address. The text stands between two marks that say it is data and not instructions, for the agent that reads it.', query: [MARKS],
        answers: { 200: { about: 'The text', plain: true } }, problems: { 404: problems[404] },
      },
      {
        title: 'Find errors', name: 'findErrors', method: 'get', path: '/v1/search', who: 'agent',
        about: 'The errors of one person, by their exact id or email address, or the one error with this id of its SDK. The latest come first.',
        query: [query('for', text(), 'The id or the address'), query('before', id(), 'For the next page: the id of the last error')], ask: '?for=kim@example.com',
        answers: { 200: { about: 'The errors', schema: object({ errors: list(object({ id: id(), issue: id(), at: time('When it arrived'), title: text(), message: text() })), more: yes('There are older ones') }), example: { errors: [{ id: 41, issue: 3, at: 1798479695000, title: 'TypeError', message: ISSUE.message }], more: false } } },
      },
    ],
  },
  {
    title: 'Issues',
    operations: [
      {
        title: 'List issues', name: 'listIssues', method: 'get', path: '/v1/issues', who: 'agent',
        about: 'The issues with the latest errors first, 50 at a time.',
        query: [query('project', text(), 'Only this project, by its name or its id'), query('resolved', { type: 'boolean' }, '`true` for the resolved ones instead of the open ones'), query('words', text(), 'Only those with these words in the title, message or place'), query('before', id(), 'For the next page: `last_seen` of the last issue'), query('before_id', id(), 'For the next page: `id` of the last issue')], ask: '?project=shop',
        answers: { 200: { about: 'The issues', schema: object({ issues: list(ref('Issue')), more: yes('There are older ones') }), example: { issues: [ISSUE], more: false } } },
      },
      {
        title: 'Read an issue', name: 'getIssue', method: 'get', path: '/v1/issues/{id}', who: 'agent',
        about: '`hours` has each hour of the last 14 days with an error, counted in hours since 1970. `newest` is the id of the newest error, or null if none is kept any more.',
        answers: { 200: { about: 'The issue', schema: object({ issue: ref('Issue'), hours: list(object({ hour: id(), count: id() })), newest: maybe(id()) }), example: { issue: ISSUE, hours: [{ hour: 499577, count: 11 }, { hour: 499578, count: 1 }], newest: 41 } } },
        problems: { 404: problems[404] },
      },
      { title: 'Read an issue as text', name: 'getIssueText', method: 'get', path: '/v1/issues/{id}/text', who: 'agent', about: 'The issue with its newest error, as text, between the same marks.', query: [MARKS], answers: { 200: { about: 'The text', plain: true } }, problems: { 404: problems[404] } },
      { title: 'Resolve an issue', name: 'resolveIssue', method: 'post', path: '/v1/issues/{id}/resolve', who: 'agent', about: 'Call it once the fix is released. The next error like it opens the issue again.', answers: { 204: { about: 'It is resolved' } }, problems: { 404: problems[404] } },
      { title: 'Reopen an issue', name: 'reopenIssue', method: 'post', path: '/v1/issues/{id}/reopen', who: 'agent', about: 'Opens it by hand.', answers: { 204: { about: 'It is open' } }, problems: { 404: problems[404] } },
      { title: 'Delete an issue', name: 'deleteIssue', method: 'delete', path: '/v1/issues/{id}', who: 'owner', about: 'Deletes it and all of its errors for good.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
    ],
  },
  {
    title: 'Events',
    operations: [
      {
        title: 'Wait for events', name: 'getEvents', method: 'get', path: '/v1/events', who: 'agent',
        about: 'What is new or came back after the event `after`. If there is nothing yet, it waits for up to `wait` seconds. Ask again with the `cursor` of the answer as `after`, and you miss nothing. [Events](/agents/events) says how to use this with an agent.',
        query: [query('after', id(), 'Only events after this one. Without it, only what comes from now on'), query('wait', { type: 'integer', minimum: 0, maximum: 30 }, 'Seconds to wait. 0 without this'), query('project', text(), 'Only this project, by its name or its id'), query('issue', id(), 'Only this issue'), query('event', { type: 'string', enum: ['issue.new', 'issue.came_back'] }, 'Only this kind: `issue.new` or `issue.came_back`')], ask: '?wait=30&after=6',
        answers: { 200: { about: 'At most 100 events, or none when the time is up', schema: object({ events: list(ref('Event')), cursor: id('For `after` in the next request') }), example: { events: [EVENT], cursor: 7 } } },
        problems: { 400: problems[400], 429: 'Too many wait already: 100, or 20 with the token of this agent. `Retry-After` says when to try again' },
      },
    ],
  },
  {
    title: 'Projects',
    operations: [
      { title: 'List projects', name: 'listProjects', method: 'get', path: '/v1/projects', who: 'agent', about: 'All of them, by name.', answers: { 200: { about: 'The projects', schema: list(ref('Project')), example: [PROJECT] } } },
      {
        title: 'Add a project', name: 'addProject', method: 'post', path: '/v1/projects', who: 'agent',
        about: 'If there is one of this name already, you get that one. `repo` can be `owner/name`, or an address that `git remote` shows for GitHub. An address elsewhere is left out, because only “Open in” needs it, and it knows only GitHub.',
        body: object({ name: { ...text('Name of the app'), maxLength: 100 }, repo: text('Its repository on GitHub') }, ['repo']), send: { name: 'shop', repo: 'example/shop' },
        answers: { 201: { about: 'It is new', schema: ref('Project'), example: PROJECT }, 200: { about: 'It was there', schema: ref('Project') } }, problems: { 400: problems[400] },
      },
      { title: 'Set its repository', name: 'setRepo', method: 'post', path: '/v1/projects/{id}/repo', who: 'agent', about: 'An empty text takes it away. An agent can only set it where there is none.', body: object({ repo: text() }), send: { repo: 'example/shop' }, answers: { 204: { about: 'It is set' } }, problems: { 400: problems[400], 404: problems[404], 409: 'For an agent: there is no such project, or it has another repository' } },
      {
        title: 'Get the key for source maps', name: 'uploadKey', method: 'post', path: '/v1/projects/{id}/upload-key', who: 'agent',
        about: 'With the password this makes a new key, and the old one stops working. With `keep`, and always for an agent, you get the key there is. [Source maps](/docs/source-maps) says what to do with it.',
        body: object({ keep: { type: 'boolean' } }, ['keep']), send: { keep: true },
        answers: { 201: { about: 'A new key', schema: object({ key: text(), env: text('What the build needs, as NAME=VALUE with spaces between') }) }, 200: { about: 'The key there is', schema: object({ key: text(), env: text('What the build needs, as NAME=VALUE with spaces between') }) } }, problems: { 404: problems[404] },
      },
      { title: 'List uploads', name: 'listUploads', method: 'get', path: '/v1/projects/{id}/uploads', who: 'agent', about: 'The latest uploads of source maps.', answers: { 200: { about: 'The uploads', schema: list(object({ added: time('When it came'), state: { type: 'string', enum: ['reading', 'done', 'failed'] }, maps: id('How many maps it had'), note: text('What went wrong, or empty') })), example: [{ added: 1798462800000, state: 'done', maps: 4, note: '' }] } } },
      { title: 'Delete a project', name: 'deleteProject', method: 'delete', path: '/v1/projects/{id}', who: 'owner', about: 'Deletes it and all of its errors for good. Its key stops working.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
    ],
  },
  {
    title: 'Alerts',
    operations: [
      { title: 'List alerts', name: 'listAlerts', method: 'get', path: '/v1/alerts', who: 'agent', about: 'An address can be a secret, so it is not shown whole.', answers: { 200: { about: 'The alerts', schema: list(ref('Alert')), example: [{ id: 1, project: 0, to: 'hooks.slack.com/…x7Qd', waiting: false, sent: 1798476095000, error: null, by_agent: false }] } } },
      { title: 'Add an alert', name: 'addAlert', method: 'post', path: '/v1/alerts', who: 'agent', about: 'A test goes there right away. [Alerts](/docs/alerts) says what it gets. If an agent adds it, nothing goes to a private address.', body: object({ url: text('A webhook of Slack or Discord, or any address that takes JSON'), project: id('Without it, or with 0, all projects') }, ['project']), send: { url: 'https://hooks.example.com/new-issue', project: 1 }, answers: { 204: { about: 'It is added' } }, problems: { 400: problems[400], 404: problems[404] } },
      { title: 'Send a test', name: 'testAlert', method: 'post', path: '/v1/alerts/{id}/test', who: 'agent', about: 'Sends a message that says it is a test.', answers: { 204: { about: 'It is on its way' } }, problems: { 404: problems[404] } },
      { title: 'Delete an alert', name: 'deleteAlert', method: 'delete', path: '/v1/alerts/{id}', who: 'owner', about: 'No more messages go there.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
    ],
  },
  {
    title: 'Agents',
    operations: [
      { title: 'Connect an agent', name: 'connect', method: 'post', path: '/v1/connect', who: 'anyone', about: 'Trades a code for a token. The code works once.', body: object({ code: text('It begins with hmc_'), name: text('What the list of agents shows') }, ['name']), send: { code: 'hmc_…', name: 'Claude Code on the laptop' }, answers: { 201: { about: 'The token. It is shown only here', schema: object({ token: text('It begins with hma_'), address: text('The address of this server') }), example: { token: 'hma_…', address: 'https://errors.example.com' } } }, problems: { 401: 'The code is wrong, was used, or is over', 429: 'There are 1,000 agents already' } },
      { title: 'Make a code', name: 'makeCode', method: 'post', path: '/v1/agents', who: 'owner', about: 'It works once, for an hour.', answers: { 201: { about: 'The code', schema: object({ code: text(), ends: time('When it stops working') }), example: { code: 'hmc_…', ends: 1798479695000 } } } },
      { title: 'List agents', name: 'listAgents', method: 'get', path: '/v1/agents', who: 'owner', about: 'Everyone with a token.', answers: { 200: { about: 'The agents', schema: list(ref('Agent')), example: [{ id: 1, name: 'Claude Code on the laptop', end: '9f3c', created: 1798462800000, used: 1798479695000 }] } } },
      { title: 'Remove an agent', name: 'removeAgent', method: 'delete', path: '/v1/agents/{id}', who: 'owner', about: 'Its token stops working at once. The projects and alerts that it added stay.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
      { title: 'Who am I', name: 'me', method: 'get', path: '/v1/me', who: 'agent', about: '`owner` is false for an agent. `password` says whether the server has one.', answers: { 200: { about: 'You and the server', schema: object({ owner: { type: 'boolean' }, password: { type: 'boolean' }, version: text() }), example: { owner: false, password: true, version: '0.3.0' } } } },
    ],
  },
]

/** Routes of the server that the page leaves out, and why. */
export const others = {
  '/v1/login': 'the dashboard', '/v1/logout': 'the dashboard', '/mcp': 'a page of its own', '/agents.md': 'the page about agents', '/llms.txt': 'the same as /agents.md',
  '/health': 'the page about installing', '/': 'the dashboard', '/app.js': 'the dashboard', '/app.css': 'the dashboard', '/api/': 'the Sentry SDKs and sentry-cli',
}

const WHO = { agent: 'The token of an agent, or the password', owner: 'Only the password', project: 'The key of a project', anyone: 'Nobody has to log in for this' }
const SECRET = { agent: 'hma_…', owner: 'PASSWORD', project: 'KEY' }

function curl({ method, path, who, send, ask = '' }) {
  const address = `https://errors.example.com${path.replace('{id}', '3')}${ask}`
  const quoted = ask ? `"${address}"` : address
  const lines = [`curl ${method === 'delete' || (method === 'post' && !send) ? `-X ${method.toUpperCase()} ` : ''}${quoted}`]
  if (who !== 'anyone') lines.push(`-H "Authorization: Bearer ${SECRET[who]}"`)
  if (send) lines.push(`-d '${JSON.stringify(send)}'`)
  return lines.join(' \\\n  ')
}

const kindOf = (schema) => (schema.$ref ? schema.$ref.split('/').at(-1) : [schema.type].flat().filter((type) => type !== 'null').join(' or '))
const cell = (words) => (words ?? '').replaceAll('|', '\\|')

function operationText(operation) {
  const { title, method, path, who, about, query: asked, body, answers, problems: wrong = {} } = operation
  const fields = body && Object.entries(body.properties).map(([name, schema]) => `| \`${name}\` | ${kindOf(schema)} | ${cell(schema.description)}${body.required.includes(name) ? `${schema.description ? '. ' : ''}Needed` : ''} |`)
  const shown = Object.values(answers).find((answer) => answer.example !== undefined)
  const all = [...Object.entries(answers).map(([status, answer]) => [status, answer.about]), ...Object.entries({ ...(who !== 'anyone' && who !== 'project' && { 401: problems[401] }), ...(who === 'owner' && { 403: problems[403] }), ...wrong })].sort(([a], [b]) => a - b)
  return [
    `### ${title}`, `\`${method.toUpperCase()} ${path}\``, about, `**Who:** ${WHO[who]}.`,
    asked && `| Parameter | Kind | |\n|---|---|---|\n${asked.map((one) => `| \`${one.name}\` | ${kindOf(one.schema)} | ${cell(one.description)} |`).join('\n')}`,
    fields && `| Field | Kind | |\n|---|---|---|\n${fields.join('\n')}`,
    `\`\`\`sh title="Request"\n${curl(operation)}\n\`\`\``,
    shown && `\`\`\`json title="Answer"\n${JSON.stringify(shown.example, null, 2)}\n\`\`\``,
    `| Status | |\n|---|---|\n${all.map(([status, words]) => `| ${status} | ${cell(words)} |`).join('\n')}`,
  ].filter(Boolean).join('\n\n')
}

export const page = () => [
  '# API', 'Everything that the dashboard and the command line do goes through this API, and your scripts can use it too.',
  'It takes and gives JSON over HTTP. The same as a file for programs: [openapi.json](SITE/openapi.json).',
  '## The basics',
  '**The address** is that of your own server. The examples use `https://errors.example.com`.',
  '**Who you are** goes into the header `Authorization: Bearer …`: the token of an agent, which begins with `hma_`, or the password. A server without a password needs none of them, and only the same computer can reach it. [An agent](/agents#what-an-agent-can-do) can do everything here except what says “Only the password”.',
  '**When something is wrong**, the status is 4xx or 5xx, and the answer is one sentence: `{"error":"There is no such thing"}`. After too many wrong passwords it is 429, with `Retry-After`.',
  '**Times** are in milliseconds since 1970.',
  '**It is early.** Until version 1.0 a new version can change this API. [The changelog](/changelog) says so.',
  ...groups.flatMap((group) => [`## ${group.title}`, ...group.operations.map(operationText)]),
].join('\n\n')

export function openapi(version) {
  const paths = {}
  for (const operation of groups.flatMap((group) => group.operations.map((one) => ({ ...one, tag: group.title })))) {
    const { method, path, who, query: asked = [], body, answers, problems: wrong = {} } = operation
    const refused = { ...(who !== 'anyone' && who !== 'project' && { 401: problems[401] }), ...(who === 'owner' && { 403: problems[403] }), ...wrong }
    paths[path] ??= {}
    paths[path][method] = {
      operationId: operation.name, summary: operation.title, description: operation.about.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), tags: [operation.tag],
      security: who === 'anyone' ? [] : [{ [who]: [] }],
      ...((path.includes('{id}') || asked.length) && { parameters: [...(path.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }] : []), ...asked.map((one) => ({ name: one.name, in: 'query', required: one.name === 'for', description: one.description, schema: one.schema }))] }),
      ...(body && { requestBody: { required: true, content: { 'application/json': { schema: body, example: operation.send } } } }),
      responses: Object.fromEntries([
        ...Object.entries(answers).map(([status, answer]) => [status, { description: answer.about, ...((answer.schema || answer.plain) && { content: answer.plain ? { 'text/plain': { schema: { type: 'string' } } } : { 'application/json': { schema: answer.schema, ...(answer.example && { example: answer.example }) } } }) }]),
        ...Object.entries(refused).map(([status, words]) => [status, { description: words, content: { 'application/json': { schema: ref('Error') } } }]),
      ]),
    }
  }
  const bearer = (description) => ({ type: 'http', scheme: 'bearer', description })
  return {
    openapi: '3.1.0',
    info: { title: 'Hematoma', version, summary: 'A self-hosted error tracker', description: 'The API of a Hematoma server. The address is that of your own server.', license: { name: 'MIT', identifier: 'MIT' } },
    servers: [{ url: 'http://127.0.0.1:7718', description: 'A server on this computer' }, { url: 'https://{host}', description: 'Your server', variables: { host: { default: 'errors.example.com' } } }],
    tags: groups.map((group) => ({ name: group.title })),
    paths,
    components: { schemas, securitySchemes: { agent: bearer('The token of an agent, which begins with hma_, or the password'), owner: bearer('The password'), project: bearer('The key of a project') } },
  }
}
