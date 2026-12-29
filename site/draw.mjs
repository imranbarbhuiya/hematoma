// The drawings of the leaflet: boxes seen from above at 30 degrees, and two figures who put them together.

const round = (n) => Math.round(n * 10) / 10
const at = (x, y, z = 0) => [round((x - y) * 0.866), round((x + y) / 2 - z)]
const points = (...list) => list.map((point) => point.join(' ')).join('L')
const face = (matrix, [x, y], content) => (content ? `<g transform="matrix(${matrix} ${x} ${y})">${content}</g>` : '')
export const move = (x, y, content, more = '') => `<g transform="translate(${x} ${y})"${more}>${content}</g>`
const group = (name, content) => `<g class="${name}">${content}</g>`

/** A box with its back corner at x, y, z. What is drawn on a face is drawn flat. */
function box([x, y, z], [w, d, h], { left, right, top, kind = 'p' } = {}) {
  const high = z + h
  return `<path class="${kind}" d="M${points(at(x, y, high), at(x + w, y, high), at(x + w, y + d, high), at(x, y + d, high))}Z"/>`
    + `<path class="${kind}" d="M${points(at(x, y + d, high), at(x + w, y + d, high), at(x + w, y + d, z), at(x, y + d, z))}Z"/>`
    + `<path class="s" d="M${points(at(x + w, y + d, high), at(x + w, y, high), at(x + w, y, z), at(x + w, y + d, z))}Z"/>`
    + face('.866 .5 -.866 .5', at(x, y, high), top) + face('.866 .5 0 1', at(x, y + d, high), left) + face('.866 -.5 0 1', at(x + w, y + d, high), right)
}
const line = (d, more = '') => `<path class="l" d="${d}"${more}/>`
const rect = (kind, x, y, w, h, r = 0) => `<rect class="${kind}" x="${x}" y="${y}" width="${w}" height="${h}"${r ? ` rx="${r}"` : ''}/>`
const text = (words, x, y, size, kind = 't') => `<text class="${kind}" x="${x}" y="${y}" font-size="${size}">${words}</text>`

const BLOB = 'M1-14c9-1 15 7 14 15S8 15-1 14-15 8-14-1-7-13 1-14z'
export const bruise = (x, y, size, tone) => `<path class="tone" style="fill:var(--${tone})" transform="translate(${x} ${y}) scale(${round(size / 28)})" d="${BLOB}"/>`

/** The program. Its lid is a part of its own, so that it can come down on it. */
export function machine(size = 230, high = 150, { lidClass = 'lid', lamp = 'k' } = {}) {
  const s = size / 230
  const bolts = [[14, 14], [size - 14, 14], [14, high - 14], [size - 14, high - 14]].map(([x, y]) => `<circle class="k" cx="${round(x)}" cy="${round(y)}" r="${round(3.2 * s)}"/>`).join('')
  const body = box([0, 0, 0], [size, size, high], {
    top: rect('s', 16, 16, size - 32, size - 32, 6) + line(`M${size * 0.3} ${size * 0.3}H${size * 0.7}V${size * 0.7}H${size * 0.3}Z`),
    left: bolts + text('hematoma', 26 * s, 62 * s, 47 * s) + line(`M${26 * s} ${84 * s}H${size - 26 * s}`) + `<circle class="lamp ${lamp}" cx="${34 * s}" cy="${112 * s}" r="${9 * s}"/>` + line(`M${58 * s} ${104 * s}H${150 * s}M${58 * s} ${120 * s}H${118 * s}`),
    right: bolts + [0, 1, 2, 3, 4, 5].map((i) => line(`M${(92 + i * 18) * s} ${34 * s}V${96 * s}`)).join('') + `<circle class="p" cx="${46 * s}" cy="${66 * s}" r="${20 * s}"/><circle class="k" cx="${46 * s}" cy="${66 * s}" r="${6 * s}"/>`,
  })
  const lid = box([-6, -6, high], [size + 12, size + 12, 16], { kind: 'y', top: rect('k', 60 * s, 104 * s, size - 108 * s, 24 * s, 6) + `<circle class="k" cx="${18 * s}" cy="${18 * s}" r="${4 * s}"/><circle class="k" cx="${size - 6 * s}" cy="${18 * s}" r="${4 * s}"/><circle class="k" cx="${18 * s}" cy="${size - 6 * s}" r="${4 * s}"/><circle class="k" cx="${size - 6 * s}" cy="${size - 6 * s}" r="${4 * s}"/>` })
  return body + group(lidClass, lid)
}

/** The one file. */
export function file(x, y, width = 88, high = 100, name = 'hematoma.db') {
  const ry = round(width * 0.577)
  const bottom = y + high
  const ring = (dy) => `<path class="l" d="M${x - width} ${y + dy}A${width} ${ry} 0 0 0 ${x + width} ${y + dy}"/>`
  return `<path class="p" d="M${x - width} ${y}V${bottom}A${width} ${ry} 0 0 0 ${x + width} ${bottom}V${y}"/>${ring(high * 0.2)}<ellipse class="y" cx="${x}" cy="${y}" rx="${width}" ry="${ry}"/><ellipse class="l" cx="${x}" cy="${y}" rx="${round(width * 0.62)}" ry="${round(ry * 0.62)}"/>`
    + (name ? text(name, x, y + ry + high * 0.62, width * 0.36, 't m') : '')
}

const bar = (w) => line(`M0 24H${w}`) + [13, 27, 41].map((x) => `<circle class="k" cx="${x}" cy="12" r="3.4"/>`).join('')

/** The app that is watched: a page of a shop. */
export const shop = (w = 210, h = 150, broken = '') => box([0, 0, 0], [w, 16, h], { left: `${bar(w)}${rect('y', 16, 40, 84, 92)}<path class="p" d="M38 74h34v32a8 8 0 0 1-8 8H46a8 8 0 0 1-8-8zM72 82h6a8 8 0 0 1 0 18h-6"/>${line('M116 48H190M116 64H172M116 80H184')}${rect('k', 116, 104, 66, 28, 4)}<text class="n" x="149" y="124" font-size="20">Buy</text>${broken}` })

/** Where an agent works. */
export const terminal = (w = 190, h = 140, lines = 3) => box([0, 0, 0], [w, 14, h], { kind: 'k2', left: `${bar(w)}<path class="l thick" d="M20 44l16 13-16 13M46 72h24"/>${Array.from({ length: lines }, (_, i) => line(`M20 ${92 + i * 15}H${[150, 104, 132][i % 3]}`)).join('')}` })

/** One error on paper. */
export const slip = (tone, more = '') => `<g transform="matrix(.866 .5 0 1 0 0)"${more}>${rect('p', 0, 0, 56, 70, 3)}${bruise(18, 19, 20, tone)}${line('M34 14H47M34 25H44M9 42H47M9 52H47M9 62H32')}</g>`

export function bubble(w, h, content, side = 'left') {
  const tail = side === 'left' ? `M26 ${h - 2}l-4 28 32-28` : `M${w - 26} ${h - 2}l4 28-32-28`
  return `${rect('p', 0, 0, w, h, 12)}<path class="p" d="${tail}"/>${side === 'left' ? `<path class="cover" d="M27 ${h - 2}H53"/>` : `<path class="cover" d="M${w - 27} ${h - 2}H${w - 53}"/>`}${content}`
}

/** The leaflet itself, folded in three. */
export const leaflet = () => `<path class="y" d="M0 8L30 0V70L0 78Z"/><path class="p" d="M30 0L58 8V78L30 70Z"/><path class="y" d="M58 8L88 0V70L58 78Z"/>${line('M7 24L22 20M7 36L22 32M37 24L50 28M37 36L50 40M37 48L46 50.500M65 26L80 22M65 38L80 34')}`

const limb = (d, width) => [`<path class="limb" d="${d}" style="stroke-width:${width}"/>`, `<path class="skin" d="${d}" style="stroke-width:${width - 7}"/>`]

/**
 * Somebody who stands at 0, 0. `arms` are the ways from each shoulder to the hand.
 * All outlines are drawn first and then all insides, so that arms, legs and body are one piece.
 */
export function figure(kind, { arms = ['M-24-120L-38-88L-34-58', 'M24-120L38-88L34-58'], front = false, legs = ['M-13-60V-7H-22', 'M13-60V-7H22'], look = 0, mood = 'glad', tilt = 0 } = {}) {
  const parts = [...legs.map((d) => limb(d, 25)), ...(front ? arms.slice(0, 1) : arms).map((d) => limb(d, 20))]
  const torso = 'M-25-126Q0-138 25-126L24-58Q0-50-24-58Z'
  const agent = kind === 'agent'
  const mouth = { glad: 'M-8-161Q0-153 8-161', calm: 'M-6-160H6', sad: 'M-8-157Q0-165 8-157' }[mood]
  const head = agent
    ? `${rect('k', -43, -207, 86, 66, 14)}${rect('face', -34, -198, 68, 48, 7)}${mood === 'asleep' ? '<path class="glyph" d="M-20-172H-6M6-172H20"/>' : `<path class="glyph" d="M${-20 + look}-184l12 10-12 10M${2 + look}-163h16"/>`}`
    : `<circle class="p" cx="0" cy="-172" r="29"/><circle class="k" cx="${-8 + look}" cy="-177" r="3.4"/><circle class="k" cx="${9 + look}" cy="-177" r="3.4"/>${line(mouth, ` transform="translate(${look} 0)"`)}`
  const over = front ? limb(arms[1], 20).join('') : ''
  return `<g class="${kind}">${parts.map((part) => part[0]).join('')}<path class="limb" d="M0-130V-148" style="stroke-width:22"/><path class="limbed" d="${torso}"/>${parts.map((part) => part[1]).join('')}<path class="skin" d="M0-126V-150" style="stroke-width:15"/>${agent ? '<path class="glyph" style="stroke:var(--paper);stroke-width:4" d="M-9-104H9M-9-92H9"/>' : ''}<g transform="rotate(${tilt} 0 -145)">${head}</g>${over}</g>`
}

const arrow = (d, x, y, turn, name = 'a') => `<path class="${name}" d="${d}"/><path class="k" transform="translate(${x} ${y}) rotate(${turn})" d="M4 0L-17-10V10Z"/>`
const mark = (n, x, y) => `<g class="mark"><circle class="k" cx="${x}" cy="${y}" r="19"/>${text(n, x, y + 8, 24, 'n')}</g>`
const svg = (view, label, content, name = '') => `<svg viewBox="${view}" role="img" aria-label="${label}"${name ? ` class="${name}"` : ''}>${content}</svg>`
const floor = (x, y, w, d) => `<path class="floor" transform="translate(${x} ${y})" d="M${points(at(0, 0), at(w, 0), at(w, d), at(0, d))}Z"/>`

/** Somebody, larger or smaller, with the feet at x, y. */
const stand = (kind, x, y, scale, options, held = '') => `<g transform="translate(${x} ${y}) scale(${scale})">${figure(kind, options)}${held}</g>`
const key = (x, y, turn) => `<path class="k3" transform="translate(${x} ${y}) rotate(${turn})" d="M0 44V5a5 5 0 0 1 5-5h28"/>`
const lens = (x, y, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn})"><path class="k3" d="M0 34V74"/><circle class="glass" r="33"/></g>`

export function hero() {
  return svg('0 0 1000 800', 'You give the leaflet to your agent. It puts the program together, connects your app to it, and hears of each new error.', [
    floor(560, 210, 470, 420),
    move(132, 206, shop(236, 164, '<g class="crack"><path class="l" d="M200 34l-14 22 16 12-20 26"/></g>'), ' class="app"'),
    '<path class="a" d="M352 168C392 20 560 10 584 168"/>',
    '<path class="cable" d="M672 420C688 540 752 608 830 604"/>',
    file(864, 560, 86, 100),
    move(584, 260, machine(236, 156), ' class="machine"'),
    '<g class="guides"><path class="l dash" d="M380 376V232M584 494V352M788 376V232"/></g>',
    // What is below the slot of the lid is in the box.
    `<clipPath id="slot"><path d="M0-200H1000V441L520 164V800H0Z"/></clipPath><g clip-path="url(#slot)">${['week', 'day', 'fresh'].map((tone, i) => `<g class="fly fly${i}">${slip(tone)}</g>`).join('')}</g>`,
    arrow('M470 622C530 580 536 570 532 532', 532, 530, -94),
    stand('person', 96, 772, 1.28, { arms: ['M-24-120L-42-88L-30-58', 'M24-120L52-104L84-118'], look: 6 }),
    stand('agent', 372, 772, 1.28, { arms: ['M-24-120L-56-100L-86-118', 'M24-120L54-96L66-124'], look: -4 }, key(66, -158, 24)),
    move(178, 590, `<g class="give" transform="rotate(-6)">${leaflet()}</g>`),
    move(420, 396, `<g class="heard">${bubble(92, 78, text('!', 46, 60, 66, 't m bad'))}</g>`),
    mark(1, 812, 316), mark(2, 974, 516), mark(3, 292, 520), mark(4, 76, 130),
  ].join(''), 'scene')
}

const step = (label, ...content) => svg('0 0 560 400', label, content.join(''))

export const start = () => step('The agent lowers the lid onto the program',
  floor(330, 130, 300, 260), move(330, 210, machine(170, 112, { lidClass: 'raised' })),
  '<path class="l dash" d="M183 294V204M330 380V288M477 294V204"/>',
  stand('agent', 92, 388, 1.2, { arms: ['M-24-120L-40-88L-32-58', 'M24-120L52-132L66-160'], look: 5 }, key(66, -194, 28)))

export const plug = () => step('The agent plugs the app into the program',
  floor(420, 160, 230, 230), move(48, 178, shop(178, 138)), move(434, 176, machine(136, 96)),
  '<path class="cable" d="M150 262C160 320 176 330 206 314"/><path class="cable" d="M372 316C356 322 348 318 338 306"/>',
  `<g transform="translate(296 300)">${rect('k', -4, -11, 24, 22, 4)}${line('M20-5H34M20 5H34', ' style="stroke-width:5"')}</g>`,
  stand('agent', 244, 392, 0.84, { arms: ['M-24-120L-46-104L-42-90', 'M24-120L44-104L58-110'], look: 6 }))

export const test = () => step('The agent looks at a test error through a glass',
  floor(440, 160, 240, 230), move(440, 176, machine(140, 100)), '<path class="a" d="M276 92C310 10 420 20 440 140"/>', `<g transform="translate(226 76) scale(1.25)">${slip('fresh')}</g>`,
  stand('agent', 130, 388, 1.25, { arms: ['M-24-120L-42-90L-30-62', 'M24-120L56-112L86-124'], look: 7 }), lens(258, 136, 14))

export const maps = () => step('Unreadable code becomes the code you wrote',
  `<g transform="translate(24 60) rotate(-4)">${rect('p', 0, 0, 170, 236, 4)}${Array.from({ length: 11 }, (_, i) => line(`M16 ${26 + i * 18}H154`, ' style="stroke-width:9;stroke-dasharray:21 6 9 5 34 7"')).join('')}</g>`,
  arrow('M212 176C250 146 296 146 326 170', 334, 178, 40),
  `<g transform="translate(348 72) rotate(3)">${rect('p', 0, 0, 188, 236, 4)}${line('M20 32H112M36 58H150M52 84H132')}${rect('hot', 8, 104, 172, 28, 3)}${line('M52 118H164M36 150H60M20 176H40M20 206H96')}</g>`,
  stand('agent', 272, 392, 0.82, { arms: ['M-24-120L-52-134L-60-158', 'M24-120L52-134L62-158'] }))

export const ask = () => step('The agent asks, and you answer',
  move(20, 22, bubble(196, 96, text('Slack?', 98, 64, 54, 't m'))), move(350, 40, bubble(150, 88, line('M44 46l18 18 42-42', ' style="stroke-width:11"'), 'right')),
  stand('agent', 130, 388, 1.2, { arms: ['M-24-120L-46-92L-34-62', 'M24-120L54-108L74-128'], look: 6 }), stand('person', 436, 388, 1.2, { arms: ['M-24-120L-50-104L-62-128', 'M24-120L42-88L34-58'], look: -6 }))

export const report = () => step('The agent hands you a list of what it changed',
  floor(262, 180, 200, 200), move(24, 24, bubble(150, 88, text('Done.', 75, 60, 50, 't m'))),
  stand('agent', 130, 388, 1.2, { arms: ['M-24-120L-42-90L-32-60', 'M24-120L54-104L86-114'], look: 6 }), stand('person', 396, 388, 1.2, { arms: ['M-24-120L-52-104L-80-114', 'M24-120L42-88L34-58'], look: -6 }),
  `<g transform="translate(222 176) rotate(-3)">${rect('p', 0, 0, 86, 112, 4)}${[24, 50, 76].map((y) => line(`M12 ${y}l5 6 9-12M36 ${y}H72`)).join('')}</g>`)

/** From one error to the next one, or to none. */
/** On a phone it comes in two parts, or nobody could see it. */
export function loop() {
  const whole = svg('60 -30 1180 440', 'The agent sleeps. An error comes, the program wakes it, it finds the cause, and you release the fix. If the error comes back, it is woken again.', `<g id="loop">${[
    floor(366, 100, 280, 250), move(74, 178, shop(186, 138)), move(386, 158, machine(150, 104)), '<path class="a" d="M250 138C270 -30 380 -30 386 104"/>', move(276, -22, slip('fresh')),
    arrow('M528 268C550 256 566 256 584 262', 590, 265, 18),
    move(600, 60, `<g class="heard">${bubble(84, 72, text('!', 42, 55, 60, 't m bad'))}</g>`), stand('agent', 660, 392, 1.14, { arms: ['M-24-120L-52-140L-60-170', 'M24-120L52-140L60-170'] }),
    arrow('M744 270C764 260 784 260 806 268', 812, 271, 20),
    `<g transform="translate(850 118)">${rect('p', 0, 0, 176, 218, 4)}${line('M18 32H104M34 58H132')}${rect('hot', 8, 78, 160, 28, 3)}${line('M34 92H120')}${rect('good', 8, 114, 160, 28, 3)}${line('M34 128H146M34 164H58M18 190H36')}</g>`,
    stand('agent', 1006, 392, 0.94, { arms: ['M-24-120L-52-128L-76-146', 'M24-120L42-90L34-60'], look: -7 }),
    arrow('M1056 232C1078 222 1096 222 1112 228', 1118, 231, 20),
    stand('person', 1176, 392, 1.08, { arms: ['M-24-120L-40-88L-34-58', 'M24-120L44-138L34-166'], look: -6 }), `<g transform="translate(1210 152)">${line('M-22 4l16 16 34-38', ' style="stroke-width:12"')}</g>`,
  ].join('')}</g>`, 'loop')
  const part = (view) => `<svg class="half" viewBox="${view}" aria-hidden="true"><use href="#loop"/></svg>`
  return `${whole}${part('60 -30 684 440')}${part('740 60 512 350')}`
}

const care = (label, ...content) => svg('0 0 300 230', label, content.join(''))
const small = (kind, x, options, held) => stand(kind, x, 222, 0.82, options, held)
const cross = (x, y) => `<path class="x" d="M${x - 40} ${y - 40}l80 80M${x + 40} ${y - 40}l-80 80"/>`
const shopFront = (x, y) => `<g transform="translate(${x} ${y}) scale(.6)">${shop(178, 138)}</g>`

export const doCopy = () => care('Two whole copies of the file', file(70, 92, 48, 62, ''), arrow('M118 66C140 40 166 40 188 62', 194, 70, 48), file(230, 92, 48, 62, ''))
export const dontCopy = () => care('A copy with a hole', file(70, 92, 48, 62, ''), `<g class="holed">${file(230, 92, 48, 62, '')}</g>`, cross(150, 118))
export const doLock = () => care('The program behind a lock', move(120, 96, machine(112, 72)), `<g transform="translate(228 140)"><path class="l" style="stroke-width:8" d="M-19 0v-20a19 19 0 0 1 38 0v20"/>${rect('y', -32, 0, 64, 52, 6)}<circle class="k" cy="22" r="7"/>${line('M0 26V38', ' style="stroke-width:6"')}</g>`)
export const dontLock = () => care('Somebody walks in', move(108, 96, machine(112, 72)), small('person', 244, { arms: ['M-24-120L-50-128L-74-120', 'M24-120L44-138L36-166'], look: -7 }), cross(178, 150))
export const doMaps = () => care('First the map, then the release', `<g transform="translate(28 48) rotate(-4)">${rect('p', 0, 0, 92, 118, 4)}${line('M14 24H60M24 44H76M24 64H66M14 84H40')}</g>`, arrow('M132 100C150 88 166 88 182 98', 188, 102, 34), shopFront(196, 98))
export const dontMaps = () => care('The map comes too late', shopFront(24, 98), `<g transform="translate(184 58) rotate(5)" class="holed">${rect('p', 0, 0, 92, 118, 4)}${line('M14 24H60M24 44H76M24 64H66M14 84H40')}</g>`, cross(156, 118))
export const doAgent = () => care('The agent reads an error', move(184, 40, slip('fresh')), small('agent', 104, { arms: ['M-24-120L-42-88L-32-58', 'M24-120L56-114L84-128'], look: 7 }), lens(204, 92).replace('rotate(0)', 'scale(.8)'))
export const dontAgent = () => care('The agent throws an error away', `<path class="p" d="M182 118H262L252 214H192Z"/>${line('M206 136L210 198M238 136L234 198M176 118H268')}`, small('agent', 88, { arms: ['M-24-120L-42-88L-32-58', 'M24-120L62-138L96-130'], look: 7, mood: 'asleep' }), move(178, 30, `<g transform="rotate(14)">${slip('fresh')}</g>`), cross(222, 160))

export const lost = () => svg('0 0 760 420', 'You and your agent look into an empty box', [
  floor(390, 110, 330, 300), move(390, 180, box([0, 0, 0], [180, 180, 110], { top: rect('k', 14, 14, 152, 152, 4) })),
  move(20, 20, bubble(110, 84, text('?', 55, 64, 66, 't m'))), stand('person', 128, 400, 1.2, { arms: ['M-24-120L-42-90L-32-60', 'M24-120L46-138L40-168'], look: 7, mood: 'calm' }),
  stand('agent', 680, 400, 1.2, { arms: ['M-24-120L-52-104L-80-112', 'M24-120L42-88L34-58'], look: -7 }),
].join(''))

/** The mark of the site: the box with its slot. */
export const logo = () => `<svg viewBox="-104 -4 208 212" aria-hidden="true">${box([0, 0, 0], [116, 116, 0.1], {})}<path class="y" d="M0 0L100 58L0 116L-100 58Z"/><path class="p" d="M-100 58L0 116V204L-100 146Z"/><path class="k" d="M0 116L100 58V146L0 204Z"/><path class="l" style="stroke-width:15" d="M-28 42L28 74"/></svg>`
