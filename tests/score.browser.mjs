import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { server } from '../server.mjs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const base='http://127.0.0.1:'+server.address().port
await mkdir('.local',{recursive:true})
const fixtureDir=await mkdtemp(join(tmpdir(),'sound-studio-mic-'))
const fixture=join(fixtureDir,'test-tone.wav')
const rate=48000,N=rate*2,wav=Buffer.alloc(44+N*2)
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(N*2,40)
for(let i=0;i<N;i++){const t=i/rate,within=t>.2&&t<1.5;wav.writeInt16LE(within?Math.round(5000*Math.sin(2*Math.PI*440*t)):0,44+2*i)}
await writeFile(fixture,wav)
const browser=await chromium.launch({channel:'chrome',headless:true,args:[
 '--use-fake-device-for-media-stream',
 '--use-file-for-fake-audio-capture='+fixture
]})
const errors=[]
try{
 const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.goto(base)
 await page.locator('#scoreTab').click()
 assert.equal(await page.locator('#scoreTab').getAttribute('aria-pressed'),'true')
 assert.equal(await page.locator('#createTab').getAttribute('aria-pressed'),'false')
 assert(await page.locator('.actions').isHidden())
 assert(await page.locator('.scoreToolbar').isHidden())
 await page.locator('#scoreTab').click()
 const frame=page.frameLocator('#scoreFrame')
 await frame.locator('#demo').waitFor()
 await frame.locator('#soundBank').selectOption('lite')
 assert(await page.locator('main').isHidden())
 await frame.locator('#demo').click()
 await frame.locator('#stats').filter({hasText:'8 个音符'}).waitFor({timeout:15000})
 assert.equal(await frame.locator('#tempo').inputValue(),'120')
 await frame.locator('#meter').selectOption('3')
 assert.equal(await frame.locator('.downbeat').count(),3)
 const initialNotes=await frame.locator('#grid').evaluate(()=>OrcaScore.getNotes())
 await frame.locator('#snap').click()
 assert.notDeepEqual(await frame.locator('#grid').evaluate(()=>OrcaScore.getNotes()),initialNotes)
 await frame.locator('#unsnap').click()
 assert.deepEqual(await frame.locator('#grid').evaluate(()=>OrcaScore.getNotes()),initialNotes)
 await frame.locator('#tempo').fill('90')
 await frame.locator('#tempo').press('Tab')
 assert.equal(await frame.locator('#grid').evaluate(grid=>grid.style.getPropertyValue('--beat')),'128px')
 await frame.locator('#beats').fill('0.5')
 await frame.locator('#apply').click()
 assert.equal(await frame.locator('#beats').inputValue(),'0.5')
 const first=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes()[0])
 assert(Math.abs(first.end-first.start-1/3)<.001)
 await frame.locator('#preset').selectOption('guitar')
 await frame.locator('#all').click()
 const notes=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes())
 assert.equal(notes.length,8);assert(notes.every(n=>n.parts.includes('guitar')))
 await frame.locator('#synth').click(); await page.waitForTimeout(200);await frame.locator('#stop').click()
 const d=page.waitForEvent('download');await frame.locator('#mid').click();assert.equal((await d).suggestedFilename(),'Orca.mid')
 const x=page.waitForEvent('download');await frame.locator('#xml').click();assert.equal((await x).suggestedFilename(),'Orca.musicxml')
 // After manual edits, #chord triggers overwrite confirmation dialog.
 await frame.locator('#chord').click()
 await frame.locator('#confirmDialog').waitFor({state:'visible'})
 await frame.locator('#confirmCancel').click()
 assert.match(await frame.locator('#title').textContent(),/音阶练习/)
 // Grid fine-tuning controls (tempo is currently 90 BPM)
 await frame.locator('#halfTempo').click()
 assert.equal(await frame.locator('#tempo').inputValue(),'45')
 await frame.locator('#doubleTempo').click()
 assert.equal(await frame.locator('#tempo').inputValue(),'90')
 const dbBefore=Number(await frame.locator('#downbeat').inputValue())
 await frame.locator('#nudgeRight').click()
 assert(Math.abs(Number(await frame.locator('#downbeat').inputValue())-dbBefore-.01)<.002)
 await frame.locator('#alignFirst').click()
 await frame.locator('#meterStatus').filter({hasText:'已对齐首音'}).waitFor()
 await frame.locator('#multi').check()
 await frame.locator('#reanalyze').click()
 await frame.locator('#title').filter({hasText:'· 复音'}).waitFor({timeout:45000})
 assert((await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().length))>0)
 await frame.locator('#chord').click()
 await frame.locator('#stats').filter({hasText:'3 个音符'}).waitFor({timeout:45000})
 const pitches=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().map(n=>n.pitch).sort((a,b)=>a-b))
 assert.deepEqual(pitches,[60,64,67])
 // Real-time confidence filter slider hides lower-confidence notes without re-running the model.
 await frame.locator('#minConf').fill('0.85')
 await frame.locator('#minConf').dispatchEvent('input')
 await frame.locator('#stats').filter({hasText:'过滤 <85%'}).waitFor()
 const filteredCount=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().length)
 assert(filteredCount<3,'expected confidence filter to hide notes, got '+filteredCount)
 await frame.locator('#minConf').fill('0')
 await frame.locator('#minConf').dispatchEvent('input')
 await frame.locator('#stats').filter({hasText:'3 个音符'}).waitFor()
 // Auto-diagnosis detects triad in mono mode and offers one-click Basic Pitch switch.
 await page.evaluate(async()=>{
   const win=document.querySelector('#scoreFrame').contentWindow
   const sr=22050,x=new win.Float32Array(sr*1.4)
   for(let i=0;i<x.length;i++){
     const t=i/sr
     if(t>.1&&t<1.3)for(const p of [60,64,67])x[i]+=.18*Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
   }
   await win.OrcaScore.loadPCM(x,sr,'own-recording','单声部和弦诊断',false)
 })
 await frame.locator('#diagnoseBanner').waitFor({state:'visible'})
 await frame.locator('#diagPoly').waitFor({state:'visible'})
 await frame.locator('#diagPoly').click()
 await frame.locator('#title').filter({hasText:'· 复音'}).waitFor({timeout:45000})
 const diagPitches=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().map(n=>n.pitch).sort((a,b)=>a-b))
 assert.deepEqual(diagPitches,[60,64,67])
 // Vocal glide merge + undo (#unsnap).
 await page.evaluate(async()=>{
   const win=document.querySelector('#scoreFrame').contentWindow
   const sr=22050,x=new win.Float32Array(sr*0.8)
   for(let i=0;i<x.length;i++){
     const t=i/sr
     let p=null
     if(t>=.1&&t<.16)p=60
     else if(t>=.16&&t<.22)p=61
     else if(t>=.22&&t<.65)p=62
     if(p!==null)x[i]=.28*Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
   }
   await win.OrcaScore.loadPCM(x,sr,'own-recording','滑音测试',false)
 })
 const beforeMerge=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().length)
 assert(beforeMerge>=2,'expected scoop + target notes before merge, got '+beforeMerge)
 await frame.locator('#mergeGlides').click()
 const afterMerge=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().length)
 assert(afterMerge<beforeMerge,'expected mergeGlides to reduce note count')
 await frame.locator('#unsnap').click()
 assert.equal(await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().length),beforeMerge)
 // Verify 12-second chunked Basic Pitch analysis works across chunk boundaries.
 await page.evaluate(async()=>{
   const win=document.querySelector('#scoreFrame').contentWindow
   const sr=22050,x=new win.Float32Array(sr*12)
   for(let i=0;i<x.length;i++){
     const t=i/sr
     if(t>.5&&t<1.5)for(const p of [60,64,67])x[i]+=.18*Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
     if(t>10.5&&t<11.5)for(const p of [62,65,69])x[i]+=.18*Math.sin(2*Math.PI*440*2**((p-69)/12)*t)
   }
   await win.OrcaScore.loadPCM(x,sr,'own-recording','12秒复音测试',true)
 })
 const poly12=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes())
 assert(poly12.some(n=>n.start<2),'expected chord notes in 0-2s')
 assert(poly12.some(n=>n.start>=10),'expected chord notes in 10-12s')
 await page.context().grantPermissions(['microphone'],{origin:base})
 const score=page.frames().find(f=>f.url().endsWith('/score/'))
 await score.evaluate(()=>{
   const getUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
   navigator.mediaDevices.getUserMedia=async constraints=>{
     if(window.testDenyMic)throw new DOMException('Permission denied','NotAllowedError')
     const stream=await getUserMedia(constraints)
     window.testMicTrack=stream.getAudioTracks()[0]
     return stream
   }
 })
 await frame.locator('#multi').uncheck()
 await score.evaluate(()=>{window.testDenyMic=true})
 await frame.locator('#mic').click()
 await frame.locator('#message').filter({hasText:'麦克风权限未开启'}).waitFor()
 assert.equal(await frame.locator('#multi').isEnabled(),true)
 await score.evaluate(()=>{window.testDenyMic=false})
 await frame.locator('#mic').click()
 await frame.getByRole('button',{name:'停止并识谱'}).waitFor()
 assert.equal(await score.evaluate(()=>window.testMicTrack.readyState),'live')
 await score.waitForFunction(()=>Number(document.querySelector('#levelBar').getAttribute('aria-valuenow')) > -45,null,{timeout:5000})
 // Verify 3-band meters isolate 440 Hz into the mid band.
 await score.waitForFunction(()=>Number(document.querySelector('#bandMid').getAttribute('aria-valuenow')) > -45,null,{timeout:5000})
 assert(Number(await frame.locator('#bandLow').getAttribute('aria-valuenow'))<-45,'expected low band < -45 dB for 440 Hz tone')
 assert(Number(await frame.locator('#bandHigh').getAttribute('aria-valuenow'))<-45,'expected high band < -45 dB for 440 Hz tone')
 await page.waitForTimeout(850)
 await frame.locator('#mic').click()
 await frame.locator('#title').filter({hasText:'麦克风录音 · 单声部'}).waitFor()
 assert.deepEqual(await score.evaluate(()=>OrcaScore.getNotes().map(n=>n.pitch)),[69])
 assert.equal(await score.evaluate(()=>window.testMicTrack.readyState),'ended')
 assert.equal(await frame.locator('#levelBar').getAttribute('aria-valuenow'),'-60')
 const micWav=page.waitForEvent('download')
 await frame.locator('#wav').click()
 assert((await micWav).suggestedFilename().endsWith('.wav'))
 const micMidi=page.waitForEvent('download')
 await frame.locator('#mid').click()
 assert.equal((await micMidi).suggestedFilename(),'Orca.mid')
 // Verify IndexedDB draft survives full page reload and restores audio + notes.
 await page.reload()
 await page.locator('#scoreTab').click()
 await frame.locator('#draftBanner').waitFor({state:'visible',timeout:10000})
 await frame.locator('#restoreDraft').click()
 await frame.locator('#title').filter({hasText:'麦克风录音 · 单声部'}).waitFor()
 assert.deepEqual(await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes().map(n=>n.pitch)),[69])
 // Dual-device capture mock + overwrite confirmation dialog.
 const score2=page.frames().find(f=>f.url().endsWith('/score/'))
 await score2.evaluate(()=>{
   const getUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
   window.testMicTracks=[]
   window.testRequestedIds=[]
   navigator.mediaDevices.enumerateDevices=async()=>[
     {deviceId:'mac-mic',kind:'audioinput',label:'MacBook Pro 麦克风',groupId:'g1'},
     {deviceId:'iphone-mic',kind:'audioinput',label:'iPhone 麦克风',groupId:'g2'}
   ]
   navigator.mediaDevices.getUserMedia=async constraints=>{
     window.testRequestedIds.push(constraints?.audio?.deviceId?.exact||null)
     const {deviceId,...audio}=constraints?.audio||{}
     const stream=await getUserMedia({audio})
     const track=stream.getAudioTracks()[0]
     window.testMicTrack=track
     window.testMicTracks.push(track)
     return stream
   }
 })
 await frame.locator('#refreshMics').click()
 await frame.locator('#micSecondary').selectOption('iphone-mic')
 await frame.locator('#secondaryMeterRow').waitFor({state:'visible'})
 await frame.locator('#mic').click()
 await frame.locator('#confirmDialog').waitFor({state:'visible'})
 await frame.locator('#confirmOk').click()
 await frame.getByRole('button',{name:'停止并识谱'}).waitFor()
 await score2.waitForFunction(()=>
   Number(document.querySelector('#levelBar').getAttribute('aria-valuenow')) > -45 &&
   Number(document.querySelector('#levelBar2').getAttribute('aria-valuenow')) > -45,
   null,{timeout:5000}
 )
 await page.waitForTimeout(450)
 await frame.locator('#mic').click()
 await frame.getByRole('button',{name:'录制麦克风'}).waitFor({timeout:15000})
 assert.equal(await score2.evaluate(()=>window.testMicTracks.length),2)
 assert.equal(await score2.evaluate(()=>window.testRequestedIds.includes('iphone-mic')),true)
 assert.deepEqual(await score2.evaluate(()=>window.testMicTracks.map(t=>t.readyState)),['ended','ended'])
 // Start another mic session (confirm replace) and verify tab switch stops it cleanly.
 await frame.locator('#mic').click()
 await frame.locator('#confirmDialog').waitFor({state:'visible'})
 await frame.locator('#confirmOk').click()
 await frame.getByRole('button',{name:'停止并识谱'}).waitFor()
 await page.screenshot({path:'.local/score-integrated.png'})
 await page.locator('#createTab').click()
 assert.equal(await score2.evaluate(()=>window.testMicTrack.readyState),'ended')
 assert.equal(await frame.locator('#mic').textContent(),'录制麦克风')
 assert(await page.locator('main').isVisible()); assert(await page.locator('#scoreWorkspace').isHidden())
 // Local host import, transfer of source audio through the same-origin PCM bridge.
 await page.locator('#file').setInputFiles({name:'authorized-test-tone.wav',mimeType:'audio/wav',buffer:wav})
 await page.locator('#toast').filter({hasText:'authorized-test-tone.wav'}).waitFor()
 await page.locator('#scoreTab').click()
 await page.locator('#scoreMode').selectOption('mono')
 await page.locator('#scoreFrom').fill('0')
 await page.locator('#scoreUseFile').click()
 await page.locator('#scoreHint').filter({hasText:'已分析 2.00 秒'}).waitFor({timeout:15000})
 const hostNotes=await page.evaluate(()=>document.querySelector('#scoreFrame').contentWindow.OrcaScore.getNotes())
 assert.deepEqual(hostNotes.map(n=>n.pitch),[69])
 await frame.locator('#synth').click();await page.waitForTimeout(150)
 await page.locator('#createTab').click()
 assert(await page.locator('main').isVisible())
 assert.equal(await page.evaluate(()=>document.querySelector('#scoreFrame').contentDocument.querySelector('#synth').classList.contains('active')),false)
 await page.setViewportSize({width:390,height:844})
 await page.locator('#scoreTab').click()
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 assert.equal(await page.evaluate(()=>{const d=document.querySelector('#scoreFrame').contentDocument;return d.documentElement.scrollWidth<=d.documentElement.clientWidth}),true)
 await page.screenshot({path:'.local/score-mobile.png'})
 assert.deepEqual(errors,[])
 console.log('PASS: integrated mono/poly, draft restore, overwrite guard, wav export, diagnosis, confidence filter, glides, 3-band & dual-device mic, MIDI/XML download, PCM transfer, stop on return, mobile, no page errors')
} finally {if(errors.length)console.error(errors);await browser.close();await new Promise(resolve=>server.close(resolve));await rm(fixtureDir,{recursive:true,force:true})}
