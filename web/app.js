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
  mrt: 'MRT2 Small',
  file: '本地音频',
  local: '本地规则',
  astra: 'Astra',
  helium: 'Gemini Helium',
}
const dialog = $('dialog'),
  content = $('#content'),
  pad = $('#pad'),
  feed = $('#feed')
const studio = new Studio(status, saveRecording)
let state = { ...initial },
  prior = [],
  future = [],
  provider = 'local',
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
  $('#model span').textContent = names[provider]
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
}
const different = (a, b) => Object.keys(a).some((k) => a[k] !== b[k])
function commit(before) {
  if (!different(before, state)) return
  prior = [...prior.slice(-79), before]
  future = []
  version++
  render()
}
function apply(patch, save = true) {
  const before = state
  state = { ...state, ...validate(patch) }
  if (save) commit(before)
  else render()
}
function travel(back) {
  const from = back ? prior : future,
    to = back ? future : prior
  if (!from.length) return false
  to.push(state)
  state = from.pop()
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
  $('#scoreUseFile').disabled = !source
  $('#scoreHint').textContent = source ? '可用：' + source.name + '。按起点截取所选模式允许的时长。' : '可在识谱页录制麦克风或导入本地文件。工作台输出可先录制混音。'
}
async function showScore(open) {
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
  for (const id of ['import', 'record', 'export', 'undo', 'redo']) $('#' + id).hidden = open
}
$('#scoreTab').onclick = () => showScore(scoreWorkspace.hidden)
$('#backStudio').onclick = () => showScore(false)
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
    const first = Math.floor(start * rate), length = Math.min(audio.length - first, rate * (poly ? 10 : 60))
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
  } catch {
    config = {}
  }
  if (auto && !chosen && config.mrt === 'ready') {
    studio.engine = 'mrt'
    render()
  }
  if (config.mrt === 'loading' && auto) setTimeout(() => refresh(true), 3000)
}
$('#engine').onclick = async () => {
  await refresh(false)
  modal('选择音源')
  const info = {
    ready: 'Magenta RealTime 2 · 本机生成 · 加权风格提示',
    loading: '本机模型正在加载，请稍后重试',
    failed: '模型加载失败，请检查服务日志',
    'local-only': '仅在运行 Sound Studio 的机器上可用',
  }
  option(
    names.mrt,
    info[config.mrt] || '服务未启动 · 在项目中运行 npm run mrt',
    studio.engine === 'mrt',
    () => select('mrt'),
    config.mrt !== 'ready',
  )
  option(names.synth, 'Web Audio · 实时合成 · 可调 BPM', studio.engine === 'synth', () => select('synth'))
  if (studio.file) option(names.file, fileName, studio.engine === 'file', () => select('file'))
  else option('导入本地音频', '只在本机解码，可循环播放及调节音色', false, () => $('#file').click())
}
$('#model').onclick = async () => {
  await refresh(false)
  modal('对话模型', '<p>云端模型会收到本条文字和当前参数，音频只在本机处理。密钥在服务端 .env 中配置。</p>')
  for (const k of ['local', 'astra', 'helium']) {
    const info =
      k === 'local'
        ? '中文关键词解析 · 无需密钥'
        : config.models?.[k] +
          ' · ' +
          (config[k] ? '已配置' : k === 'astra' ? '需 OPENAI_API_KEY' : '需 GEMINI_API_KEY')
    option(
      names[k],
      info,
      provider === k,
      () => {
        provider = k
        render()
      },
      k !== 'local' && !config[k],
    )
  }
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
let repeat = ''
async function ask(text) {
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
  const pending = message('正在调整…')
  const snapshot = state,
    epoch = version,
    model = provider
  waiting = true
  $('#send').disabled = true
  try {
    let patch,
      skipped = []
    try {
      const response = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, state, engine: studio.engine, provider: model }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      patch = validate(data.patch)
      skipped = data.skipped
    } catch (e) {
      if (model !== 'local') throw e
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
    const note = skipped.length
      ? '当前音源不支持' +
        [
          skipped.includes('bpm') ? '精确调速' : '',
          skipped.some((k) => k === 'x' || k === 'y') ? '风格混合' : '',
        ]
          .filter(Boolean)
          .join('和') +
        '。'
      : ''
    if (!keys.length)
      return message(note || '没有可应用的变化。可以试试“更空灵一点”“低频 -3 dB”或“空间调到 60%”。')
    apply(patch)
    repeat = text
    const details = keys
      .filter((k) => !['x', 'y'].includes(k))
      .map((k) => labels[k] + ' ' + value(k, state[k]))
      .join(' · ')
    const mix = keys.some((k) => k === 'x' || k === 'y')
    const direction = genres[weights(state).indexOf(Math.max(...weights(state)))]
    message(
      (mix ? '风格已调到以' + direction + '为主。' : '已更新混音。') +
        note +
        (studio.playing ? '' : '点播放试听。'),
      false,
      [names[model], details, mix ? pad.title : ''].filter(Boolean).join(' · '),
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
refresh(true)
animate(studio, () => {
  $('#time').textContent = clock(studio.elapsed)
  if (studio.recording) $('#record span').textContent = clock(studio.c.currentTime - studio.recordAt)
})
