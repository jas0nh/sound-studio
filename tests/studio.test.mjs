import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { initial, interpret, validate, weights, normalizePatch, buildMrtPrompts } from '../web/state.js'
import { server, remote } from '../server.mjs'
let url
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = 'http://127.0.0.1:' + server.address().port
})
after(() => server.close())
const post = (change, headers = {}) =>
  fetch(url + '/api/command', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({
      provider: 'local',
      message: '更空灵一点，低频轻一点',
      engine: 'synth',
      state: initial,
      ...change,
    }),
  })

test('consecutive local commands accumulate against current parameters', async () => {
  const { patch } = await (await post({})).json()
  assert.deepEqual(patch, { x: 30, y: 22, bass: 0, treble: 4, space: 58 })
  const state = { ...initial, ...patch }
  assert.deepEqual(interpret('低频轻一点', state), { bass: -2 })
  assert.deepEqual(interpret('高频 -3 dB，音量调到 40%，速度调到 120 BPM', state), {
    treble: -3,
    volume: 40,
    bpm: 120,
  })
  assert.deepEqual(interpret('今天星期几', state), {})
})
test('controls not supported by an engine are never applied', async () => {
  assert.deepEqual(await (await post({ engine: 'mrt', message: '速度调到 110 BPM' })).json(), {
    patch: {},
    skipped: ['bpm'],
  })
  const { patch, skipped } = await (await post({ engine: 'file' })).json()
  assert.deepEqual(skipped, ['x', 'y'])
  assert.deepEqual(patch, { bass: 0, treble: 4, space: 58 })
})
test('all XY positions produce a convex style mixture', () => {
  for (let x = 0; x <= 100; x++)
    for (let y = 0; y <= 100; y++) {
      const mix = weights({ x, y })
      assert(mix.every((w) => w >= 0 && w <= 1))
      assert(Math.abs(mix.reduce((a, b) => a + b) - 1) < 1e-9)
    }
})
test('API rejects invalid fields, oversized body, untrusted origins and files outside web', async () => {
  for (const state of [
    { ...initial, volume: 101 },
    { ...initial, x: '12' },
    { ...initial, constructor: 0 },
    {},
  ]) {
    assert.throws(() => validate(state, true))
    assert.equal((await post({ state })).status, 400)
  }
  assert.equal((await post({ message: 'a'.repeat(9000) })).status, 413)
  assert.equal((await post({}, { origin: 'https://outside.example' })).status, 403)
  assert.equal((await fetch(url + '/.env')).status, 404)
  assert.equal((await fetch(url + '/server.mjs')).status, 404)
  assert.equal((await post({ provider: 'bad' })).status, 400)
})
for (const provider of ['astra', 'sol']) {
  test(provider + ' via Ark Connector', async () => {
    const call = (s) => remote('ark', 'gpt-6.2-' + provider, 'request', async (model, input) => {
      assert.equal(model, 'gpt-6.2-' + provider)
      assert.equal(input, 'request')
      return s
    })
    assert.deepEqual(await call('{"bass":-2}'), { bass: -2 })
    for (const invalid of ['bad', '{"cmd":"eval"}', '{"volume":300}', '{"space":1.5}', '{"x":false}'])
      await assert.rejects(call(invalid), { status: 502 })
    await assert.rejects(remote('helium', 'request'), { status: 400 })
  })
}

test('score assets are exact local routes with same-origin framing only', async () => {
  const page = await fetch(url+'/score/')
  assert.equal(page.status,200)
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'self'/)
  assert.match((await page.text()), /听音识谱/)
  const model = await fetch(url+'/score/model/group1-shard1of1.bin')
  assert.equal(model.status,200)
  assert.equal(model.headers.get('content-type'),'application/octet-stream')
  assert.equal((await fetch(url+'/score/README.md')).status,404)
  assert.equal((await fetch(url+'/score/%2e%2e/.env')).status,404)
  assert.equal((await fetch(url+'/score/', {headers:{origin:'https://elsewhere.example'}})).status,403)
  assert.match((await fetch(url+'/')).headers.get('content-security-policy'), /frame-ancestors 'none'/)
})

test('ChatGPT requires independent authorization and rejects unsolicited callbacks', async () => {
  assert.equal((await post({provider:'chatgpt'})).status,409)
  assert.equal((await fetch(url+'/auth/callback?code=fake&state=fake')).status,400)
  assert.equal((await fetch(url+'/api/login',{method:'POST'})).status,403)
  const config=await (await fetch(url+'/api/config')).json()
  assert.equal(config.chatgpt,false)
  assert.equal(JSON.stringify(config).includes('access_token'),false)
})
test('ChatGPT accepts only completed streamed responses', async () => {
  const {readResult}=await import('../chatgpt.mjs')
  const event={type:'response.completed',response:{output:[{content:[{type:'output_text',text:'{"bass":3}'}]}]}}
  const body=new Response('data: '+JSON.stringify(event)+'\n\n').body
  assert.equal(await readResult(body),'{"bass":3}')
  await assert.rejects(readResult(new Response('data: {"type":"response.incomplete"}\n').body))
  for(const provider of ['chatgpt','agy']){
    await assert.rejects(remote(provider,'fixture','test',async()=>'{"bpm":999}'),{status:502})
  }
})

test('LAN listener never exposes plan login or inference', async () => {
  const { createStudioServer } = await import('../server.mjs')
  const { request } = await import('node:http')
  const lanHost = '192.168.1.50'
  const listener = createStudioServer({lanHost})
  await new Promise(resolve => listener.listen(0,'127.0.0.1',resolve))
  const port = listener.address().port
  const send = (path, body) => new Promise((resolve,reject) => {
    const host = lanHost + ':' + port
    const req = request({hostname:'127.0.0.1',port,path,method:body?'POST':'GET',
      headers:{host,origin:'http://'+host,'content-type':'application/json'}}, res => {
      let result = ''
      res.on('data',chunk => result += chunk)
      res.on('end',() => resolve({status:res.statusCode,data:JSON.parse(result)}))
    })
    req.on('error',reject)
    req.end(JSON.stringify(body))
  })
  try {
    assert.equal((await send('/api/config')).data.lan,true)
    assert.equal((await send('/api/login',{})).status,405)
    assert.equal((await send('/api/models/ark')).status,403)
    for (const provider of ['agy','chatgpt','ark','ollama'])
      assert.equal((await send('/api/command',{provider,state:initial,engine:'synth',message:'快一点'})).status,403)
    assert.equal((await send('/api/mrt/start',{})).status,403)
  } finally {listener.close()}
})

test('ChatGPT plan catalog uses visible model slugs and separates catalog failures from login', async () => {
  const { loadPlanModels } = await import('../chatgpt.mjs')
  const load = body => loadPlanModels('fixture', async () => Response.json(body))
  assert.deepEqual(await load({models: [
    {slug:'gpt-6.2-sol',visibility:'hide'},
    {slug:'other',display_name:'Another model',visibility:'list'},
    {slug:'gpt-6.3-astra',visibility:'list'},
  ]}),[{id:'other',label:'Another model'},{id:'gpt-6.3-astra',label:'gpt-6.3-astra'}])
  await assert.rejects(load({data:[]}), /目录格式异常/)
  await assert.rejects(load({models:[]}), /没有可见/)
  await assert.rejects(loadPlanModels('fixture',async()=>new Response('',{status:403})), /HTTP 403/)
})

test('Ark prioritizes Astra and Sol without excluding other models, Agy keeps all families',async()=>{
  const {arkModels,agyModels}=await import('../catalogs.mjs')
  const ids=['auto','gpt-6.1-sol','glm','gpt-6.2-astra','gpt-6.2-sol']
  assert.deepEqual(arkModels(ids.map(slug=>({slug,visibility:'list'}))).map(m=>m.id),
    ['gpt-6.2-astra','gpt-6.2-sol','gpt-6.1-sol','auto','glm'])
  assert.deepEqual(agyModels('Fetching...\ngemini-x\tGemini X\nclaude-y\tClaude Y').map(m=>m.id),['gemini-x','claude-y'])
})

test('local Qwen catalog excludes remote models and unrelated installations', async () => {
  const { qwenModels } = await import('../ollama.mjs')
  const items = await qwenModels(async () => Response.json({models: [
    {name:'qwen4:35b',size:100},
    {name:'qwen4:cloud',size:1},
    {name:'qwen4:remote',remote_host:'example',size:1},
    {name:'other:35b',size:100},
  ]}))
  assert.deepEqual(items.map(item=>item.id),['qwen4:35b'])
  await assert.rejects(qwenModels(async()=>{throw Error()}),/Ollama/)
  await assert.rejects(remote('ollama','qwen4:35b','test',async()=>'{"volume":300}'),{status:502})
})

test('checking Qwen residency reads only the Ollama process list', async () => {
  const { loadedQwen } = await import('../ollama.mjs')
  const loaded = await loadedQwen(async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/ps')
    assert.equal(options.method ?? 'GET', 'GET')
    return Response.json({models:[{name:'qwen4:35b'},{name:'other:latest'}]})
  })
  assert.deepEqual(loaded,['qwen4:35b'])
})

test('MRT2 controller manages offline, loading, idempotent start, ready, and failed retry', async () => {
  const { createMrtController } = await import('../mrt.mjs')
  const { EventEmitter } = await import('node:events')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'sound-mrt-test-'))
  try {
    let remote = null
    let spawnCount = 0
    const children = []
    const controller = createMrtController({
      root: dir,
      logPath: join(dir, 'mrt.log'),
      fetchImpl: async () => {
        if (!remote) throw new Error('ECONNREFUSED')
        return Response.json(remote)
      },
      spawnImpl: () => {
        spawnCount++
        const child = Object.assign(new EventEmitter(), { exitCode: null, killed: false, unref() {} })
        children.push(child)
        return child
      },
    })
    assert.equal(await controller.status(), 'offline')
    assert.deepEqual(await controller.start(), { status: 'loading', started: true })
    assert.equal(spawnCount, 1)
    assert.equal(await controller.status(), 'loading')
    assert.deepEqual(await controller.start(), { status: 'loading', started: false })
    assert.equal(spawnCount, 1)
    remote = { mock_mode: false, model_size: 'mrt2_small', ready: true }
    assert.equal(await controller.status(), 'ready')
    assert.deepEqual(await controller.start(), { status: 'ready', started: false })
    remote = null
    children[0].exitCode = 1
    children[0].emit('exit', 1)
    assert.equal(await controller.status(), 'failed')
    assert.deepEqual(await controller.start(), { status: 'loading', started: true })
    assert.equal(spawnCount, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('POST /api/mrt/start requires localhost same-origin JSON and triggers controller', async () => {
  const { createStudioServer } = await import('../server.mjs')
  let calls = 0
  const local = createStudioServer({
    mrt: {
      status: async () => 'offline',
      start: async () => { calls++; return { status: 'loading', started: true } },
    },
  })
  await new Promise((resolve) => local.listen(0, '127.0.0.1', resolve))
  const localUrl = 'http://127.0.0.1:' + local.address().port
  try {
    assert.equal((await fetch(localUrl + '/api/mrt/start', { method: 'POST' })).status, 403)
    assert.equal(
      (await fetch(localUrl + '/api/mrt/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://outside.example' },
        body: '{}',
      })).status,
      403,
    )
    const ok = await fetch(localUrl + '/api/mrt/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: localUrl },
      body: '{}',
    })
    assert.equal(ok.status, 200)
    assert.deepEqual(await ok.json(), { status: 'loading', started: true })
    assert.equal(calls, 1)
  } finally {
    local.close()
  }
})

test('unified state validates and normalizes incremental arrangement actions', () => {
  const normalized = normalizePatch(
    {
      mood: 'cinematic',
      addInstruments: ['cello', 'strings', 'cello'],
      removeInstruments: ['drums'],
      addAmbience: ['rain'],
      addPrompt: { text: '  Japanese koto  ', weight: 85 },
      guidance: 5,
      temperature: 13,
    },
    initial,
  )
  assert.equal(normalized.mood, 'cinematic')
  assert.deepEqual(normalized.instruments, ['piano', 'pad', 'bass', 'cello', 'strings'])
  assert.deepEqual(normalized.ambience, ['rain'])
  assert.deepEqual(normalized.prompts, [{ text: 'Japanese koto', weight: 85 }])
  assert.equal(normalized.guidance, 5)
  assert.equal(normalized.temperature, 13)
  assert.throws(() => normalizePatch({ mood: 'unknown_style' }, initial))
  assert.throws(() => normalizePatch({ addInstruments: ['kazoo'] }, initial))
  assert.throws(() => normalizePatch({ cmd: 'eval' }, initial))
  assert.throws(() => validate({ prompts: [{ text: 'a'.repeat(121), weight: 50 }] }))
  assert.throws(() => validate({ prompts: [{ text: 'ok', weight: 5 }] }))
  assert.throws(() => validate({ guidance: 9 }))
  assert.throws(() => validate({ temperature: 25 }))
})

test('buildMrtPrompts preserves corner weights by default and layers custom prompts', () => {
  const dragged = buildMrtPrompts({ ...initial, x: 79, y: 67 })
  assert.equal(dragged.length, 4)
  assert(dragged[3].weight > 0.49, 'expected groove corner > 0.49, got ' + dragged[3].weight)

  const custom = buildMrtPrompts({
    ...initial,
    mood: 'cinematic',
    instruments: ['piano', 'cello'],
    ambience: ['rain'],
    ambienceLevel: 60,
    prompts: [{ text: 'Japanese koto', weight: 80 }],
  })
  const texts = custom.map((p) => p.text).join(' | ')
  assert.match(texts, /cinematic film score/i)
  assert.match(texts, /solo cello/i)
  assert.match(texts, /no drums, beatless/i)
  assert.match(texts, /gentle rain ambience/i)
  assert.match(texts, /Japanese koto/i)
})

test('local interpret handles instruments, ambience, moods, and creativity', () => {
  const res = interpret('加一把大提琴，再加一点雨声，换成电影史诗风格', initial)
  assert.equal(res.mood, 'cinematic')
  assert(res.instruments.includes('cello'))
  assert(res.instruments.includes('strings'))
  assert(res.ambience.includes('rain'))

  const noDrums = interpret('去掉鼓组', initial)
  assert.equal(noDrums.instruments.includes('drums'), false)

  const moreAmb = interpret('补充一些氛围感', initial)
  assert(moreAmb.ambience.includes('warm_pad'))
  assert(moreAmb.space > initial.space)
  assert(moreAmb.ambienceLevel >= 50)

  const freer = interpret('变化多一点', initial)
  assert(freer.temperature > initial.temperature)
})

test('Ark and ChatGPT retain reasoning levels alongside the original model ID', async () => {
  const {arkModels}=await import('../catalogs.mjs')
  const {loadPlanModels}=await import('../chatgpt.mjs')
  const models=[{slug:'example',visibility:'list',supported_reasoning_levels:[{effort:'none'},'high',{effort:'high'}],default_reasoning_level:'high'}]
  const list=await loadPlanModels('fixture', async()=>Response.json({models}))
  assert.deepEqual(list,arkModels(models))
  assert.deepEqual(list[0],{id:'example',label:'example',efforts:['none','high'],defaultEffort:'high'})
  await remote('chatgpt','example','prompt',async(id,input,level)=>{
    assert.equal(id,'example')
    assert.equal(level,'none')
    return '{}'
  },'none')
})
