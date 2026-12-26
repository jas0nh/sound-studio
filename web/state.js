export const INSTRUMENTS = {
  piano: { label: '钢琴', prompt: 'warm acoustic piano', ch: 0, pc: 0 },
  epiano: { label: '电钢琴', prompt: 'mellow Rhodes electric piano', ch: 1, pc: 4 },
  guitar: { label: '吉他', prompt: 'fingerpicked acoustic guitar', ch: 2, pc: 24 },
  eguitar: { label: '电吉他', prompt: 'clean atmospheric electric guitar', ch: 3, pc: 27 },
  strings: { label: '弦乐', prompt: 'lush cinematic string ensemble', ch: 4, pc: 48 },
  cello: { label: '大提琴', prompt: 'expressive solo cello', ch: 5, pc: 42 },
  flute: { label: '笛子', prompt: 'airy breathy flute melody', ch: 6, pc: 73 },
  pad: { label: '合成垫音', prompt: 'warm analog synth pad', ch: 7, pc: 89 },
  bass: { label: '贝斯', prompt: 'deep warm electric bass', ch: 8, pc: 33 },
  drums: { label: '鼓组', prompt: 'crisp rhythmic drums and percussion', ch: 9, pc: 0 },
}

export const AMBIENCES = {
  rain: { label: '雨声', prompt: 'gentle rain ambience' },
  vinyl: { label: '黑胶底噪', prompt: 'warm lo-fi vinyl crackle texture' },
  wind: { label: '晚风', prompt: 'soft night wind atmosphere' },
  night: { label: '深夜氛围', prompt: 'late night tranquil ambience' },
  warm_pad: { label: '暖感长垫', prompt: 'ethereal evolving ambient drone pad' },
}

export const MOODS = {
  dreamy: { label: '默认·梦境', prompt: '' },
  cinematic: { label: '电影史诗', prompt: 'cinematic film score, emotional orchestral movement' },
  lofi: { label: '深夜 Lo-Fi', prompt: 'chill lo-fi hip hop beats, dusty nostalgic chords' },
  cyber: { label: '赛博电子', prompt: 'cyberpunk synthwave, pulsing analog arpeggios, neon atmosphere' },
  guofeng: {
    label: '中式古风',
    prompt: 'traditional Chinese pentatonic melody, poetic guzheng and bamboo flute atmosphere',
  },
  healing: { label: '日系治愈', prompt: 'gentle Japanese healing piano, peaceful sunlit acoustic mood' },
  house: { label: '舞曲律动', prompt: 'uplifting deep house groove, four-on-the-floor dance beat' },
  dark: { label: '暗黑悬疑', prompt: 'dark tense minor key, brooding deep sub bass and suspenseful mood' },
}

export const DEFAULT_INSTRUMENTS = ['piano', 'pad', 'bass', 'drums']

export const CORNER_PROMPTS = [
  'Ethereal ambient, warm evolving synth pads, dreamy instrumental cinematic soundscape',
  'Melodic electronica, sparkling arpeggios and soft analog synthesizers, instrumental',
  'Mellow jazz trio, warm electric piano, brushed drums, intimate instrumental',
  'Instrumental neo soul groove, syncopated downtempo breakbeat and deep bass',
]

export const PRESETS = [
  {
    id: 'dreamy',
    name: '默认·梦境',
    patch: { mood: 'dreamy', instruments: ['piano', 'pad', 'bass', 'drums'], ambience: [], ambienceLevel: 35, x: 37, y: 34, space: 42, bpm: 88, prompts: [] },
  },
  {
    id: 'cinematic',
    name: '电影史诗',
    patch: { mood: 'cinematic', instruments: ['piano', 'strings', 'cello', 'pad', 'drums'], ambience: ['warm_pad'], ambienceLevel: 48, x: 20, y: 40, space: 66, bpm: 78, prompts: [] },
  },
  {
    id: 'lofi',
    name: '深夜 Lo-Fi',
    patch: { mood: 'lofi', instruments: ['epiano', 'guitar', 'bass', 'drums'], ambience: ['vinyl', 'rain'], ambienceLevel: 45, x: 25, y: 68, space: 48, bpm: 76, prompts: [] },
  },
  {
    id: 'cyber',
    name: '赛博电子',
    patch: { mood: 'cyber', instruments: ['pad', 'eguitar', 'bass', 'drums'], ambience: ['night'], ambienceLevel: 32, x: 86, y: 24, space: 52, bpm: 112, prompts: [] },
  },
  {
    id: 'guofeng',
    name: '中式古风',
    patch: { mood: 'guofeng', instruments: ['flute', 'guitar', 'strings', 'cello'], ambience: ['wind'], ambienceLevel: 42, x: 18, y: 22, space: 62, bpm: 72, prompts: [] },
  },
  {
    id: 'healing',
    name: '日系治愈',
    patch: { mood: 'healing', instruments: ['piano', 'guitar', 'strings', 'flute'], ambience: ['wind'], ambienceLevel: 28, x: 15, y: 18, space: 55, bpm: 80, prompts: [] },
  },
  {
    id: 'house',
    name: '舞曲律动',
    patch: { mood: 'house', instruments: ['epiano', 'pad', 'bass', 'drums'], ambience: [], ambienceLevel: 20, x: 78, y: 74, space: 36, bpm: 122, prompts: [] },
  },
  {
    id: 'dark',
    name: '暗黑悬疑',
    patch: { mood: 'dark', instruments: ['cello', 'strings', 'pad', 'bass'], ambience: ['wind', 'night'], ambienceLevel: 55, x: 40, y: 15, space: 68, bpm: 68, prompts: [] },
  },
]

export const ranges = {
  x: [0, 100],
  y: [0, 100],
  bass: [-12, 12],
  mid: [-12, 12],
  treble: [-12, 12],
  space: [0, 100],
  volume: [0, 100],
  bpm: [55, 160],
  ambienceLevel: [0, 100],
  guidance: [1, 6],
  temperature: [5, 20],
}

export const initial = {
  x: 37,
  y: 34,
  bass: 2,
  mid: 0,
  treble: 3,
  space: 42,
  volume: 68,
  bpm: 88,
  ambienceLevel: 35,
  guidance: 4,
  temperature: 10,
  mood: 'dreamy',
  instruments: [...DEFAULT_INSTRUMENTS],
  ambience: [],
  prompts: [],
}

export const labels = {
  x: '风格横轴',
  y: '风格纵轴',
  bass: '低频',
  mid: '中频',
  treble: '高频',
  space: '空间',
  volume: '音量',
  bpm: '速度',
  ambienceLevel: '氛围强度',
  guidance: '贴合度',
  temperature: '变化度',
  mood: '曲风',
  instruments: '乐器',
  ambience: '氛围',
  prompts: '提示词',
}

export const clamp = (key, n) => Math.max(ranges[key][0], Math.min(ranges[key][1], Math.round(n)))

export const value = (k, v) => {
  if (k === 'bpm') return v + ' BPM'
  if (['bass', 'mid', 'treble'].includes(k)) return (v > 0 ? '+' : '') + v + ' dB'
  if (k === 'temperature') return (v / 10).toFixed(1)
  if (k === 'guidance') return String(v)
  if (k === 'mood') return MOODS[v]?.label || v
  if (k === 'instruments') return v.length ? v.map((id) => INSTRUMENTS[id]?.label || id).join(' + ') : '无'
  if (k === 'ambience') return v.length ? v.map((id) => AMBIENCES[id]?.label || id).join(' + ') : '无'
  if (k === 'prompts') return v.length ? v.map((p) => p.text).join(' / ') : '无'
  return v + '%'
}

export function equalValue(a, b) {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => equalValue(v, b[i]))
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a)
    const kb = Object.keys(b)
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && equalValue(a[k], b[k]))
  }
  return false
}

export function validate(patch, full = false) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Invalid patch')
  for (const [k, v] of Object.entries(patch)) {
    if (Object.hasOwn(ranges, k)) {
      if (!Number.isInteger(v) || v !== clamp(k, v)) throw Error('Out of range')
    } else if (k === 'mood') {
      if (typeof v !== 'string' || !Object.hasOwn(MOODS, v)) throw Error('Out of range')
    } else if (k === 'instruments') {
      if (
        !Array.isArray(v) ||
        v.length > 8 ||
        new Set(v).size !== v.length ||
        !v.every((id) => typeof id === 'string' && Object.hasOwn(INSTRUMENTS, id))
      )
        throw Error('Out of range')
    } else if (k === 'ambience') {
      if (
        !Array.isArray(v) ||
        v.length > 5 ||
        new Set(v).size !== v.length ||
        !v.every((id) => typeof id === 'string' && Object.hasOwn(AMBIENCES, id))
      )
        throw Error('Out of range')
    } else if (k === 'prompts') {
      if (
        !Array.isArray(v) ||
        v.length > 4 ||
        !v.every(
          (p) =>
            p &&
            typeof p === 'object' &&
            !Array.isArray(p) &&
            typeof p.text === 'string' &&
            p.text.trim().length >= 1 &&
            p.text.trim().length <= 120 &&
            Number.isInteger(p.weight) &&
            p.weight >= 10 &&
            p.weight <= 100,
        )
      )
        throw Error('Out of range')
    } else {
      throw Error('Out of range')
    }
  }
  if (full && !Object.keys(initial).every((k) => Object.hasOwn(patch, k))) throw Error('Missing fields')
  return patch
}

const INCREMENTAL_KEYS = new Set([
  'addInstruments',
  'removeInstruments',
  'addAmbience',
  'removeAmbience',
  'addPrompt',
  'removePrompt',
  'clearPrompts',
])

export function normalizePatch(raw, state = initial) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid patch')
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (Object.hasOwn(initial, k)) {
      if (k === 'prompts' && Array.isArray(v)) {
        out.prompts = v.map((p) =>
          p && typeof p === 'object' && typeof p.text === 'string'
            ? { text: p.text.trim().slice(0, 120), weight: Math.max(10, Math.min(100, Math.round(p.weight ?? 80))) }
            : p,
        )
      } else {
        out[k] = v
      }
    } else if (!INCREMENTAL_KEYS.has(k)) {
      throw Error('Out of range')
    }
  }

  let instruments = Array.isArray(out.instruments) ? [...out.instruments] : [...(state.instruments || DEFAULT_INSTRUMENTS)]
  let touchedInstruments = Object.hasOwn(out, 'instruments')
  if (Object.hasOwn(raw, 'addInstruments')) {
    if (!Array.isArray(raw.addInstruments)) throw Error('Out of range')
    for (const id of raw.addInstruments) {
      if (typeof id !== 'string' || !Object.hasOwn(INSTRUMENTS, id)) throw Error('Out of range')
      if (!instruments.includes(id) && instruments.length < 8) instruments.push(id)
    }
    touchedInstruments = true
  }
  if (Object.hasOwn(raw, 'removeInstruments')) {
    if (!Array.isArray(raw.removeInstruments)) throw Error('Out of range')
    for (const id of raw.removeInstruments) {
      if (typeof id !== 'string' || !Object.hasOwn(INSTRUMENTS, id)) throw Error('Out of range')
    }
    const drop = new Set(raw.removeInstruments)
    instruments = instruments.filter((id) => !drop.has(id))
    touchedInstruments = true
  }
  if (touchedInstruments) out.instruments = instruments

  let ambience = Array.isArray(out.ambience) ? [...out.ambience] : [...(state.ambience || [])]
  let touchedAmbience = Object.hasOwn(out, 'ambience')
  if (Object.hasOwn(raw, 'addAmbience')) {
    if (!Array.isArray(raw.addAmbience)) throw Error('Out of range')
    for (const id of raw.addAmbience) {
      if (typeof id !== 'string' || !Object.hasOwn(AMBIENCES, id)) throw Error('Out of range')
      if (!ambience.includes(id) && ambience.length < 5) ambience.push(id)
    }
    touchedAmbience = true
  }
  if (Object.hasOwn(raw, 'removeAmbience')) {
    if (!Array.isArray(raw.removeAmbience)) throw Error('Out of range')
    for (const id of raw.removeAmbience) {
      if (typeof id !== 'string' || !Object.hasOwn(AMBIENCES, id)) throw Error('Out of range')
    }
    const drop = new Set(raw.removeAmbience)
    ambience = ambience.filter((id) => !drop.has(id))
    touchedAmbience = true
  }
  if (touchedAmbience) out.ambience = ambience

  let prompts = Array.isArray(out.prompts)
    ? out.prompts.map((p) => ({ ...p }))
    : (state.prompts || []).map((p) => ({ ...p }))
  let touchedPrompts = Object.hasOwn(out, 'prompts')
  if (raw.clearPrompts === true) {
    prompts = []
    touchedPrompts = true
  } else if (Object.hasOwn(raw, 'clearPrompts') && raw.clearPrompts !== false) {
    throw Error('Out of range')
  }
  if (Object.hasOwn(raw, 'removePrompt')) {
    if (typeof raw.removePrompt !== 'string') throw Error('Out of range')
    const needle = raw.removePrompt.trim().toLowerCase()
    prompts = prompts.filter((p) => p.text.toLowerCase() !== needle)
    touchedPrompts = true
  }
  if (Object.hasOwn(raw, 'addPrompt')) {
    const items = Array.isArray(raw.addPrompt) ? raw.addPrompt : [raw.addPrompt]
    for (const item of items) {
      if (!item || typeof item !== 'object' || typeof item.text !== 'string') throw Error('Out of range')
      const text = item.text.trim().slice(0, 120)
      if (!text) throw Error('Out of range')
      const weight = Math.max(10, Math.min(100, Math.round(item.weight ?? 80)))
      const idx = prompts.findIndex((p) => p.text.toLowerCase() === text.toLowerCase())
      if (idx >= 0) prompts[idx] = { text, weight }
      else if (prompts.length < 4) prompts.push({ text, weight })
      else prompts[prompts.length - 1] = { text, weight }
    }
    touchedPrompts = true
  }
  if (touchedPrompts) out.prompts = prompts

  return validate(out)
}

export function weights({ x, y }) {
  x /= 100
  y /= 100
  return [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y]
}

export const genres = ['氛围', '电子', '爵士', '律动']

export function supported(engine, k) {
  if (engine === 'file') return ['bass', 'mid', 'treble', 'space', 'volume', 'ambience', 'ambienceLevel'].includes(k)
  if (engine === 'mrt') return k !== 'bpm'
  if (engine === 'synth') return k !== 'guidance'
  return true
}

export function buildMrtPrompts(state) {
  const mood = state.mood || 'dreamy'
  const instruments = state.instruments || DEFAULT_INSTRUMENTS
  const ambience = state.ambience || []
  const prompts = state.prompts || []
  const customMode = mood !== 'dreamy' || prompts.length > 0
  const scale = customMode ? 0.4 : 1
  const out = weights(state).map((weight, i) => ({
    text: CORNER_PROMPTS[i],
    weight: +(weight * scale).toFixed(4),
  }))

  if (mood !== 'dreamy' && MOODS[mood]?.prompt) {
    out.push({ text: MOODS[mood].prompt, weight: 1.4 })
  }

  const isDefaultInstruments = equalValue(instruments, DEFAULT_INSTRUMENTS)
  if (!isDefaultInstruments || customMode) {
    const parts = instruments.map((id) => INSTRUMENTS[id]?.prompt).filter(Boolean)
    if (!instruments.includes('drums')) parts.push('no drums, beatless')
    if (parts.length) out.push({ text: parts.join(', '), weight: 1.25 })
  }

  if (ambience.length && (state.ambienceLevel ?? 35) > 0) {
    const ambWeight = +(0.45 + 0.9 * (state.ambienceLevel / 100)).toFixed(3)
    for (const id of ambience) {
      if (AMBIENCES[id]?.prompt) out.push({ text: AMBIENCES[id].prompt, weight: ambWeight })
    }
  }

  for (const item of prompts) {
    if (item?.text && item.weight > 0) {
      out.push({ text: item.text, weight: +((item.weight / 100) * 1.8).toFixed(3) })
    }
  }

  return out.filter((p) => p.weight > 0.001).slice(0, 12)
}

export function interpret(message, state) {
  const s = structuredClone(state)
  const add = (k, n) => (s[k] = clamp(k, s[k] + n))
  const addInst = (id) => {
    if (!s.instruments.includes(id) && s.instruments.length < 8) s.instruments.push(id)
  }
  const removeInst = (id) => {
    s.instruments = s.instruments.filter((x) => x !== id)
  }
  const addAmb = (id) => {
    if (!s.ambience.includes(id) && s.ambience.length < 5) s.ambience.push(id)
    if (s.ambienceLevel < 30) s.ambienceLevel = 45
  }
  const removeAmb = (id) => {
    s.ambience = s.ambience.filter((x) => x !== id)
  }

  const instPatterns = [
    ['cello', /大提琴|cello/],
    ['strings', /弦乐|小提琴|string/],
    ['eguitar', /电吉他|electric guitar/],
    ['guitar', /(?<!电)吉他|guitar/],
    ['epiano', /电钢琴|电钢|rhodes|epiano/],
    ['piano', /(?<!电)钢琴|piano/],
    ['flute', /笛子|长笛|竹笛|flute/],
    ['pad', /合成垫音|垫音|pad/],
    ['drums', /鼓组|架子鼓|鼓点|drums?/],
  ]
  const ambPatterns = [
    ['rain', /雨声|下雨|rain/],
    ['vinyl', /黑胶|底噪|vinyl/],
    ['wind', /风声|晚风|wind/],
    ['night', /深夜|夜景|虫鸣|night/],
    ['warm_pad', /暖垫|长垫/],
  ]
  const moodRules = [
    ['cinematic', /电影|史诗|配乐|cinematic/, ['strings', 'cello']],
    ['lofi', /lo-?fi|咖啡馆/, ['epiano', 'drums']],
    ['cyber', /赛博|合成波|synthwave|霓虹/, ['pad', 'bass', 'drums']],
    ['guofeng', /古风|中国风|国风|五声|古筝/, ['flute', 'guitar']],
    ['healing', /日系|治愈/, ['piano', 'flute']],
    ['house', /house|舞曲/, ['epiano', 'bass', 'drums']],
    ['dark', /暗黑|悬疑|惊悚/, ['cello', 'strings', 'pad']],
  ]

  for (const phrase of message
    .toLowerCase()
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '$1')
    .split(/[,，。;；、！!]|然后|同时|再把|并且/)) {
    const minus =
      /轻|少|小|弱|减|低一|降低|降到|下调|收|压|淡|去掉|关闭|慢|暗|柔|薄|干一点|关掉|降至|削|调低|不要|移除|删除|less|down|softer|lower|quieter|slower|remove/.test(
        phrase,
      )
    const addVerb = /加|加入|补充|开启|打开|保留|换上|叠|添|多一点|add/.test(phrase)
    const removeVerb = /去掉|移除|删除|不要|关掉|关闭|取消|拿掉|remove|drop/.test(phrase)
    const sign = minus ? -1 : 1
    const m = /很多|大幅|明显|狠狠/.test(phrase) ? 2 : 1

    // Explicit instrument / ambience toggle phrases
    let arranged = false
    if (/(加|加入|补充|开启|打开|保留|去掉|移除|删除|不要|关掉|关闭).*?(贝斯|bass)/.test(phrase)) {
      if (removeVerb) removeInst('bass')
      else addInst('bass')
      arranged = true
    }
    if (/氛围感/.test(phrase)) {
      if (removeVerb) removeAmb('warm_pad')
      else {
        addAmb('warm_pad')
        add('space', 12)
        if (s.ambienceLevel < 50) s.ambienceLevel = 50
      }
      arranged = true
    }
    for (const [id, re] of ambPatterns) {
      if (!re.test(phrase)) continue
      if (removeVerb) removeAmb(id)
      else addAmb(id)
      arranged = true
    }
    for (const [id, re] of instPatterns) {
      if (!re.test(phrase)) continue
      if (id === 'piano' && /爵士/.test(phrase) && !addVerb && !removeVerb) continue
      if (id === 'drums' && !addVerb && !removeVerb && /有力|动感|律动|跳舞/.test(phrase)) continue
      if (removeVerb) removeInst(id)
      else if (addVerb || !/钢琴|吉他/.test(phrase) || /加|来点|用|配|换/.test(phrase)) addInst(id)
      else continue
      arranged = true
    }
    for (const [id, re, extraInst] of moodRules) {
      if (!re.test(phrase)) continue
      s.mood = id
      for (const inst of extraInst) addInst(inst)
      if (id === 'lofi') addAmb('vinyl')
      if (id === 'dark') addAmb('night')
      arranged = true
    }
    if (/变化多|有创意|自由一点|随机一点|丰富一点/.test(phrase)) {
      add('temperature', 3)
      arranged = true
    }
    if (/稳定一点|规律一点|保守一点/.test(phrase)) {
      add('temperature', -2)
      arranged = true
    }
    if (/贴合提示词|更贴合|紧跟提示/.test(phrase)) {
      add('guidance', 1)
      arranged = true
    }
    if (arranged) continue

    const number = phrase.match(/([+-]?\d+)(?:\s*(%|db|bpm))?/)
    const fields = [
      ['bass', /低频|低音|贝斯|低端|bass/, 2],
      ['mid', /中频|中音|mid/, 2],
      ['treble', /高频|高音|treble/, 2],
      ['volume', /音量|响度|大声|小声|声音.*[大小轻响]|volume|quieter|louder/, 10],
      ['space', /空间|混响|回响|回声|reverb|干一点/, 12],
      ['bpm', /速度|节拍|快一点|慢一点|bpm|faster|slower/, 8],
    ]
    let explicit = false
    for (const [k, regex, step] of fields) {
      if (!regex.test(phrase)) continue
      explicit = true
      if (/归零|去掉|关闭|关掉/.test(phrase)) s[k] = clamp(k, 0)
      else if (number) {
        const n = Number(number[1])
        const relative =
          !/到|为|至|设成/.test(phrase) && /增加|减少|加|减|降低|提高|上调|下调|提升|削|慢|快/.test(phrase)
        s[k] = clamp(k, relative ? s[k] + Math.abs(n) * sign : n)
      } else add(k, step * sign * m)
    }
    if (explicit) continue
    if (/静音|mute/.test(phrase)) s.volume = /取消|解除/.test(phrase) ? initial.volume : 0
    if (/空灵|飘渺|缥缈|梦幻|通透|漂浮|宇宙|ethereal|dream/.test(phrase)) {
      add('space', 16 * m)
      add('treble', 1)
      add('y', -12 * m)
      add('x', -7)
    }
    if (/温暖|温柔|柔和|暖|复古|磁带|lo-?fi|warm/.test(phrase)) {
      add('treble', -3 * m)
      add('mid', 2)
      add('x', -14)
      add('bass', 1)
    }
    if (/明亮|亮一|清脆|bright/.test(phrase)) add('treble', 2 * m)
    if (/暗一|暗淡|昏暗/.test(phrase)) add('treble', -2 * m)
    if (/有力|动感|节奏|鼓|律动|跳舞|活力|groove|beat/.test(phrase)) {
      add('y', 23 * sign * m)
      add('x', 18 * sign * m)
      add('bass', 2 * sign)
    }
    if (/舒缓|平静|安静|放松|松弛|治愈|轻柔|冥想|chill/.test(phrase)) {
      add('x', -18)
      add('y', -12)
      add('bass', -2)
      add('space', 9)
    }
    if (/爵士|钢琴|jazz/.test(phrase)) {
      add('x', -24 * sign)
      add('y', 27 * sign)
    }
    if (/电子|合成器|electro/.test(phrase)) {
      add('x', 28 * sign)
      add('y', -25 * sign)
    }
    if (/氛围|ambient/.test(phrase)) {
      add('x', -23 * sign)
      add('y', -23 * sign)
    }
    if (/厚重|浑厚|厚一/.test(phrase)) add('bass', 3 * m)
  }

  return Object.fromEntries(Object.entries(s).filter(([k, v]) => !equalValue(v, state[k])))
}
