import * as THREE from 'three'

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  return [c, c.getContext('2d')!] as const
}
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

function tex(c: HTMLCanvasElement, srgb = false, repeat = true) {
  const t = new THREE.CanvasTexture(c)
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Cloudy wear built by upscaling small noise tiles: cheap, tiles cleanly. */
function clouds(ctx: CanvasRenderingContext2D, size: number, r: () => number, base: number, amp: number) {
  ctx.fillStyle = `rgb(${base},${base},${base})`; ctx.fillRect(0, 0, size, size)
  for (const n of [4, 9, 22, 60]) {
    const [s, sc] = canvas(n + 1, n + 1); const d = sc.createImageData(n + 1, n + 1)
    const g = Array.from({ length: n * n }, () => r())
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) {
      const v = g[(y % n) * n + (x % n)] * 255, i = (y * (n + 1) + x) * 4
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255
    }
    sc.putImageData(d, 0, 0)
    ctx.globalAlpha = amp / 3; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(s, 0.5, 0.5, n, n, 0, 0, size, size)
  }
  ctx.globalAlpha = 1
}

/** Roughness: smudges, wipe marks and hairline scratches. */
export function wearMap(seed: number, scratches: number, brushed = false) {
  const [c, x] = canvas(512, 512); const r = rng(seed)
  clouds(x, 512, r, 150, 0.55)
  if (brushed) for (let i = 0; i < 1500; i++) {
    const v = r() > 0.5 ? 255 : 0; x.strokeStyle = `rgba(${v},${v},${v},.05)`
    const y = r() * 512; x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke()
  }
  for (let i = 0; i < scratches; i++) {
    x.strokeStyle = `rgba(255,255,255,${0.08 + r() * 0.3})`; x.lineWidth = 0.4 + r() * 0.7
    const px = r() * 512, py = r() * 512, a = r() * 6.3, l = 10 + r() * 90
    x.beginPath(); x.moveTo(px, py)
    x.quadraticCurveTo(px + Math.cos(a) * l * 0.5 + r() * 8, py + Math.sin(a) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke()
  }
  return tex(c)
}

/** Pontoon livery: panel lines, fasteners, name, load line, salt runs. Returns colour + bump. */
export function liveryMaps() {
  const W = 2048, H = 1024, r = rng(77)
  const [c, x] = canvas(W, H), [b, y] = canvas(W, H)
  x.fillStyle = '#dfe9f3'; x.fillRect(0, 0, W, H)
  y.fillStyle = '#808080'; y.fillRect(0, 0, W, H)

  const line = (x0: number, y0: number, x1: number, y1: number) => {
    x.strokeStyle = 'rgba(20,34,58,.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke()
    y.strokeStyle = '#181818'; y.lineWidth = 4; y.beginPath(); y.moveTo(x0, y0); y.lineTo(x1, y1); y.stroke()
  }
  const bolt = (px: number, py: number) => {
    x.fillStyle = 'rgba(50,66,92,.7)'; x.beginPath(); x.arc(px, py, 3.2, 0, 7); x.fill()
    y.fillStyle = '#303030'; y.beginPath(); y.arc(px, py, 4.5, 0, 7); y.fill()
    y.fillStyle = '#a0a0a0'; y.beginPath(); y.arc(px, py, 3, 0, 7); y.fill()
  }
  for (const px of [330, 720, 1240, 1690]) {
    line(px, 0, px, H)
    for (let j = 20; j < H; j += 44) { bolt(px - 12, j); bolt(px + 12, j) }
  }
  for (const py of [130, 382, 642, 894]) line(330, py, 1690, py)

  // two sides of the hull: u = .25 and .75. Each needs its own flip to read correctly.
  for (const side of [0, 1]) {
    for (const g of [x, y]) {
      g.save(); g.translate(W / 2, side ? H * 0.25 : H * 0.75); g.scale(side ? 1 : -1, side ? -1 : 1)
      const ink = g === x
      // the hull's girth packs fewer texels per metre than its length does
      g.scale(1, 0.56)
      g.fillStyle = ink ? '#0b3d91' : '#8c8c8c'
      g.fillRect(-760, 44, 1520, 13)
      g.font = '600 92px "Sora Variable", Sora, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left'
      g.fillStyle = ink ? '#0a1b3a' : '#8c8c8c'
      g.fillText('Halocline', -490, -14)
      g.font = '300 92px "Sora Variable", Sora, sans-serif'
      g.fillText('One', 330, -14)
      if (ink) {
        g.font = '500 17px "Manrope Variable", sans-serif'; g.fillStyle = 'rgba(10,27,58,.75)'
        g.fillText('Max 4000 m', 560, -26); g.fillText('Lift points fore and aft', 560, -3)
        g.lineWidth = 3; g.strokeStyle = 'rgba(10,27,58,.75)'
        g.beginPath(); g.arc(-590, -14, 24, 0, 7); g.moveTo(-624, -14); g.lineTo(-556, -14); g.stroke()
      }
      g.restore()
    }
  }
  // chips, salt and run-off
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(${r() > 0.6 ? '40,58,84' : '250,253,255'},${0.05 + r() * 0.22})`
    x.beginPath(); x.ellipse(r() * W, r() * H, 1 + r() * 5, 0.6 + r() * 2.4, r() * 3, 0, 7); x.fill()
  }
  for (let i = 0; i < 70; i++) {
    const px = r() * W, py = r() * H, l = 40 + r() * 150, g = x.createLinearGradient(0, py, 0, py + l)
    g.addColorStop(0, 'rgba(38,56,84,.13)'); g.addColorStop(1, 'rgba(38,56,84,0)')
    x.fillStyle = g; x.fillRect(px, py, 2 + r() * 7, l)
  }
  return { color: tex(c, true), bump: tex(b) }
}

/** Instrument displays inside the sphere. */
export function screenMap() {
  const [c, x] = canvas(512, 256)
  x.fillStyle = '#02101f'; x.fillRect(0, 0, 512, 256)
  x.strokeStyle = 'rgba(69,217,255,.28)'; x.lineWidth = 1.5
  for (const rad of [30, 60, 90]) { x.beginPath(); x.arc(128, 128, rad, 0, 7); x.stroke() }
  const g = x.createConicGradient(0.4, 128, 128); g.addColorStop(0, 'rgba(69,217,255,.7)'); g.addColorStop(0.18, 'rgba(69,217,255,0)'); g.addColorStop(1, 'rgba(69,217,255,0)')
  x.fillStyle = g; x.beginPath(); x.arc(128, 128, 92, 0, 7); x.fill()
  x.strokeStyle = '#b9e8ff'; x.lineWidth = 2.5; x.beginPath()
  for (let i = 0; i <= 200; i += 4) x.lineTo(280 + i, 90 + Math.sin(i * 0.09) * 18 + Math.sin(i * 0.31) * 7)
  x.stroke()
  x.fillStyle = 'rgba(22,119,255,.85)'
  for (let i = 0; i < 9; i++) { const h = 14 + ((i * 37) % 52); x.fillRect(282 + i * 22, 220 - h, 13, h) }
  return tex(c, true, false)
}

/** Soft round sprite for lamp flares. */
export function glowMap() {
  const [c, x] = canvas(128, 128)
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(220,242,255,.5)')
  g.addColorStop(0.4, 'rgba(130,205,255,.09)'); g.addColorStop(1, 'rgba(90,170,255,0)')
  x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  return tex(c, true, false)
}
