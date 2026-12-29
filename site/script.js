const base = document.body.dataset.base
const $ = (selector, from = document) => from.querySelector(selector)
const $$ = (selector, from = document) => [...from.querySelectorAll(selector)]
const calm = matchMedia('(prefers-reduced-motion: reduce)')

// Colours

const root = document.documentElement
const dark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark'
const theme = $('#theme')
theme.setAttribute('aria-pressed', dark())
theme.addEventListener('click', () => {
  root.dataset.theme = dark() ? 'light' : 'dark'
  theme.setAttribute('aria-pressed', dark())
  try { localStorage.setItem('theme', root.dataset.theme) } catch { /* It is forgotten then. */ }
})

// Copying

const pageText = () => $('#as-agent pre').textContent
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-copy], [data-copy-page]')
  if (!button) return
  const shown = 'copyPage' in button.dataset ? pageText() : $('p, pre', button.closest('.sheet, .code')).textContent
  // Of a command and what it printed, only the command.
  const text = shown.startsWith('$ ') ? shown.split('\n').filter((line) => line.startsWith('$ ')).map((line) => line.slice(2)).join('\n') : shown
  const words = $('span', button)
  const before = words?.textContent
  try {
    await navigator.clipboard.writeText(text)
    button.classList.add('done')
    if (words) words.textContent = 'Copied'
  } catch {
    if (words) words.textContent = 'The browser said no'
  }
  setTimeout(() => {
    button.classList.remove('done')
    if (words) words.textContent = before
  }, 1600)
})

// Menus close when something else is wanted.

document.addEventListener('pointerdown', (event) => { for (const menu of $$('details.open[open]')) if (!menu.contains(event.target)) menu.open = false })
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  for (const menu of $$('details.open[open]')) {
    menu.open = false
    $('summary', menu).focus()
  }
})
for (const link of $$('.menu a')) link.addEventListener('click', () => { link.closest('details').open = false })

// Tabs

for (const tabs of $$('.tabs')) {
  const buttons = $$('[role=tab]', tabs)
  const choose = (button) => {
    for (const one of buttons) {
      one.setAttribute('aria-selected', one === button)
      one.tabIndex = one === button ? 0 : -1
      document.getElementById(one.getAttribute('aria-controls')).hidden = one !== button
    }
  }
  tabs.addEventListener('click', (event) => { const button = event.target.closest('[role=tab]'); if (button) choose(button) })
  tabs.addEventListener('keydown', (event) => {
    const at = buttons.indexOf(event.target)
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (at < 0 || !step) return
    const next = buttons.at((at + step) % buttons.length)
    choose(next)
    next.focus()
  })
}

// The page as an agent reads it

for (const button of $$('[data-reader]')) {
  button.addEventListener('click', () => {
    const agent = button.dataset.reader === 'agent'
    for (const one of $$('[data-reader]')) one.setAttribute('aria-pressed', one === button)
    $('#as-agent').hidden = !agent
    for (const part of $$('body > main, body > .docs')) part.hidden = agent
    scrollTo(0, 0)
  })
}

// Search

const dialog = $('#search')
const field = $('input', dialog)
const found = $('#found')
let index
async function search() {
  index ??= fetch(`${base}/search.json`).then((response) => response.json())
  const words = field.value.toLowerCase().split(/\s+/).filter(Boolean)
  const all = (await index).map((entry) => {
    const [title, text] = [entry.title.toLowerCase(), entry.text.toLowerCase()]
    const points = words.map((word) => (title.startsWith(word) ? 6 : title.includes(word) ? 4 : text.includes(word) ? 1 : 0))
    return { ...entry, points: points.every(Boolean) ? points.reduce((sum, one) => sum + one, entry.title === entry.page ? 1 : 0) : 0 }
  })
  const hits = words.length ? all.filter((entry) => entry.points).sort((a, b) => b.points - a.points).slice(0, 8) : all.filter((entry) => entry.title === entry.page)
  found.replaceChildren(...hits.map((entry) => {
    const at = Math.max(0, entry.text.toLowerCase().indexOf(words[0] ?? '') - 30)
    const [link, title, page, text] = ['a', 'strong', 'span', 'small'].map((tag) => document.createElement(tag))
    link.href = base + entry.url
    title.textContent = entry.title
    page.textContent = entry.title === entry.page ? '' : entry.page
    text.textContent = `${at ? '…' : ''}${entry.text.slice(at, at + 110)}`
    link.append(title, page, text)
    const item = document.createElement('li')
    item.append(link)
    return item
  }))
  if (!hits.length) found.replaceChildren(Object.assign(document.createElement('li'), { className: 'none', textContent: 'Nothing here has all of these words.' }))
}
const openSearch = () => { dialog.showModal(); field.select(); search() }
for (const button of $$('[data-search]')) button.addEventListener('click', openSearch)
field.addEventListener('input', search)
dialog.addEventListener('click', (event) => { if (event.target === dialog || event.target.closest('a')) dialog.close() })
dialog.addEventListener('keydown', (event) => {
  const links = $$('a', found)
  const at = links.indexOf(document.activeElement)
  if (event.key === 'ArrowDown') links[Math.min(at + 1, links.length - 1)]?.focus()
  else if (event.key === 'ArrowUp') (links[at - 1] ?? field).focus()
  else if (event.key === 'Enter' && event.target === field) links[0]?.click()
  else return
  event.preventDefault()
})
addEventListener('keydown', (event) => {
  if (dialog.open || event.target.closest('input, textarea')) return
  if (event.key === '/' || (event.key === 'k' && (event.metaKey || event.ctrlKey))) { event.preventDefault(); openSearch() }
})

// The contents say where you are.

const marks = new Map($$('.contents a').map((link) => [link.hash.slice(1), link]))
if (marks.size) {
  const heads = [...marks.keys()].map((id) => document.getElementById(id))
  const show = () => {
    const at = heads.findLast((head) => head.getBoundingClientRect().top < 140) ?? heads[0]
    for (const [id, link] of marks) link.toggleAttribute('data-here', id === at.id)
  }
  addEventListener('scroll', show, { passive: true })
  show()
}
// On a small screen the list of pages is closed at first.
const side = $('.side details')
if (side) {
  const wide = matchMedia('(min-width: 64.01rem)')
  const fold = () => { side.open = wide.matches }
  wide.addEventListener('change', fold)
  fold()
}

// The drawing: an error flies into the box, and the agent hears of it.

const scene = $('.scene')
if (scene) {
  const button = $('#throw')
  button.hidden = false
  let turn = 0
  const fly = () => {
    const slip = $$('.fly', scene)[turn++ % 3]
    scene.classList.remove('hears')
    for (const one of $$('.fly', scene)) one.classList.remove('flies')
    void slip.getBoundingClientRect()
    slip.classList.add('flies')
    setTimeout(() => scene.classList.add('hears'), calm.matches ? 0 : 1600)
  }
  button.addEventListener('click', fly)
  if (!calm.matches) setTimeout(fly, 1500)
}

// The demo: the dashboard on one side, and what the agent runs on the other.

const frame = $('.window iframe')
if (frame) {
  const log = $('#log')
  const next = $('#next')
  const say = (kind, text) => {
    $('.wait', log)?.remove()
    const said = Object.assign(document.createElement(kind === 'out' ? 'pre' : 'p'), { className: kind })
    // Code and tables lose their shape when they wrap, so what is too long is cut. Sentences wrap.
    said.append(...(kind === 'out' ? text.split('\n').map((line) => Object.assign(document.createElement('span'), { textContent: line || ' ', className: /^( {2,}(?!\d{4}-)|\d+ {2})/.test(line) ? 'cut' : '' })) : [text]))
    log.append(said)
    // The command stays in sight, with as much of its answer as there is room for.
    log.scrollTop = $$('.in', log).at(-1).offsetTop - log.offsetTop
  }
  const pause = (ms) => new Promise((done) => setTimeout(done, calm.matches ? 0 : ms))
  let demo
  let issue
  const heard = async (event) => {
    say('out', JSON.stringify(event))
    await pause(1100)
    say('in', `hematoma issue ${event.issue}`)
    await pause(500)
    say('out', demo.text(event.issue).trimEnd())
    demo.show(event.issue)
  }
  const acts = [
    { label: 'Throw an error in the shop', run: async () => { issue = demo.throwError() } },
    {
      label: 'Release the fix',
      run: async () => {
        say('in', 'hematoma release shop@2.9.1 --project shop')
        demo.release('shop@2.9.1')
        await pause(400)
        say('out', 'shop has the release shop@2.9.1')
        await pause(700)
        say('in', `hematoma resolve ${issue.id}`)
        await pause(400)
        say('out', `Issue ${issue.id} is resolved. ${demo.resolve(issue.id)}`)
        await pause(700)
        say('in', `hematoma listen --issue ${issue.id} --event came_back`)
        say('wait', 'It waits to hear whether the fix holds.')
      },
    },
    { label: 'Throw the same error again', run: async () => demo.throwError() },
    { label: 'Start again', run: async () => { demo.show(1); frame.contentWindow.location.reload() } },
  ]
  const begin = () => {
    log.replaceChildren()
    say('in', 'hematoma issues --project shop')
    say('out', demo.list('shop'))
    say('in', 'hematoma listen --project shop')
    say('wait', 'It waits.')
    log.scrollTop = 0
  }
  let act = 0
  const ready = () => {
    demo = frame.contentWindow.demo
    if (!demo) return
    begin()
    let telling = Promise.resolve()
    demo.onEvent((event) => { telling = heard(event) })
    demo.onOpen((prompt) => { say('note', '“Open in” filled in this prompt. In your own Hematoma it opens the program you chose.'); say('out', prompt) })
    next.disabled = false
    next.onclick = async () => {
      next.disabled = true
      await acts[act].run()
      await telling
      act = (act + 1) % acts.length
      $('span', next).textContent = acts[act].label
      if (act) next.disabled = false
    }
  }
  frame.addEventListener('load', ready)
  if (frame.contentDocument?.readyState === 'complete') ready()
}
