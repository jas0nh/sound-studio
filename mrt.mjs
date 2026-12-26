import { spawn } from 'node:child_process'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultRoot = fileURLToPath(new URL('.', import.meta.url))

function buildPath(basePath = '', home = '') {
  const parts = basePath.split(':').filter(Boolean)
  for (const extra of ['/opt/homebrew/bin', home ? join(home, '.local', 'bin') : '']) {
    if (extra && !parts.includes(extra)) parts.push(extra)
  }
  return parts.join(':')
}

export function createMrtController({
  root = defaultRoot,
  script = 'scripts/mrt.sh',
  statusUrl = 'http://127.0.0.1:8048/api/status',
  logPath = join(root, '.local', 'mrt.log'),
  spawnImpl = spawn,
  fetchImpl = fetch,
} = {}) {
  let active = null
  let failed = false
  let starting = null

  async function status() {
    try {
      const info = await (await fetchImpl(statusUrl, { signal: AbortSignal.timeout(1500) })).json()
      if (info?.mock_mode === false && info?.model_size === 'mrt2_small') {
        if (info.ready) {
          failed = false
          return 'ready'
        }
        if (info.loading) {
          failed = false
          return 'loading'
        }
        return 'failed'
      }
    } catch {}
    if (active && active.exitCode === null && !active.killed) return 'loading'
    if (failed) return 'failed'
    return 'offline'
  }

  async function launch() {
    const current = await status()
    if (current === 'ready' || current === 'loading') return { status: current, started: false }
    mkdirSync(dirname(logPath), { recursive: true })
    const fd = openSync(logPath, 'a')
    let child
    try {
      const env = { ...process.env, PATH: buildPath(process.env.PATH, process.env.HOME) }
      child = spawnImpl('bash', [script], {
        cwd: root,
        env,
        detached: true,
        stdio: ['ignore', fd, fd],
      })
    } finally {
      closeSync(fd)
    }
    active = child
    failed = false
    child.unref?.()
    child.once?.('error', () => {
      if (active === child) active = null
      failed = true
    })
    child.once?.('exit', (code) => {
      if (active === child) active = null
      if (code !== 0) failed = true
    })
    return { status: 'loading', started: true }
  }

  function start() {
    if (!starting) starting = launch().finally(() => { starting = null })
    return starting
  }

  return { status, start }
}

const defaultController = createMrtController()
export const mrtStatus = defaultController.status
export const startMrt = defaultController.start
