import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdir, readFile } from 'node:fs/promises'
await mkdir('screenshots', { recursive: true })
await mkdir('.local', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const url = 'http://127.0.0.1:3210'
const errors = []
async function open(width, height, mobile = false) {
  const p = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: 1.5,
  })
  p.setDefaultTimeout(8000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await p.addInitScript(() => {
    const make = AudioContext.prototype.createAnalyser
    AudioContext.prototype.createAnalyser = function () {
      return (window.meterNode = make.call(this))
    }
    window.outgoing = []
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (m) {
      window.outgoing.push(JSON.parse(m))
      return send.call(this, m)
    }
  })
  await p.goto(url)
  await p.waitForTimeout(450)
  return p
}
async function rms(p, ms = 850) {
  const stats = await p.evaluate(async (ms) => {
    const node = window.meterNode
    const data = new Float32Array(2048)
    const start = performance.now()
    let peak = 0,
      sum = 0,
      n = 0
    do {
      node.getFloatTimeDomainData(data)
      for (const sample of data) {
        peak = Math.max(peak, Math.abs(sample))
        sum += sample ** 2
        n++
      }
      await new Promise((r) => setTimeout(r, 24))
    } while (performance.now() - start < ms)
    return { peak, rms: Math.sqrt(sum / n) }
  }, ms)
  return stats
}
async function chat(p, text) {
  const count = await p.locator('.answer').count()
  await p.fill('textarea', text)
  await p.press('textarea', 'Enter')
  await p.waitForFunction(
    (n) => document.querySelectorAll('.answer').length > n && !document.querySelector('#send').disabled,
    count,
  )
  console.log(text, await p.locator('.answer').last().textContent())
}
async function checkSize(p) {
  const d = await p.evaluate(() => ({
    w: document.documentElement.scrollWidth,
    width: innerWidth,
    h: document.documentElement.scrollHeight,
    height: innerHeight,
  }))
  console.log(d)
  assert(d.w <= d.width)
  if (d.width > 960) assert(d.h <= d.height)
}
async function download(p, name) {
  await p.waitForSelector('#content a')
  const finished = p.waitForEvent('download')
  await p.click('#content a')
  const download = await finished
  const file = '.local/' + name + '.wav'
  await download.saveAs(file)
  const wav = await readFile(file)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.readUInt32LE(24), 48000)
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt32LE(40), wav.length - 44)
  let power = 0
  for (let i = 44; i < wav.length; i += 2) power += (wav.readInt16LE(i) / 32768) ** 2
  const result = { seconds: (wav.length - 44) / 192000, rms: Math.sqrt(power / ((wav.length - 44) / 2)) }
  console.log(name, result)
  assert(result.seconds > 0.6 && result.rms > 0.0005)
  return file
}
try {
  const p = await open(1440, 900)
  await checkSize(p)
  const hasMrt = (await p.textContent('#engine')).includes('MRT2')
  console.log('MRT2', hasMrt)
  await p.screenshot({ path: 'screenshots/desktop.png' })
  await p.click('#model')
  await p.locator('.option').filter({hasText:'快捷指令'}).click()
  await p.click('#play')
  await p.waitForSelector('#play.live')
  await p.waitForTimeout(1150)
  const level = await rms(p, 1400)
  console.log('audio', level)
  assert(level.rms > 0.0005)
  await chat(p, '更空灵一点，低频轻一点')
  await p.waitForTimeout(260)
  assert.equal(await p.inputValue('#space'), '58')
  assert.equal(await p.inputValue('#bass'), '0')
  await chat(p, '再一点')
  assert.equal(await p.inputValue('#bass'), '-2')
  await p.click('#undo')
  assert.equal(await p.inputValue('#bass'), '0')
  await p.click('#redo')
  assert.equal(await p.inputValue('#bass'), '-2')
  const r = await p.locator('#pad').boundingBox()
  await p.mouse.move(r.x + 5, r.y + 6)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width * 0.79, r.y + r.height * 0.67, { steps: 9 })
  await p.mouse.up()
  await p.waitForTimeout(250)
  if (hasMrt) {
    const messages = await p.evaluate(() => window.outgoing.filter((m) => m.clientContent))
    console.log('style changes', messages.length)
    assert(messages.length >= 3)
    assert(messages.at(-1).clientContent.weightedPrompts[3].weight > 0.49)
  }
  await p.screenshot({ path: 'screenshots/playing.png' })
  await p.click('#mute')
  await p.waitForTimeout(500)
  const silent = await rms(p)
  console.log('mute', silent)
  assert(silent.rms < 0.00001)
  await p.click('#mute')
  await p.click('#play')
  await p.waitForFunction(() => window.meterNode.context.state === 'suspended')
  await p.click('#play')
  await p.waitForTimeout(500)
  assert((await rms(p)).rms > 0.0005)
  await p.click('#record')
  await p.waitForSelector('#record.live')
  await p.waitForTimeout(1800)
  await p.click('#record')
  const file = await download(p, hasMrt ? 'mrt' : 'mix')
  await p.click('#engine')
  await p.locator('.option').filter({ hasText: '本地合成器' }).click()
  await p.waitForSelector('#tempo')
  await chat(p, '速度调到 126 BPM')
  assert.equal(await p.textContent('#tempo'), '126 BPM')
  await p.waitForTimeout(500)
  const synth = await rms(p)
  console.log('synth', synth)
  assert(synth.rms > 0.001)
  await p.click('#record')
  await p.waitForTimeout(1100)
  await p.click('#play')
  await download(p, 'synth')
  await p.setInputFiles('#file', file)
  await p.waitForSelector('#padNote')
  await p.click('#play')
  await p.waitForTimeout(550)
  const original = await rms(p, 1700)
  await chat(p, '音量调到 15%')
  const soft = await rms(p, 1700)
  console.log('file', original, soft)
  assert(original.rms > 0.0005 && soft.rms < original.rms * 0.55)
  // Reuse the WAV header and replace the samples with a quiet, constant bass test tone.
  const tone = await readFile(file)
  for (let i = 44; i < tone.length; i += 4) {
    const sample = Math.round(1800 * Math.sin(((i - 44) * Math.PI * 80) / 96000))
    tone.writeInt16LE(sample, i)
    tone.writeInt16LE(sample, i + 2)
  }
  await p.setInputFiles('#file', { name: '80Hz.wav', mimeType: 'audio/wav', buffer: tone })
  await p.waitForFunction(() => document.querySelector('#toast').textContent.includes('80Hz'))
  await chat(p, '低频调到 -9 dB，空间调到 0%，音量调到 60%')
  await p.waitForTimeout(420)
  const cut = await rms(p, 650)
  await chat(p, '低频调到 9 dB')
  await p.waitForTimeout(420)
  const boosted = await rms(p, 650)
  console.log('80 Hz EQ', cut, boosted)
  assert(boosted.rms > cut.rms * 4)
  await p.click('#play')
  await p.click('#model')
  await p.waitForSelector('dialog[open] .option')
  assert.equal(await p.locator('.option').count(),5)
  assert.deepEqual(await p.locator('.service').evaluateAll(rows=>rows.map(row=>row.firstChild.textContent)),['Ark','ChatGPT','Gemini','本地千问'])
  await p.locator('.service').nth(1).click()
  await p.getByText(/使用 ChatGPT 登录|退出 ChatGPT/).waitFor()
  await p.click('.modelBack')
  await p.click('#close')
  await p.setViewportSize({ width: 1280, height: 720 })
  await checkSize(p)
  await p.close()
  const phone = await open(390, 844, true)
  await checkSize(phone)
  await phone.screenshot({ path: 'screenshots/mobile.png', fullPage: true })
  await phone.tap('#model')
  await phone.locator('.option').filter({hasText:'快捷指令'}).tap()
  await phone.tap('#ideas button')
  await phone.waitForFunction(() => document.querySelector('#space').value === '58')
  await phone.tap('#pad', { position: { x: 225, y: 128 } })
  await phone.tap('#undo')
  await phone.tap('#play')
  await phone.waitForTimeout(1500)
  assert((await rms(phone)).rms > 0.0005)
  await phone.tap('#play')
  for (const width of [320, 375, 430, 768, 1024]) {
    await phone.setViewportSize({ width, height: 820 })
    await checkSize(phone)
  }
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
