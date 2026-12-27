// Stands in for the server: writes every error the SDKs send to a file, one JSON event per line, exactly as sent.
// node sink.mjs PORT FILE, and GET /stop to finish.
import { createWriteStream } from 'node:fs'
import http from 'node:http'
import zlib from 'node:zlib'

const NEWLINE = 10
const [port, file] = process.argv.slice(2)
const out = createWriteStream(file)
const decoders = { gzip: zlib.gunzipSync, br: zlib.brotliDecompressSync, deflate: zlib.inflateSync, zstd: zlib.zstdDecompressSync }

/** An envelope is a header line, then a header line and a payload for each item. */
function* events(envelope) {
  let at = envelope.indexOf(NEWLINE) + 1
  while (at > 0 && at < envelope.length) {
    const headerEnd = envelope.indexOf(NEWLINE, at)
    if (headerEnd < 0) return
    const header = JSON.parse(envelope.subarray(at, headerEnd))
    const from = headerEnd + 1
    let to = header.length === undefined ? envelope.indexOf(NEWLINE, from) : from + header.length
    if (to < 0) to = envelope.length
    if (header.type === 'event') yield envelope.subarray(from, to)
    at = to + 1
  }
}

const server = http.createServer(async (request, response) => {
  const chunks = await request.toArray()
  if (request.url === '/stop') {
    response.end()
    server.close()
    server.closeAllConnections()
    out.end()
    return
  }
  const body = Buffer.concat(chunks)
  const decode = decoders[request.headers['content-encoding']]
  for (const event of events(decode ? decode(body) : body)) {
    out.write(event)
    out.write('\n')
  }
  response.setHeader('content-type', 'application/json')
  response.end('{}')
})
server.listen(Number(port), '127.0.0.1')
