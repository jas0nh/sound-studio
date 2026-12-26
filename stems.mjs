import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
let busy = false

export async function separate(req, res) {
  const size = Number(req.headers['content-length'])
  if (req.headers['content-type'] !== 'application/octet-stream' ||
      !Number.isInteger(size) || size % 4 || size < 4410 * 4 || size > 60 * 44100 * 4) {
    return res.writeHead(400).end('请提供 0.1 至 60 秒的片段。')
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  if (busy) return res.writeHead(409).end('分轨正在运行，请稍后重试。')
  busy = true
  try {
    const child = spawn('.local/stems/bin/python', ['scripts/separate.py'], {
      cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME, TORCH_HOME: root + '.local/torch' },
      timeout: 180000
    })
    const cancel = () => child.kill()
    res.once('close', cancel)
    const output = []
    child.stdout.on('data', chunk => output.push(chunk))
    child.stderr.pipe(process.stderr, { end: false })
    child.stdin.on('error', () => {}) // Early exit is handled by the close status.
    const done = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    child.stdin.end(Buffer.concat(chunks))
    const status = await done
    res.off('close', cancel)
    if (status !== 0) throw Error('Demucs failed')
    const tracks = Buffer.concat(output)
    if (tracks.length !== size * 4) throw Error('Incomplete separation')
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(tracks)
  } catch {
    if (!res.destroyed) res.writeHead(503).end('分轨失败，请在服务器检查 Demucs 或运行 bash scripts/install-stems.sh。')
  } finally {
    busy = false
  }
}
