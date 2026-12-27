// node run.mjs BINARY ERRORS.jsonl [SENDERS]. Sends every error to a new server over HTTP, stops it, measures the file, then starts it
// again and compares each error with what was sent.
import { readFileSync, statSync } from 'node:fs'
import http from 'node:http'
import { join } from 'node:path'
import { addProject, newFolder, start } from '../apps/hematoma/tests/server.mjs'

const [binary, file, senders = '64'] = process.argv.slice(2)
const errors = readFileSync(file, 'utf8').trimEnd().split('\n')
const data = join(newFolder(), 'bench.db')
const agent = new http.Agent({ keepAlive: true, maxSockets: Number(senders) })

function request(url, options, body) {
  return new Promise((done, fail) => {
    const sent = http.request(url, { agent, ...options }, async (response) => {
      const text = Buffer.concat(await response.toArray()).toString()
      if (response.statusCode === 200) done(text)
      else fail(new Error(`${response.statusCode}: ${text}`))
    })
    sent.on('error', fail).end(body)
  })
}

async function all(count, work) {
  let next = 0
  const from = performance.now()
  await Promise.all(Array.from({ length: Number(senders) }, async () => {
    while (next < count) await work(next++)
  }))
  return Math.round(count / ((performance.now() - from) / 1000))
}

let server = await start(binary, data)
const project = await addProject(server, 'bench')
const headers = { 'x-sentry-auth': `Sentry sentry_key=${project.key}` }
const stored = await all(errors.length, (i) => request(`${server.url}/api/${project.id}/envelope/`, { method: 'POST', headers }, `{}\n{"type":"event"}\n${errors[i]}\n`))
const memory = Number((await import('node:child_process')).execFileSync('ps', ['-o', 'rss=', '-p', server.child.pid])) / 1024
await server.stop()

const raw = errors.reduce((sum, error) => sum + Buffer.byteLength(error), 0)
const size = statSync(data).size
server = await start(binary, data)
const sent = new Set(errors)
const read = await all(errors.length, async (i) => {
  const text = await request(`${server.url}/v1/errors/${i + 1}`, { headers: { authorization: 'Bearer correct horse battery' } })
  // Taking it out of the set also finds an error that is there twice.
  if (!sent.delete(text.slice(text.indexOf(',"error":') + 9, -1))) throw new Error(`Error ${i + 1} is not what was sent`)
})
const { issues } = JSON.parse(await request(`${server.url}/v1/issues`, { headers: { authorization: 'Bearer correct horse battery' } }))
await server.stop()
const per = (bytes) => `${Math.round(bytes / errors.length).toLocaleString('en')} B`
console.log(`${errors.length} errors of ${issues.length} issues: sent ${per(raw)} each, stored ${per(size)} each, ${(raw / size).toFixed(1)} times smaller. All came back as they were sent.`)
console.log(`stored ${stored.toLocaleString('en')}/s, read ${read.toLocaleString('en')}/s, ${Math.round(memory)} MB of memory`)
agent.destroy()
process.exit()
