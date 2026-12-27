// A small Express shop with sixteen bugs, reporting them with the Sentry SDK. SINK=PORT PORT=PORT node shop.mjs
import { randomUUID } from 'node:crypto'
import * as Sentry from '@sentry/node'
import { below, hex, pick } from './random.mjs'

Sentry.init({
  dsn: `http://key@127.0.0.1:${process.env.SINK}/1`,
  release: 'shop@1.4.2',
  environment: 'production',
  includeLocalVariables: true,
  sendDefaultPii: true,
  // It would drop an error that repeats the one before it.
  integrations: (defaults) => defaults.filter((integration) => integration.name !== 'Dedupe'),
  transportOptions: { bufferSize: 9000 },
})
// The SDK patches Express only when that loads after it.
const { default: express } = await import('express')

class PaymentError extends Error {
  name = 'PaymentError'
  constructor(message, code) {
    super(message)
    this.code = code
  }
}
class NotFound extends Error {
  name = 'NotFound'
}

const db = {
  insertOrder(id) {
    throw Object.assign(new Error('duplicate key value violates unique constraint "orders_pkey"'), {
      code: '23505',
      detail: `Key (id)=(${id}) already exists.`,
    })
  },
  stock(sku) {
    throw new Error(`Query for ${sku} timed out after ${3000 + below(900)}ms`)
  },
}

const newCart = (user) => ({
  id: randomUUID(),
  user,
  items: Array.from({ length: 1 + below(5) }, () => ({
    sku: `SKU-${below(900)}`,
    qty: 1 + below(4),
    price: { amount: below(9000), currency: 'EUR' },
  })),
})
const total = (cart) => cart.items.reduce((sum, item) => sum + item.price.amount * item.qty, 0)
const descend = (left) => (left ? descend(left - 1) : null.leaf)

const bugs = {
  checkout(request) {
    const cart = newCart(request.query.u)
    pick(cart.items).price = null
    return total(cart)
  },
  login: () => JSON.parse(Buffer.from('eyJ1IjoxLA', 'base64').toString()).user.name,
  order: () => db.insertOrder(below(1e6)),
  stock: () => db.stock(`SKU-${below(900)}`),
  pay() {
    const intent = `pi_${hex(12)}`
    throw new PaymentError(`Card declined for ${intent}`, pick(['insufficient_funds', 'do_not_honor', 'expired_card']))
  },
  user() {
    throw new NotFound(`User ${below(90000)} not found`)
  },
  date: () => new Date('yesterday').toISOString(),
  depth: () => descend(12),
  big: () => new Array(-1 - below(5)),
  regex: () => new RegExp(`(${pick(['a', 'b', 'c'])}`),
  async async() {
    const user = await Promise.resolve(null)
    return user.profile.avatar
  },
  async fetch() {
    const cause = Object.assign(new Error(`connect ECONNREFUSED 10.0.${below(9)}.${below(250)}:8443`), { code: 'ECONNREFUSED' })
    throw new TypeError('fetch failed', { cause })
  },
  search: (request) => request.query.missing.toLowerCase(),
  upload() {
    throw new RangeError(`File too large: ${below(9e8)} bytes (limit 26214400)`)
  },
  assert() {
    const paid = below(100)
    throw new Error(`invariant: total ${paid} != ${paid + 1}`)
  },
  hook() {
    throw new Error(`Invalid signature for webhook evt_${hex(10)}`)
  },
}

const app = express()
app.use(express.json())
app.get('/names', (_request, response) => response.json(Object.keys(bugs)))
for (const [name, bug] of Object.entries(bugs)) {
  app.all(`/api/${name}/:id`, async (request, response) => {
    const id = request.query.u
    Sentry.setUser({ id, email: `user${id}@example.com`, ip_address: `203.0.113.${below(250)}` })
    Sentry.setTag('plan', pick(['free', 'pro', 'team']))
    for (let i = 3 + below(20); i > 0; i--) {
      const what = pick(['cache miss', 'cache hit', 'loaded user', 'GET /internal/price', 'session refreshed'])
      Sentry.addBreadcrumb({ category: 'console', level: 'log', message: `${what} ${hex(4)} ${below(500)}ms` })
    }
    await bug(request)
    response.end()
  })
}
Sentry.setupExpressErrorHandler(app)
app.use((_error, _request, response, _next) => response.status(500).end())
app.listen(Number(process.env.PORT), '127.0.0.1')
process.on('SIGTERM', async () => {
  await Sentry.flush(20_000)
  process.exit()
})
