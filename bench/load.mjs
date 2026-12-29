// node bench/load.mjs BINARY ERRORS.jsonl [SENDERS]
// Use "sink" as BINARY to measure the same senders against an HTTP server
// that reads every byte and immediately acknowledges it, without storage.
// COMMITS=1 also reads the transaction counter after timing, before the kill.
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { addProject, newFolder, start } from '../apps/hematoma/tests/server.mjs'

const [binary, file, senders = '64'] = process.argv.slice(2)
const folder = newFolder()
const client = join(folder, 'load')
const data = join(folder, 'bench.db')
execFileSync('cc', ['-O2', '-pthread', fileURLToPath(new URL('load.c', import.meta.url)), '-o', client])

async function run(port, { id, key }) {
  const { stdout } = await promisify(execFile)(client, [file, senders, String(port), String(id), key])
  return JSON.parse(stdout)
}

// macOS ps reports hundredths of a second. On Linux ps drops fractions.
function usage(pid) {
  const [rss, time] = execFileSync('ps', ['-o', 'rss=,time=', '-p', pid], { encoding: 'utf8' }).trim().split(/\s+/)
  let seconds = time.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  if (process.platform === 'linux') {
    const fields = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' ')
    seconds = (Number(fields[11]) + Number(fields[12])) / Number(execFileSync('getconf', ['CLK_TCK']))
  }
  return { rss: Number(rss), seconds }
}

if (binary === 'sink') {
  const sink = createServer((req, res) => {
    req.resume().on('end', () => res.end('{"id":"00000000000000000000000000000000"}'))
  }).listen(0, '127.0.0.1')
  await once(sink, 'listening')
  try {
    console.log(JSON.stringify(await run(sink.address().port, { id: 0, key: '0'.repeat(32) })))
  } finally {
    sink.close()
  }
} else {
  const server = await start(binary, data)
  const project = await addProject(server, 'bench')
  async function commits() {
    const text = await (await server.api('/metrics')).text()
    const match = text.match(/^hematoma_commits_total (\d+)/m)
    assert.ok(match, 'missing commit counter')
    return Number(match[1])
  }
  const initial = process.env.COMMITS === '1' ? await commits() : undefined
  const before = usage(server.child.pid)
  const result = await run(new URL(server.url).port, project)
  const after = usage(server.child.pid)
  if (initial !== undefined) result.commits = (await commits()) - initial
  await server.stop('SIGKILL')
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(data)
  assert.equal(db.prepare('SELECT count(*) AS n FROM errors').get().n, result.errors)
  db.close()
  result.serverUs = Math.round(1e6 * (after.seconds - before.seconds) / result.errors)
  result.rssMiB = Math.round(after.rss / 1024)
  result.rssGrowthBytesPerError = Math.round(1024 * (after.rss - before.rss) / result.errors)
  console.log(JSON.stringify(result))
}
