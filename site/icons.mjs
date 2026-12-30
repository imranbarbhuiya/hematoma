// Icons, drawn into the page so that nothing has to be loaded.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const here = import.meta.dirname
const STROKES = {
  copy: '<path d="M9 9h11v11H9zM15 5V4H4v11h1"/>',
  check: '<path d="M4 13l5 5L20 6"/>',
  cross: '<path d="M5 5l14 14M19 5L5 19"/>',
  search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>',
  sun: '<circle cx="12" cy="12" r="4.500"/><path d="M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2 2M17.400 17.400l2 2M19.400 4.600l-2 2M6.600 17.400l-2 2"/>',
  moon: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  open: '<path d="M10 5H4v15h15v-6M14 3h7v7M21 3l-10 10"/>',
  bell: '<path d="M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/>',
  webhook: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><circle cx="12" cy="6" r="3"/><path d="M10.500 8.700L7 14.200M13.500 8.700L17 14.200M9 17h6"/>',
  terminal: '<path d="M3 4h18v16H3zM7 9l3 3-3 3M12 15h5"/>',
  person: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-5 3-8 8-8s8 3 8 8"/>',
  agent: '<path d="M3 5h18v13H3zM7.500 9l2.500 2.500L7.500 14M12.500 14H16M8 21h8"/>',
  json: '<path d="M9 3C6 3 7 8 6 10l-2 2 2 2c1 2 0 7 3 7M15 3c3 0 2 5 3 7l2 2-2 2c-1 2 0 7-3 7"/>',
}

export const icon = (name) => {
  if (!STROKES[name]) throw new Error(`There is no icon ${name}`)
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${STROKES[name]}</svg>`
}

const filled = (paths) => `<svg class="icon logo" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`

/** The programs that “Open in” knows, from the dashboard, so that both have the same ones. */
const app = readFileSync(join(here, '../apps/hematoma/web/app.js'), 'utf8')
const block = app.match(/const TARGETS = (\[[\s\S]*?\n\])/)
if (!block) throw new Error('The dashboard has no TARGETS any more, which “Open in” is made of')
const TARGETS = new Function(`return ${block[1]}`)()
export const targets = TARGETS.map((target) => ({ name: target.name, icon: filled(`<path d="${target.icon}"/>`), link: (prompt) => target.link(encodeURIComponent(prompt), '') }))

const FILES = {
  'Mac with Apple silicon': 'apple', macOS: 'apple', 'Linux, amd64': 'linux', 'Linux, arm64': 'linux', Linux: 'linux', Docker: 'docker', Caddy: 'caddy', nginx: 'nginx', Node: 'nodedotjs', Python: 'python',
  JavaScript: 'javascript', Bun: 'bun', React: 'react', Vue: 'vuedotjs', Svelte: 'svelte', 'Next.js': 'nextdotjs', Nuxt: 'nuxt', Astro: 'astro', Ruby: 'ruby', PHP: 'php', Go: 'go', Vite: 'vite', webpack: 'webpack', esbuild: 'esbuild', Xcode: 'xcode', Gradle: 'gradle', iOS: 'apple', Android: 'android',
  Slack: 'slack', Discord: 'discord', GitHub: 'github', MCP: 'modelcontextprotocol', SQLite: 'sqlite', curl: 'curl', OpenAPI: 'openapiinitiative', Markdown: 'markdown', Sentry: 'sentry',
}
const DRAWN = { People: 'person', Command: 'terminal', 'A command': 'terminal', 'MCP events': 'bell', 'Any webhook': 'webhook', 'Plain JSON': 'json' }

/** The mark of a program or language, or nothing if it has none here. */
export function logoOf(name) {
  if (name === 'Codex') return targets.find((target) => target.name === 'ChatGPT').icon
  const target = targets.find((one) => one.name === name)
  if (target) return target.icon
  if (DRAWN[name]) return icon(DRAWN[name])
  if (!FILES[name]) return ''
  const svg = readFileSync(join(here, `icons/${FILES[name]}.svg`), 'utf8')
  return filled(svg.replace(/^[\s\S]*?<\/title>/, '').replace('</svg>', ''))
}
