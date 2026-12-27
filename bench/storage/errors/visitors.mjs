// Runs into the shop's bugs. Its own process, or its requests would end up in the breadcrumbs. PORT=PORT N=COUNT node visitors.mjs
import { randomUUID } from 'node:crypto'
import { below, hex, pick, pickSkewed } from './random.mjs'

const shop = `http://127.0.0.1:${process.env.PORT}`
const names = await (await fetch(`${shop}/names`)).json()
const browsers = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0',
  'okhttp/5.1.0',
]

let left = Number(process.env.N)
async function visit() {
  while (left-- > 0) {
    const query = `u=${below(4000)}&ref=${pick(['mail', 'ads', 'home'])}`
    const response = await fetch(`${shop}/api/${pickSkewed(names)}/${below(1e6)}?${query}`, {
      method: pick(['GET', 'POST']),
      headers: {
        'user-agent': pick(browsers),
        'x-request-id': randomUUID(),
        cookie: `sid=${hex(16)}; theme=dark`,
        'accept-language': pick(['en-GB', 'de', 'hi']),
        'content-type': 'application/json',
      },
    })
    await response.arrayBuffer()
  }
}
await Promise.all(Array.from({ length: 6 }, visit))
