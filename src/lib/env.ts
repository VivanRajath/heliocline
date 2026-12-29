const mq = (q: string) => typeof matchMedia !== 'undefined' && matchMedia(q).matches

export const reducedMotion = mq('(prefers-reduced-motion: reduce)')
export const coarsePointer = mq('(pointer: coarse)')

export type Tier = 'low' | 'mid' | 'high'

/** What each rendering tier is allowed to spend. */
export const TIERS = {
  low: { dpr: [0.7, 1.25], shadow: 512, snow: 900, terrain: 90, fish: 60, smoke: 22, ao: false, dof: false, post: false, msaa: 0 },
  mid: { dpr: [0.65, 1.25], shadow: 1024, snow: 2200, terrain: 150, fish: 130, smoke: 34, ao: false, dof: false, post: true, msaa: 2 },
  high: { dpr: [0.9, 1.75], shadow: 2048, snow: 4200, terrain: 220, fish: 200, smoke: 46, ao: true, dof: true, post: true, msaa: 4 },
} as const satisfies Record<Tier, object>

/** First guess from the device. The loader benchmarks it and `AdaptiveDpr` keeps correcting. */
export function detectTier(): Tier | 'none' {
  const forced = new URLSearchParams(location.search).get('quality')
  if (forced === 'low' || forced === 'mid' || forced === 'high' || forced === 'none') return forced
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return 'none'
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  if (/swiftshader|llvmpipe|basic render/i.test(gpu)) return 'none'
  if (coarsePointer || innerWidth < 760) return 'low'
  if (/(RTX|GTX 1[06]|RX \d{4}|Arc\(TM\) [AB]\d|Apple M\d (Pro|Max|Ultra)|Apple M[3-9])/i.test(gpu)) return 'high'
  return 'mid'
}
