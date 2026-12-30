// Builds the website into dist/. Usage: node build.mjs [URL]. The URL is where it will be, for the links that
// agents and search engines need whole. A path in it becomes the start of every link.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Marked } from 'marked'
import { createCssVariablesTheme, createHighlighter } from 'shiki'
import * as api from './api.mjs'
import * as draw from './draw.mjs'
import { home } from './home.mjs'
import { icon, logoOf, targets } from './icons.mjs'
import { NAV, layout, openIn, sheet } from './layout.mjs'

const here = import.meta.dirname
const read = (path) => readFileSync(join(here, path), 'utf8')
const SITE = (process.argv[2] ?? 'http://localhost:4000').replace(/\/+$/, '')
const BASE = new URL(SITE).pathname.replace(/\/$/, '')
const VERSION = read('../apps/hematoma/main.blood').match(/VERSION: str = "([^"]+)"/)[1]
const PROMPT = `Read ${SITE}/agents.md and set up Hematoma, a self-hosted error tracker, in this project.`

const out = (path, content) => {
  if (/\bSITE\b/.test(content)) throw new Error(`${path} says SITE where the address of the website belongs`)
  const target = join(here, 'dist', path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot));/gi, (_, hex, digits, name) => (name ? { amp: '&', lt: '<', gt: '>', quot: '"' }[name] : String.fromCodePoint(hex ? parseInt(hex, 16) : digits)))
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const theme = createCssVariablesTheme({ name: 'leaflet', variablePrefix: '--code-', fontStyle: false })
const highlighter = await createHighlighter({ themes: [theme], langs: ['sh', 'js', 'python', 'json', 'toml', 'nginx', 'ini', 'yaml'] })
const highlight = (text, lang) => (highlighter.getLoadedLanguages().includes(lang) ? highlighter.codeToHtml(text, { lang, theme: 'leaflet' }).replace(/<pre[^>]*>/, '<pre tabindex="0">') : `<pre tabindex="0"><code>${escape(text)}</code></pre>`)
/** With `$ ` before the commands, the rest is what they print. */
const session = (text) => `<pre tabindex="0"><code>${text.split('\n').map((line) => (line.startsWith('$ ') ? `<b>${escape(line)}</b>` : escape(line))).join('\n')}</code></pre>`
const code = (text, lang) => `<div class="code${lang === 'sh' || !text.includes('\n') ? ' wraps' : ''}">${text.startsWith('$ ') ? session(text) : highlight(text, lang)}<button class="copy" type="button" data-copy aria-label="Copy">${icon('copy')}</button></div>`

// Pages: what is in pages/, and what is made of other files.

const changelog = read('../CHANGELOG.md').replace('# Changelog\n', '# Changelog\n\nWhat each version of Hematoma brought.\n').replaceAll('](docs/install.md)', '](/agents/install)')
const sources = { '/': 'pages/index.md', '/docs/install': 'pages/docs/install.md', '/docs/people': 'pages/docs/people.md', '/docs/issues': 'pages/docs/issues.md', '/docs/hidden-data': 'pages/docs/hidden-data.md', '/docs/monitoring': 'pages/docs/monitoring.md', '/docs/sdks': 'pages/docs/sdks.md', '/docs/source-maps': 'pages/docs/source-maps.md', '/docs/native-crashes': 'pages/docs/native-crashes.md', '/docs/alerts': 'pages/docs/alerts.md', '/docs/backups': 'pages/docs/backups.md', '/docs/security': 'pages/docs/security.md', '/agents': 'pages/agents/index.md', '/agents/install': '../docs/install.md', '/agents/mcp': 'pages/agents/mcp.md', '/agents/events': 'pages/agents/events.md', '/agents/cli': 'pages/agents/cli.md' }
const pages = [...Object.entries(sources).map(([url, path]) => ({ url, markdown: read(path) })), { url: '/api', markdown: api.page() }, { url: '/changelog', markdown: changelog }]
for (const page of pages) {
  const [, title, description] = page.markdown.match(/^# (.+)\n+(.+)\n/)
  Object.assign(page, { title, description: description.replaceAll('`', ''), file: page.url === '/' ? '/index.md' : `${page.url}.md`, anchors: new Set(), parts: [], links: [] })
}
const pageOf = (url) => pages.find((page) => page.url === url)

/** Links in the Markdown lead to pages here, so an agent can follow them without HTML. */
function forAgents(page) {
  const text = page.markdown.replace(/\]\((\/[^)#]*)(#[^)]*)?\)/g, (whole, url, anchor = '') => (pageOf(url) ? `](${SITE}${pageOf(url).file}${anchor})` : whole)).replaceAll('SITE', SITE).replaceAll('```text prompt', '```text').trimEnd()
  return `${text}\n`
}

function render(page) {
  const used = new Map()
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const words = this.parser.parseInline(tokens)
        if (depth === 1) return ''
        const name = slug(plain(words))
        const times = used.get(name) ?? 0
        used.set(name, times + 1)
        const id = times ? `${name}-${times}` : name
        page.anchors.add(id)
        page.parts.push({ depth, id, title: plain(words), text: '' })
        return `<h${depth} id="${id}"><a href="#${id}">${words}</a></h${depth}>\n`
      },
      code({ text, lang = '' }) {
        const [name, ...rest] = lang.split(' ')
        if (rest.includes('prompt')) return sheet(text)
        const title = lang.match(/title="([^"]+)"/)?.[1]
        return title ? `<!--tab ${title}-->${code(text, name)}<!--end-->` : code(text, name)
      },
      blockquote({ tokens }) {
        const inner = this.parser.parse(tokens)
        const kind = inner.match(/<strong>(Do|Don(?:&#39;|')t)<\/strong>/)
        return kind ? `<!--care--><div class="${kind[1] === 'Do' ? 'do' : 'dont'}">${icon(kind[1] === 'Do' ? 'check' : 'cross')}${inner}</div><!--/care-->` : `<blockquote>${inner}</blockquote>`
      },
      table(token) {
        const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('')}</tr>`
        return `<div class="scroll"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((cells) => row(cells, 'td')).join('')}</tbody></table></div>`
      },
      link({ href, tokens }) {
        const words = this.parser.parseInline(tokens)
        // A release such as shop@2.9.0 looks like an email address.
        if (href.startsWith('mailto:')) return words
        if (!href.startsWith('/')) return `<a href="${escape(href)}">${words}</a>`
        page.links.push(href)
        const [url, anchor] = href.split('#')
        return `<a href="${BASE}${url === '/' ? '' : url}/${anchor ? `#${anchor}` : ''}">${words}</a>`
      },
    },
  })
  const html = marked.parse(page.markdown.replace(/```text prompt[\s\S]*?```/, (block) => block.replace(/SITE\/agents\.md/, () => `${SITE}/agents.md`)).replaceAll('SITE', SITE))
  let group = 0
  return html
    .replace(/(?:<!--tab [^>]+-->[\s\S]*?<!--end-->\s*)+/g, (block) => {
      const all = [...block.matchAll(/<!--tab ([^>]+)-->([\s\S]*?)<!--end-->/g)].map(([, title, body]) => ({ title, body }))
      return tabs(all, `${slug(page.url) || 'home'}-${++group}`)
    })
    .replace(/(?:<!--care-->[\s\S]*?<!--\/care-->\s*)+/g, (block) => `<div class="care">${block.replace(/<!--\/?care-->/g, '')}</div>`)
    .replace(/(<p>\s*)?<code>(GET|POST|DELETE) (\/[^<]*)<\/code><\/p>/g, (_, __, method, path) => `<p class="route ${method.toLowerCase()}"><b>${method}</b> <code>${path}</code></p>`)
}

/** Blocks that follow each other and have a title become tabs. */
export function tabs(all, name) {
  if (all.length === 1) return `<figure class="titled"><figcaption>${logoOf(all[0].title)}${all[0].title}</figcaption>${all[0].body}</figure>`
  return `<div class="tabs" id="tabs-${name}"><div role="tablist">${all.map(({ title }, i) => `<button type="button" role="tab" id="${name}-tab-${i}" aria-controls="${name}-panel-${i}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${logoOf(title)}${title}</button>`).join('')}</div>${all.map(({ body }, i) => `<div role="tabpanel" id="${name}-panel-${i}" aria-labelledby="${name}-tab-${i}"${i ? ' hidden' : ''}>${body}</div>`).join('')}</div>`
}

rmSync(join(here, 'dist'), { recursive: true, force: true })
const site = { SITE, BASE, VERSION, PROMPT, pages, code, tabs, draw, icon, sheet, openIn, targets }

// The HTML
for (const page of pages) {
  const body = render(page)
  const agents = forAgents(page)
  const html = page.url === '/' ? layout(site, page, home(site), agents) : layout(site, page, body, agents)
  out(page.url === '/' ? 'index.html' : `${page.url}/index.html`, html)
  out(page.file, `${agents}\n---\n\nAll pages of this site for agents: ${SITE}/llms.txt\n`)
  // What the search looks in.
  const chunks = body.split(/<h[23] id="([^"]+)">/)
  page.intro = plain(chunks[0]).replace(/\s+/g, ' ').trim()
  for (let i = 1; i < chunks.length; i += 2) page.parts.find((part) => part.id === chunks[i]).text = plain(chunks[i + 1].replace(/^.*?<\/h[23]>/, '')).replace(/\s+/g, ' ').trim()
}
for (const page of pages) {
  for (const href of page.links) {
    const [url, anchor] = href.split('#')
    const target = pageOf(url)
    if (!target) throw new Error(`${page.url} links to ${href}, which is no page`)
    if (anchor && !target.anchors.has(anchor)) throw new Error(`${page.url} links to ${href}, and ${url} has no such part`)
  }
}
out('404.html', layout(site, { url: '/404', title: 'There is no such page', description: 'This address leads nowhere.', parts: [] }, `<div class="lost">${draw.lost()}<div><h1>This part is missing.</h1><p>There is no page at this address. <a href="${BASE}/">Go to the start</a>, or <button type="button" class="link" data-search>search</button>.</p></div></div>`))
out('search.json', JSON.stringify(pages.flatMap((page) => [{ url: page.url === '/' ? '/' : `${page.url}/`, page: page.title, title: page.title, text: page.intro }, ...page.parts.map((part) => ({ url: `${page.url === '/' ? '' : page.url}/#${part.id}`, page: page.title, title: part.title, text: part.text }))]).filter((entry) => !entry.url.startsWith('/#'))))

// For agents
const line = (page) => `- [${page.title}](${SITE}${page.file}): ${page.description}`
const byUrl = (urls) => urls.map((url) => line(pageOf(url))).join('\n')
const about = `# Hematoma

> A self-hosted error tracker: one program, and one SQLite file with every error in it. It takes what the Sentry SDKs send, groups it into issues, and tells you and your coding agent when one is new, came back, or has far more errors than usual.

The version is ${VERSION}. The source is at https://github.com/imranbarbhuiya/hematoma, under the MIT licence.`
out('llms.txt', `${about}

If a person asked you to set up Hematoma, read ${SITE}/agents.md. If they have a server already, read /agents.md on that server instead, which has every step with its address in it.

${NAV.map((group) => `## ${group.title}\n\n${byUrl(group.urls)}`).join('\n\n')}

## Files

- [OpenAPI](${SITE}/openapi.json): the API of a Hematoma server, as OpenAPI 3.1
- [Skill](${SITE}/.well-known/agent-skills/hematoma/SKILL.md): how to work with issues, as an Agent Skill
- [All pages in one file](${SITE}/llms-full.txt)
`)
out('llms-full.txt', `${about}\n\n${pages.filter((page) => page.url !== '/').map((page) => `<page url="${SITE}${page.file}">\n\n${forAgents(page)}\n</page>`).join('\n\n')}\n`)
out('openapi.json', `${JSON.stringify(api.openapi(VERSION), null, 2)}\n`)
const skill = read('skill/SKILL.md').replaceAll('SITE', SITE)
out('.well-known/agent-skills/hematoma/SKILL.md', skill)
out('.well-known/agent-skills/index.json', `${JSON.stringify({
  $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
  skills: [{ name: 'hematoma', type: 'skill-md', description: skill.match(/^description: (.+)$/m)[1], url: `${BASE}/.well-known/agent-skills/hematoma/SKILL.md`, digest: `sha256:${createHash('sha256').update(skill).digest('hex')}` }],
}, null, 2)}\n`)

// For search engines
out('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((page) => `<url><loc>${SITE}${page.url === '/' ? '/' : `${page.url}/`}</loc></url>`).join('\n')}\n</urlset>\n`)

// The demo: the dashboard as it is, with another server behind it.
const web = '../apps/hematoma/web/'
const HOST = 'errors.example.com'
let app = read(`${web}app.js`)
for (const [from, to] of [['location.origin', `'https://${HOST}'`], ['location.protocol', "'https:'"], ['location.host', `'${HOST}'`]]) {
  const found = new RegExp(`${from.replace('.', '\\.')}(?![a-z])`, 'g')
  if (!found.test(app)) throw new Error(`The dashboard has no ${from} any more. Look at what the demo needs`)
  app = app.replace(found, to)
}
app = app.replace('const { origin } = location', `const origin = 'https://${HOST}'`)
out('demo/app.js', app)
out('demo/app.css', read(`${web}app.css`))
const frame = read(`${web}index.html`).replace('href="/app.css"', 'href="app.css"').replace('<script src="/app.js" type="module"></script>', '<meta name="robots" content="noindex">\n<script src="frame.js"></script>\n<script src="server.js" type="module"></script>\n<script src="app.js" type="module"></script>')
if (!frame.includes('server.js')) throw new Error('The page of the dashboard changed, so the demo has no server')
out('demo/index.html', frame)
for (const name of ['server.js', 'shop.js', 'text.js', 'frame.js']) out(`demo/${name}`, read(`demo/${name}`))

out('style.css', `${read('style.css')}\n${read('drawing.css')}`)
out('script.js', read('script.js'))
out('favicon.svg', read('favicon.svg'))
// What social.png is a picture of, at 1200 by 630.
out('social.html', `<!doctype html><html lang="en"><meta charset="utf-8"><title>Social image</title><meta name="robots" content="noindex"><link rel="stylesheet" href="style.css"><body class="social"><div><p class="brand">${draw.logo()}Hematoma</p><h1>Give this leaflet to your agent.</h1><p>An error tracker that you run yourself. One program, one file, every error.</p></div>${draw.hero()}`)
for (const name of readdirSync(join(here, 'fonts'))) if (name.endsWith('.woff2') || name.endsWith('.txt')) cpSync(join(here, 'fonts', name), join(here, 'dist/fonts', name))
if (existsSync(join(here, 'social.png'))) cpSync(join(here, 'social.png'), join(here, 'dist/social.png'))
console.log(`${pages.length} pages for ${SITE} in site/dist`)
