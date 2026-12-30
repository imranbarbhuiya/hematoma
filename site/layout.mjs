// What is around every page.
import { logo } from './draw.mjs'
import { icon, logoOf, targets } from './icons.mjs'

export const NAV = [
  { title: 'Agents', urls: ['/agents', '/agents/install', '/agents/mcp', '/agents/events', '/agents/cli'] },
  { title: 'Docs', urls: ['/docs/install', '/docs/people', '/docs/sdks', '/docs/source-maps', '/docs/native-crashes', '/docs/issues', '/docs/alerts', '/docs/hidden-data', '/docs/backups', '/docs/monitoring', '/docs/security'] },
  { title: 'Reference', urls: ['/api', '/changelog'] },
]
const SHORT = { '/agents': 'Set up and connect', '/agents/install': 'How an agent installs it' }
const ORDER = NAV.flatMap((group) => group.urls)
const REPO = 'https://github.com/imranbarbhuiya/hematoma'

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

/** The button that hands `prompt` to a coding agent. The links are made here, so it works before any script does. */
export function openIn(prompt) {
  return `<details class="open"><summary class="button">Open in<span class="marks" aria-hidden="true">${targets.slice(0, 3).map((target) => target.icon).join('')}</span>${icon('down')}</summary><div class="menu">${targets.map((target) => `<a href="${escape(target.link(prompt))}">${target.icon}${target.name}</a>`).join('')}</div></details>`
}

/** A prompt to hand over: the same paper wherever it is. */
export const sheet = (prompt) => `<div class="sheet"><p>${escape(prompt)}</p><div class="actions"><button type="button" class="button main" data-copy>${icon('copy')}<span>Copy prompt</span></button>${openIn(prompt)}</div></div>`

export function layout({ SITE, BASE, VERSION, pages, PROMPT }, page, body, agents) {
  const { url, title, description, parts, file } = page
  const isHome = url === '/'
  const link = (to) => `${BASE}${to}/`
  const here = (to) => (to === url ? ' aria-current="page"' : '')
  const nameOf = (to) => SHORT[to] ?? pages.find((one) => one.url === to).title
  const group = NAV.find((one) => one.urls.includes(url))
  const top = [['Agents', '/agents', 'Agents'], ['Docs', '/docs/install', 'Docs'], ['API', '/api'], ['Changelog', '/changelog']]
    .map(([name, to, of]) => `<a href="${link(to)}"${to === url || (of && group?.title === of) ? ' aria-current="true"' : ''}>${name}</a>`).join('')
  const at = ORDER.indexOf(url)
  const beside = [[ORDER[at - 1], 'Before'], [ORDER[at + 1], 'Next']].filter(([to]) => at >= 0 && to)
  const contents = parts.filter((part) => part.depth === 2 || (part.depth === 3 && url === '/api'))
  const readPrompt = file && `Read ${SITE}${file} and help me with it. It is about Hematoma, a self-hosted error tracker.`
  const canonical = `${SITE}${isHome ? '/' : `${url}/`}`
  const full = isHome ? 'Hematoma: an error tracker your agent puts together' : `${title}, Hematoma`

  const content = group ? `<div class="docs">
<nav class="side" aria-label="Pages"><details><summary>${icon('menu')}${group.title}: ${nameOf(url)}</summary><div>${NAV.map((one) => `<h2>${one.title}</h2><ul>${one.urls.map((to) => `<li><a href="${link(to)}"${here(to)}>${nameOf(to)}</a></li>`).join('')}</ul>`).join('')}</div></details></nav>
<main id="main" class="paper"><header><h1>${title}</h1><p class="lead">${escape(description)}</p>
<div class="actions"><button type="button" class="button" data-copy-page>${icon('copy')}<span>Copy page</span></button>${openIn(readPrompt)}<a class="button" href="${BASE}${file}">${logoOf('Markdown')}Markdown</a></div></header>
<article>${body.replace(/^\s*<p>[\s\S]*?<\/p>/, '')}</article>
<nav class="beside" aria-label="Before and next">${beside.map(([to, words]) => `<a href="${link(to)}" class="${words.toLowerCase()}"><span>${words}</span>${nameOf(to)}</a>`).join('')}</nav></main>
<nav class="contents" aria-label="On this page"><h2>On this page</h2><ul>${contents.map((part) => `<li class="d${part.depth}"><a href="#${part.id}">${part.title}</a></li>`).join('')}</ul></nav>
</div>` : `<main id="main">${body}</main>`

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(full)}</title>
<meta name="description" content="${escape(description)}">
<meta name="theme-color" content="#fbca2f" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#21142d" media="(prefers-color-scheme: dark)">
${file ? `<link rel="canonical" href="${canonical}">
<link rel="alternate" type="text/markdown" href="${SITE}${file}" title="This page as Markdown">
<meta property="og:title" content="${escape(full)}"><meta property="og:description" content="${escape(description)}"><meta property="og:type" content="website"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${SITE}/social.png"><meta name="twitter:card" content="summary_large_image">` : '<meta name="robots" content="noindex">'}
<link rel="icon" href="${BASE}/favicon.svg" type="image/svg+xml">
<link rel="preload" href="${BASE}/fonts/sofia-condensed.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${BASE}/style.css">
<script>try{const t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch{}</script>
<script src="${BASE}/script.js" type="module"></script>
${isHome ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Hematoma', description, applicationCategory: 'DeveloperApplication', operatingSystem: 'Linux, macOS', softwareVersion: VERSION, license: 'https://opensource.org/license/mit', url: `${SITE}/`, codeRepository: REPO, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' } })}</script>` : ''}
</head>
<body data-base="${BASE}"${isHome ? ' class="home"' : ''}>
<a class="skip" href="#main">Skip to the text</a>
<header class="top"><a class="brand" href="${BASE}/">${logo()}Hematoma</a>
<nav aria-label="Site">${top}</nav>
<div class="tools">${file ? `<div class="reader" role="group" aria-label="Who reads this page"><button type="button" aria-pressed="true" data-reader="person">${icon('person')}<span>You</span></button><button type="button" aria-pressed="false" data-reader="agent">${icon('agent')}<span>Your agent</span></button></div>` : ''}
<button type="button" class="tool" data-search aria-label="Search" title="Search">${icon('search')}</button><button type="button" class="tool" id="theme" aria-label="Dark colours" title="Change the colours">${icon('moon')}${icon('sun')}</button><a class="tool" href="${REPO}" aria-label="GitHub" title="GitHub">${logoOf('GitHub')}</a></div></header>
${agents ? `<section class="as-agent bot" id="as-agent" hidden aria-label="This page as your agent reads it"><header><p>Your agent gets this page as plain text, from <a href="${BASE}${file}">${SITE.replace(/^https?:\/\//, '')}${file}</a>.</p><button type="button" class="button main" data-copy-page>${icon('copy')}<span>Copy page</span></button></header><pre tabindex="0">${escape(agents)}</pre></section>` : ''}
${content}
<footer><div class="about"><a class="brand" href="${BASE}/">${logo()}Hematoma</a><p>MIT licence. Not connected to Sentry. This site has no cookies, no tracking, and nothing from other hosts.</p></div>
${NAV.map((one) => `<div><h2>${one.title}</h2><ul>${one.urls.map((to) => `<li><a href="${link(to)}">${nameOf(to)}</a></li>`).join('')}${one.title === 'Reference' ? `<li><a href="${REPO}">GitHub</a></li><li><a href="${REPO}/security/advisories/new">Report a security problem</a></li>` : ''}</ul></div>`).join('')}
<div><h2>For agents</h2><ul><li><a href="${BASE}/llms.txt">llms.txt</a></li><li><a href="${BASE}/llms-full.txt">llms-full.txt</a></li><li><a href="${BASE}/openapi.json">openapi.json</a></li><li><a href="${BASE}/.well-known/agent-skills/hematoma/SKILL.md">SKILL.md</a></li></ul></div></footer>
<dialog id="search" aria-label="Search"><form method="dialog"><label>${icon('search')}<input type="search" placeholder="Search the docs" autocomplete="off" spellcheck="false" aria-label="Search the docs" aria-controls="found"></label><button class="tool" aria-label="Close">${icon('cross')}</button></form><ul id="found"></ul></dialog>
</body>
</html>
`.replaceAll('PROMPT_HERE', PROMPT)
}
