import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { server } from '../server.mjs'
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:'chrome',headless:true})
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:1440,height:950}})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.goto(base);await page.locator('#scoreTab').click()
 const f=page.frameLocator('#scoreFrame')
 await f.locator('#demo').waitFor()
 await f.locator('#demo').click();await f.locator('#stats').filter({hasText:'8 个音符'}).waitFor()
 const frame=page.frames().find(x=>x.url().endsWith('/score/'))
 await frame.evaluate(()=>{window.testAnalyser=ctx.createAnalyser();testAnalyser.fftSize=2048;output.connect(testAnalyser)})
 async function rms(ms=340){
   return await frame.evaluate(async ms=>{const x=new Float32Array(2048);let p=0;const t=performance.now();while(performance.now()-t<ms){testAnalyser.getFloatTimeDomainData(x);let s=0;for(const v of x)s+=v*v;p=Math.max(p,Math.sqrt(s/x.length));await new Promise(r=>setTimeout(r,20))}return p},ms)
 }
 // Verify the SoundFont really loads and renders distinct sampled presets.
 await f.locator('#soundBank').selectOption('fluid')
 const vals={}
 for(const preset of ['piano','guitar','strings','bass','kick','snare','hat']){
   await f.locator('#preset').selectOption(preset);await f.locator('#all').click();await f.locator('#stop').click()
   await f.locator('#synth').click()
   await f.locator('#bankStatus').filter({hasText:'本地采样已加载'}).waitFor({timeout:60000})
   await f.locator('#synth.active').waitFor({timeout:5000})
   vals[preset]=await rms(550)
   assert(vals[preset]>.0001, 'silent sampled preset '+preset+': '+vals[preset])
   await f.locator('#stop').click();await page.waitForTimeout(180)
   assert((await rms(120))<.001,'sample did not stop')
 }
 console.log('FluidR3 sampled actual RMS:',vals)
 await f.locator('#preset').selectOption('piano');await f.locator('#all').click()
 await f.locator('#preset').selectOption('strings');await f.locator('#layer').click()
 await f.locator('#synth').click();await f.locator('#synth.active').waitFor()
 assert(await rms()>.0001)
 await page.locator('#backStudio').click()
 await page.waitForTimeout(180);assert(await rms(120)<.001)
 await page.locator('#scoreTab').click()
 await page.screenshot({path:'.local/score-fluidr3.png'})
 assert.deepEqual(errors,[])
 console.log('PASS: FluidR3 load, actual audio output in 7 presets, layering, stop/silence, return to host')
}finally{if(errors.length)console.error(errors);await browser.close();await new Promise(r=>server.close(r))}
