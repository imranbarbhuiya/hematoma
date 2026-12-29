// The made-up shop of the live demo. Nobody in here is real, and nothing was measured.

const HOUR = 3_600_000

const app = (file, fn, lineno, before, line, after, vars) => ({ filename: file, function: fn, lineno, colno: 12, in_app: true, pre_context: before, context_line: line, post_context: after, ...(vars && { vars }) })
const library = (file, fn, lineno) => ({ filename: file, function: fn, lineno, in_app: false })
const node = [library('node_modules/express/lib/router/layer.js', 'handle', 95), library('node_modules/express/lib/router/route.js', 'next', 149)]
const machine = { contexts: { runtime: { name: 'node', version: 'v24.4.1' }, os: { name: 'Linux', version: '6.8.0' } }, server_name: 'shop-1', platform: 'node' }

const cart = {
  exception: { values: [{ type: 'TypeError', value: "Cannot read properties of undefined (reading 'price')", stacktrace: { frames: [
    ...node,
    app('src/routes/cart.ts', 'showCart', 31, ['router.get("/cart", async (req, res) => {', '  const cart = await loadCart(req.session.cart)'], '  const total = totalOf(cart.lines)', ['  res.render("cart", { cart, total })', '})']),
    app('src/cart.ts', 'totalOf', 18, ['export function totalOf(lines: Line[]) {', '  return lines.reduce((sum, line) => {', '    const product = products.get(line.product)'], '    return sum + product.price * line.quantity', ['  }, 0)', '}'], { line: { product: 'mug-blue', quantity: 2 }, product: 'undefined', sum: 24 }),
  ] } }] },
  user: { id: 'u_1042', email: 'kim@example.com' },
  request: { method: 'GET', url: 'https://shop.example.com/cart', headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh) Safari/605.1.15', Authorization: '[hidden]' } },
  breadcrumbs: { values: [{ message: 'GET /products/mug-blue', category: 'http' }, { message: 'Added mug-blue to the cart', category: 'cart' }, { message: 'Catalogue loaded, 211 products', category: 'cache' }] },
  release: 'shop@2.8.1', environment: 'production', transaction: 'GET /cart', level: 'error', tags: { currency: 'EUR', region: 'eu-west' }, ...machine,
}

/** Shown to have come back: a coupon without an end. */
const coupon = {
  exception: { values: [{ type: 'RangeError', value: 'Invalid time value', stacktrace: { frames: [
    ...node,
    app('src/coupons.ts', 'isOver', 42, ['function isOver(coupon: Coupon) {'], '  return new Date(coupon.ends).toISOString() < today()', ['}'], { coupon: { code: 'SPRING', ends: '' } }),
  ] } }] },
  user: { id: 'u_2210', email: 'lee@example.com' }, request: { method: 'POST', url: 'https://shop.example.com/coupons' },
  release: 'shop@2.8.1', environment: 'production', transaction: 'POST /coupons', level: 'error', ...machine,
}

const payment = {
  exception: { values: [
    { type: 'Error', value: 'connect ECONNREFUSED 10.0.4.7:5432', stacktrace: { frames: [library('node:net', 'afterConnect', 1637)] } },
    { type: 'PaymentError', value: 'The payment could not be saved', stacktrace: { frames: [
      ...node,
      app('src/payments.ts', 'savePayment', 77, ['  try {', '    await db.insert(payments).values(payment)', '  } catch (cause) {'], "    throw new PaymentError('The payment could not be saved', { cause })", ['  }'], { payment: { id: 'pay_318', amount: 4200 } }),
    ] } },
  ] },
  user: { id: 'u_0007', email: 'sam@example.com' }, request: { method: 'POST', url: 'https://shop.example.com/checkout' },
  release: 'shop@2.8.1', environment: 'production', transaction: 'POST /checkout', level: 'fatal', ...machine,
}

const template = {
  exception: { values: [{ type: 'KeyError', value: "'first_name'", stacktrace: { frames: [
    library('jinja2/environment.py', 'render', 1295),
    app('mailer/welcome.py', 'greeting', 23, ['def greeting(customer):'], '    return f"Hello {customer[\'first_name\']}"', [''], { customer: { id: 'u_3301', name: 'Robin' } }),
  ] } }] },
  user: { id: 'u_3301', email: 'robin@example.com' }, release: 'mailer@1.4.0', environment: 'production', transaction: 'send_welcome', level: 'error', platform: 'python', server_name: 'mailer-1',
  contexts: { runtime: { name: 'CPython', version: '3.13.1' }, os: { name: 'Linux', version: '6.8.0' } },
}

const timeout = {
  exception: { values: [{ type: 'TimeoutError', value: 'smtp.example.com did not answer within 10 s', stacktrace: { frames: [
    library('smtplib.py', 'connect', 341),
    app('mailer/smtp.py', 'deliver', 58, ['    with smtplib.SMTP(HOST, timeout=10) as server:'], '        server.send_message(message)', ['']),
  ] } }] },
  release: 'mailer@1.4.0', environment: 'production', transaction: 'deliver', level: 'warning', platform: 'python', server_name: 'mailer-1',
}

const image = {
  exception: { values: [{ type: 'NotFoundError', value: 'No picture for tote-red in size 1200', stacktrace: { frames: [
    ...node,
    app('src/pictures.ts', 'pictureOf', 12, ['  const file = files.find((one) => one.width === width)'], '  if (!file) throw new NotFoundError(`No picture for ${name} in size ${width}`)', ['  return file']),
  ] } }] },
  request: { method: 'GET', url: 'https://shop.example.com/pictures/tote-red-1200.webp' }, release: 'shop@2.7.9', environment: 'staging', transaction: 'GET /pictures', level: 'error', ...machine,
}

/** What the button of the demo throws: no issue has seen it before. */
export const fresh = {
  exception: { values: [{ type: 'TypeError', value: 'shipping.zones is not iterable', stacktrace: { frames: [
    ...node,
    app('src/routes/checkout.ts', 'checkout', 54, ['  const cart = await loadCart(req.session.cart)', '  const address = parseAddress(req.body)'], '  const shipping = await costOf(cart, address)', ['  return res.json({ cart, shipping })']),
    app('src/shipping.ts', 'costOf', 9, ['export async function costOf(cart: Cart, address: Address) {', '  const shipping = await settings("shipping")'], '  for (const zone of shipping.zones) {', ['    if (zone.countries.includes(address.country)) return zone.price', '  }'], { shipping: { zones: null }, address: { country: 'PT' } }),
  ] } }] },
  user: { id: 'u_1042', email: 'kim@example.com' }, request: { method: 'POST', url: 'https://shop.example.com/checkout' },
  breadcrumbs: { values: [{ message: 'GET /cart', category: 'http' }, { message: 'Chose Portugal as the country', category: 'ui.click' }] },
  release: 'shop@2.9.0', environment: 'production', transaction: 'POST /checkout', level: 'error', ...machine,
}

export const projects = [
  { id: 1, name: 'shop', key: '7d1f0c3e9a5b4826b0c4d2e8f6a19375', repo: 'example/shop', hide: ['iban'], hide_usual: true, github: true, github_sync: true },
  { id: 2, name: 'mailer', key: 'c2a84e0d6b9f4137a5e3180d7f62b94c', repo: 'example/mailer', hide: [], hide_usual: true, github: false, github_sync: true },
]

/** Who works on the shop. The first one looks at the demo. */
export const people = [
  { id: 1, name: 'Alex', owner: true, all: true, projects: [], created: 40 * 24 * HOUR, used: 60_000 },
  { id: 2, name: 'Mira', owner: false, all: true, projects: [], created: 38 * 24 * HOUR, used: 3 * HOUR },
  { id: 3, name: 'Jonas', owner: false, all: false, projects: [2], created: 30 * 24 * HOUR, used: 26 * HOUR },
  { id: 4, name: 'Noor', owner: false, all: false, projects: [1], created: 20 * HOUR, used: null, invited: 6 * 24 * HOUR },
]
const LAPTOP = 'Claude Code on the laptop'
const NIGHTLY = 'Nightly fixer'

/**
 * `pattern` says how many came in each of the last hours, the newest first, and `earlier` which release had them before
 * that hour. `steps` is what was done about it, so many hours ago. check.mjs does the same on a real server.
 */
export const issues = [
  { project: 1, error: cart, title: 'TypeError', message: "Cannot read properties of undefined (reading 'price')", place: 'totalOf in src/cart.ts', earlier: ['shop@2.8.0', 96], pattern: (hour) => (hour < 180 ? Math.max(0, [9, 14, 11, 6, 3, 1, 0, 2, 5, 8, 12, 17][hour % 12] - Math.floor(hour / 14)) : 0), steps: [
    { ago: 27, who: 'Alex', what: 'assign', to: 'Alex' },
    { ago: 26.9, who: 'Alex', agent: LAPTOP, what: 'comment', text: 'products.get() finds nothing for mug-blue, which is not sold any more. Old carts still have it.\nA line without a product should be left out of the total.' },
    { ago: 26.5, who: 'Alex', agent: LAPTOP, what: 'link', url: 'https://github.com/example/shop/pull/12' },
  ] },
  { project: 1, error: coupon, title: 'RangeError', message: 'Invalid time value', place: 'isOver in src/coupons.ts', earlier: ['shop@2.7.9', 96], pattern: (hour) => (hour < 6 ? 1 : hour > 190 && hour < 260 ? 2 : 0), steps: [
    { ago: 70, who: 'Mira', what: 'resolve', in: 'shop@2.8.1' },
    { ago: 5, what: 'came_back' },
    { ago: 3, who: 'Mira', what: 'comment', text: 'Coupons without an end were left out of the fix.' },
  ] },
  { project: 1, error: payment, title: 'PaymentError', message: 'The payment could not be saved', place: 'savePayment in src/payments.ts', pattern: (hour) => (hour > 27 && hour < 31 ? 41 : 0), steps: [
    { ago: 28, who: 'Mira', what: 'assign', to: 'Mira' },
  ] },
  { project: 2, error: template, title: 'KeyError', message: "'first_name'", place: 'greeting in mailer/welcome.py', pattern: (hour) => (hour > 60 && hour % 24 === 9 ? 6 : 0), steps: [] },
  { project: 2, error: timeout, title: 'TimeoutError', message: 'smtp.example.com did not answer within 10 s', place: 'deliver in mailer/smtp.py', pattern: (hour) => (hour > 200 && hour < 212 ? 4 : 0), steps: [
    { ago: 199, who: 'Jonas', what: 'comment', text: 'They moved to another data centre. It tries again by itself.' },
    { ago: 198.9, who: 'Jonas', what: 'ignore', minutes: 43_200 },
  ] },
  { project: 1, error: image, title: 'NotFoundError', message: 'No picture for tote-red in size 1200', place: 'pictureOf in src/pictures.ts', pattern: (hour) => (hour > 120 && hour < 170 ? 3 : 0), steps: [
    { ago: 112, who: 'Mira', agent: NIGHTLY, what: 'comment', text: 'The build left out the size 1200. It makes it now.' },
    { ago: 111.8, who: 'Mira', agent: NIGHTLY, what: 'resolve', in: 'shop@2.8.0' },
  ] },
]
/** What the deploys of the shop have told. */
export const releases = [{ project: 1, name: 'shop@2.8.0', ago: 180 }, { project: 1, name: 'shop@2.8.1', ago: 96 }]

export const alerts = [{ id: 1, project: 0, to: 'hooks.slack.com/…x7Qd', waiting: false, sent: 5 * HOUR, error: null, by_agent: true, member: 1, who: 'Alex' }]
export const agents = [
  { id: 1, name: LAPTOP, end: '9f3c', created: 11 * 24 * HOUR, used: 4 * 60_000, member: 1, who: 'Alex' },
  { id: 2, name: NIGHTLY, end: '07be', created: 9 * 24 * HOUR, used: 7 * HOUR, member: 2, who: 'Mira' },
]
/** What was done on the server and not about an issue. */
export const log = [
  { ago: 40 * 24, who: 'Alex', kind: 'member', did: 'invited Mira' },
  { ago: 38 * 24, who: 'Mira', kind: 'member', did: 'chose a password' },
  { ago: 30 * 24, who: 'Alex', kind: 'member', did: 'invited Jonas' },
  { ago: 11 * 24, who: 'Alex', kind: 'agent', did: `connected the agent ${LAPTOP}` },
  { ago: 9 * 24, who: 'Mira', kind: 'agent', did: `connected the agent ${NIGHTLY}` },
  { ago: 8 * 24, who: 'Alex', agent: LAPTOP, kind: 'alert', did: 'added an alert to hooks.slack.com' },
  { ago: 50, who: 'Alex', kind: 'project', did: 'changed what is hidden in new errors', project: 1 },
  { ago: 26, who: 'Jonas', kind: 'signed_in', did: 'signed in' },
  { ago: 20, who: 'Alex', kind: 'member', did: 'invited Noor' },
]
