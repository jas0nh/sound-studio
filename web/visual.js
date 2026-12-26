const { sin, cos, PI, abs, exp } = Math
function size(el) {
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const w = el.clientWidth,
    h = el.clientHeight
  if (el.width !== Math.round(w * scale) || el.height !== Math.round(h * scale)) {
    el.width = Math.round(w * scale)
    el.height = Math.round(h * scale)
    el.getContext('2d').scale(scale, scale)
  }
  return [w, h]
}
function glow(ctx, x, y, w, h, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(w, h)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  ctx.fillStyle = g
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}
function palette(ctx, w) {
  const g = ctx.createLinearGradient(0, 0, w, 0)
  ;['#3370ee', '#54dbff', '#908aff', '#ab64ff', '#df74ff', '#fe9aa6', '#ac84ff'].forEach((c, i) =>
    g.addColorStop(i / 6, c),
  )
  return g
}
function orb(ctx, time, level) {
  ctx.clearRect(0, 0, 200, 200)
  ctx.save()
  ctx.translate(100, 100)
  ctx.scale(1.15, 1.15)
  ctx.rotate(time * 0.28)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 100, 100, '#5721bf66')
  glow(ctx, -27, 7, 61, 58, '#428eff88')
  glow(ctx, 27, -12, 60, 58, '#ff61cb66')
  const g = ctx.createLinearGradient(-60, 10, 60, -10)
  g.addColorStop(0, '#6ae7ff')
  g.addColorStop(0.45, '#aa6eff')
  g.addColorStop(1, '#ff9dd8')
  ctx.strokeStyle = g
  for (let k = 0; k < 62; k++) {
    ctx.beginPath()
    const t = k / 62
    for (let j = 0; j <= 128; j++) {
      const a = (j * PI) / 64
      const r = 53 + 9 * cos(3 * a + t * 4 + time) + 7 * sin(2 * a - time) + 4 * level
      const x = r * cos(a),
        y = r * sin(a) * (0.78 + 0.2 * cos(t * 4))
      ctx.lineTo(x + 7 * sin(a * 3 + t * 6), y + 14 * sin(a * 2 + t * 6 + time))
    }
    ctx.globalAlpha = 0.1 + 0.1 * sin(PI * t)
    ctx.stroke()
  }
  ctx.restore()
}

export function animate(studio, onTime) {
  const canvas = document.querySelector('#waves'),
    meter = document.querySelector('#meter')
  const ctx = canvas.getContext('2d'),
    bar = meter.getContext('2d'),
    ball = document.querySelector('#orb').getContext('2d')
  const spectrum = new Uint8Array(1024),
    signal = new Float32Array(2048)
  const stars = Array.from({ length: 1300 }, () => [
    Math.random(),
    Math.random(),
    Math.random(),
    Math.random(),
  ])
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let last = -100,
    t = 0.2,
    level = 0,
    low = 0,
    high = 0,
    mx = 0.5,
    my = 0.5,
    tx = 0.5,
    ty = 0.5
  canvas.onpointermove = (e) => {
    tx = e.offsetX / canvas.clientWidth
    ty = e.offsetY / canvas.clientHeight
  }
  canvas.onpointerleave = () => (tx = ty = 0.5)
  function draw(now) {
    requestAnimationFrame(draw)
    if (now - last < (reduced.matches ? 100 : studio.playing ? 30 : 49)) return
    const delta = Math.min(0.1, (now - last) * 0.001)
    last = now
    const [w, h] = size(canvas),
      [bw, bh] = size(meter)
    if (!w || !h) return
    const s = studio.state
    if (studio.playing) {
      studio.analyser.getByteFrequencyData(spectrum)
      studio.analyser.getFloatTimeDomainData(signal)
    } else {
      spectrum.fill(0)
      signal.fill(0)
    }
    const avg = (a, b) => spectrum.subarray(a, b).reduce((x, y) => x + y, 0) / ((b - a) * 255)
    const rms = Math.sqrt(signal.reduce((x, y) => x + y * y, 0) / signal.length)
    level += 0.28 * (Math.min(1, rms * 7) - level)
    low += 0.24 * (avg(1, 11) - low)
    high += 0.24 * (avg(60, 250) - high)
    mx += 0.06 * (tx - mx)
    my += 0.06 * (ty - my)
    if (!reduced.matches) t += delta * (studio.playing ? 0.54 + level * 0.48 : 0.115)
    ctx.clearRect(0, 0, w, h)
    const x = s.x / 100,
      y = s.y / 100,
      mid = h * 0.525,
      amp = Math.min(h * 0.245, w * 0.22) * (1 + 0.28 * low)
    const twist = t + 1.5 * (x - 0.37) + 0.42 * (mx - 0.5)
    const rib = (p, k) => {
      const a = p * PI * 2
      const phase = a + twist * 0.42
      const wave =
        0.76 * sin(a * 1.54 - 1.18 * k + 0.52 * sin(twist) - 0.43) +
        0.42 * sin(a * 2.04 + 2.8 * k - twist * 0.47 - 1.14)
      const fold = 0.34 * cos(phase * 3.1 - 2.9 * k + 2 * y) + 0.18 * sin(phase * 4.6 + 1.2 * k + twist)
      const edge = 0.22 + 0.78 * sin(p * PI) ** 0.63
      const ripple = studio.playing ? spectrum[Math.floor(2 + p * p * 120)] / 255 : 0
      return (
        mid +
        amp *
          (edge *
            ((wave + fold) * (0.75 - 0.3 * k) +
              k * (0.52 + 0.25 * y) -
              0.15 +
              0.08 * sin(a * 6 + twist + k * 5) * ripple) +
            (my - 0.5) * 0.38 * exp(-((p - mx) ** 2) * 25))
      )
    }
    ctx.fillStyle = '#101019'
    ctx.fillRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, w * 0.24, mid, w * 0.41, h * 0.57, '#16459549')
    glow(ctx, w * 0.54, mid, w * 0.5, h * 0.57, '#6423ac45')
    glow(ctx, w * 0.79, mid, w * 0.26, h * 0.4, '#bf427522')
    const gradient = palette(ctx, w)
    ctx.strokeStyle = gradient
    ctx.fillStyle = gradient
    for (let i = 0; i < (w < 500 ? 520 : stars.length); i++) {
      const [p, v, r, f] = stars[i]
      ctx.globalAlpha = (0.14 + 0.68 * r) * (0.68 + 0.32 * sin(t * 2 + f * 40))
      const py = mid + (v - 0.5) * h * 0.83 * (0.6 + 0.4 * sin(PI * p))
      const d = 0.35 + 1.22 * f ** 4
      ctx.fillRect(p * w + 5 * sin(t * 0.5 + f * 9), py + 9 * sin(p * 8 + t + v * 5), d, d)
    }
    // A stack of depth slices. The ridge lines and individual particles use the same surface.
    const steps = Math.ceil(w / 3)
    for (let j = 0; j < 105; j++) {
      const k = j / 104,
        edge = (0.5 + 0.5 * cos(PI * k * 5)) ** 4
      ctx.globalAlpha = 0.065 + 0.14 * edge + 0.04 * level
      ctx.lineWidth = 0.65 + edge * 0.42
      ctx.beginPath()
      for (let n = 0; n <= steps; n++) {
        const p = n / steps
        ctx.lineTo(p * w, rib(p, k))
      }
      ctx.stroke()
      if (j % 3 === 0) {
        ctx.globalAlpha = 0.27 + 0.14 * high
        for (let n = 0; n < steps; n += 2) {
          const p = (n + (j % 6) / 3) / steps
          ctx.fillRect(p * w, rib(p, k), 1.05, 1.05)
        }
      }
    }
    for (let j = 0; j < 10; j++) {
      ctx.globalAlpha = 0.13 - 0.009 * j
      ctx.lineWidth = 0.9
      ctx.beginPath()
      for (let n = 0; n <= steps; n++) {
        const p = n / steps
        ctx.lineTo(
          p * w,
          mid + amp * (0.36 + 0.02 * j) * sin(p * 10 + t + j * 0.16) + amp * 0.13 * cos(16 * p - t),
        )
      }
      ctx.stroke()
    }
    ctx.globalAlpha = 0.62
    const colors = ['#1974f987', '#6a39fa80', '#ba3cf872', '#ff6e9b71']
    for (let j = 0; j < 4; j++) {
      const p = 0.19 + 0.2 * j + 0.04 * sin(t * 1.1 + j)
      glow(ctx, w * p, rib(p, 0.32), w * 0.19, amp * 0.72, colors[j])
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    bar.clearRect(0, 0, bw, bh)
    const count = Math.floor(bw / 4)
    for (let i = 0; i < count; i++) {
      const f = i / count
      const a = avg(Math.floor(f * f * 270), Math.floor(f * f * 270) + 3)
      const height =
        3 +
        (studio.playing
          ? Math.min(1, a * 1.15) * (18 + abs(sin(i * 15)) * 12)
          : (0.4 + 0.6 * abs(sin(f * 11))) * (5 + 14 * abs(sin(i * 21) * cos(i * 0.24))))
      bar.fillStyle = studio.playing ? '#b7a3e3' : '#605e75'
      bar.fillRect(4 * i, bh / 2 - height / 2, 2, height)
    }
    if (ball.canvas.offsetWidth) orb(ball, t, level)
    onTime()
  }
  requestAnimationFrame(draw)
}
