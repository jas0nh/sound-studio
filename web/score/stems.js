'use strict'

const splitButton = $('split')
const trackMenu = $('track')
const splitStatus = $('splitStatus')
const splitHint = splitStatus.textContent
const stemNames = { vocals: '人声', bass: '贝斯', drums: '鼓', other: '其他伴奏' }
let splitJob
let tracks
let selectedTrack

function cancelSplit() {
  if (!splitJob) return
  splitJob.abort()
  splitJob = null
  splitButton.disabled = false
  splitButton.textContent = '自动分轨并识谱'
  splitStatus.textContent = splitHint
}

function resetTracks() {
  tracks = null
  selectedTrack = null
  trackMenu.replaceChildren()
  trackMenu.hidden = true
  splitButton.hidden = false
  splitButton.disabled = !window.isSecureContext || buffer.duration < .1
  splitStatus.textContent = !window.isSecureContext ? '局域网分轨请使用 HTTPS。' : splitHint
}

function snapshot() {
  return { buffer, notes, raw, multi, index, title: $('title').textContent }
}

function selectTrack(key) {
  stop()
  tracks[selectedTrack] = snapshot()
  selectedTrack = key
  trackMenu.value = key
  const track = tracks[key]
  buffer = track.buffer
  notes = track.notes
  raw = track.raw
  multi = track.multi
  index = track.index
  $('title').textContent = track.title
  $('seek').max = buffer.duration
  $('right').value = Math.min(buffer.duration, val('right'))
  splitStatus.textContent = key === 'drums'
    ? '鼓点按瞬态和频段估算，同一时刻只标一种鼓件，请对照原音校对。'
    : '原音、回放与导出使用当前轨。切换轨道会保留校对结果。'
  msg('')
  render()
}

// Estimate drum onsets from short-term energy changes in three frequency bands.
function drumHits(samples, rate) {
  const hop = Math.round(rate * .01)
  const frames = []
  let low = 0, mid = 0, previous = 0, peak = 0
  for (let i = 0; i < samples.length; i += hop) {
    const energy = [0, 0, 0]
    for (let j = i; j < Math.min(i + hop, samples.length); j++) {
      const sample = samples[j]
      low += .022 * (sample - low)
      mid += .35 * (sample - mid)
      energy[0] += low ** 2
      energy[1] += (mid - low) ** 2
      energy[2] += (sample - mid) ** 2
    }
    const total = energy[0] + energy[1] + energy[2]
    const onset = Math.max(0, total - previous)
    frames.push({ energy, onset })
    peak = Math.max(peak, onset)
    previous = total
  }
  const hits = []
  const kinds = [['kick', 36], ['snare', 38], ['hat', 42]]
  for (const [i, frame] of frames.entries()) {
    const start = i * hop / rate
    if (frame.onset < Math.max(.001, peak * .025) || (hits.length && start - hits.at(-1).start < .06)) continue
    if (frame.onset < (frames[i + 1]?.onset || 0)) continue
    const [part, pitch] = kinds[frame.energy.indexOf(Math.max(...frame.energy))]
    hits.push({ start, end: Math.min(start + .09, samples.length / rate), pitch, parts: [part], confidence: frame.onset / peak })
  }
  return hits
}

async function accompaniment(audio, signal) {
  const result = []
  const rate = audio.sampleRate
  // Include context on each side and assign notes by onset to avoid duplicates.
  for (let offset = 0; offset < audio.length; offset += 8 * rate) {
    signal.throwIfAborted()
    const first = Math.max(0, offset - rate)
    const last = Math.min(audio.length, offset + 9 * rate)
    const clip = ctx.createBuffer(1, last - first, rate)
    clip.copyToChannel(audio.getChannelData(0).subarray(first, last), 0)
    const found = await poly(clip, percent => {
      if (!signal.aborted) splitStatus.textContent = '伴奏识谱 · ' + (offset / rate) + ' 秒起 · ' + percent + '%'
    }, signal)
    for (const note of found) {
      const start = note.start + first / rate
      if (start < offset / rate || start >= offset / rate + 8 || start >= audio.duration) continue
      result.push({ ...note, start, end: Math.min(audio.duration, note.end + first / rate) })
    }
  }
  return result
}

async function splitAudio(signal) {
  const rate = 44100
  const length = Math.round(buffer.duration * rate)
  const offline = new OfflineAudioContext(1, length, rate)
  const input = offline.createBufferSource()
  input.buffer = buffer
  input.connect(offline.destination)
  input.start()
  const mixed = await offline.startRendering()
  const response = await fetch('/api/stems', {
    method: 'POST', signal, headers: { 'Content-Type': 'application/octet-stream' },
    body: mixed.getChannelData(0)
  })
  if (!response.ok) throw Error(await response.text())
  const data = new Float32Array(await response.arrayBuffer())
  if (data.length !== length * 4) throw Error('分轨结果不完整。')
  const result = {}
  for (const [i, key] of Object.keys(stemNames).entries()) {
    signal.throwIfAborted()
    const samples = data.subarray(i * length, (i + 1) * length)
    const audio = ctx.createBuffer(1, length, rate)
    audio.copyToChannel(samples, 0)
    let found
    if (key === 'other') found = await accompaniment(audio, signal)
    else if (key === 'drums') found = drumHits(samples, rate)
    else found = detect(samples, rate, key === 'bass')
    if (key === 'bass') for (const note of found) note.parts = ['bass']
    result[key] = {
      buffer: audio, raw: found, notes: structuredClone(found), index: 0,
      multi: key === 'other' || key === 'drums', title: stemNames[key] + ' · 分轨'
    }
  }
  return result
}

trackMenu.onchange = () => selectTrack(trackMenu.value)
splitButton.onclick = async () => {
  if (splitJob) return cancelSplit()
  if (mic) return msg('请先结束麦克风录音。')
  stop()
  const job = splitJob = new AbortController()
  splitButton.textContent = '取消分轨'
  splitStatus.textContent = 'Demucs 正在分离四轨，请稍候…'
  try {
    const result = await splitAudio(job.signal)
    if (job.signal.aborted) return
    tracks = result
    selectedTrack = 'mix'
    trackMenu.add(new Option('原混音', 'mix'))
    for (const [key, name] of Object.entries(stemNames)) trackMenu.add(new Option(name, key))
    trackMenu.hidden = false
    splitButton.hidden = true
    splitButton.textContent = '自动分轨并识谱'
    splitJob = null
    selectTrack('vocals')
  } catch (error) {
    if (job.signal.aborted) return
    cancelSplit()
    splitStatus.textContent = error.message
  }
}
