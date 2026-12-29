import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { liveryMaps, screenMap, wearMap } from './textures'
import { U, withCaustics } from './water'

/* Coordinates: metres, +Z is the bow, +X starboard-from-front, origin near the centre of mass. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const SPHERE_C = V(0, 0.18, 0.42)
export const SPHERE_R = 1.08

/** Every part that lifts away in the exploded view, and where it goes. */
const PARTS = {
  sphere: V(0, 0.35, 1.5),
  hatch: V(0, 1.35, 0.5),
  cabin: V(0, 0.05, 0.25),
  collar: V(0, 0, -0.35),
  body: V(0, 0.15, -1.25),
  port: V(-1.35, -0.25, 0),
  star: V(1.35, -0.25, 0),
  aft: V(0, 0.1, -2.35),
  lift: V(0, 1.15, -0.9),
  lamps: V(0, 0.95, 2.1),
  frame: V(0, -0.85, 0),
  arm: V(0, -0.75, 1.5),
}
export type PartName = keyof typeof PARTS
type MatName = 'paint' | 'white' | 'navy' | 'titanium' | 'dark' | 'rubber' | 'seat' | 'lens' | 'screen' | 'signal'

const spow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e)

/** Superelliptical hull lofted along Z. `prof(v)` gives half-width, half-height and centre height. */
function loft(len: number, n: number, prof: (v: number) => [number, number, number], su = 56, sv = 72) {
  const at = (u: number, v: number, out: THREE.Vector3) => {
    const a = -Math.PI / 2 + u * Math.PI * 2, [w, h, cy] = prof(v)
    return out.set(spow(Math.cos(a), 2 / n) * w, spow(Math.sin(a), 2 / n) * h + cy, (v - 0.5) * len)
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  const p = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), d = V(0, 0, 0), e = 1e-3
  for (let j = 0; j <= sv; j++) for (let i = 0; i <= su; i++) {
    // cosine spacing packs rings into the rounded ends
    const u = i / su, v = 0.5 - 0.5 * Math.cos((j / sv) * Math.PI), vc = Math.min(Math.max(v, 2 * e), 1 - 2 * e)
    at(u, v, p); at(u + e, vc, a); at(u - e, vc, b); at(u, vc + e, c); at(u, vc - e, d)
    a.sub(b).cross(c.sub(d)).normalize()
    if (j === 0) a.set(0, 0, -1); if (j === sv) a.set(0, 0, 1)
    pos.push(p.x, p.y, p.z); nor.push(a.x, a.y, a.z); uv.push(v, u)
    if (i < su && j < sv) { const k = j * (su + 1) + i; idx.push(k, k + 1, k + su + 1, k + 1, k + su + 2, k + su + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}
/** Rounded-end profile: 0 at both tips, 1 through the middle. */
const cap = (v: number, front: number, back: number) => {
  const f = Math.min(1, (1 - v) / front), b = Math.min(1, v / back)
  return Math.sqrt(1 - (1 - f) ** 2.4) * Math.sqrt(1 - (1 - b) ** 2.4)
}

const lathe = (pts: [number, number][], seg = 64) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)
const cyl = (r0: number, r1: number, h: number, seg = 32, open = false) => new THREE.CylinderGeometry(r0, r1, h, seg, 1, open)
const box = (x: number, y: number, z: number, r = 0.02) => new RoundedBoxGeometry(x, y, z, 3, r)
const tube = (pts: THREE.Vector3[], r: number, seg = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15), seg, r, 12)

type Xf = { p?: THREE.Vector3; r?: [number, number, number]; s?: [number, number, number] }

export interface Sub {
  root: THREE.Group
  parts: Record<PartName, THREE.Group>
  props: { node: THREE.Group; dir: number }[]
  lensMat: THREE.MeshBasicMaterial
  screenMat: THREE.MeshBasicMaterial
  signalMat: THREE.MeshBasicMaterial
  glass: THREE.ShaderMaterial
  lampPoints: THREE.Vector3[]
  explode: (t: number) => void
  dispose: () => void
}

export function buildSub(env: THREE.Texture | null): Sub {
  const wearA = wearMap(11, 60), wearB = wearMap(29, 220, true)
  wearA.repeat.set(1.5, 1.5); wearB.repeat.set(2, 2)
  const livery = liveryMaps(), scr = screenMap()

  const mats: Record<MatName, THREE.Material> = {
    paint: withCaustics(new THREE.MeshPhysicalMaterial({ map: livery.color, bumpMap: livery.bump, bumpScale: 1.6, roughness: 0.62, roughnessMap: wearA, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 1 })),
    white: withCaustics(new THREE.MeshPhysicalMaterial({ color: '#cfdbe8', roughness: 0.62, roughnessMap: wearA, clearcoat: 0.55, clearcoatRoughness: 0.22, bumpMap: wearA, bumpScale: 0.2 })),
    navy: withCaustics(new THREE.MeshPhysicalMaterial({ color: '#0c2a5e', roughness: 0.6, roughnessMap: wearA, metalness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.18, bumpMap: wearA, bumpScale: 0.25 })),
    titanium: withCaustics(new THREE.MeshStandardMaterial({ color: '#b4c0cd', roughness: 0.48, roughnessMap: wearB, metalness: 1, bumpMap: wearB, bumpScale: 0.35, envMapIntensity: 1.35 })),
    dark: withCaustics(new THREE.MeshStandardMaterial({ color: '#273242', roughness: 0.68, roughnessMap: wearB, metalness: 0.85, bumpMap: wearB, bumpScale: 0.3 })),
    rubber: withCaustics(new THREE.MeshStandardMaterial({ color: '#0b0f16', roughness: 0.85, metalness: 0 })),
    seat: new THREE.MeshStandardMaterial({ color: '#2a4166', roughness: 0.75, bumpMap: wearA, bumpScale: 0.6 }),
    lens: new THREE.MeshBasicMaterial({ color: '#eaf6ff' }),
    screen: new THREE.MeshBasicMaterial({ map: scr }),
    signal: new THREE.MeshBasicMaterial({ color: '#45d9ff' }),
  }

  const root = new THREE.Group()
  const parts = {} as Record<PartName, THREE.Group>
  const bins = new Map<string, THREE.BufferGeometry[]>()
  const owned: { dispose(): void }[] = [wearA, wearB, livery.color, livery.bump, scr, ...Object.values(mats)]
  for (const n of Object.keys(PARTS) as PartName[]) { parts[n] = new THREE.Group(); root.add(parts[n]) }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler()
  /** Queue a piece; everything sharing a part and a material becomes one draw call. */
  const put = (part: string, mat: MatName, g: THREE.BufferGeometry, x: Xf = {}) => {
    eu.set(...(x.r ?? [0, 0, 0])); q.setFromEuler(eu)
    m4.compose(x.p ?? V(0, 0, 0), q, V(...(x.s ?? [1, 1, 1])))
    const flat = g.index ? g.toNonIndexed() : g.clone(); g.dispose()
    flat.applyMatrix4(m4); flat.morphAttributes = {}
    for (const k of Object.keys(flat.attributes)) if (!['position', 'normal', 'uv'].includes(k)) flat.deleteAttribute(k)
    const key = part + '|' + mat
    bins.set(key, [...(bins.get(key) ?? []), flat])
  }
  const flush = (node: THREE.Object3D, part: string) => {
    for (const [key, list] of bins) {
      const [p, mat] = key.split('|'); if (p !== part) continue
      const g = mergeGeometries(list); list.forEach((l) => l.dispose()); owned.push(g)
      const mesh = new THREE.Mesh(g, mats[mat as MatName])
      mesh.castShadow = !['lens', 'screen', 'signal'].includes(mat); mesh.receiveShadow = true
      node.add(mesh); bins.delete(key)
    }
  }
  const strut = (part: PartName, mat: MatName, a: THREE.Vector3, b: THREE.Vector3, r: number) => put(part, mat, tube([a, a.clone().lerp(b, 0.5), b], r, 4))

  /* ---- pressure sphere seats: hatch above, collar behind ---- */
  const top = SPHERE_C.y + SPHERE_R
  put('hatch', 'titanium', lathe([[0.3, -0.06], [0.4, -0.085], [0.45, -0.05], [0.45, 0.02], [0.42, 0.05], [0.33, 0.055], [0.3, 0.03]]), { p: V(0, top - 0.03, SPHERE_C.z) })
  put('hatch', 'rubber', new THREE.TorusGeometry(0.312, 0.018, 10, 64), { p: V(0, top + 0.03, SPHERE_C.z), r: [Math.PI / 2, 0, 0] })
  put('hatch', 'white', lathe([[0, 0.15], [0.1, 0.147], [0.2, 0.125], [0.27, 0.085], [0.3, 0.03], [0.3, 0]].reverse() as [number, number][]), { p: V(0, top + 0.02, SPHERE_C.z) })
  put('hatch', 'titanium', new THREE.TorusGeometry(0.13, 0.013, 10, 40), { p: V(0, top + 0.235, SPHERE_C.z), r: [Math.PI / 2, 0, 0] })
  put('hatch', 'titanium', cyl(0.022, 0.03, 0.1, 16), { p: V(0, top + 0.19, SPHERE_C.z) })
  for (let i = 0; i < 3; i++) put('hatch', 'titanium', cyl(0.009, 0.009, 0.26, 8), { p: V(0, top + 0.235, SPHERE_C.z), r: [Math.PI / 2, 0, (i * Math.PI) / 3] })
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; put('hatch', 'titanium', cyl(0.016, 0.016, 0.022, 6), { p: V(Math.cos(a) * 0.385, top + 0.03, SPHERE_C.z + Math.sin(a) * 0.385) }) }

  // The collar sits on the sphere where its radius has shrunk to r = 0.93.
  const cz = SPHERE_C.z - Math.sqrt(SPHERE_R ** 2 - 0.93 ** 2)
  put('collar', 'titanium', lathe([[0.9, -0.09], [1.0, -0.1], [1.06, -0.06], [1.07, 0.03], [1.03, 0.08], [0.965, 0.1], [0.94, 0.05], [0.9, -0.09]], 96), { p: V(0, SPHERE_C.y, cz), r: [Math.PI / 2, 0, 0] })
  put('collar', 'rubber', new THREE.TorusGeometry(0.955, 0.022, 10, 96), { p: V(0, SPHERE_C.y, cz + 0.085) })
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    put('collar', 'titanium', cyl(0.02, 0.02, 0.05, 6), { p: V(Math.cos(a) * 1.02, SPHERE_C.y + Math.sin(a) * 1.02, cz + 0.085), r: [Math.PI / 2, 0, 0] })
  }
  // four forged clamps reaching forward over the glass
  for (const a of [0.42, 2.72, -0.42, -2.72]) {
    const dir = V(Math.cos(a), Math.sin(a), 0), pts = [-0.3, 0, 0.28, 0.5].map((t) => dir.clone().multiplyScalar(Math.cos(t) * (SPHERE_R + 0.045)).add(V(0, SPHERE_C.y, SPHERE_C.z + Math.sin(t) * (SPHERE_R + 0.045))))
    put('collar', 'titanium', tube(pts, 0.032, 20)); put('collar', 'rubber', new THREE.SphereGeometry(0.052, 16, 12), { p: pts[3] })
  }

  /* ---- cabin ---- */
  const c = SPHERE_C
  put('cabin', 'dark', cyl(0.8, 0.68, 0.1, 56), { p: V(0, c.y - 0.68, c.z) })
  put('cabin', 'titanium', new THREE.TorusGeometry(0.8, 0.018, 8, 72), { p: V(0, c.y - 0.62, c.z), r: [Math.PI / 2, 0, 0] })
  put('cabin', 'seat', cyl(0.86, 0.86, 0.05, 48), { p: V(0, c.y, cz + 0.02), r: [Math.PI / 2, 0, 0] })
  put('cabin', 'dark', box(1.15, 0.7, 0.1, 0.04), { p: V(0, c.y - 0.05, cz + 0.08) })
  const seat = (x: number, y: number, z: number, s = 1) => {
    put('cabin', 'seat', box(0.38, 0.12, 0.4, 0.05), { p: V(x, y, z), s: [s, s, s] })
    put('cabin', 'seat', box(0.38, 0.52, 0.11, 0.05), { p: V(x, y + 0.27, z - 0.21), r: [-0.2, 0, 0], s: [s, s, s] })
    put('cabin', 'seat', box(0.21, 0.14, 0.09, 0.04), { p: V(x, y + 0.6, z - 0.27), r: [-0.2, 0, 0], s: [s, s, s] })
    for (const k of [-1, 1]) {
      put('cabin', 'dark', box(0.05, 0.04, 0.32, 0.018), { p: V(x + k * 0.22, y + 0.17, z - 0.02) })
      put('cabin', 'titanium', cyl(0.012, 0.012, 0.18, 8), { p: V(x + k * 0.22, y + 0.08, z + 0.06) })
    }
    put('cabin', 'titanium', cyl(0.05, 0.08, 0.18, 20), { p: V(x, y - 0.13, z) })
  }
  seat(0, c.y - 0.28, c.z - 0.3); seat(-0.4, c.y - 0.42, c.z + 0.16, 0.92); seat(0.4, c.y - 0.42, c.z + 0.16, 0.92)
  put('cabin', 'dark', box(0.16, 0.36, 0.14, 0.04), { p: V(0, c.y - 0.46, c.z + 0.3) })
  put('cabin', 'dark', box(0.36, 0.22, 0.035, 0.015), { p: V(0, c.y - 0.2, c.z + 0.32), r: [0.42, 0, 0] })
  put('cabin', 'screen', new THREE.PlaneGeometry(0.33, 0.19), { p: V(0, c.y - 0.196, c.z + 0.299), r: [0.42, Math.PI, 0] })
  for (const k of [-1, 1]) {
    put('cabin', 'dark', box(0.26, 0.17, 0.03, 0.012), { p: V(k * 0.6, c.y + 0.16, c.z - 0.34), r: [0, -k * 0.55, 0] })
    put('cabin', 'screen', new THREE.PlaneGeometry(0.23, 0.14), { p: V(k * 0.592, c.y + 0.16, c.z - 0.323), r: [0, -k * 0.55, 0] })
    put('cabin', 'titanium', cyl(0.01, 0.014, 0.11, 10), { p: V(k * 0.2, c.y - 0.05, c.z - 0.14) })
    put('cabin', 'rubber', new THREE.SphereGeometry(0.024, 14, 10), { p: V(k * 0.2, c.y + 0.01, c.z - 0.14) })
    put('cabin', 'titanium', cyl(0.055, 0.055, 0.42, 20), { p: V(k * 0.5, c.y - 0.42, cz + 0.2) })
  }
  put('cabin', 'signal', box(0.7, 0.016, 0.016, 0.006), { p: V(0, c.y + 0.34, cz + 0.13) })

  /* ---- aft body ---- */
  put('body', 'navy', loft(2.25, 2.7, (v) => { const k = Math.sqrt(1 - (1 - Math.min(1, v / 0.75)) ** 2.2); return [0.2 + 0.7 * k, 0.14 + 0.72 * k, 0.05 * (1 - k)] }), { p: V(0, 0.16, cz - 1.2) })
  put('body', 'titanium', lathe([[0.86, 0], [0.93, 0.0], [0.93, 0.05], [0.86, 0.05]], 80), { p: V(0, 0.16, cz - 0.13), r: [Math.PI / 2, 0, 0] })
  // dorsal fairing, grilles and lift eye
  put('body', 'white', loft(1.5, 3.2, (v) => [0.27 * cap(v, 0.4, 0.7) + 0.001, 0.17 * cap(v, 0.4, 0.7) + 0.001, 0]), { p: V(0, 0.98, cz - 0.95), r: [-0.1, 0, 0] })
  put('body', 'titanium', new THREE.TorusGeometry(0.075, 0.02, 12, 32), { p: V(0, 1.22, cz - 0.7), r: [0, Math.PI / 2, 0] })
  for (const k of [-1, 1]) for (let i = 0; i < 7; i++) put('body', 'dark', box(0.03, 0.02, 0.4, 0.008), { p: V(k * (0.87 - i * 0.004), 0.32 - i * 0.055, cz - 0.72), r: [0, k * 0.04, 0] })
  for (const k of [-1, 1]) {
    put('body', 'titanium', cyl(0.115, 0.115, 1.15, 32), { p: V(k * 0.67, 0.72, cz - 0.86), r: [Math.PI / 2, 0, 0] })
    for (const e of [-1, 1]) put('body', 'titanium', new THREE.SphereGeometry(0.115, 24, 16), { p: V(k * 0.67, 0.72, cz - 0.86 + e * 0.575) })
    for (const e of [-0.36, 0.36]) put('body', 'dark', new THREE.TorusGeometry(0.121, 0.013, 8, 32), { p: V(k * 0.67, 0.72, cz - 0.86 + e) })
  }
  // sonar mast
  put('body', 'titanium', cyl(0.018, 0.022, 0.4, 12), { p: V(0.16, 1.25, cz - 1.25) })
  put('body', 'rubber', cyl(0.05, 0.05, 0.1, 24), { p: V(0.16, 1.48, cz - 1.25) })
  put('body', 'signal', new THREE.SphereGeometry(0.018, 12, 10), { p: V(0.16, 1.56, cz - 1.25) })

  /* ---- pontoons ---- */
  for (const k of [-1, 1]) {
    const part: PartName = k < 0 ? 'port' : 'star'
    put(part, 'paint', loft(4.1, 3.6, (v) => { const e = cap(v, 0.2, 0.3); return [0.33 * e + 0.001, 0.36 * e + 0.001, 0.07 * (1 - e)] }, 64, 90), { p: V(k * 1.36, -0.72, -0.35) })
    put(part, 'rubber', loft(3.3, 4, (v) => { const e = cap(v, 0.1, 0.1); return [0.035 * e + 0.001, 0.055 * e + 0.001, 0] }, 24, 40), { p: V(k * 1.7, -0.86, -0.35) })
    put(part, 'dark', cyl(0.1, 0.12, 0.07, 28), { p: V(k * 1.36, -0.33, 0.95) })
    put(part, 'titanium', cyl(0.07, 0.07, 0.06, 6), { p: V(k * 1.36, -0.29, 0.95) })
    put(part, 'dark', cyl(0.1, 0.12, 0.07, 28), { p: V(k * 1.36, -0.33, -1.55) })
    // bow lamp set into the pontoon
    put(part, 'titanium', lathe([[0.075, -0.1], [0.1, -0.08], [0.105, 0.05], [0.09, 0.07], [0.078, 0.05]], 32), { p: V(k * 1.36, -0.5, 1.6), r: [Math.PI / 2 - 0.05, 0, 0] })
    put(part, 'lens', new THREE.CircleGeometry(0.078, 28), { p: V(k * 1.36, -0.502, 1.652), r: [0.05, 0, 0] })
    for (const z of [0.55, -0.55, -1.5]) strut('frame', 'titanium', V(k * 0.55, -0.4, z), V(k * 1.12, -0.66, z), 0.042)
  }

  /* ---- frame, skids, ballast ---- */
  for (const k of [-1, 1]) {
    put('frame', 'titanium', tube([V(k * 0.98, -1.13, 1.55), V(k * 0.98, -1.33, 1.3), V(k * 0.98, -1.36, 0.6), V(k * 0.98, -1.36, -1.6), V(k * 0.98, -1.3, -1.95)], 0.038, 48))
    for (const z of [0.9, -0.3, -1.5]) strut('frame', 'titanium', V(k * 0.98, -1.35, z), V(k * 1.22, -1.0, z), 0.028)
    strut('frame', 'dark', V(k * 0.55, -0.4, 0.85), V(k * 0.55, -0.4, -1.7), 0.05)
  }
  for (const z of [-0.55, -1.7]) strut('frame', 'dark', V(-0.55, -0.4, z), V(0.55, -0.4, z), 0.045)
  put('frame', 'navy', loft(1.9, 4, (v) => { const e = cap(v, 0.15, 0.15); return [0.42 * e + 0.001, 0.17 * e + 0.001, 0] }, 40, 48), { p: V(0, -0.86, -0.75) })
  for (let i = 0; i < 5; i++) put('frame', 'titanium', new THREE.TorusGeometry(0.1, 0.012, 8, 28), { p: V(-0.3 + i * 0.15, -0.68, -0.05) , s: [0.7, 0.7, 1] })
  for (const x of [-0.3, -0.1, 0.1, 0.3]) put('frame', 'rubber', tube([V(x, -0.66, 0.05), V(x * 1.3, -0.5, -0.1), V(x * 1.5, -0.42, -0.5), V(x * 1.2, -0.46, -1.3)], 0.016, 24))

  /* ---- lamp bar ---- */
  const lampPoints: THREE.Vector3[] = []
  const bar = (a: number) => V(Math.sin(a) * 0.98, 1.06 + Math.cos(a) * 0.3, 0.98)
  put('lamps', 'titanium', tube([-1.05, -0.7, -0.35, 0, 0.35, 0.7, 1.05].map(bar), 0.027, 48))
  for (const k of [-1, 1]) put('lamps', 'titanium', tube([bar(k * 1.05), V(k * 0.95, 1.1, 0.5), V(k * 0.86, 0.78, cz)], 0.027, 24))
  for (const a of [-0.85, -0.51, -0.17, 0.17, 0.51, 0.85]) {
    const p = bar(a).add(V(0, 0.115, 0.06)), r: [number, number, number] = [Math.PI / 2 + 0.16, 0, 0]
    put('lamps', 'dark', lathe([[0, -0.12], [0.06, -0.12], [0.078, -0.1], [0.078, 0.05], [0.09, 0.06], [0.09, 0.1], [0.074, 0.1], [0.07, 0.07]], 32), { p, r })
    for (let f = 0; f < 5; f++) put('lamps', 'dark', cyl(0.092, 0.092, 0.007, 28), { p: p.clone().add(V(0, 0.013 - f * -0.0035, -0.01 - f * 0.021)), r })
    const lp = p.clone().add(V(0, -0.014, 0.085)); lampPoints.push(lp)
    put('lamps', 'lens', new THREE.CircleGeometry(0.071, 28), { p: lp, r: [0.16, 0, 0] })
    put('lamps', 'titanium', box(0.035, 0.07, 0.035, 0.008), { p: bar(a).add(V(0, 0.04, 0.02)) })
  }

  /* ---- manipulator ---- */
  const j = [V(0.62, -0.78, 0.95), V(0.74, -0.62, 1.42), V(0.42, -0.92, 1.72), V(0.2, -0.86, 1.86)]
  put('arm', 'dark', cyl(0.085, 0.1, 0.16, 24), { p: j[0], r: [Math.PI / 2.4, 0, 0] })
  strut('arm', 'titanium', j[0], j[1], 0.042); strut('arm', 'titanium', j[1], j[2], 0.034); strut('arm', 'dark', j[2], j[3], 0.026)
  for (const p of [j[1], j[2]]) { put('arm', 'dark', cyl(0.062, 0.062, 0.12, 24), { p, r: [0, 0, Math.PI / 2] }); put('arm', 'titanium', cyl(0.03, 0.03, 0.14, 6), { p, r: [0, 0, Math.PI / 2] }) }
  put('arm', 'rubber', tube([j[0].clone().add(V(0.05, 0.08, 0)), j[1].clone().add(V(0.06, 0.1, -0.08)), j[1].clone().add(V(-0.06, 0.05, 0.1)), j[2].clone().add(V(0.02, 0.07, 0))], 0.011, 32))
  for (const s of [-1, 1]) put('arm', 'titanium', tube([j[3], j[3].clone().add(V(-0.06, s * 0.065, 0.05)), j[3].clone().add(V(-0.15, s * 0.05, 0.12)), j[3].clone().add(V(-0.19, s * 0.012, 0.15))], 0.014, 16))

  for (const n of Object.keys(PARTS) as PartName[]) flush(parts[n], n)

  /* ---- thrusters: one duct, one propeller, placed six times ---- */
  const props: Sub['props'] = []
  const thruster = (part: PartName, p: THREE.Vector3, r: [number, number, number], size: number, dir: number, id: string) => {
    const g = new THREE.Group(); g.position.copy(p); g.rotation.set(...r); g.scale.setScalar(size); parts[part].add(g)
    put(id, 'navy', lathe([[0.27, -0.13], [0.283, -0.145], [0.31, -0.13], [0.335, 0.02], [0.33, 0.1], [0.305, 0.135], [0.28, 0.12], [0.268, 0.04], [0.27, -0.13]], 72), { r: [Math.PI / 2, 0, 0] })
    put(id, 'titanium', new THREE.TorusGeometry(0.306, 0.014, 8, 72), { p: V(0, 0, 0.13) })
    put(id, 'dark', lathe([[0, -0.24], [0.04, -0.23], [0.068, -0.17], [0.075, 0], [0.07, 0.05], [0, 0.05]], 32), { r: [Math.PI / 2, 0, 0] })
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; put(id, 'dark', box(0.2, 0.02, 0.07, 0.008), { p: V(Math.cos(a) * 0.17, Math.sin(a) * 0.17, -0.09), r: [0, 0, a] }) }
    flush(g, id)
    const spin = new THREE.Group(); spin.position.z = 0.045; g.add(spin)
    put(id, 'titanium', lathe([[0, 0.1], [0.03, 0.09], [0.055, 0.05], [0.062, -0.03], [0, -0.03]].reverse() as [number, number][], 32), { r: [Math.PI / 2, 0, 0] })
    for (let i = 0; i < 5; i++) {
      const b = new THREE.PlaneGeometry(0.2, 0.13, 8, 6), pa = b.attributes.position
      for (let v = 0; v < pa.count; v++) {
        const s = pa.getX(v) / 0.2 + 0.5, y = pa.getY(v) * (0.62 + 0.6 * Math.sin(s * 2.4)), t = 0.95 - s * 0.55
        pa.setXYZ(v, 0.055 + s * 0.2, y * Math.cos(t) + s * s * 0.03, y * Math.sin(t))
      }
      b.computeVertexNormals()
      const back = b.clone(), ix = back.index!; for (let k = 0; k < ix.count; k += 3) { const w = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, w) }
      back.computeVertexNormals()
      const a = (i / 5) * Math.PI * 2; put(id, 'titanium', b, { r: [0, 0, a] }); put(id, 'titanium', back, { r: [0, 0, a] })
    }
    flush(spin, id); props.push({ node: spin, dir })
  }
  thruster('aft', V(-0.62, 0.12, cz - 2.02), [0, Math.PI, 0], 1.15, 1, 't0')
  thruster('aft', V(0.62, 0.12, cz - 2.02), [0, Math.PI, 0], 1.15, -1, 't1')
  thruster('port', V(-1.36, -0.12, -0.3), [-Math.PI / 2, 0, 0], 0.82, 1, 't2')
  thruster('star', V(1.36, -0.12, -0.3), [-Math.PI / 2, 0, 0], 0.82, -1, 't3')
  thruster('lift', V(-0.98, 0.66, cz - 0.5), [0, -Math.PI / 2, 0], 0.62, 1, 't4')
  thruster('lift', V(0.98, 0.66, cz - 0.5), [0, Math.PI / 2, 0], 0.62, -1, 't5')
  for (const k of [-1, 1]) { put('aft', 'titanium', tube([V(k * 0.32, 0.18, cz - 1.7), V(k * 0.48, 0.16, cz - 1.95), V(k * 0.62, 0.12, cz - 1.85)], 0.045, 16)) }
  put('aft', 'white', loft(0.8, 5, (v) => { const e = cap(v, 0.4, 0.5); return [1.05 * e + 0.001, 0.028 * e + 0.001, 0] }, 40, 30), { p: V(0, 0.56, cz - 2.05) })
  for (const k of [-1, 1]) strut('aft', 'titanium', V(k * 0.62, 0.45, cz - 2), V(k * 0.62, 0.56, cz - 2.05), 0.03)
  flush(parts.aft, 'aft')

  /* ---- the glass ---- */
  const glass = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...U, uEnv: { value: env }, uEnvI: { value: 1 }, uRim: { value: new THREE.Color('#9fdcff') }, uLampOn: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vN, vW, vL; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; vL=normal; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vW, vL; uniform sampler2D uEnv, uCaustics; uniform float uEnvI, uSun, uLampOn; uniform vec3 uRim, uFog;
      vec3 env(vec3 d){ return texture2D(uEnv, vec2(atan(d.z,d.x)*.1591549+.5, asin(clamp(d.y,-1.,1.))*.3183099+.5)).rgb; }
      void main(){
        // grinding is never perfect: a whisper of low-frequency ripple
        vec3 n = normalize(vN + .006*vec3(sin(vL.y*31.+vL.x*17.), sin(vL.z*27.), sin(vL.x*23.+vL.y*9.)));
        vec3 v = normalize(cameraPosition - vW);
        float nv = clamp(dot(n, v), 0., 1.), f = .04 + .96*pow(1.-nv, 5.);
        vec3 r = env(reflect(-v, n)) * uEnvI;
        // hollow shell: rays only bend hard near the limb, where they cross the most glass
        float limb = smoothstep(.52, .06, nv);
        vec3 t = env(refract(-v, n, .75)) * uEnvI * vec3(.72,.92,1.);
        float c = texture2D(uCaustics, vW.xz*.19).r * max(n.y,0.) * uSun * uSun;
        // second reflection from the inner wall gives the double highlight thick glass has
        vec3 r2 = env(reflect(-v, normalize(n + v*.22))) * uEnvI * .35;
        vec3 col = r*f*1.25 + r2*f + t*limb*.5 + uRim*pow(1.-nv,3.5)*(.05+.3*uSun) + vec3(.6,.85,1.)*c*.16;
        gl_FragColor = vec4(col, clamp(f + limb*.55 + .03, 0., .94));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    // colour is already weighted by coverage
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
  const ball = new THREE.SphereGeometry(SPHERE_R, 96, 64); owned.push(ball, glass)
  const gm = new THREE.Mesh(ball, glass); gm.position.copy(SPHERE_C); gm.renderOrder = 5; parts.sphere.add(gm)

  return {
    root, parts, props, glass, lampPoints,
    lensMat: mats.lens as THREE.MeshBasicMaterial, screenMat: mats.screen as THREE.MeshBasicMaterial, signalMat: mats.signal as THREE.MeshBasicMaterial,
    explode: (t) => { for (const n of Object.keys(PARTS) as PartName[]) parts[n].position.copy(PARTS[n]).multiplyScalar(t) },
    dispose: () => owned.forEach((o) => o.dispose()),
  }
}
