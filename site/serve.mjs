// Serves dist/ for a look at it. Usage: PORT=4000 node serve.mjs. worker.js does the same for the real site.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const root = join(import.meta.dirname, 'dist')
const TYPES = { '.html': 'text/html', '.md': 'text/markdown', '.txt': 'text/plain', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.png': 'image/png', '.woff2': 'font/woff2' }
const isFile = (path) => existsSync(path) && statSync(path).isFile()

createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  const asked = join(root, normalize(decodeURIComponent(pathname)))
  if (!pathname.endsWith('/') && isFile(join(asked, 'index.html'))) return response.writeHead(301, { Location: `${pathname}/` }).end()
  const page = pathname.replace(/\/$/, '') || '/index'
  const markdown = join(root, `${page}.md`)
  // An agent can ask for Markdown at the address of the page.
  const wanted = (request.headers.accept ?? '').includes('text/markdown') && isFile(markdown) ? markdown : pathname.endsWith('/') ? join(asked, 'index.html') : asked
  const found = isFile(wanted)
  const path = found ? wanted : join(root, '404.html')
  response.writeHead(found ? 200 : 404, { 'Content-Type': `${TYPES[extname(path)] ?? 'application/octet-stream'}${/html|md|txt|css|js|json|svg|xml/.test(extname(path)) ? '; charset=utf-8' : ''}`, 'Cache-Control': 'no-cache', Vary: 'Accept' })
  if (request.method === 'HEAD') response.end()
  else createReadStream(path).pipe(response)
}).listen(Number(process.env.PORT ?? 4000), process.env.HOST ?? '127.0.0.1', function () { console.log(`http://localhost:${this.address().port}`) })
