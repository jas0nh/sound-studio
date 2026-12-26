import { groupModels } from './modelGroups.js'
import {
  initial,
  labels,
  clamp,
  value,
  ranges,
  genres,
  weights,
  validate,
  interpret,
  supported,
  equalValue,
  INSTRUMENTS,
  AMBIENCES,
  MOODS,
  PRESETS,
} from './state.js'
import { Studio } from './audio.js'
import { animate } from './visual.js'
const $ = (q) => document.querySelector(q)
const icon = (id) => '<svg aria-hidden="true"><use href="icons.svg#' + id + '"/></svg>'
document.querySelectorAll('[data-i]').forEach((el) => (el.outerHTML = icon(el.dataset.i)))
const clock = (secs) =>
  [Math.floor(secs / 60), Math.floor(secs % 60)].map((n) => String(n).padStart(2, '0')).join(':')
const names = {
  synth: '本地合成器',
  mrt: 'MRT2 Base',
  file: '本地音频',
  local: '快捷指令',
  ark: 'Ark',
  ollama: '本地千问',
  agy: 'Gemini',
  chatgpt: 'ChatGPT',
}
const dialog = $('dialog'),
  content = $('#content'),
  pad = $('#pad'),
  feed = $('#feed')
const studio = new Studio(status, saveRecording)
let state = structuredClone(initial),
  prior = [],
  future = [],
  provider = 'local',
  selection = {},
  config = {},
  chosen = false,
  toastTimer,
  lastVol = 68,
  version = 0
let recordingUrl,
  recordingBlob,
  recordingOrigin,
  recordingInfo,
  fileName,
  busy = false,
  waiting = false
function toast(msg) {
  clearTimeout(toastTimer)
  $('#toast').textContent = msg
  $('#toast').hidden = false
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 3400)
}
function status(kind) {
  if (kind === 'offline' || kind === 'busy') {
    toast(
      kind === 'busy'
        ? 'MRT2 正被占用，请暂停其他流或切换到本地合成器。'
        : 'MRT2 连接中断，可切换到本地合成器。',
    )
    refresh(false)
  }
  transport()
}
function transport() {
  const live = studio.playing
  const loading = live && studio.engine === 'mrt' && !studio.receiving
  $('#status').textContent = loading
    ? '缓冲中'
    : studio.recording
      ? '录制中'
      : live
        ? '播放中'
        : studio.input
          ? '已暂停'
          : '已就绪'
  $('#status').classList.toggle('wait', loading)
  $('#play').innerHTML = icon(live ? 'pause' : 'play')
  $('#play').classList.toggle('live', live)
  $('#play').ariaLabel = live ? '暂停' : '播放'
  $('#record').classList.toggle('live', studio.recording)
  $('#record').ariaLabel = studio.recording ? '停止录制' : '录制'
  $('#record span').textContent = studio.recording ? '00:00' : '录制'
  $('#record').disabled = !!studio.saving
}
for (const k of ['bass', 'mid', 'treble', 'space']) {
  const [min, max] = ranges[k]
  $('#sliders').insertAdjacentHTML(
    'beforeend',
    '<label>' +
      labels[k] +
      '<input type="range" aria-label="' +
      labels[k] +
      '" id="' +
      k +
      '" min="' +
      min +
      '" max="' +
      max +
      '"><output for="' +
      k +
      '"></output></label>',
  )
}
function renderLayersBar() {
  const bar = $('#layersBar')
  if (!bar) return
  bar.replaceChildren()
  const addChip = (text, cls, title, onClick) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'chip ' + cls
    el.textContent = text
    el.title = title
    el.onclick = onClick
    bar.append(el)
    return el
  }
  const openArrange = () => $('#arrange').click()
  if (studio.engine !== 'file') {
    if (state.mood && state.mood !== 'dreamy' && MOODS[state.mood]) {
      addChip(MOODS[state.mood].label, 'mood', '点击调整曲风', openArrange)
    }
    for (const id of state.instruments || []) {
      if (INSTRUMENTS[id]) addChip(INSTRUMENTS[id].label, '', '点击调整乐器', openArrange)
    }
  }
  for (const id of state.ambience || []) {
    if (AMBIENCES[id]) addChip(AMBIENCES[id].label + ' ' + state.ambienceLevel + '%', 'amb', '点击调整氛围', openArrange)
  }
  if (studio.engine !== 'file') {
    for (const p of state.prompts || []) {
      const chip = addChip(p.text, 'prompt', '点击移除自定义提示词', () => {
        apply({ prompts: state.prompts.filter((item) => item.text !== p.text) })
      })
      const x = document.createElement('b')
      x.textContent = '×'
      chip.append(x)
    }
  }
  if (!bar.childElementCount && studio.engine === 'file') {
    const hint = document.createElement('button')
    hint.type = 'button'
    hint.className = 'chip'
    hint.textContent = '＋ 叠加环境氛围'
    hint.onclick = openArrange
    bar.append(hint)
  }
}
function render() {
  studio.update(state)
  for (const k of ['bass', 'mid', 'treble', 'space', 'volume', 'bpm']) {
    const field = $('#' + k)
    if (!field) continue
    field.value = state[k]
    field.style.setProperty('--pct', (100 * (state[k] - field.min)) / (field.max - field.min) + '%')
    field.title = value(k, state[k])
    const out = $('output[for=' + k + ']')
    if (out) out.textContent = field.title
  }
  $('#tempo').textContent = value('bpm', state.bpm)
  $('#tempo').hidden = studio.engine !== 'synth'
  $('#engine span').textContent = names[studio.engine]
  $('#model span').textContent = modelLabel()
  $('#model').title = modelLabel()
  $('#mute').innerHTML = icon(state.volume ? 'volume-2' : 'volume-x')
  pad.style.setProperty('--x', state.x + '%')
  pad.style.setProperty('--y', state.y + '%')
  pad.title = weights(state)
    .map((w, i) => genres[i] + ' ' + Math.round(w * 100) + '%')
    .join(' · ')
  pad.setAttribute('aria-description', pad.title)
  const file = studio.engine === 'file'
  $('#shuffle').disabled = file
  $('#padNote').hidden = !file
  pad.inert = file
  $('#undo').disabled = !prior.length
  $('#redo').disabled = !future.length
  renderLayersBar()
}
const different = (a, b) => Object.keys(a).some((k) => !equalValue(a[k], b[k]))
function commit(before) {
  if (!different(before, state)) return
  prior = [...prior.slice(-79), structuredClone(before)]
  future = []
  version++
  render()
}
function apply(patch, save = true) {
  const before = structuredClone(state)
  state = { ...structuredClone(state), ...structuredClone(validate(patch)) }
  if (save) commit(before)
  else render()
}
function travel(back) {
  const from = back ? prior : future,
    to = back ? future : prior
  if (!from.length) return false
  to.push(structuredClone(state))
  state = structuredClone(from.pop())
  version++
  render()
  return true
}
$('#undo').onclick = () => travel(true)
$('#redo').onclick = () => travel(false)
function slider(el) {
  let before
  el.oninput = () => {
    before ??= state
    apply({ [el.id]: Number(el.value) }, false)
  }
  el.onchange = () => {
    if (before) commit(before)
    before = null
  }
}
document.querySelectorAll('input[type=range]').forEach(slider)
let drag
function point(e) {
  if (!drag) return
  const r = pad.getBoundingClientRect()
  apply(
    {
      x: clamp('x', ((e.clientX - r.x) * 100) / r.width),
      y: clamp('y', ((e.clientY - r.y) * 100) / r.height),
    },
    false,
  )
}
pad.onpointerdown = (e) => {
  if (!e.isPrimary) return
  drag = state
  pad.setPointerCapture(e.pointerId)
  point(e)
}
pad.onpointermove = (e) => {
  if (e.isPrimary) point(e)
}
pad.onlostpointercapture = () => {
  if (drag) commit(drag)
  drag = null
}
pad.onkeydown = (e) => {
  const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]
  if (!d) return
  e.preventDefault()
  apply({ x: clamp('x', state.x + d[0]), y: clamp('y', state.y + d[1]) })
}
$('#shuffle').onclick = () =>
  apply({ x: Math.round(100 * Math.random()), y: Math.round(100 * Math.random()) })
$('#reset').onclick = () => apply({ bass: 0, mid: 0, treble: 0, space: 0 })
$('#mute').onclick = () => {
  if (state.volume) lastVol = state.volume
  apply({ volume: state.volume ? 0 : lastVol })
}
function expand() {
  const full = $('.scene').classList.toggle('expanded')
  $('#expand').innerHTML = icon(full ? 'minimize' : 'maximize')
}
$('#expand').onclick = expand
document.addEventListener('keydown', (e) => {
  if (dialog.open || !$('#scoreWorkspace').hidden || e.target.matches('input,textarea,select')) return
  if (e.code === 'Space' && !e.repeat && !e.target.matches('button')) {
    e.preventDefault()
    toggle()
  }
  if (e.key === 'Escape' && $('.expanded')) expand()
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault()
    travel(!e.shiftKey)
  }
})
async function run(action) {
  if (busy) return
  busy = true
  try {
    await action()
  } catch (e) {
    if (e.mrt) return toast(e.message)
    console.error(e)
    toast('音频操作失败，请检查浏览器权限和文件格式。')
  } finally {
    busy = false
    transport()
  }
}
function toggle() {
  chosen = true
  return run(() => (studio.playing ? studio.pause() : studio.play()))
}
$('#play').onclick = toggle
$('#restart').onclick = () =>
  run(async () => {
    const live = studio.playing
    studio.reset()
    if (live) await studio.play()
  })
function record() {
  chosen = true
  run(() => (studio.recording ? studio.stopRecord() : studio.record()))
}
$('#record').onclick = record

function modal(title, html = '') {
  $('#dialogTitle').textContent = title
  content.innerHTML = html
  if (!dialog.open) dialog.showModal()
}
$('#close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog && e.offsetX < 0) dialog.close()
}
function option(title, info, selected, action, disabled = false) {
  const el = document.createElement('button')
  el.className = 'option'
  el.textContent = title
  const sub = document.createElement('small')
  sub.textContent = info
  el.append(sub)
  if (selected) el.insertAdjacentHTML('beforeend', icon('check'))
  el.disabled = disabled
  el.onclick = () => {
    dialog.close()
    action()
  }
  content.append(el)
  return el
}
$('#rename').onclick = () => {
  modal(
    '作品名称',
    '<input type="text" maxlength="32" aria-label="作品名称"><button class="primary">保存</button>',
  )
  const field = $('#content input')
  field.value = $('h1').textContent
  field.select()
  $('#content button').onclick = () => {
    if (field.value.trim()) $('h1').textContent = field.value.trim()
    dialog.close()
  }
  field.onkeydown = (e) => {
    if (e.key === 'Enter') $('#content button').click()
  }
}
$('#tempo').onclick = () => {
  modal(
    '合成器速度',
    '<output for="bpm"></output><input id="bpm" type="range" min="55" max="160" aria-label="速度">',
  )
  slider($('#bpm'))
  render()
}
function renderArrangeModal() {
  content.replaceChildren()
  const addGroup = (title) => {
    const g = document.createElement('div')
    g.className = 'arrangeGroup'
    const h = document.createElement('h3')
    h.textContent = title
    g.append(h)
    content.append(g)
    return g
  }

  // Style presets
  const presetGroup = addGroup('曲风预设')
  const presetGrid = document.createElement('div')
  presetGrid.className = 'chipGrid'
  for (const preset of PRESETS) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chipToggle'
    b.textContent = preset.name
    b.setAttribute('aria-pressed', String(state.mood === preset.id))
    b.onclick = () => {
      apply(preset.patch)
      renderArrangeModal()
    }
    presetGrid.append(b)
  }
  presetGroup.append(presetGrid)

  // Instruments
  const instGroup = addGroup('乐器声部（最多 8 种）')
  const instGrid = document.createElement('div')
  instGrid.className = 'chipGrid'
  for (const [id, spec] of Object.entries(INSTRUMENTS)) {
    const active = state.instruments.includes(id)
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chipToggle'
    b.textContent = spec.label
    b.setAttribute('aria-pressed', String(active))
    b.onclick = () => {
      const next = active
        ? state.instruments.filter((x) => x !== id)
        : state.instruments.length < 8
          ? [...state.instruments, id]
          : state.instruments
      apply({ instruments: next })
      renderArrangeModal()
    }
    instGrid.append(b)
  }
  instGroup.append(instGrid)

  // Ambience + level slider
  const ambGroup = addGroup('环境氛围')
  const ambGrid = document.createElement('div')
  ambGrid.className = 'chipGrid'
  for (const [id, spec] of Object.entries(AMBIENCES)) {
    const active = state.ambience.includes(id)
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chipToggle'
    b.textContent = spec.label
    b.setAttribute('aria-pressed', String(active))
    b.onclick = () => {
      const next = active ? state.ambience.filter((x) => x !== id) : [...state.ambience, id]
      const patch = { ambience: next }
      if (!active && state.ambienceLevel < 30) patch.ambienceLevel = 45
      apply(patch)
      renderArrangeModal()
    }
    ambGrid.append(b)
  }
  ambGroup.append(ambGrid)

  const addRange = (parent, key, labelText, min, max) => {
    const row = document.createElement('label')
    row.className = 'arrangeSlider'
    const name = document.createElement('span')
    name.textContent = labelText
    const input = document.createElement('input')
    input.type = 'range'
    input.id = 'arr_' + key
    input.min = min
    input.max = max
    input.value = state[key]
    input.setAttribute('aria-label', labelText)
    const out = document.createElement('output')
    out.textContent = value(key, state[key])
    let before
    input.oninput = () => {
      before ??= structuredClone(state)
      const val = Number(input.value)
      out.textContent = value(key, val)
      apply({ [key]: val }, false)
    }
    input.onchange = () => {
      if (before) commit(before)
      before = null
    }
    row.append(name, input, out)
    parent.append(row)
  }
  addRange(ambGroup, 'ambienceLevel', '氛围强度', 0, 100)

  // Custom MRT2 prompts
  const promptGroup = addGroup('自由提示词（MRT2 实时混合，最多 4 条）')
  const form = document.createElement('form')
  form.className = 'promptForm'
  const input = document.createElement('input')
  input.type = 'text'
  input.id = 'customPromptInput'
  input.maxLength = 120
  input.placeholder = '如：Japanese koto, bossa nova, warm brass…'
  input.setAttribute('aria-label', '添加自定义提示词')
  const addBtn = document.createElement('button')
  addBtn.type = 'submit'
  addBtn.className = 'primary'
  addBtn.textContent = '+ 添加'
  form.append(input, addBtn)
  form.onsubmit = (e) => {
    e.preventDefault()
    const text = input.value.trim().slice(0, 120)
    if (!text) return
    const next = state.prompts.filter((p) => p.text.toLowerCase() !== text.toLowerCase())
    if (next.length >= 4) next.pop()
    next.push({ text, weight: 80 })
    apply({ prompts: next })
    renderArrangeModal()
  }
  promptGroup.append(form)
  for (const p of state.prompts) {
    const row = document.createElement('div')
    row.className = 'promptRow'
    const label = document.createElement('span')
    label.textContent = p.text
    const weightInput = document.createElement('input')
    weightInput.type = 'range'
    weightInput.min = 10
    weightInput.max = 100
    weightInput.value = p.weight
    weightInput.setAttribute('aria-label', p.text + ' 权重')
    const weightVal = document.createElement('small')
    weightVal.textContent = p.weight + '%'
    let before
    weightInput.oninput = () => {
      before ??= structuredClone(state)
      const w = Number(weightInput.value)
      weightVal.textContent = w + '%'
      apply(
        { prompts: state.prompts.map((item) => (item.text === p.text ? { ...item, weight: w } : item)) },
        false,
      )
    }
    weightInput.onchange = () => {
      if (before) commit(before)
      before = null
    }
    const del = document.createElement('button')
    del.type = 'button'
    del.textContent = '×'
    del.setAttribute('aria-label', '移除 ' + p.text)
    del.onclick = () => {
      apply({ prompts: state.prompts.filter((item) => item.text !== p.text) })
      renderArrangeModal()
    }
    row.append(label, weightInput, weightVal, del)
    promptGroup.append(row)
  }

  // MRT2 sampling controls
  const samplingGroup = addGroup('MRT2 生成控制')
  addRange(samplingGroup, 'guidance', '贴合度', 1, 6)
  addRange(samplingGroup, 'temperature', '变化度', 5, 20)

  // Local synth sound bank selector
  const bankGroup = addGroup('本地合成器音源')
  const select = document.createElement('select')
  select.id = 'studioSoundBank'
  select.className = 'bankSelect'
  select.setAttribute('aria-label', '本地合成器音源')
  select.add(new Option('FluidR3 GM 真实采样（推荐 · 按需加载）', 'fluid'))
  select.add(new Option('轻量波形合成（即时发声）', 'lite'))
  select.value = studio.soundBank || 'fluid'
  select.onchange = () => {
    studio.setSoundBank?.(select.value)
    hint.textContent = bankHint()
  }
  const bankHint = () =>
    studio.soundBank === 'lite'
      ? '轻量波形合成（即时发声，低内存）'
      : studio.soundBankState === 'ready'
        ? 'FluidR3 GM 本地采样已加载'
        : 'FluidR3 GM 按需后台加载（加载完成前先用增强合成发声）'
  const hint = document.createElement('small')
  hint.style.color = 'var(--muted)'
  hint.textContent = bankHint()
  bankGroup.append(select, hint)
}
$('#arrange').onclick = () => {
  modal('编曲与氛围')
  renderArrangeModal()
}
function saveRecording(blob) {
  if (blob.size <= 44) {
    toast('没有录到音频，请开始播放后再试。')
    transport()
    return
  }
  if (recordingUrl) URL.revokeObjectURL(recordingUrl)
  recordingUrl = URL.createObjectURL(blob)
  recordingBlob = blob
  recordingOrigin = studio.engine === 'file' ? 'user-file' : 'own-recording'
  recordingInfo = clock((blob.size - 44) / 192000) + ' · 48 kHz · 16 bit · 立体声'
  queueMicrotask(() => {
    transport()
    openExport()
  })
}
function openExport() {
  if (studio.recording) {
    studio.stopRecord()
    transport()
    return
  }
  if (recordingUrl) {
    modal(
      '导出混音',
      '<p>' +
        recordingInfo +
        '</p><a class="primary">' +
        icon('download') +
        ' 下载 WAV</a><p>仅保留本页最近一次录制，请在再次录制或刷新前保存。</p>',
    )
    const link = $('#content a')
    link.href = recordingUrl
    link.download = $('h1').textContent + '.wav'
    link.onclick = () => setTimeout(() => dialog.close(), 100)
  } else {
    modal(
      '录制后导出',
      '<p>录制当前混音及接下来的实时调整，停止后即可下载立体声 WAV。单次最长约 10 分钟。</p><button class="primary">开始录制</button>',
    )
    $('#content button').onclick = () => {
      dialog.close()
      record()
    }
  }
}
$('#export').onclick = openExport

// Same-origin local transcription: never connects to system audio or streaming services.
const scoreFrame = $('#scoreFrame'), scoreWorkspace = $('#scoreWorkspace')
let scoreReady
const main = $('main')
function currentScoreSource() {
  if (studio.engine === 'file' && studio.file) return { buffer: studio.file, name: fileName, origin: 'user-file' }
  if (recordingBlob) return { blob: recordingBlob, name: '工作台录音', origin: recordingOrigin }
  return null
}
function updateScoreSource() {
  const source = currentScoreSource()
  $('.scoreToolbar').hidden = !source
  $('#scoreUseFile').disabled = !source
  $('#scoreHint').textContent = source ? '可用：' + source.name + '。按起点截取所选模式允许的时长。' : '可在识谱页录制麦克风或导入本地文件。工作台输出可先录制混音。'
}
async function showScore(open) {
  if (open === !scoreWorkspace.hidden) return
  if (open && (studio.recording || studio.saving)) {
    toast('请先结束并保存录制，再打开听音识谱。')
    return
  }
  if (open) {
    const offset = studio.engine === 'file' && studio.file && studio.input
      ? studio.elapsed % studio.file.duration : 0
    if (studio.playing) await studio.pause()
    transport()
    $('#scoreFrom').value = Math.max(0, Math.floor(offset * 10) / 10)
    updateScoreSource()
    if (!scoreReady) scoreReady = new Promise((resolve, reject) => {
      scoreFrame.addEventListener('load', () => {
        if (scoreFrame.contentWindow.OrcaScore) resolve()
        else reject(Error('无法载入听音识谱'))
      }, { once: true })
      scoreFrame.src = '/score/'
    })
    main.hidden = true
    scoreWorkspace.hidden = false
  } else {
    scoreFrame.contentWindow?.OrcaScore?.stop()
    scoreWorkspace.hidden = true
    main.hidden = false
  }
  $('#scoreTab').setAttribute('aria-pressed', String(open))
  $('#createTab').setAttribute('aria-pressed', String(!open))
  $('.actions').hidden = open
}
$('#scoreTab').onclick = () => showScore(true)
$('#createTab').onclick = () => showScore(false)
$('#scoreUseFile').onclick = async () => {
  const source = currentScoreSource()
  if (!source) return
  const button = $('#scoreUseFile')
  button.disabled = true
  try {
    await scoreReady
    const audio = source.buffer || await studio.init().decodeAudioData(await source.blob.arrayBuffer())
    const rate = audio.sampleRate, start = Number($('#scoreFrom').value), poly = $('#scoreMode').value === 'poly'
    if (!Number.isFinite(start) || start < 0 || start >= audio.duration) throw Error('片段起点超出音频长度')
    const first = Math.floor(start * rate), length = Math.min(audio.length - first, rate * 60)
    const pcm = new scoreFrame.contentWindow.Float32Array(length)
    // Preserve only the selected original audio fragment, downmix channels with equal gain.
    for (let ch = 0; ch < audio.numberOfChannels; ch++) {
      const data = audio.getChannelData(ch)
      for (let i = 0; i < length; i++) pcm[i] += data[first + i] / audio.numberOfChannels
    }
    scoreFrame.contentDocument.getElementById('multi').checked = poly
    await scoreFrame.contentWindow.OrcaScore.loadPCM(pcm, rate, source.origin, source.name + ' · ' + start.toFixed(1) + 's 起', poly)
    $('#scoreHint').textContent = '已分析 ' + (length / rate).toFixed(2) + ' 秒；请校对识别结果。'
  } catch (e) { $('#scoreHint').textContent = e.message || '识谱失败' }
  finally { button.disabled = !currentScoreSource() }
}


async function select(engine, force = false) {
  chosen = true
  if (studio.engine === engine && !force) return
  await run(async () => {
    const live = studio.playing
    studio.reset()
    studio.engine = engine
    version++
    render()
    if (live) await studio.play()
  })
}
$('#import').onclick = () => $('#file').click()
$('#file').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  if (file.size > 150 * 1024 ** 2) {
    toast('请选择小于 150 MB 的音频。')
    return
  }
  try {
    const c = studio.init()
    if (!studio.playing) await c.suspend()
    const decoded = await c.decodeAudioData(await file.arrayBuffer())
    studio.file = decoded
    fileName = file.name
    await select('file', true)
    toast('已载入 ' + fileName + ' · 循环播放')
  } catch {
    toast('无法解码，请选择浏览器支持的音频。')
  }
}
async function refresh(auto) {
  try {
    config = await (await fetch('/api/config')).json()
    if (config.mrt === 'local-only') config.lan = true
  } catch {
    config = {}
  }
  if (auto && !chosen && config.mrt && !config.lan) {
    setMrtModel('mrt2_base')
    studio.engine = 'mrt'
    render()
  }
}
const mrtNames = { mrt2_base: 'MRT2 Base', mrt2_small: 'MRT2 Small' }
function setMrtModel(model = 'mrt2_base') {
  studio.mrtModel = model
  names.mrt = mrtNames[model]
}
async function ensureMrt(model) {
  const fail = message => Object.assign(new Error(message), { mrt: true })
  const response = await fetch('/api/mrt/start?model=' + model, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  const data = await response.json()
  if (!response.ok) throw fail(data.error || '无法启动 MRT2')
  if (data.status === 'ready') return
  toast('正在加载 ' + mrtNames[model] + '…')
  for (let i = 0; i < 300; i++) {
    await new Promise(resolve => setTimeout(resolve, 2000))
    await refresh(false)
    if (config.mrt === 'ready' && config.mrtModel === model) return
    if (config.mrt === 'failed' || config.mrt === 'offline') break
  }
  throw fail('加载失败，可重试或切换型号。日志见 .local/mrt.log')
}
studio.ensureMrt = ensureMrt
function chooseMrt(model) {
  chosen = true
  return run(async () => {
    const live = studio.playing
    if (studio.engine === 'mrt' && studio.mrtModel !== model) {
      if (studio.recording) return toast('请先结束录音再切换模型。')
      studio.reset()
      // Give the server time to unregister this tab's stream.
      await new Promise(resolve => setTimeout(resolve, 500))
    }
    await ensureMrt(model)
    if (studio.engine !== 'mrt') studio.reset()
    setMrtModel(model)
    studio.engine = 'mrt'
    version++
    render()
    if (live && !studio.playing) await studio.play()
    toast(names.mrt + ' 已就绪')
  })
}
$('#engine').onclick = async () => {
  await refresh(false)
  modal('选择音源')
  for (const [model, title] of Object.entries(mrtNames)) {
    const localOnly = config.mrt === 'local-only'
    const detail = model === 'mrt2_base' ? '高品质 · 2.4B' : '低负载 · 230M'
    const current = config.mrtModel === model
    const hint = current && config.mrt === 'ready' ? '已就绪' :
      current && config.mrt === 'loading' ? '加载中' : '点击加载'
    option(title, localOnly ? '仅限服务器本机使用' : detail + ' · ' + hint,
      studio.engine === 'mrt' && studio.mrtModel === model,
      () => chooseMrt(model), localOnly || busy)
  }
  option(names.synth, 'Web Audio · 实时合成 · 可调 BPM', studio.engine === 'synth', () => select('synth'))
  if (studio.file) option(names.file, fileName, studio.engine === 'file', () => select('file'))
  else option('导入本地音频', '只在本机解码，可循环播放及调节音色', false, () => $('#file').click())
}
async function signIn() {
  const popup = window.open('about:blank', '_blank')
  if (!popup) return toast('请允许打开登录窗口后重试。')
  popup.opener = null
  try {
    const response = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' } })
    if (!response.ok) throw Error()
    popup.location.replace((await response.json()).url)
    toast('完成授权后，请在模型菜单中选择 ChatGPT。')
  } catch {
    popup.close()
    toast('未能启动授权，请从本机打开工作台。')
  }
}

async function signOut() {
  const response = await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } })
  if (!response.ok) return toast('退出失败，请重试。')
  if (provider === 'chatgpt') provider = 'local'
  render()
  toast('已断开本机 ChatGPT 会话。')
}

function levelTitle(level) {
  if (!level) return '默认'
  return level === 'xhigh' ? 'XHigh' : level[0].toUpperCase() + level.slice(1)
}

function modelLabel() {
  if (provider === 'local') return names.local
  const label = selection[provider].label
  if (provider === 'ollama') return label.split('-dflash')[0]
  return label.startsWith(names[provider] + ' ') ? label : names[provider] + ' · ' + label
}

function services() {
  modal('选择服务', config.lan ? '<p>局域网仅支持快捷指令。</p>' :
    '<p>云端服务会收到指令和混音参数。千问和快捷指令在本机运行。</p>')
  const hints = { ollama: '千问 4 · Ollama 离线推理', ark: 'Ark Connector', chatgpt: config.chatgpt ? '已登录' : '登录并授权套餐', agy: 'Antigravity' }
  if (!config.lan && config.ark !== undefined) {
    for (const key of ['ark', 'chatgpt', 'agy', 'ollama']) {
      const enabled = key === 'chatgpt' || config[key]
      const info = enabled ? selection[key]?.label || hints[key] : '未启用'
      const button = option(names[key], info, provider === key, null, !enabled)
      button.classList.add('service')
      button.onclick = () => chooseModel(key)
    }
  }
  option(names.local, '关键词匹配 · 不调用模型', provider === 'local', () => {
    provider = 'local'
    render()
  })
}

async function chooseModel(key) {
  modal(names[key], '<button class="modelBack">‹ 返回服务列表</button>')
  $('.modelBack').onclick = services
  if (key === 'chatgpt' && !config.chatgpt) {
    option('使用 ChatGPT 登录', '授权后在 macOS 钥匙串中保留登录', false, signIn)
    return
  }
  const list = document.createElement('div')
  list.className = 'modelList'
  list.textContent = '正在获取模型…'
  content.append(list)
  if (key === 'chatgpt') option('退出 ChatGPT', '清除本机登录和钥匙串中的会话', false, signOut)
  try {
    const response = await fetch('/api/models/' + key)
    const models = await response.json()
    if (!response.ok) throw Error(models.error)
    if (!list.isConnected || !dialog.open) return
    if (!models.length) throw Error('服务未返回可用模型。')
    list.replaceChildren()
    const search = document.createElement('input')
    search.type = 'search'
    const groups = groupModels(key, models)
    search.placeholder = '搜索 ' + groups.length + ' 个模型'
    search.setAttribute('aria-label', '搜索模型')
    list.before(search)
    if (groups.some(group => group.variants.length > 1 || group.variants[0].model.efforts?.length)) {
      const guide = document.createElement('small')
      guide.textContent = '点击模型即可使用，右侧可直接切换思考强度。'
      list.before(guide)
    }
    const draw = () => {
      const term = search.value.trim().toLowerCase()
      list.replaceChildren()
      for (const group of groups) {
        const {variants, defaultId} = group
        const matches = variants.filter(({model}) =>
          (model.label + ' ' + model.id).toLowerCase().includes(term))
        if (!matches.length) continue
        const selected = matches.find(v => v.model.id === selection[key]?.id)
        const active = selected || matches.find(v => v.model.id === defaultId) || matches[0]
        const choose = item => {
          selection[key] = item
          provider = key
          render()
        }
        const { efforts, defaultEffort } = active.model
        const currentEffort = selected && selection[key].effort
        const effort = efforts?.includes(currentEffort) ? currentEffort : defaultEffort
        const withEffort = value => value
          ? { ...active.model, effort: value, label: group.label + ' · ' + levelTitle(value) }
          : active.model
        const adjustable = variants.length > 1 || efforts?.length
        const button = option(adjustable ? group.label : active.model.label,
          adjustable ? '' : active.model.id, Boolean(selected) && provider === key,
          () => choose(withEffort(effort)))
        if (!adjustable) {
          list.append(button)
          continue
        }
        const row = document.createElement('div')
        row.className = 'modelRow'
        const select = document.createElement('select')
        select.setAttribute('aria-label', group.label + ' 思考强度')
        if (efforts) {
          if (!defaultEffort) select.add(new Option('默认', ''))
          for (const level of efforts) select.add(new Option(levelTitle(level), level))
          select.value = effort || ''
        } else {
          for (const {model, level} of variants) select.add(new Option(levelTitle(level), model.id))
          select.value = active.model.id
        }
        select.onchange = () => {
          choose(efforts ? withEffort(select.value) : variants.find(v => v.model.id === select.value).model)
          dialog.close()
        }
        row.append(button, select)
        list.append(row)
      }
      if (!list.childElementCount) list.textContent = '没有匹配的模型'
      list.scrollTop = 0
      if (!term) {
        const focusId = selection[key]?.id || (key === 'agy' ? 'gemini-helium-high' : null)
        const index = groups.findIndex(group => group.variants.some(v => v.model.id === focusId))
        if (index >= 0) list.children[index].scrollIntoView({block:'nearest'})
      }
    }
    search.oninput = draw
    draw()
  } catch (e) {
    list.textContent = e.message || '读取模型失败，请返回重试。'
  }
}

$('#model').onclick = async () => {
  await defaultReady
  await refresh(false)
  if (!config.chatgpt) {
    delete selection.chatgpt
    if (provider === 'chatgpt') {
      provider = 'local'
      render()
    }
  }
  services()
}

function message(text, user = false, details = '') {
  $('.welcome').hidden = true
  $('#ideas').hidden = true
  const el = document.createElement('div')
  el.className = user ? 'user' : 'answer'
  if (!user) el.innerHTML = icon('sparkles')
  el.append(document.createTextNode(text))
  if (details) {
    const small = document.createElement('small')
    small.textContent = details
    el.append(small)
  }
  feed.append(el)
  feed.scrollTop = feed.scrollHeight
  return el
}
async function initialModel() {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return
  try {
    const response = await fetch('/api/models/ollama')
    if (!response.ok) return
    const models = await response.json()
    const model = models.find(item => item.id === 'qwen4:35b-a3b-dflash2-nvfp4') || models[0]
    if (!model) return
    selection.ollama = model
    provider = 'ollama'
    render()
  } catch {
    // Keep offline commands available when Ollama is unreachable.
  }
}

async function showQwenStatus(pending, model) {
  while (pending.isConnected) {
    try {
      const response = await fetch('/api/ollama/loaded')
      const ready = response.ok && (await response.json()).includes(model)
      if (!pending.isConnected) return
      pending.lastChild.textContent = ready ? '千问 4 正在调整…' : '正在加载千问 4，首次启动可能需要几十秒…'
      if (ready) return
    } catch { /* Ollama can pause status requests during a cold start. */ }
    await new Promise(resolve => setTimeout(resolve, 800))
  }
}

let repeat = ''
async function ask(text) {
  await defaultReady
  if (waiting || !text.trim()) return
  $('textarea').value = ''
  message(text, true)
  const command = text.trim().replace(/[。！!]/g, '')
  if (/^(撤销|恢复上一步|上一步|重做)$/.test(command)) {
    const back = command !== '重做'
    return message(travel(back) ? (back ? '已撤销上次调整。' : '已重做。') : '暂无可用的历史记录。')
  }
  if (/^(开始播放|播放|暂停|暂停播放)$/.test(command)) {
    if (studio.playing === command.includes('暂停')) await toggle()
    return message(studio.playing ? '已开始播放。' : '播放已暂停。')
  }
  if (/^再(来)?(多)?一(点|些|次)$/.test(command) && repeat) text = repeat
  const pending = message(provider === 'ollama' ? '正在准备千问 4…' : '正在调整…')
  pending.setAttribute('role', 'status')
  if (provider === 'ollama') showQwenStatus(pending, selection.ollama.id)
  const snapshot = state,
    epoch = version,
    service = provider,
    model = selection[provider]?.id,
    effort = selection[provider]?.effort,
    label = modelLabel()
  waiting = true
  $('#send').disabled = true
  try {
    let patch,
      skipped = []
    try {
      const response = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, state, engine: studio.engine, provider: service, model, effort }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      patch = validate(data.patch)
      skipped = data.skipped
    } catch (e) {
      if (service !== 'local') throw e
      patch = interpret(text, snapshot)
      for (const k of Object.keys(patch))
        if (!supported(studio.engine, k)) {
          delete patch[k]
          skipped.push(k)
        }
    }
    pending.remove()
    if (epoch !== version || snapshot !== state) return message('等待期间参数已改变，这条指令未应用。')
    const keys = Object.keys(patch)
    const skippedNames = []
    if (skipped.includes('bpm')) skippedNames.push('精确调速')
    if (skipped.some((k) => k === 'x' || k === 'y')) skippedNames.push('风格混合')
    if (skipped.includes('guidance')) skippedNames.push('提示词贴合度')
    if (skipped.some((k) => ['mood', 'instruments', 'prompts', 'temperature'].includes(k)))
      skippedNames.push('编曲与风格')
    const note = skippedNames.length ? '当前音源不支持' + [...new Set(skippedNames)].join('、') + '。' : ''
    if (!keys.length)
      return message(
        note ||
          '没有可应用的变化。可以试试“加一把大提琴”“加一点雨声”“换成电影史诗风格”“更空灵一点”或“低频 -3 dB”。',
      )
    apply(patch)
    repeat = text
    const details = keys
      .filter((k) => !['x', 'y'].includes(k))
      .map((k) => labels[k] + ' ' + value(k, state[k]))
      .join(' · ')
    const mix = keys.some((k) => k === 'x' || k === 'y')
    const arranged = keys.some((k) => ['mood', 'instruments', 'ambience', 'prompts'].includes(k))
    const direction = genres[weights(state).indexOf(Math.max(...weights(state)))]
    message(
      (arranged ? '已同步更新编曲与氛围。' : mix ? '风格已调到以' + direction + '为主。' : '已更新混音。') +
        note +
        (studio.playing ? '' : '点播放试听。'),
      false,
      [label, details, mix ? pad.title : ''].filter(Boolean).join(' · '),
    )
  } catch (e) {
    pending.remove()
    message(e.message || '请求失败，请稍后重试。')
  } finally {
    waiting = false
    $('#send').disabled = false
  }
}
$('#clear').onclick = () => {
  if (waiting) return
  feed.querySelectorAll('.user,.answer').forEach((el) => el.remove())
  repeat = ''
  $('.welcome').hidden = false
  $('#ideas').hidden = false
}
$('#ideas')
  .querySelectorAll('button')
  .forEach((button) => (button.onclick = () => ask(button.textContent)))
$('form').onsubmit = (e) => {
  e.preventDefault()
  ask($('textarea').value)
}
$('textarea').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    $('form').requestSubmit()
  }
}
render()
transport()
const defaultReady = initialModel()
refresh(true)
animate(studio, () => {
  $('#time').textContent = clock(studio.elapsed)
  if (studio.recording) $('#record span').textContent = clock(studio.c.currentTime - studio.recordAt)
})
