import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { server } from '../server.mjs'

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(process.env.STUDIO_TEST_URL || 'http://127.0.0.1:' + server.address().port)
  await page.click('#scoreTab')
  const score = page.frameLocator('#scoreFrame')
  await score.locator('#demo').click()
  await score.locator('#split').click()
  await score.getByRole('button', {name:'取消分轨'}).click()
  await score.locator('#split').click()
  await score.locator('#track').waitFor({ timeout: 120000 })
  for (const key of ['vocals', 'bass', 'drums', 'other']) {
    await score.locator('#track').selectOption(key)
    await score.locator('#original').click()
    await score.locator('#stop').click()
  }
  const stats = score.locator('#stats')
  const before = parseInt(await stats.textContent())
  assert(before > 1)
  await score.locator('#remove').click()
  await score.locator('#track').selectOption('mix')
  assert.equal(parseInt(await stats.textContent()), 8)
  await score.locator('#track').selectOption('other')
  assert.equal(parseInt(await stats.textContent()), before - 1)
  const download = page.waitForEvent('download')
  await score.locator('#mid').click()
  assert.equal((await download).suggestedFilename(), 'other.mid')
  assert.deepEqual(errors, [])
  console.log('PASS: cancel, Demucs, four stems, playback, independent edits and MIDI')
} finally {
  await browser.close()
  server.close()
}
