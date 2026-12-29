// node bench/large.mjs ./before [./after]
// Three starts per binary in turn on copies of the same clean file, with a warm OS cache.
// Times are milliseconds to the first /health response, the dashboard's first round of API
// calls (no browser rendering), then medians of 31 warm requests including JSON decoding.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { constants, copyFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { addProject, freePort, newFolder, PASSWORD, start } from '../apps/hematoma/tests/server.mjs'

const binaries = process.argv.slice(2)
assert.ok(binaries.length, 'node bench/large.mjs BINARY [BINARY ...]')
const folder = newFolder()
const data = join(folder, 'large.db')
const projects = 50
const kinds = 200
const perKind = 100
const total = kinds * perKind * projects

function report(n) {
  const group = `cart-${n % kinds}`
  return {
    type: 'TypeError', message: `Cannot read total in ${group}.`, group, sample: n,
    stack: `  at total (/app/${group}.js:8:20)`, user: `visitor${n}@example.com`,
    release: 'shop@1.0', environment: 'live',
  }
}

// Let the server write a whole project, with both packs and loose errors. Copy it to
// other projects, keeping the same fingerprints and giving each error a fresh UUID.
async function seed(binary) {
  const server = await start(binary, data)
  try {
    const { key } = await addProject(server, 'shop1')
    for (let id = 2; id <= projects; id++) await addProject(server, `shop${id}`)
    let next = 0
    await Promise.all(Array.from({ length: 32 }, async () => {
      while (next < kinds * perKind) {
        const response = await server.api('/v1/errors', {
          method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(report(next++)),
        })
        assert.equal(response.status, 200, await response.text())
      }
    }))
  } finally {
    assert.equal(await server.stop(), 0)
  }
  const db = new DatabaseSync(data)
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n
  assert.equal(count('issues'), kinds)
  assert.equal(count('errors'), kinds * perKind)
  const packs = count('packs')
  const labels = count('labels')
  assert.ok(packs && count('loose') && labels)
  db.exec('BEGIN; CREATE TEMP TABLE visitors AS SELECT * FROM people')
  for (let p = 1; p < projects; p++) {
    const i = p * kinds
    const e = i * perKind
    const l = p * labels
    db.exec(`
      INSERT INTO issues(id, project, fingerprint, title, message, place, level, first_seen, last_seen, count, home, spiked)
        SELECT id+${i}, ${p + 1}, fingerprint, title, message, place, level, first_seen, last_seen, count, home+${i}, spiked FROM issues WHERE id<=${kinds};
      INSERT INTO chapters SELECT id+${i}, issue+${i}, started, first_error+${e}, first FROM chapters WHERE id<=${kinds};
      INSERT INTO packs SELECT id+${p * packs}, body FROM packs WHERE id<=${packs};
      INSERT INTO errors SELECT id+${e}, randomblob(16), issue+${i}, at, pack+${p * packs}, slot FROM errors WHERE id<=${kinds * perKind};
      INSERT INTO loose SELECT chapter+${i}, error+${e}, body FROM loose WHERE chapter<=${kinds};
      INSERT INTO people SELECT name, error+${e} FROM visitors;
      INSERT INTO hours SELECT issue+${i}, hour, count FROM hours WHERE issue<=${kinds};
      INSERT INTO labels SELECT id+${l}, ${p + 1}, kind, name, first_seen, last_seen, told, told_at, package FROM labels WHERE id<=${labels};
      INSERT INTO seen SELECT issue+${i}, release+${l}, environment+${l}, first_seen, last_seen, count FROM seen WHERE issue<=${kinds};
      INSERT INTO events(at, issue, came_back) SELECT at, issue+${i}, came_back FROM events WHERE issue<=${kinds};
    `)
  }
  db.exec('COMMIT')
  assert.equal(count('issues'), kinds * projects)
  assert.equal(count('errors'), total)
  assert.equal(count('people'), total)
  db.close()
  console.log({ errors: total, issues: kinds * projects, projects, bytes: statSync(data).size })
}

const median = (times) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)]
async function elapsed(fn) {
  const from = performance.now()
  await fn()
  return performance.now() - from
}

async function measure(binary) {
  const file = join(folder, 'run.db')
  copyFileSync(data, file, constants.COPYFILE_FICLONE)
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const get = async (path) => {
    const response = await fetch(`${base}/v1/${path}`, { headers: { authorization: `Bearer ${PASSWORD}` } })
    assert.equal(response.status, 200, path)
    return response.json()
  }
  const dashboard = async () => {
    await get('me')
    await get('projects')
    await Promise.all([get('labels?project=0'), get('people?project=0')])
    const page = await get('issues?project=0&state=open&words=&environment=&release=&assignee=')
    await get('status')
    return page
  }
  // Avoid the 20 ms polling interval in the test helper.
  const from = performance.now()
  const child = spawn(resolve(binary), ['--data', file, '--port', String(port)], {
    env: { ...process.env, HEMATOMA_PASSWORD: PASSWORD }, stdio: ['ignore', 'ignore', 'pipe'],
  })
  const exited = once(child, 'exit')
  const timeout = setTimeout(() => child.kill('SIGKILL'), 30_000)
  try {
    for await (const line of createInterface({ input: child.stderr })) {
      if (line.includes('Hematoma is on')) break
      console.error(line)
    }
    assert.equal(await (await fetch(base + '/health')).text(), 'ok')
    const times = { startup: performance.now() - from }
    clearTimeout(timeout)
    let page
    times.firstPage = await elapsed(async () => { page = await dashboard() })
    assert.ok(page.more && page.issues.length === 50)
    const issue = `issues/${page.issues[0].id}`
    const words = 'issues?words=cart-17.'
    const person = 'search?for=visitor42%40example.com'
    assert.equal((await get(issue)).issue.count, perKind)
    assert.equal((await get(words)).issues.length, projects)
    const hits = (await get(person)).errors
    assert.equal(hits.length, projects)
    for (const id of [1, total, hits[0].id]) {
      const { info, error } = await get(`errors/${id}`)
      assert.equal(info.id, id)
      assert.deepEqual(error, report(id === hits[0].id ? 42 : error.sample))
    }
    for (const [name, path] of Object.entries({ list: 'issues', issue, words, person })) {
      const samples = []
      for (let i = 0; i < 31; i++) samples.push(await elapsed(() => get(path)))
      times[name] = median(samples)
    }
    return times
  } finally {
    clearTimeout(timeout)
    child.kill()
    const [code] = await exited
    assert.equal(code, 0)
  }
}

await seed(binaries[0])
const runs = binaries.map(() => [])
for (let round = 0; round < 3; round++) {
  for (const [i, binary] of binaries.entries()) {
    const times = await measure(binary)
    runs[i].push(times)
    console.log(JSON.stringify({ binary, round, ...times }))
  }
}
for (const [i, binary] of binaries.entries()) {
  const ms = Object.fromEntries(Object.keys(runs[i][0]).map((key) => [key, +median(runs[i].map((row) => row[key])).toFixed(3)]))
  console.log(JSON.stringify({ binary, medianMs: ms }))
}
