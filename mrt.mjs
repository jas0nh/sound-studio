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
  let model = 'mrt2_base'
  let latest
  let idleSince = 0
  let watcher
  const conflict = (message) => Object.assign(new Error(message), { status: 409 })

  async function stopManaged() {
    const child = active
    if (!child) throw conflict('请先关闭手动启动的 MRT2 服务。')
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(conflict('等待模型退出超时，请稍后重试。')), 10000)
      child.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
      child.kill('SIGTERM')
    })
  }

  async function releaseIdle() {
    if (!active || starting) return
    const owner = active
    const current = await status()
    if (owner !== active || starting) return
    if (current !== 'ready' || latest?.active_streams !== 0) {
      idleSince = 0
      return
    }
    if (!idleSince) idleSince = Date.now()
    if (Date.now() - idleSince >= 600000) {
      starting = stopManaged()
        .catch(() => {})
        .finally(() => {
          starting = null
        })
      await starting
    }
  }

  async function status() {
    try {
      const info = await (await fetchImpl(statusUrl, { signal: AbortSignal.timeout(1500) })).json()
      if (info?.mock_mode === false && ['mrt2_small', 'mrt2_base'].includes(info.model_size)) {
        model = info.model_size
        latest = info
        if (info.active_streams) idleSince = 0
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

  async function launch(requested) {
    idleSince = 0
    latest = null
    const current = await status()
    const target = requested ?? model
    if (model === target && (current === 'ready' || current === 'loading')) return { status: current, started: false }
    if (active || latest) {
      if (!latest || latest.active_streams !== 0) throw conflict('MRT2 正在启动或播放，请先停止其他页面的播放。')
      await stopManaged()
    }
    model = target
    mkdirSync(dirname(logPath), { recursive: true })
    const fd = openSync(logPath, 'a')
    let child
    try {
      const env = { ...process.env, MRT_MODEL_SIZE: model, PATH: buildPath(process.env.PATH, process.env.HOME) }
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
    clearInterval(watcher)
    watcher = setInterval(releaseIdle, 30000)
    watcher.unref()
    failed = false
    child.unref?.()
    child.once?.('error', () => {
      if (active === child) {
        active = null
        clearInterval(watcher)
      }
      failed = true
    })
    child.once?.('exit', (code) => {
      if (active === child) {
        active = null
        clearInterval(watcher)
      }
      if (!child.killed && code !== 0) failed = true
    })
    return { status: 'loading', started: true }
  }

  async function start(requested) {
    if (requested && !['mrt2_small', 'mrt2_base'].includes(requested)) throw conflict('未知 MRT2 型号')
    while (starting) await starting
    starting = launch(requested || undefined).finally(() => {
      starting = null
    })
    return starting
  }

  return { status, start, model: () => model }
}

export const defaultController = createMrtController()
export const mrtStatus = defaultController.status
export const startMrt = defaultController.start
