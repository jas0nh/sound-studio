import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { qwenModels } from './ollama.mjs'
import { modelInfo } from './modelInfo.mjs'
import { planModels, ensurePlanCatalog } from './chatgpt.mjs'

const exec = promisify(execFile)
const unavailable = message => Object.assign(new Error(message), { status: 409 })

function unique(items) {
  const seen = new Set()
  return items.filter(({id}) => {
    if (typeof id !== 'string' || !id || seen.has(id)) return false
    seen.add(id)
    return true
  })
}

export function arkModels(items) {
  const rank = id => /astra/i.test(id) ? 0 : /\bsol\b/i.test(id) ? 1 : 2
  return unique(items.filter(m => m.visibility === 'list')
    .map(modelInfo))
    .sort((a,b) => rank(a.id) - rank(b.id) ||
      (rank(a.id) < 2 ? b.id.localeCompare(a.id, 'en', {numeric:true}) : 0))
}

export function agyModels(stdout) {
  return unique(stdout.split(/\r?\n/).filter(line => line.includes('\t')).map(line => {
    const [id,label] = line.trim().split('\t')
    return { id, label: label || id }
  }))
}

let cached, expires = 0
export async function catalog(provider) {
  const env = process.env
  if (provider === 'ollama') return qwenModels()
  if (provider === 'chatgpt') {
    if (!planModels().length) throw unavailable('请先登录 ChatGPT。')
    return ensurePlanCatalog()
  }
  if (provider === 'ark') {
    if (env.SOUND_STUDIO_ARK !== '1') throw unavailable('Ark Plan 未启用')
    try {
      const path = join(env.CODEX_HOME || join(homedir(), '.codex'), 'ark-connector.models.json')
      return arkModels(JSON.parse(await readFile(path, 'utf8')).models)
    } catch { throw unavailable('无法读取 Ark Connector 模型目录。') }
  }
  if (provider !== 'agy' || !env.SOUND_STUDIO_AGY) throw unavailable('Gemini 未启用')
  if (Date.now() >= expires) {
    expires = Date.now() + 60000
    cached = exec(env.SOUND_STUDIO_AGY, ['models'], {timeout:15000})
      .then(({stdout}) => agyModels(stdout))
      .catch(() => {
        expires = 0
        throw unavailable('无法读取 Gemini 模型，请检查 agy login。')
      })
  }
  return cached
}
