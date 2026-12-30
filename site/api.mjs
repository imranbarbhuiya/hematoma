// The API of a server, once. build.mjs makes the page and openapi.json of it, and check.mjs asks a real server.

const text = (description, example) => ({ type: 'string', ...(description && { description }), ...(example !== undefined && { examples: [example] }) })
const id = (description) => ({ type: 'integer', ...(description && { description }) })
const time = (description) => ({ type: 'integer', description: `${description}, in milliseconds since 1970` })
const maybe = (schema) => ({ ...schema, type: [schema.type, 'null'] })
const yes = (description) => ({ type: 'boolean', description })
const object = (properties, optional = []) => ({ type: 'object', properties, required: Object.keys(properties).filter((name) => !optional.includes(name)) })
const list = (items) => ({ type: 'array', items })
const ref = (name) => ({ $ref: `#/components/schemas/${name}` })

const EVENTS = ['issue.new', 'issue.came_back', 'issue.spiking']
const DEEDS = ['comment', 'comment_removed', 'resolved', 'reopened', 'ignored', 'merged', 'split', 'assigned', 'linked', 'deleted', 'project', 'release', 'alert', 'agent', 'member', 'signed_in', 'backup', 'github', 'spiking', 'woke', 'came_back']

export const schemas = {
  Error: object({ error: text('One sentence that says what is wrong'), accounts: yes('Only with 401: people can log in with a name') }, ['accounts']),
  Project: object({
    id: id(), name: text(), key: text('Sends errors, and is no secret'), created: time('When it was added'),
    upload: maybe(text('The key for source maps and debug files, or null. It is a secret')), repo: text('Its repository on GitHub as owner/name, or empty'), dsn: text('What a Sentry SDK needs'),
    hide: list(text('The name of a field that this project hides, besides the usual ones')), hide_usual: yes('The usual secrets are hidden'), github: yes('It has a token for GitHub'), github_sync: yes('Resolving closes the linked issue on GitHub too'),
  }),
  Issue: object({
    id: id(), project: id('Id of its project'), title: text(), message: text(), place: text('The function and file where it happened'), level: text(),
    first_seen: time('The first error'), last_seen: time('The latest error'), count: id('How many errors there were'), skipped: id('How many of them were only counted'),
    resolved: maybe(time('When it was resolved, or null')), fixed: { type: 'integer', enum: [0, 1, 2], description: 'Which error opens it again: 0 any, 1 one from `fixed_in` or newer, 2 one from a release after `fixed_in`' },
    fixed_in: maybe(text('The release it was resolved in, or null')), came_back: maybe(time('When it came back after that, or null')),
    ignored: maybe(time('Since when it is ignored, or null')), ignored_until: maybe(time('Until when, or null')), ignored_count: maybe(id('Until it has this many errors, or null')), spiked: maybe(time('When it last had far more errors than usual, or null')),
    merged: id('How many issues were merged into it'), assignee: maybe(id('Id of the person it is assigned to, or null')), assigned_to: maybe(text('Their name, or null')), link: text('The issue, pull request or page where the work goes on, or empty'), link_by_agent: { type: 'integer', enum: [0, 1], description: '1 if an agent chose the link' },
  }),
  Seen: object({ name: text(), first_seen: time('The first error from there'), last_seen: time('The latest'), count: id('How many errors of this issue') }),
  Deed: object({
    id: id(), at: time('When it was done'), member: id('Id of the person, 0 for the password of the server, -1 for Hematoma itself'), who: text('Their name then'), agent: text('The agent that did it for them, or empty'),
    kind: { type: 'string', enum: DEEDS }, did: text('Goes on after the name, as in “resolved this in shop@2.9.0”'), text: text('What a comment says, or empty'), issue: id('0 if it is about no issue'), project: id('0 if it is about no project'),
  }),
  Event: object({
    id: id('Grows with each event'), event: { type: 'string', enum: EVENTS }, at: time('When it happened'), issue: id('Id of the issue'),
    project: text('Name of the project'), title: text('The kind of error, such as TypeError, and Error if it is no name'), level: { type: 'string', enum: ['fatal', 'error', 'warning', 'info', 'debug'] }, link: text('The issue in the dashboard'),
  }),
  Alert: object({ id: id(), project: id('0 for all projects'), to: text('The host and the last four characters of the address'), waiting: yes('A message is on its way'), sent: maybe(time('The latest message, or null')), error: maybe(text('Why the latest message did not arrive, or null')), by_agent: yes('Somebody else than an owner in person added it, so nothing goes to a private address'), member: id('Id of the person who added it, or whose agent did, and 0 for the password of the server'), who: text('Their name, or empty') }),
  Agent: object({ id: id(), name: text(), end: text('The last four characters of its token'), created: time('When it connected'), used: maybe(time('When it was last used, or null')), member: id('Id of the person it works for, 0 for the password of the server'), who: text('Their name, or empty') }),
  Member: object({
    id: id(), name: text(), owner: yes('May do everything'), joined: yes('Has chosen a password'), invited_until: maybe(time('Until when the latest link works, or null')), created: time('When they were invited'), used: maybe(time('When they were last here, or null')),
    all: yes('Sees all projects'), projects: list(id('Id of a project they see. Empty if they see all')),
  }),
  Invitation: object({ id: id('Id of the person'), link: text('What to add to the address of the server. It works once'), ends: time('When it stops working') }),
  Status: object({
    version: text(), started: time('When the server started'), database: object({ size: id('Bytes'), free: maybe(id('Bytes that are free on its disk, or null if that is not known')) }),
    errors: object({ saved: id(), counted: id('Only counted, because too many came within an hour'), refused: id('Turned away') }),
    warnings: list(object({ kind: { type: 'string', enum: ['disk', 'writes', 'refused', 'limit', 'alert', 'backup'] }, about: text(), text: text('One sentence'), since: time('Since when') })),
    backups: object({ on: { type: 'boolean' }, to: list({ type: 'string', enum: ['folder', 's3'] }), keep: id('How many are kept'), running: { type: 'boolean' }, last: list(object({ at: time('When it was made'), name: text(), size: id('Bytes'), place: { type: 'string', enum: ['folder', 's3'] }, error: maybe(text('Why it failed, or null')) })) }),
  }),
}

const problems = {
  400: 'What was sent is not right. The answer says why',
  401: 'The token or the password is missing or wrong',
  403: 'An agent, or somebody who is no owner, asked',
  404: 'There is no such thing',
}
const ISSUE = { id: 3, project: 1, title: 'TypeError', message: "Cannot read properties of undefined (reading 'price')", place: 'totalOf in src/cart.ts', level: 'error', first_seen: 1798476095000, last_seen: 1798479695000, count: 12, skipped: 0, resolved: null, fixed: 0, fixed_in: null, came_back: null, ignored: null, ignored_until: null, ignored_count: null, spiked: null, merged: 0, assignee: 2, assigned_to: 'Kim', link: '', link_by_agent: 0 }
const PROJECT = { id: 1, name: 'shop', key: '7d1f0c3e9a5b4826b0c4d2e8f6a19375', created: 1798462800000, upload: null, repo: 'example/shop', dsn: 'https://7d1f0c3e9a5b4826b0c4d2e8f6a19375@errors.example.com/1', hide: ['iban'], hide_usual: true, github: false, github_sync: true }
const EVENT = { id: 7, event: 'issue.new', at: 1798476095000, issue: 3, project: 'shop', title: 'TypeError', level: 'error', link: 'https://errors.example.com/#/issues/3' }
const SEEN = { name: 'shop@2.9.0', first_seen: 1798476095000, last_seen: 1798479695000 }
const DEED = { id: 12, at: 1798478000000, member: 2, who: 'Kim', agent: 'Claude Code', kind: 'comment', did: 'wrote', text: 'A product that was deleted is still in old carts.', issue: 3, project: 1 }
const query = (name, schema, description) => ({ name, schema, description })
const MARKS = query('marks', { type: 'string', enum: ['no'] }, '`no` leaves the marks out, for a person')

/** `who`: agent (everybody, and their agents), all (the same, if they see all projects), person (no agents), owner (in person), project (its key), anyone. */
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
        about: '`error` is the error exactly as it was sent. `readable` is there only if a source map or debug file was found, and has the frames of the code you wrote.',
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
        query: [query('project', text(), 'Only this project, by its name or its id'), query('state', { type: 'string', enum: ['open', 'resolved', 'ignored'] }, '`open` without this'), query('environment', text(), 'Only with errors from this environment'), query('release', text(), 'Only with errors from this release'), query('assignee', text(), 'Only of this person, by name or id. `me` and `nobody` work too'), query('words', text(), 'Only those with these words in the title, message or place'), query('before', id(), 'For the next page: `last_seen` of the last issue'), query('before_id', id(), 'For the next page: `id` of the last issue')], ask: '?project=shop',
        answers: { 200: { about: 'The issues', schema: object({ issues: list(ref('Issue')), more: yes('There are older ones') }), example: { issues: [ISSUE], more: false } } }, problems: { 400: problems[400] },
      },
      {
        title: 'Read an issue', name: 'getIssue', method: 'get', path: '/v1/issues/{id}', who: 'agent',
        about: '`hours` has each hour of the last 14 days with an error, counted in hours since 1970. `newest` is the id of the newest error, or null if none is kept any more. `parts` are the issues that were merged into it, `releases` and `environments` say where its errors came from, and `timeline` says what was done about it, the first first. The id of an issue that was merged answers with the one it went into.',
        answers: { 200: { about: 'The issue', schema: object({
          issue: ref('Issue'), hours: list(object({ hour: id(), count: id() })), newest: maybe(id()), parts: list(object({ id: id(), title: text(), message: text(), place: text(), count: id() })),
          releases: list(ref('Seen')), newest_release: maybe(text('The newest release of the project, or null')), environments: list(ref('Seen')), timeline: list(ref('Deed')),
        }), example: { issue: ISSUE, hours: [{ hour: 499577, count: 11 }, { hour: 499578, count: 1 }], newest: 41, parts: [], releases: [{ ...SEEN, count: 12 }], newest_release: 'shop@2.9.0', environments: [{ ...SEEN, name: 'production', count: 12 }], timeline: [DEED] } } },
        problems: { 404: problems[404] },
      },
      { title: 'Read an issue as text', name: 'getIssueText', method: 'get', path: '/v1/issues/{id}/text', who: 'agent', about: 'The issue with what was done about it and its newest error, as text, between the same marks.', query: [MARKS], answers: { 200: { about: 'The text', plain: true } }, problems: { 404: problems[404] } },
      {
        title: 'Resolve an issue', name: 'resolveIssue', method: 'post', path: '/v1/issues/{id}/resolve', who: 'agent',
        about: 'Without `in`, Hematoma looks at the releases it knows, so that an error from an old copy of the app does not open the issue again. [Work on issues](/docs/issues#resolve) says how.',
        body: object({ in: text('A release, `next` for the one after the newest, or `now` if any error may open it again') }, ['in']), send: { in: 'shop@2.9.0' },
        answers: { 200: { about: 'It is resolved. `note` says what opens it again', schema: object({ note: text() }), example: { note: 'It opens again with an error from shop@2.9.0 or a newer release' } } }, problems: { 400: 'An agent named a release that is not known', 404: problems[404] },
      },
      { title: 'Reopen an issue', name: 'reopenIssue', method: 'post', path: '/v1/issues/{id}/reopen', who: 'agent', about: 'Also takes back that it is ignored.', answers: { 204: { about: 'It is open' } }, problems: { 404: problems[404] } },
      {
        title: 'Ignore an issue', name: 'ignoreIssue', method: 'post', path: '/v1/issues/{id}/ignore', who: 'agent',
        about: 'Nobody is told about it, and its errors are still counted. Give `minutes` or `count`, or none of them to ignore it until somebody opens it. An agent has to give one: at most 7 days or 10,000 errors.',
        body: object({ minutes: { type: 'integer', minimum: 1, maximum: 527_040, description: 'For this long' }, count: { type: 'integer', minimum: 1, maximum: 1_000_000_000, description: 'Until this many more errors' } }, ['minutes', 'count']), send: { minutes: 1440 },
        answers: { 204: { about: 'It is ignored' } }, problems: { 400: problems[400], 404: problems[404] },
      },
      { title: 'Assign an issue', name: 'assignIssue', method: 'post', path: '/v1/issues/{id}/assign', who: 'agent', about: 'To a person who sees the project.', body: object({ to: text('A name or an id, `me`, or `nobody`') }), send: { to: 'Kim' }, answers: { 204: { about: 'It is assigned' } }, problems: { 400: 'Nobody of this name sees the project', 404: problems[404] } },
      { title: 'Comment on an issue', name: 'commentIssue', method: 'post', path: '/v1/issues/{id}/comments', who: 'agent', about: 'It goes into the history of the issue, and into its text for the next one who reads it.', body: object({ text: { ...text('Plain text'), minLength: 1, maxLength: 10_000 } }), send: { text: 'A product that was deleted is still in old carts.' }, answers: { 204: { about: 'It is there' } }, problems: { 400: problems[400], 404: problems[404] } },
      { title: 'Remove a comment', name: 'removeComment', method: 'delete', path: '/v1/comments/{id}', who: 'person', about: 'One of your own, or any if you are an owner. That there was one stays in the history.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
      { title: 'Link an issue', name: 'linkIssue', method: 'post', path: '/v1/issues/{id}/link', who: 'agent', about: 'To the issue, pull request or page where the work goes on.', body: object({ url: text('An address with https or http. Empty takes the link away') }), send: { url: 'https://github.com/example/shop/pull/12' }, answers: { 200: { about: 'It is linked', schema: object({ link: text() }), example: { link: 'https://github.com/example/shop/pull/12' } } }, problems: { 400: problems[400], 404: problems[404] } },
      { title: 'Make a GitHub issue', name: 'makeGithubIssue', method: 'post', path: '/v1/issues/{id}/github', who: 'person', about: 'In the repository of the project, with [its token](/docs/issues#github), and links it.', body: object({ title: { ...text(), maxLength: 256 }, body: { ...text(), maxLength: 60_000 } }), send: { title: 'The cart fails for deleted products', body: 'It happens in totalOf in src/cart.ts.' }, answers: { 200: { about: 'It is made and linked', schema: object({ link: text() }), example: { link: 'https://github.com/example/shop/issues/7' } } }, problems: { 400: problems[400], 404: problems[404], 409: 'The project has no repository, or no token for GitHub', 502: 'GitHub did not make it. The answer says why', 503: 'The server is busy. Try again' } },
      { title: 'Merge issues', name: 'mergeIssues', method: 'post', path: '/v1/merge', who: 'person', about: 'They become one, and so do later errors like them. The oldest one stays.', body: object({ issues: { ...list(id()), minItems: 2, maxItems: 100, description: 'Ids of issues of one project' } }), send: { issues: [3, 5] }, answers: { 200: { about: 'They are one', schema: object({ id: id('The one that stays') }), example: { id: 3 } } }, problems: { 400: problems[400], 404: problems[404], 409: 'They are of different projects' } },
      { title: 'Split an issue off', name: 'splitIssue', method: 'post', path: '/v1/issues/{id}/split', who: 'person', about: 'Makes one of the `parts` an issue of its own again.', answers: { 204: { about: 'It is on its own' } }, problems: { 404: 'There is no such issue, or it was not merged' } },
      { title: 'Delete an issue', name: 'deleteIssue', method: 'delete', path: '/v1/issues/{id}', who: 'owner', about: 'Deletes it and all of its errors for good.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
    ],
  },
  {
    title: 'Events',
    operations: [
      {
        title: 'Wait for events', name: 'getEvents', method: 'get', path: '/v1/events', who: 'agent',
        about: 'What is new, came back, or has far more errors than usual, after the event `after`. If there is nothing yet, it waits for up to `wait` seconds. Ask again with the `cursor` of the answer as `after`, and you miss nothing. [Events](/agents/events) says how to use this with an agent.',
        query: [query('after', id(), 'Only events after this one. Without it, only what comes from now on'), query('wait', { type: 'integer', minimum: 0, maximum: 30 }, 'Seconds to wait. 0 without this'), query('project', text(), 'Only this project, by its name or its id'), query('issue', id(), 'Only this issue'), query('event', { type: 'string', enum: EVENTS }, 'Only this kind: `issue.new`, `issue.came_back` or `issue.spiking`')], ask: '?wait=30&after=6',
        answers: { 200: { about: 'At most 100 events, or none when the time is up', schema: object({ events: list(ref('Event')), cursor: id('For `after` in the next request') }), example: { events: [EVENT], cursor: 7 } } },
        problems: { 400: problems[400], 429: 'Too many wait already: 100, or 20 with the token of this agent. `Retry-After` says when to try again' },
      },
    ],
  },
  {
    title: 'Projects',
    operations: [
      { title: 'List projects', name: 'listProjects', method: 'get', path: '/v1/projects', who: 'agent', about: 'Those that you see, by name.', answers: { 200: { about: 'The projects', schema: list(ref('Project')), example: [PROJECT] } } },
      {
        title: 'Add a project', name: 'addProject', method: 'post', path: '/v1/projects', who: 'agent',
        about: 'If there is one of this name already, you get that one. `repo` can be `owner/name`, or an address that `git remote` shows for GitHub. An address elsewhere is left out, because only “Open in” needs it, and it knows only GitHub.',
        body: object({ name: { ...text('Name of the app'), maxLength: 100 }, repo: text('Its repository on GitHub') }, ['repo']), send: { name: 'shop', repo: 'example/shop' },
        answers: { 201: { about: 'It is new', schema: ref('Project'), example: PROJECT }, 200: { about: 'It was there', schema: ref('Project') } }, problems: { 400: problems[400], 409: 'There is one of this name that you don’t see' },
      },
      { title: 'Set its repository', name: 'setRepo', method: 'post', path: '/v1/projects/{id}/repo', who: 'agent', about: 'An empty text takes it away. An agent can only set it where there is none.', body: object({ repo: text() }), send: { repo: 'example/shop' }, answers: { 204: { about: 'It is set' } }, problems: { 400: problems[400], 404: problems[404], 409: 'An agent asked, and it has another repository. Or it has a token for GitHub, and only an owner can change it' } },
      {
        title: 'Get the key for source maps and debug files', name: 'uploadKey', method: 'post', path: '/v1/projects/{id}/upload-key', who: 'agent',
        about: 'For a person this makes a new key, and the old one stops working. With `keep`, and always for an agent, you get the key there is. [Source maps](/docs/source-maps) and [Native crashes](/docs/native-crashes) say what to do with it.',
        body: object({ keep: { type: 'boolean' } }, ['keep']), send: { keep: true },
        answers: { 201: { about: 'A new key', schema: object({ key: text(), env: text('What the build needs, as NAME=VALUE with spaces between') }) }, 200: { about: 'The key there is', schema: object({ key: text(), env: text('What the build needs, as NAME=VALUE with spaces between') }) } }, problems: { 404: problems[404] },
      },
      { title: 'List uploads', name: 'listUploads', method: 'get', path: '/v1/projects/{id}/uploads', who: 'agent', about: 'The latest uploads of source maps and debug files.', answers: { 200: { about: 'The uploads', schema: list(object({ added: time('When it came'), state: { type: 'string', enum: ['reading', 'done', 'failed'] }, maps: id('How many maps or debug files it had'), note: text('What went wrong, or empty') })), example: [{ added: 1798462800000, state: 'done', maps: 4, note: '' }] } } },
      {
        title: 'List releases and environments', name: 'listLabels', method: 'get', path: '/v1/labels', who: 'agent', about: 'What you can filter by, the newest first.', query: [query('project', text(), 'Only this project, by its name or its id')], ask: '?project=shop',
        answers: { 200: { about: 'The names', schema: object({ releases: list(object({ name: text(), first_seen: time('The first error from there, or when it was told'), last_seen: time('The latest') })), environments: list(object({ name: text(), first_seen: time('The first error from there'), last_seen: time('The latest') })) }), example: { releases: [SEEN], environments: [{ ...SEEN, name: 'production' }] } } }, problems: { 404: problems[404] },
      },
      { title: 'Tell a release', name: 'addRelease', method: 'post', path: '/v1/projects/{id}/releases', who: 'agent', about: 'Call it when you release, so that resolving knows what is newest. [Releases](/docs/issues#releases) says what does this by itself.', body: object({ version: { ...text('As your app sends it'), maxLength: 200 }, environment: text() }, ['environment']), send: { version: 'shop@2.9.0', environment: 'production' }, answers: { 204: { about: 'It is known' } }, problems: { 400: problems[400], 404: problems[404] } },
      { title: 'Remove a release', name: 'removeRelease', method: 'delete', path: '/v1/projects/{id}/releases', who: 'owner', about: 'For one that was told by mistake. Issues that were fixed in it open with their next error. If a deploy tells it again, it is back.', query: [query('version', text(), 'The name of the release')], ask: '?version=shop%4099.0.0', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
      { title: 'Choose what is hidden', name: 'setHidden', method: 'post', path: '/v1/projects/{id}/hide', who: 'owner', about: 'Counts for errors from now on. [Hidden data](/docs/hidden-data) says what the usual ones are.', body: object({ names: { ...list(text()), maxItems: 100, description: 'Names of fields' }, usual: yes('Hide the usual secrets too') }), send: { names: ['iban'], usual: true }, answers: { 204: { about: 'It is set' } }, problems: { 400: problems[400], 404: problems[404] } },
      { title: 'Connect it with GitHub', name: 'setGithub', method: 'post', path: '/v1/projects/{id}/github', who: 'owner', about: 'A new token is saved only if GitHub says that it may make issues in the repository. It is never shown again. [GitHub](/docs/issues#github) says which one to make.', body: object({ token: text('Empty takes it away. Without it, the one there is stays'), sync: yes('Resolving closes the linked issue there, and coming back opens it') }, ['token', 'sync']), send: { token: 'github_pat_…', sync: true }, answers: { 204: { about: 'It is set' } }, problems: { 400: 'GitHub does not take the token, or it can’t be one', 404: problems[404], 502: 'GitHub can’t be reached, so nothing was saved' } },
      { title: 'Delete a project', name: 'deleteProject', method: 'delete', path: '/v1/projects/{id}', who: 'owner', about: 'Deletes it and all of its errors for good. Its key stops working.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
    ],
  },
  {
    title: 'Alerts',
    operations: [
      { title: 'List alerts', name: 'listAlerts', method: 'get', path: '/v1/alerts', who: 'agent', about: 'An address can be a secret, so it is not shown whole.', answers: { 200: { about: 'The alerts', schema: list(ref('Alert')), example: [{ id: 1, project: 0, to: 'hooks.slack.com/…x7Qd', waiting: false, sent: 1798476095000, error: null, by_agent: false, member: 2, who: 'Kim' }] } } },
      { title: 'Add an alert', name: 'addAlert', method: 'post', path: '/v1/alerts', who: 'agent', about: 'A test goes there right away. [Alerts](/docs/alerts) says what it gets. Only an owner in person can add a private address.', body: object({ url: text('A webhook of Slack or Discord, or any address that takes JSON'), project: id('Without it, or with 0, all projects') }, ['project']), send: { url: 'https://hooks.example.com/new-issue', project: 1 }, answers: { 204: { about: 'It is added' } }, problems: { 400: problems[400], 403: 'It is for all projects, and you don’t see all', 404: problems[404] } },
      { title: 'Send a test', name: 'testAlert', method: 'post', path: '/v1/alerts/{id}/test', who: 'agent', about: 'Sends a message that says it is a test.', answers: { 204: { about: 'It is on its way' } }, problems: { 404: problems[404] } },
      { title: 'Delete an alert', name: 'deleteAlert', method: 'delete', path: '/v1/alerts/{id}', who: 'agent', about: 'No more messages go there. An owner can delete any, everybody else what they or their agents added.', answers: { 204: { about: 'It is gone' } }, problems: { 403: 'Somebody else added it', 404: problems[404] } },
    ],
  },
  {
    title: 'Agents',
    operations: [
      { title: 'Connect an agent', name: 'connect', method: 'post', path: '/v1/connect', who: 'anyone', about: 'Trades a code for a token. The code works once.', body: object({ code: text('It begins with hmc_'), name: text('What the list of agents shows') }, ['name']), send: { code: 'hmc_…', name: 'Claude Code on the laptop' }, answers: { 201: { about: 'The token. It is shown only here', schema: object({ token: text('It begins with hma_'), address: text('The address of this server') }), example: { token: 'hma_…', address: 'https://errors.example.com' } } }, problems: { 401: 'The code is wrong, was used, or is over', 429: 'There are 1,000 agents already' } },
      { title: 'Make a code', name: 'makeCode', method: 'post', path: '/v1/agents', who: 'person', about: 'It works once, for an hour. The agent sees what you see, and works for you.', answers: { 201: { about: 'The code', schema: object({ code: text(), ends: time('When it stops working') }), example: { code: 'hmc_…', ends: 1798479695000 } } } },
      { title: 'List agents', name: 'listAgents', method: 'get', path: '/v1/agents', who: 'person', about: 'Yours, or all of them if you are an owner.', answers: { 200: { about: 'The agents', schema: list(ref('Agent')), example: [{ id: 1, name: 'Claude Code on the laptop', end: '9f3c', created: 1798462800000, used: 1798479695000, member: 2, who: 'Kim' }] } } },
      { title: 'Remove an agent', name: 'removeAgent', method: 'delete', path: '/v1/agents/{id}', who: 'person', about: 'Its token stops working at once. The projects and alerts that it added stay.', answers: { 204: { about: 'It is gone' } }, problems: { 404: problems[404] } },
      { title: 'Who am I', name: 'me', method: 'get', path: '/v1/me', who: 'agent', about: '`owner` is true only for an owner in person. `password` says whether the server has one.', answers: { 200: { about: 'You and the server', schema: object({ owner: { type: 'boolean' }, password: { type: 'boolean' }, version: text(), id: id('Yours, or that of the person an agent works for. 0 for the password of the server'), name: text('The name to it, or empty'), agent: yes('You are an agent'), all: yes('You see all projects') }), example: { owner: false, password: true, version: '0.5.0', id: 2, name: 'Kim', agent: true, all: true } } } },
    ],
  },
  {
    title: 'People',
    operations: [
      { title: 'List names', name: 'listPeople', method: 'get', path: '/v1/people', who: 'agent', about: 'Who an issue can be assigned to.', query: [query('project', id(), 'Only who sees this project')], ask: '?project=1', answers: { 200: { about: 'The names', schema: list(object({ id: id(), name: text() })), example: [{ id: 2, name: 'Kim' }] } }, problems: { 404: problems[404] } },
      { title: 'List people', name: 'listMembers', method: 'get', path: '/v1/members', who: 'owner', about: 'Everybody with an account or an invitation.', answers: { 200: { about: 'The people', schema: list(ref('Member')), example: [{ id: 2, name: 'Kim', owner: false, joined: true, invited_until: null, created: 1798462800000, used: 1798479695000, all: false, projects: [1] }] } } },
      { title: 'Invite somebody', name: 'invite', method: 'post', path: '/v1/members', who: 'owner', about: 'Give them the link yourself. It works once, for a week. [People](/docs/people) says what they can do then.', body: object({ name: { ...text('How they are called here'), maxLength: 60 }, owner: yes('They may do everything'), all: yes('They see all projects'), projects: list(id('Id of a project they see')) }, ['owner', 'all', 'projects']), send: { name: 'Kim', projects: [1] }, answers: { 201: { about: 'The link', schema: ref('Invitation'), example: { id: 2, link: '/#/join/hmi_…', ends: 1799067600000 } } }, problems: { 400: problems[400], 409: 'Somebody has this name, or the server has no password' } },
      { title: 'Change what somebody may do', name: 'changeMember', method: 'post', path: '/v1/members/{id}', who: 'owner', about: 'Counts at once, also for their agents.', body: object({ owner: { type: 'boolean' }, all: yes('They see all projects'), projects: list(id('Id of a project they see')) }, ['owner', 'all', 'projects']), send: { all: true }, answers: { 204: { about: 'It is changed' } }, problems: { 400: problems[400], 404: problems[404], 409: 'That is you' } },
      { title: 'Make a new link', name: 'inviteAgain', method: 'post', path: '/v1/members/{id}/invite', who: 'owner', about: 'For who lost the first one, or forgot the password.', answers: { 201: { about: 'The link', schema: ref('Invitation') } }, problems: { 404: problems[404] } },
      { title: 'Remove somebody', name: 'removeMember', method: 'delete', path: '/v1/members/{id}', who: 'owner', about: 'Signs them and their agents out at once, and ends their alerts. What they wrote stays.', answers: { 204: { about: 'They are gone' } }, problems: { 404: problems[404], 409: 'That is you' } },
      { title: 'Look at an invitation', name: 'invited', method: 'post', path: '/v1/invited', who: 'anyone', about: 'Says who a code is for, without using it.', body: object({ code: text('It begins with hmi_') }), send: { code: 'hmi_…' }, answers: { 200: { about: 'The person', schema: object({ id: id(), name: text() }), example: { id: 2, name: 'Kim' } } }, problems: { 401: 'The code is wrong, was used, or is over' } },
      { title: 'Accept an invitation', name: 'join', method: 'post', path: '/v1/join', who: 'anyone', about: 'Sets the password and starts a session, as a cookie.', body: object({ code: text('It begins with hmi_'), password: { ...text('One that only they know'), minLength: 12, maxLength: 1000 } }), send: { code: 'hmi_…', password: 'correct horse battery' }, answers: { 204: { about: 'They are signed in' } }, problems: { 400: problems[400], 401: 'The code is wrong, was used, or is over' } },
      { title: 'Change your password', name: 'changePassword', method: 'post', path: '/v1/me/password', who: 'person', about: 'For who has an account. Ends every other session of theirs. Their agents stay connected.', body: object({ old: text('The one until now'), new: { ...text(), minLength: 12, maxLength: 1000 } }), send: { old: 'correct horse battery', new: 'a much better one' }, answers: { 204: { about: 'It is changed' } }, problems: { 400: problems[400], 403: 'The old one is wrong, or an agent asked', 409: 'You came with the password of the server, which is set where it is started' } },
    ],
  },
  {
    title: 'Server',
    operations: [
      {
        title: 'See how it is', name: 'getStatus', method: 'get', path: '/v1/status', who: 'all', about: 'What is wrong now, the size of the file, and the backups. [Watch the server](/docs/monitoring) says what the warnings mean. The errors are counted since the start.',
        answers: { 200: { about: 'The state of the server', schema: ref('Status'), example: { version: '0.5.0', started: 1798462800000, database: { size: 48234496, free: 91268055040 }, errors: { saved: 5120, counted: 0, refused: 0 }, warnings: [], backups: { on: true, to: ['folder'], keep: 7, running: false, last: [{ at: 1798470000000, name: 'hematoma-2026-12-28-150000.db', size: 48234496, place: 'folder', error: null }] } } } },
      },
      { title: 'Numbers for Prometheus', name: 'getMetrics', method: 'get', path: '/metrics', who: 'all', about: 'The same as numbers, in the text format of Prometheus. [Watch the server](/docs/monitoring#prometheus) has the names.', answers: { 200: { about: 'The numbers', plain: true } } },
      { title: 'Back up now', name: 'backUp', method: 'post', path: '/v1/backup', who: 'owner', about: '[The status](#see-how-it-is) says when it is done.', answers: { 202: { about: 'It has started' } }, problems: { 409: 'Backups are off, or one is running' } },
      {
        title: 'Read the log', name: 'getLog', method: 'get', path: '/v1/log', who: 'owner', about: 'What people and agents did, the latest first, 50 at a time. What a comment says stands only in the timeline of its issue.', query: [query('project', id(), 'Only this project'), query('before', id(), 'For the next page: the id of the last entry')],
        answers: { 200: { about: 'The log', schema: object({ entries: list(ref('Deed')), more: yes('There are older ones') }), example: { entries: [{ ...DEED, kind: 'resolved', did: 'resolved this in shop@2.9.0', text: '' }], more: false } } },
      },
    ],
  },
]

/** Routes of the server that the page leaves out, and why. */
export const others = {
  '/v1/login': 'the dashboard', '/v1/logout': 'the dashboard', '/mcp': 'a page of its own', '/agents.md': 'the page about agents', '/llms.txt': 'the same as /agents.md',
  '/health': 'the page about installing', '/': 'the dashboard', '/app.js': 'the dashboard', '/app.css': 'the dashboard', '/api/': 'the Sentry SDKs and sentry-cli',
  '/api/0/projects/{organization}/{project}/files/difs/assemble/': 'sentry-cli',
}

const PERSON = 'A person who is logged in, or the password of the server'
const WHO = { agent: 'Everybody, and their agents', all: 'Who sees all projects, and their agents', person: `${PERSON}. No agent`, owner: 'An owner in person, or the password of the server', project: 'The key of a project', anyone: 'Nobody has to log in for this' }
const SECRET = { agent: 'hma_…', all: 'hma_…', person: 'PASSWORD', owner: 'PASSWORD', project: 'KEY' }
const FORBIDDEN = { all: 'You don’t see all projects', person: 'An agent asked', owner: problems[403] }
/** What can go wrong with a request, the same for all of a kind. */
const usual = (who) => ({ ...(who !== 'anyone' && who !== 'project' && { 401: problems[401] }), ...(FORBIDDEN[who] && { 403: FORBIDDEN[who] }) })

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
  const all = [...Object.entries(answers).map(([status, answer]) => [status, answer.about]), ...Object.entries({ ...usual(who), ...wrong })].sort(([a], [b]) => a - b)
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
  '**Who you are** goes into the header `Authorization: Bearer …`: the token of an agent, which begins with `hma_`, or the password of the server, which counts as an owner. People with an account use the dashboard, where their session is a cookie. A server without a password needs none of them, and only the same computer can reach it.',
  '**What you don’t see** is not there: a project that is not yours answers 404. Below, “Who” says who may ask, and [an agent](/agents#what-an-agent-can-do) can ask whatever is for everybody.',
  '**When something is wrong**, the status is 4xx or 5xx, and the answer is one sentence: `{"error":"There is no such thing"}`. After too many wrong passwords it is 429, with `Retry-After`.',
  '**Times** are in milliseconds since 1970.',
  '**A new version** can change this API. [The changelog](/changelog) says how.',
  ...groups.flatMap((group) => [`## ${group.title}`, ...group.operations.map(operationText)]),
].join('\n\n')

export function openapi(version) {
  const paths = {}
  for (const operation of groups.flatMap((group) => group.operations.map((one) => ({ ...one, tag: group.title })))) {
    const { method, path, who, query: asked = [], body, answers, problems: wrong = {} } = operation
    const refused = { ...usual(who), ...wrong }
    paths[path] ??= {}
    paths[path][method] = {
      operationId: operation.name, summary: operation.title, description: operation.about.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), tags: [operation.tag],
      security: { anyone: [], agent: [{ agent: [] }, { owner: [] }], all: [{ agent: [] }, { owner: [] }], person: [{ session: [] }, { owner: [] }], owner: [{ session: [] }, { owner: [] }], project: [{ project: [] }] }[who],
      ...((path.includes('{id}') || asked.length) && { parameters: [...(path.includes('{id}') ? [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }] : []), ...asked.map((one) => ({ name: one.name, in: 'query', required: ['for', 'version'].includes(one.name), description: one.description, schema: one.schema }))] }),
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
    components: { schemas, securitySchemes: { agent: bearer('The token of an agent, which begins with hma_'), owner: bearer('The password of the server'), session: { type: 'apiKey', in: 'cookie', name: 'hematoma', description: 'What a person gets who logs in' }, project: bearer('The key of a project') } },
  }
}
