import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BED_Y, S } from '../lib/stage'
import { type Tier, TIERS } from '../lib/env'
import { NOISE, U } from './water'
import { LAMP } from './Ocean'

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g)
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
}
const fbm = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.14
const VENTS: [number, number, number, number][] = [ // x, z, height, girth
  [1.6, 14.5, 6.4, 1.05], [-1.3, 16.2, 4.6, 0.8], [3.9, 16.8, 5.2, 0.9], [-4.4, 13, 2.7, 0.62], [0.2, 12.4, 1.7, 0.5], [7.6, 14.2, 3.3, 0.7], [-7.8, 18.5, 5.6, 1.1],
]
function ground(x: number, z: number) {
  const r = Math.hypot(x, z), ridge = Math.exp(-(((z - 16) / 5) ** 2)) * 1.5
  return BED_Y - 0.6 + (fbm(x * 0.11 + 3, z * 0.11) * 3.4 - 1.2) * Math.min(1, 0.2 + r / 22) + noise(x * 0.9, z * 0.9) * 0.12 + ridge
}
const rng = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

const MODELS = ['/models/namaqualand_boulder_05.glb', '/models/rock_07.glb', '/models/moon_rock_03.glb']

export function SeaFloor({ tier }: { tier: Tier }) {
  const T = TIERS[tier]
  const root = useRef<THREE.Group>(null!)
  const [sandC, sandN, rockC, rockN] = useTexture(['/textures/sand_color.webp', '/textures/sand_normal.webp', '/textures/rock_color.webp', '/textures/rock_normal.webp'])
  const gltf = useGLTF(MODELS)

  const built = useMemo(() => {
    const own: { dispose(): void }[] = []
    for (const t of [sandC, sandN, rockC, rockN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8 }
    sandC.colorSpace = rockC.colorSpace = THREE.SRGBColorSpace
    sandC.repeat.set(22, 22); sandN.repeat.set(22, 22)

    // sediment
    const bed = new THREE.PlaneGeometry(110, 110, T.terrain, T.terrain); bed.rotateX(-Math.PI / 2)
    const p = bed.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)))
    bed.computeVertexNormals()
    const bedMat = new THREE.MeshStandardMaterial({ map: sandC, normalMap: sandN, normalScale: new THREE.Vector2(1.1, 1.1), color: '#b3c8e2', roughness: 0.94 })

    // chimneys: accreted mineral columns
    const r = rng(41), cols: THREE.BufferGeometry[] = []
    for (const [x, z, h, g] of VENTS) for (let b = 0; b < 3; b++) {
      const hh = h * (b ? 0.35 + r() * 0.4 : 1), gg = g * (b ? 0.6 : 1), ox = b ? (r() - 0.5) * g * 2.1 : 0, oz = b ? (r() - 0.5) * g * 1.8 : 0
      const c = new THREE.CylinderGeometry(gg * 0.17, gg, hh, 40, 60, true), cp = c.attributes.position, uv = c.attributes.uv, s = r() * 50
      for (let i = 0; i < cp.count; i++) {
        const y = cp.getY(i) / hh + 0.5, a = Math.atan2(cp.getZ(i), cp.getX(i)), ca = Math.cos(a), sa = Math.sin(a)
        const n = 0.62 + fbm(ca * 1.6 + s, y * hh * 0.9 + sa * 1.6) * 0.75 + noise(ca * 5 + s, y * hh * 3.2 + sa * 5) * 0.22 + (1 - y) ** 3 * 0.5
        const lip = y > 0.93 ? (noise(ca * 3 + s, sa * 3) - 0.5) * 0.16 * ((y - 0.93) / 0.07) : 0
        const lean = Math.sin(y * 2.6 + s) * 0.22 * gg
        cp.setXYZ(i, cp.getX(i) * n + lean, (y + lip) * hh, cp.getZ(i) * n + lean * 0.5); uv.setXY(i, uv.getX(i) * 2, y * hh * 0.45)
      }
      c.computeVertexNormals(); c.translate(x + ox, ground(x, z) - 0.35, z + oz); cols.push(c)
    }
    const vents = mergeGeometries(cols); cols.forEach((c) => c.dispose())
    const ventMat = new THREE.MeshStandardMaterial({ map: rockC, normalMap: rockN, normalScale: new THREE.Vector2(1.8, 1.8), color: '#93abca', roughness: 0.82, metalness: 0.08, side: THREE.DoubleSide })
    own.push(bed, bedMat, vents, ventMat)

    // photoscanned rock, scattered with intent: heavy near the ridge, sparse by the landing spot
    const rocks = gltf.map((g, gi) => {
      let src: THREE.Mesh | null = null
      g.scene.updateMatrixWorld(true); g.scene.traverse((n) => { if (!src && (n as THREE.Mesh).isMesh) src = n as THREE.Mesh })
      const m = src! as THREE.Mesh, geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.computeBoundingBox()
      const bb = geo.boundingBox!, size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3())
      geo.translate(-ctr.x, -bb.min.y, -ctr.z); const u = 1 / Math.max(size.x, size.y, size.z); geo.scale(u, u, u)
      const mat = (m.material as THREE.MeshStandardMaterial).clone(); mat.color.set('#7f97c0'); mat.metalness = 0
      const n = [16, 26, 150][gi], inst = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D(), rr = rng(7 + gi * 13)
      for (let i = 0; i < n; i++) {
        let x = 0, z = 0
        do { x = (rr() - 0.5) * 38; z = -8 + rr() * 34 } while (Math.hypot(x, z) < (gi === 2 ? 1 : 4.6) || (gi < 2 && Math.abs(x) < 2.4 && z < 11 && z > -14))
        const s = gi === 0 ? 1.1 + rr() ** 2 * 3 : gi === 1 ? 0.5 + rr() * 1.3 : 0.06 + rr() ** 2 * 0.3
        o.position.set(x, ground(x, z) - s * 0.16, z); o.rotation.set(rr() * 0.5, rr() * 6.28, rr() * 0.5); o.scale.set(s, s * (0.75 + rr() * 0.4), s); o.updateMatrix(); inst.setMatrixAt(i, o.matrix)
      }
      inst.castShadow = gi < 2; inst.receiveShadow = true; own.push(geo, mat, inst)
      return inst
    })

    // tube worms crowd the warm water at the base of each chimney
    const wg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0.03, 0.3, 0.02], [-0.02, 0.65, 0.05], [0.05, 1, 0]].map((v) => new THREE.Vector3(...v))), 10, 0.015, 7)
    const tip = new THREE.SphereGeometry(0.023, 8, 8); tip.scale(1, 2.1, 1); tip.translate(0.05, 1.03, 0)
    const paint = (g: THREE.BufferGeometry, c: string) => { const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([k.r, k.g, k.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
    const worm = mergeGeometries([paint(wg, '#5c7183'), paint(tip, '#2f7fb8')]); wg.dispose(); tip.dispose()
    const wormMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })
    const nW = tier === 'low' ? 110 : 260, worms = new THREE.InstancedMesh(worm, wormMat, nW), o = new THREE.Object3D(), rw = rng(99)
    for (let i = 0; i < nW; i++) {
      const v = VENTS[i % 5], a = Math.PI + rw() * Math.PI + (rw() - 0.5), d = v[3] * (1.05 + rw() * 0.75), x = v[0] + Math.cos(a) * d, z = v[1] + Math.sin(a) * d
      o.position.set(x, ground(x, z) - 0.06, z); o.rotation.set((rw() - 0.5) * 0.9, rw() * 6.28, (rw() - 0.5) * 0.9); o.scale.setScalar(0.35 + rw() * 0.75); o.updateMatrix(); worms.setMatrixAt(i, o.matrix)
    }
    worms.castShadow = worms.receiveShadow = true; own.push(worm, wormMat, worms)
    return { bed, bedMat, vents, ventMat, rocks, worms, own }
  }, [gltf, sandC, sandN, rockC, rockN, T.terrain, tier])

  useEffect(() => () => built.own.forEach((d) => d.dispose()), [built])
  useFrame(() => { root.current.visible = S.y < BED_Y + 26 })

  return (
    <group ref={root}>
      <mesh geometry={built.bed} material={built.bedMat} receiveShadow />
      <mesh geometry={built.vents} material={built.ventMat} castShadow receiveShadow />
      {built.rocks.map((m, i) => <primitive key={i} object={m} />)}
      <primitive object={built.worms} />
      <Smoke per={Math.round(T.smoke / 2)} />
    </group>
  )
}
useGLTF.preload(MODELS)

/** Mineral smoke pouring from the chimneys. Only visible where a lamp finds it. */
function Smoke({ per }: { per: number }) {
  const { geo, mat } = useMemo(() => {
    const vents = VENTS.filter((_, i) => i < 4 || i === 6), n = vents.length * per
    const geo = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1)
    geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv); geo.instanceCount = n
    const src = new Float32Array(n * 3), k = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { const v = vents[i % vents.length]; src.set([v[0] + 0.1, ground(v[0], v[1]) - 0.5 + v[2], v[1]], i * 3); k.set([Math.floor(i / vents.length) / per, Math.random()], i * 2) }
    geo.setAttribute('aO', new THREE.InstancedBufferAttribute(src, 3)); geo.setAttribute('aK', new THREE.InstancedBufferAttribute(k, 2))
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...U },
      vertexShader: /* glsl */ `attribute vec3 aO; attribute vec2 aK; uniform float uTime; varying vec2 vUv; varying float vT,vR; varying vec3 vW;
        void main(){ float t=fract(aK.x+uTime*.045); vT=t; vR=aK.y; vUv=uv; float a=aK.y*6.28+t*1.6; vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy*(.45+pow(t,.8)*4.2);
          vec3 c=aO+vec3(sin(t*5.+aK.y*6.+uTime*.2)*t*.9+t*t*2.4, pow(t,.82)*9.5, cos(t*4.+aK.y*9.)*t*.8);
          vW=c+vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*q.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*q.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying float vT,vR; varying vec3 vW; uniform float uTime,uDensity; uniform vec3 uFog; ${NOISE} ${LAMP}
        void main(){ vec2 p=vUv-.5; float r=length(p)*2.; float n=fbm(vUv*3.4+vR*20.+vec2(0.,-uTime*.12)); float a=smoothstep(1.,.15,r+(.5-n)*1.1);
          a*=smoothstep(0.,.06,vT)*pow(1.-vT,1.5)*.5; if(a<.004) discard;
          float d=length(vW-cameraPosition); vec3 c=vec3(.40,.60,.82)*(lampAt(vW)*2.1*(.5+n)+.012); c=mix(c,uFog*.4,1.-exp(-d*uDensity*.7));
          gl_FragColor=vec4(c,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    return { geo, mat }
  }, [per])
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={1} />
}
