import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createMrtController } from '../mrt.mjs'

test('MRT switches only managed idle workers and serializes concurrent starts', async () => {
  let info
  const events = []
  const controller = createMrtController({
    logPath: '/dev/null',
    fetchImpl: async () => {
      if (!info) throw Error('offline')
      return Response.json(info)
    },
    spawnImpl: (_, args, { env }) => {
      const model = env.MRT_MODEL_SIZE
      events.push(model)
      info = { model_size: model, mock_mode: false, ready: true, active_streams: 0 }
      const child = new EventEmitter()
      child.exitCode = null
      child.kill = () => {
        child.killed = true
        info = null
        events.push('stop')
        child.emit('exit', 0)
      }
      return child
    },
  })
  await Promise.all([controller.start(), controller.start('mrt2_base')])
  assert.deepEqual(events, ['mrt2_base'])
  info.active_streams = 1
  await assert.rejects(controller.start('mrt2_small'), { status: 409 })
  await assert.rejects(controller.start('bad'), { status: 409 })
  info.active_streams = 0
  await controller.start('mrt2_small')
  assert.deepEqual(events, ['mrt2_base', 'stop', 'mrt2_small'])
  assert.equal(controller.model(), 'mrt2_small')
})
