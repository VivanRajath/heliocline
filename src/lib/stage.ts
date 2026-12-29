/**
 * The dive, as data. GSAP writes `S` from scroll; the render loop reads it.
 * Nothing here goes through React, so scrolling never re-renders the page.
 */
export const SURFACE_Y = 13
export const BED_Y = -62

export const S = {
  /** sub height in world units, and the depth we tell the visitor */
  y: 0, metres: 6,
  /** orbit camera around the sub (degrees / metres) */
  az: 36, pol: 103, dist: 10.2, fov: 34,
  tx: 0, ty: 0, tz: 0,
  /** where the subject sits in frame, -0.5..0.5 */
  sx: 0.2, sy: 0.1,
  roll: 0,
  /** craft attitude and state */
  yaw: 0, pitch: 0, explode: 0, lamp: 0, thrust: 0.4,
  /** light */
  sun: 1, rim: 0.5, studio: 0,
  bubbles: 0.12,
  /** 0..1, how much the pointer owns the searchlight */
  aim: 0,
}
export type StageState = typeof S

export const io = {
  intro: 0,
  /** raw and damped pointer, -1..1 */
  px: 0, py: 0, dx: 0, dy: 0, pointerSeen: false,
  /** craft beat whose part the leader line points at */
  beat: -1,
  reserve: 0,
  /** how much further back the camera stands on narrow screens */
  fit: 1,
  compact: false,
}

/** Chapter lengths in viewport heights. CSS and the timeline both read these. */
export const CHAPTERS = [
  { id: 'surface', label: 'Surface', vh: 190 },
  { id: 'twilight', label: 'Twilight', vh: 300 },
  { id: 'craft', label: 'The craft', vh: 540 },
  { id: 'sites', label: 'Dive sites', vh: 420 },
  { id: 'floor', label: 'Sea floor', vh: 320 },
  { id: 'return', label: 'Return', vh: 240 },
] as const
export type ChapterId = (typeof CHAPTERS)[number]['id']

/** Scroll offset (in vh) at which a chapter begins. */
export const startOf = (id: ChapterId) => {
  let t = 0
  for (const c of CHAPTERS) { if (c.id === id) return t; t += c.vh }
  return t
}
export const TOTAL_VH = CHAPTERS.reduce((a, c) => a + c.vh, 0) - 100

type Key = [ChapterId, number, Partial<StageState>, string?]

/** [chapter, vh into chapter, pose, ease into this pose] */
export const KEYS: Key[] = [
  // hero drifts under the surface, then the camera slides beneath the hull
  ['surface', 100, { az: 62, pol: 108, dist: 9, y: -3, metres: 28, sun: 0.92, pitch: 5, sx: 0.08, sy: 0.04 }, 'sine.inOut'],
  ['twilight', 0, { az: 96, pol: 92, dist: 10.5, y: -14, metres: 120, sun: 0.52, pitch: 12, sx: 0.17, sy: 0, fov: 32, lamp: 0, thrust: 0.8 }, 'sine.inOut'],
  ['twilight', 80, { az: 112, pol: 84, dist: 11.5, y: -21, metres: 200, sun: 0.26, pitch: 9, lamp: 0.25, sx: 0.18 }, 'sine.inOut'],
  ['twilight', 180, { az: 52, pol: 82, dist: 11.5, y: -30, metres: 740, sun: 0.1, pitch: 3, lamp: 0.9, rim: 1, sx: -0.22, thrust: 0.5 }, 'sine.inOut'],
  // craft: one orbit, four parts
  ['craft', 0, { az: 24, pol: 82, dist: 7, y: -34, metres: 1000, sun: 0.07, studio: 1, lamp: 0.3, pitch: 0, sx: 0.2, sy: -0.035, ty: 0.15, tz: 0.35, fov: 30, thrust: 0.15 }, 'sine.inOut'],
  ['craft', 80, { az: 8, pol: 86, dist: 6.4, metres: 1000, sx: 0.21 }, 'none'],
  ['craft', 140, { az: -146, pol: 76, dist: 7.6, tz: -1.3, ty: -0.05, tx: 0, explode: 0.22, thrust: 1, lamp: 0.5 }, 'power2.inOut'],
  ['craft', 200, { az: -156, pol: 80, dist: 7.2, thrust: 1 }, 'none'],
  ['craft', 260, { az: -322, pol: 74, dist: 6.4, tz: 1, ty: 0.75, explode: 0.1, lamp: 0.85, thrust: 0.2 }, 'power2.inOut'],
  ['craft', 310, { az: -330, pol: 78, dist: 6.1 }, 'none'],
  ['craft', 375, { az: -308, pol: 70, dist: 14, tz: 0, ty: 0, explode: 1, lamp: 0.4, sx: 0.17, sy: 0, fov: 30 }, 'power2.inOut'],
  ['craft', 440, { az: -294, pol: 74, dist: 13.6, explode: 1 }, 'none'],
  // sites: the craft trucks past behind the frames
  ['sites', 0, { az: -262, pol: 84, dist: 13, explode: 0, sx: 0.3, sy: 0.04, studio: 0.3, y: -40, metres: 1400, lamp: 1, fov: 36, thrust: 1, sun: 0.05 }, 'power2.inOut'],
  ['sites', 320, { az: -258, pol: 86, dist: 14, sx: -0.42, y: -47, metres: 3200, sun: 0.02, studio: 0.1 }, 'none'],
  // floor: settle, then hand over the searchlight
  ['floor', 0, { az: -214, pol: 80, dist: 13, y: -55.5, metres: 3900, sx: 0.1, sy: 0.02, pitch: 6, rim: 0.7, studio: 0, sun: 0.015, thrust: 0.6 }, 'sine.inOut'],
  ['floor', 90, { az: -212, pol: 77, dist: 12, y: -58.6, metres: 4000, pitch: 0, ty: 0.9, tz: 3, sx: 0.13, sy: 0.02, fov: 42, thrust: 0.1, aim: 1 }, 'sine.out'],
  ['floor', 220, { az: -196, pol: 78, dist: 12.4, y: -58.6, metres: 4000 }, 'none'],
  // return: blow ballast, rise into the light
  ['return', 0, { az: -110, pol: 98, dist: 11, y: -44, metres: 2400, pitch: -16, ty: 0, tz: 0, sx: 0, sy: 0, fov: 38, bubbles: 1, sun: 0.12, lamp: 0.6, thrust: 1, aim: 0 }, 'power1.in'],
  ['return', 90, { az: -40, pol: 126, dist: 14, sx: 0.14, sy: 0.1, y: -6, metres: 60, pitch: -12, sun: 0.85, rim: 0.4, lamp: 0, bubbles: 0.9 }, 'sine.inOut'],
  ['return', 140, { az: -30, pol: 124, dist: 13, y: -1.5, metres: 9, sun: 1, pitch: -9, bubbles: 0.35, sx: 0.19, sy: 0.14 }, 'sine.out'],
]

/** The still frame each chapter holds when the visitor asks for reduced motion (vh into chapter). */
export const REST_POSE: Record<ChapterId, number> = { surface: 0, twilight: 180, craft: 60, sites: 40, floor: 100, return: 138 }

/** Craft beats, vh into the craft chapter. */
export const BEATS = [[10, 95], [125, 210], [245, 322], [352, 446]] as const
