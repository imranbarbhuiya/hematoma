// Starts the built server on a new file, for the tests and the benchmark.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Each server and folder leaves with the process.
process.setMaxListeners(0)

export const PASSWORD = 'correct horse battery'

export async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  server.close()
  return port
}

export function newFolder() {
  const folder = mkdtempSync(join(tmpdir(), 'hematoma-'))
  process.on('exit', () => rmSync(folder, { recursive: true, force: true }))
  return folder
}

export async function start(binary, data, { password = PASSWORD, args = [] } = {}) {
  const port = await freePort()
  const child = spawn(resolve(binary), ['--data', data, '--port', String(port), ...args], {
    env: { ...process.env, HEMATOMA_PASSWORD: password },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let log = ''
  child.stderr.on('data', (text) => (log += text))
  const url = `http://127.0.0.1:${port}`
  const exited = once(child, 'exit')
  process.on('exit', () => child.kill('SIGKILL'))
  const until = Date.now() + 10_000
  while (true) {
    if (child.exitCode !== null) throw new Error(`The server stopped: ${log}`)
    if ((await fetch(`${url}/health`).catch(() => null))?.ok) break
    if (Date.now() > until) throw new Error(`The server did not start: ${log}`)
    await new Promise((done) => setTimeout(done, 20))
  }
  return {
    url,
    child,
    log: () => log,
    api: (path, options = {}) =>
      fetch(url + path, { ...options, headers: { authorization: `Bearer ${password}`, ...options.headers } }),
    async stop(signal = 'SIGTERM') {
      child.kill(signal)
      const [code] = await exited
      return code
    },
  }
}

export async function addProject(server, name) {
  const response = await server.api('/v1/projects', { method: 'POST', body: JSON.stringify({ name }) })
  return response.json()
}
