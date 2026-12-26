const url = 'http://127.0.0.1:11434/api/'
const unavailable = message => Object.assign(new Error(message), { status: 409 })

export async function qwenModels(request = fetch) {
  try {
    const response = await request(url + 'tags', { redirect: 'error', signal: AbortSignal.timeout(2000) })
    if (!response.ok) throw Error()
    const { models } = await response.json()
    return models.filter(m => /^qwen4(?::|$)/i.test(m.name) && !/cloud/i.test(m.name)
      && !m.remote_host && !m.remote_model && m.size > 0)
      .map(m => ({ id: m.name, label: '千问 4 · ' + (m.name.split(':')[1] || 'latest') }))
  } catch {
    throw unavailable('无法连接本机 Ollama，请确认应用已启动。')
  }
}

export async function runQwen(model, input) {
  const response = await fetch(url + 'chat', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, stream: false, think: false, format: 'json', keep_alive: '3m',
      options: { temperature: 0, num_predict: 384, num_ctx: 4096 },
      messages: [{ role: 'system', content: '只输出需要修改的混音与编曲参数 JSON 对象，不得添加 Markdown 或解释文字。' },
        { role: 'user', content: input }],
    }),
  })
  if (!response.ok) throw unavailable('千问 4 运行失败，请检查 Ollama 和可用内存。')
  return (await response.json()).message.content
}

// Only report residency. This endpoint never starts a runner.
export async function loadedQwen(request = fetch) {
  const response = await request(url + 'ps', { redirect: 'error', signal: AbortSignal.timeout(1500) })
  if (!response.ok) throw unavailable('无法查询本机模型状态。')
  const { models } = await response.json()
  return models.map(m => m.name).filter(name => /^qwen4(?::|$)/i.test(name))
}
