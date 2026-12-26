import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { initial, interpret, validate, weights } from '../web/state.js'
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
for (const provider of ['astra', 'helium']) {
  test(provider + ' request and response contract using in-memory fixtures', async () => {
    const astra = provider === 'astra'
    const fixture = (text) => async (url, params) => {
      const payload = JSON.parse(params.body)
      assert.equal(payload.store, false)
      assert.equal(payload.input, 'request')
      if (astra) {
        assert.equal(url, 'https://api.openai.com/v1/responses')
        assert.equal(params.headers.Authorization, 'Bearer test')
        return Response.json({
          output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }],
        })
      }
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
      assert.equal(params.headers['x-goog-api-key'], 'test')
      return Response.json({
        steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text }] }],
      })
    }
    const call = (s) => remote(provider, 'test', 'request', fixture(s))
    assert.deepEqual(await call('{"bass":-2}'), { bass: -2 })
    for (const invalid of ['bad', '{"cmd":"eval"}', '{"volume":300}', '{"space":1.5}', '{"x":false}'])
      await assert.rejects(call(invalid), { status: 502 })
    await assert.rejects(remote(provider, '', 'request'), { status: 409 })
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
