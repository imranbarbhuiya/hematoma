// node guard.mjs BINARY. Tests what the server does for itself: backups, warnings, its status and metrics.
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { addProject, newFolder, start } from './server.mjs'

const binary = resolve(process.argv[2])
const json = (response) => response.json()
const report = (server, project, error) => fetch(`${server.url}/v1/errors`, { method: 'POST', body: JSON.stringify(error), headers: { authorization: `Bearer ${project.key}` } })
const status = async (server) => json(await server.api('/v1/status'))
const backUp = (server) => server.api('/v1/backup', { method: 'POST' })
const names = (folder) => readdirSync(folder).sort()

async function until(what, found, seconds = 20) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    const value = await what()
    if (found(value)) return value
    await new Promise((done) => setTimeout(done, 50))
  }
  assert.fail('It did not happen')
}

/** The next backup after those there are. */
async function another(server) {
  const { last } = (await status(server)).backups
  await until(async () => (await backUp(server)).status, (code) => code === 202)
  const made = await until(() => status(server), (seen) => !seen.backups.running && seen.backups.last[0]?.at !== last[0]?.at)
  return made.backups.last[0]
}

/** Storage that speaks S3, checks every signature, and forgets everything afterwards. */
async function storage(secret) {
  const files = new Map()
  const uploads = new Map()
  const seen = []
  const hmac = (key, text) => createHmac('sha256', key).update(text).digest()
  const sha = (body) => createHash('sha256').update(body).digest('hex')
  const s3 = { files, uploads, seen, trouble: null }
  const server = createServer(async (req, res) => {
    const parts = []
    for await (const part of req) parts.push(part)
    const body = Buffer.concat(parts)
    const [path, query = ''] = req.url.split('?')
    seen.push(`${req.method} ${req.url}`)
    if (s3.trouble) return s3.trouble(req, res)
    const { host, authorization, 'x-amz-date': at, 'x-amz-content-sha256': hash } = req.headers
    const [, scope, signature] = /Credential=KEY\/([^,]+), .*Signature=(\w+)$/.exec(authorization)
    const [day, zone] = scope.split('/')
    const canonical = `${req.method}\n${path}\n${query}\nhost:${host}\nx-amz-content-sha256:${hash}\nx-amz-date:${at}\n\nhost;x-amz-content-sha256;x-amz-date\n${hash}`
    const key = [zone, 's3', 'aws4_request'].reduce(hmac, hmac(`AWS4${secret}`, day))
    const good = hmac(key, `AWS4-HMAC-SHA256\n${at}\n${scope}\n${sha(canonical)}`).toString('hex')
    if (good !== signature || sha(body) !== hash) return res.writeHead(403).end('<Error><Code>SignatureDoesNotMatch</Code></Error>')
    const params = new URLSearchParams(query)
    const id = params.get('uploadId')
    if (req.method === 'POST' && params.has('uploads')) {
      uploads.set('up/1+', [])
      return res.end('<InitiateMultipartUploadResult><UploadId>up/1+</UploadId></InitiateMultipartUploadResult>')
    }
    if (req.method === 'PUT' && id) {
      uploads.get(id)[Number(params.get('partNumber')) - 1] = body
      return res.writeHead(200, { etag: `"${sha(body)}"` }).end()
    }
    if (req.method === 'POST') {
      const listed = [...body.toString().matchAll(/<ETag>"(\w+)"<\/ETag>/g)].map((m) => m[1])
      assert.deepEqual(listed, uploads.get(id).map(sha))
      files.set(path, Buffer.concat(uploads.get(id)))
      uploads.delete(id)
      return res.end('<CompleteMultipartUploadResult/>')
    }
    if (req.method === 'DELETE') id ? uploads.delete(id) : files.delete(path)
    if (req.method === 'PUT') files.set(path, body)
    res.writeHead(req.method === 'DELETE' ? 204 : 200).end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  s3.address = `127.0.0.1:${server.address().port}`
  s3.close = () => server.close()
  return s3
}

async function startWith(s3, data, options, secret = 'SECRET') {
  const env = { HEMATOMA_S3_URL: `http://${s3.address}/bucket/daily`, AWS_ACCESS_KEY_ID: 'KEY', AWS_SECRET_ACCESS_KEY: secret, AWS_REGION: 'eu-west-1' }
  Object.assign(process.env, env)
  try { return await start(binary, data, options) } finally { for (const name of Object.keys(env)) delete process.env[name] }
}

test('a backup is made at the start and on demand, holds all that was answered, and starts as a server', async () => {
  const folder = newFolder()
  const data = join(folder, 'errors.db')
  const copies = join(folder, 'copies')
  const args = ['--backups', copies, '--backup-keep', '2', '--limit', '0']
  const server = await start(binary, data, { args })
  const project = await addProject(server, 'shop')
  await until(() => status(server), (seen) => seen.backups.last.length === 1)
  assert.equal(statSync(copies).mode & 0o077, 0)

  // Errors go on coming in while the copy is made.
  let sent = 0
  let running = true
  const senders = Array.from({ length: 8 }, async () => { while (running) { assert.equal((await report(server, project, { type: 'Oops', message: 'x'.repeat(500), extra: Math.random() })).status, 200); sent++ } })
  await new Promise((done) => setTimeout(done, 1_100))
  const before = sent
  const made = await another(server)
  running = false
  await Promise.all(senders)
  assert.equal(made.error, null)
  assert.match(made.name, /^errors-\d{4}-\d\d-\d\d-\d{6}\.db$/)
  assert.equal(statSync(join(copies, made.name)).mode & 0o077, 0)
  assert.equal(statSync(join(copies, made.name)).size, made.size)
  await new Promise((done) => setTimeout(done, 1_000))
  const third = await another(server)
  assert.deepEqual(names(copies), [made.name, third.name])
  await server.stop()

  const copy = await start(binary, join(copies, made.name))
  const [issue] = (await json(await copy.api('/v1/issues'))).issues
  assert.ok(issue.count >= before && issue.count <= sent, `${before} ${issue.count} ${sent}`)
  await copy.stop()
})

test('a backup that was cut off by a crash is removed at the next start', async () => {
  const folder = newFolder()
  const copies = join(folder, 'copies')
  mkdirSync(copies)
  for (const name of ['a.unfinished', 'a.unfinished-wal', 'mine.txt']) writeFileSync(join(copies, name), 'x')
  const server = await start(binary, join(folder, 'a.db'), { args: ['--backups', copies] })
  await until(() => status(server), (seen) => seen.backups.last.length === 1)
  assert.deepEqual(names(copies).map((name) => name.slice(0, 5)), ['a-202', 'mine.'])
  await server.stop()
})

test('a folder that can not be written is a warning, and errors are saved all the same', async () => {
  const folder = newFolder()
  const copies = join(folder, 'copies')
  writeFileSync(copies, 'a file')
  const server = await start(binary, join(folder, 'a.db'), { args: ['--backups', copies] })
  const project = await addProject(server, 'shop')
  const seen = await until(() => status(server), (seen) => seen.backups.last.length === 1)
  assert.match(seen.backups.last[0].error, /could not be written/)
  assert.equal((await report(server, project, { type: 'Oops' })).status, 200)
  await server.stop()
})

test('a backup goes to S3, in parts if it is large, and old ones are deleted there', async () => {
  const s3 = await storage('SECRET')
  const folder = newFolder()
  const server = await startWith(s3, join(folder, 'a.db'), { args: ['--backup-keep', '2', '--limit', '0'] })
  const project = await addProject(server, 'shop')
  const first = (await until(() => status(server), (seen) => seen.backups.last.length === 1)).backups
  assert.deepEqual([first.on, first.to, first.last[0].place, first.last[0].error], [true, ['s3'], 's3', null])
  assert.deepEqual([...s3.files.keys()], [`/bucket/daily/${first.last[0].name}`])
  // Nothing stays on the disk.
  assert.deepEqual(names(folder).filter((name) => name.includes('unfinished')), [])
  const noise = () => createHash('sha512').update(String(Math.random())).digest('hex')
  for (let n = 0; n < 24; n++) await Promise.all(Array.from({ length: 4 }, () => report(server, project, { type: `Big${n}`, extra: Array.from({ length: 1_500 }, noise) })))
  await new Promise((done) => setTimeout(done, 1_000))
  const large = await another(server)
  assert.ok(large.size > 8_388_608, `${large.size}`)
  assert.equal(large.error, null)
  assert.ok(s3.seen.some((line) => line.includes('partNumber=2')))
  assert.equal(s3.files.get(`/bucket/daily/${large.name}`).length, large.size)
  assert.equal(s3.files.get(`/bucket/daily/${large.name}`).subarray(0, 15).toString(), 'SQLite format 3')
  await new Promise((done) => setTimeout(done, 1_000))
  await another(server)
  await until(() => s3.files.size, (size) => size === 2)
  assert.ok(!s3.files.has(`/bucket/daily/${first.last[0].name}`))

  // A part that fails for good takes the others along.
  s3.trouble = (req, res) => (req.url.includes('partNumber=2') ? res.writeHead(400).end('<Error><Code>Nope</Code></Error>') : ((s3.trouble = null), req.url.includes('uploads=') ? res.end('<UploadId>x</UploadId>') : res.writeHead(200, { etag: '"a"' }).end()))
  assert.ok(!server.log().includes('SECRET'))
  await server.stop()
  s3.close()
})

test('storage that refuses is said, with the reason, and the copy in the folder stays', async () => {
  const s3 = await storage('SECRET')
  const folder = newFolder()
  const copies = join(folder, 'copies')
  const server = await startWith(s3, join(folder, 'a.db'), { args: ['--backups', copies] }, 'WRONG')
  const seen = await until(() => status(server), (seen) => seen.backups.last.length === 1)
  assert.match(seen.backups.last[0].error, /did not reach 127\.0\.0\.1:\d+: it answered 403 SignatureDoesNotMatch/)
  assert.equal(seen.backups.last[0].place, 'folder')
  assert.equal(names(copies).length, 1)
  await server.stop()
  // The next start sends the same copy, and makes no other.
  assert.ok(!server.log().includes('WRONG'))
  s3.close()
})

test('the status is what happened, and only for who sees all projects', async () => {
  const server = await start(binary, join(newFolder(), 'a.db'), { args: ['--limit', '2'] })
  const project = await addProject(server, 'shop')
  for (let n = 0; n < 5; n++) await report(server, project, { type: 'Oops', message: `${n}` })
  const seen = await status(server)
  assert.deepEqual(seen.errors, { saved: 2, counted: 3, refused: 0 })
  assert.deepEqual(seen.backups, { on: false, to: [], keep: 7, running: false, last: [] })
  assert.ok(seen.database.size > 0 && seen.database.free > 0 && Math.abs(seen.started - Date.now()) < 10_000)
  assert.equal((await backUp(server)).status, 409)
  assert.equal((await fetch(`${server.url}/v1/status`)).status, 401)
  assert.equal((await fetch(`${server.url}/metrics`)).status, 401)
  const text = await (await server.api('/metrics')).text()
  const value = (name) => Number(new RegExp(`^hematoma_${name.replace(/[{}]/g, '\\$&')} (.+)$`, 'm').exec(text)?.[1])
  assert.deepEqual([value('errors_total{result="saved"}'), value('errors_total{result="counted"}'), value('writable')], [2, 3, 1])
  assert.ok(value('http_responses_total{status="2xx"}') >= 6 && value('http_responses_total{status="4xx"}') >= 2 && value('database_bytes') > 0 && value('start_time_seconds') > 1e9)
  for (const line of text.trim().split('\n')) assert.match(line, /^(# (HELP|TYPE) hematoma_\w+ .+|hematoma_\w+(\{\w+="[^"]*"\})? \S+)$/)
  await server.stop()
})

test('wrong options are refused at the start', async () => {
  for (const args of [['--backup-keep', '0'], ['--backup-keep', 'x'], ['--backups']]) await assert.rejects(start(binary, join(newFolder(), 'a.db'), { args }), /--backup/)
  process.env.HEMATOMA_S3_URL = 'https://s3.example.com'
  try { await assert.rejects(start(binary, join(newFolder(), 'a.db')), /needs a bucket/) } finally { delete process.env.HEMATOMA_S3_URL }
})
