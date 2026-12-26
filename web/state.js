export const ranges = {
  x: [0, 100],
  y: [0, 100],
  bass: [-12, 12],
  mid: [-12, 12],
  treble: [-12, 12],
  space: [0, 100],
  volume: [0, 100],
  bpm: [55, 160],
}
export const initial = { x: 37, y: 34, bass: 2, mid: 0, treble: 3, space: 42, volume: 68, bpm: 88 }
export const labels = {
  x: '风格横轴',
  y: '风格纵轴',
  bass: '低频',
  mid: '中频',
  treble: '高频',
  space: '空间',
  volume: '音量',
  bpm: '速度',
}
export const clamp = (key, n) => Math.max(ranges[key][0], Math.min(ranges[key][1], Math.round(n)))
export const value = (k, n) =>
  k === 'bpm' ? n + ' BPM' : ['bass', 'mid', 'treble'].includes(k) ? (n > 0 ? '+' : '') + n + ' dB' : n + '%'
export function validate(patch, full = false) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Invalid patch')
  for (const [k, v] of Object.entries(patch)) {
    if (!Object.hasOwn(ranges, k) || !Number.isInteger(v) || v !== clamp(k, v)) throw Error('Out of range')
  }
  if (full && Object.keys(patch).length !== Object.keys(ranges).length) throw Error('Missing fields')
  return patch
}
export function weights({ x, y }) {
  x /= 100
  y /= 100
  return [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y]
}
export const genres = ['氛围', '电子', '爵士', '律动']
export function supported(engine, k) {
  if (engine === 'file') return !['x', 'y', 'bpm'].includes(k)
  return k !== 'bpm' || engine === 'synth'
}

export function interpret(message, state) {
  const s = { ...state }
  const add = (k, n) => (s[k] = clamp(k, s[k] + n))
  for (const phrase of message
    .toLowerCase()
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, '$1')
    .split(/[,，。;；、！!]|然后|同时|再把|并且/)) {
    const minus =
      /轻|少|小|弱|减|低一|降低|降到|下调|收|压|淡|去掉|关闭|慢|暗|柔|薄|干一点|关掉|降至|削|调低|降低|less|down|softer|lower|quieter|slower/.test(
        phrase,
      )
    const sign = minus ? -1 : 1
    const m = /很多|大幅|明显|狠狠/.test(phrase) ? 2 : 1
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
  return Object.fromEntries(Object.entries(s).filter(([k, v]) => v !== state[k]))
}
