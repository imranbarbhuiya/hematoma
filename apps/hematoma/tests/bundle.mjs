// Uploads source maps like `sentry-cli` does, for the tests and the benchmark.
import { createHash } from 'node:crypto'
import { crc32, deflateRawSync, gzipSync } from 'node:zlib'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function vlq(...numbers) {
  return numbers.map((n) => {
    let left = n < 0 ? -n * 2 + 1 : n * 2
    let out = ''
    do { out += ALPHABET[(left & 31) | (left > 31 ? 32 : 0)]; left >>>= 5 } while (left)
    return out
  }).join('')
}

/** `files` is a list of [name, content]. */
export function zip(files) {
  const parts = [Buffer.from('SYSB\x02\0\0\0', 'latin1')]
  const list = []
  let at = parts[0].length
  for (const [name, content] of files) {
    const body = deflateRawSync(content)
    const about = Buffer.alloc(26)
    about.writeUInt16LE(20, 0)
    about.writeUInt16LE(8, 4)
    about.writeUInt32LE(crc32(content), 10)
    about.writeUInt32LE(body.length, 14)
    about.writeUInt32LE(Buffer.byteLength(content), 18)
    about.writeUInt16LE(Buffer.byteLength(name), 22)
    const where = Buffer.alloc(14)
    where.writeUInt32LE(at, 10)
    list.push(Buffer.from('PK\x01\x02\x14\0', 'latin1'), about, where, Buffer.from(name))
    const local = [Buffer.from('PK\x03\x04', 'latin1'), about, Buffer.from(name), body]
    parts.push(...local)
    at += local.reduce((sum, part) => sum + part.length, 0)
  }
  const directory = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1')
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, directory, end])
}

/** `maps` is a list of { debugId, map }, where map is an object or text. */
export function bundle(maps) {
  const files = {}
  const contents = maps.map(({ debugId, map }, i) => {
    files[`files/_/_/${i}.js.map`] = { type: 'source_map', url: `~/${i}.js.map`, headers: debugId ? { 'debug-id': debugId } : {} }
    return [`files/_/_/${i}.js.map`, typeof map === 'string' ? map : JSON.stringify(map)]
  })
  return zip([...contents, ['manifest.json', JSON.stringify({ files })]])
}

const sha1 = (bytes) => createHash('sha1').update(bytes).digest('hex')

/** Returns the last answer, when the server is done with it. */
export async function upload(server, key, bytes, { skip = () => false, debugFile } = {}) {
  const headers = { authorization: `Bearer ${key}` }
  const options = await (await fetch(`${server.url}/api/0/organizations/any/chunk-upload/`, { headers })).json()
  const chunks = []
  for (let at = 0; at < bytes.length; at += options.chunkSize) chunks.push(bytes.subarray(at, at + options.chunkSize))
  const checksum = sha1(bytes)
  const [path, about] = debugFile
    ? ['projects/any/any/files/difs/assemble/', { [checksum]: { ...debugFile, chunks: chunks.map(sha1) } }]
    : ['organizations/any/artifactbundle/assemble/', { checksum, chunks: chunks.map(sha1), projects: ['any'] }]
  const ask = async () => {
    const response = await fetch(`${server.url}/api/0/${path}`, { method: 'POST', headers, body: JSON.stringify(about) })
    if (!response.ok) throw new Error(`${response.status} ${await response.text()}`)
    const answer = await response.json()
    return debugFile ? answer[checksum] : answer
  }
  let answer = await ask()
  const missing = new Set(answer.missingChunks)
  for (const chunk of chunks) {
    if (!missing.has(sha1(chunk)) || skip(chunk)) continue
    const form = new FormData()
    form.append('file_gzip', new Blob([gzipSync(chunk, { level: 1 })]), sha1(chunk))
    const response = await fetch(options.url, { method: 'POST', headers, body: form })
    if (response.status !== 200) throw new Error(`${response.status} ${await response.text()}`)
  }
  answer = await ask()
  while (answer.state === 'created' || answer.state === 'assembling') {
    await new Promise((done) => setTimeout(done, 20))
    answer = await ask()
  }
  return answer
}
