import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, DepthOfField, EffectComposer, N8AO, Noise, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { BED_Y, S, io } from '../lib/stage'
import { reducedMotion, TIERS, type Tier } from '../lib/env'
import { CausticsPass } from './water'
import { Backdrop, Bubbles, MarineSnow, SunShafts, Surface, WaterState } from './Ocean'
import { anchor, Craft } from './Craft'
import { Jellies, School } from './Life'
import { SeaFloor } from './SeaFloor'

const focus = new THREE.Vector3()

/** The camera operator: orbits the craft, breathes a little, leans with the pointer. */
function Rig() {
  const v = useMemo(() => ({ look: new THREE.Vector3(), proj: new THREE.Vector3() }), [])
  const line = useRef<SVGLineElement | null>(null), dot = useRef<SVGCircleElement | null>(null)
  useFrame((st, rawDt) => {
    const dt = Math.min(rawDt, 0.05), cam = st.camera as THREE.PerspectiveCamera, { width: w, height: h } = st.size
    const soft = 1 - Math.exp(-dt * 3.2), k = reducedMotion ? 0 : 1
    io.dx += (io.px - io.dx) * soft; io.dy += (io.py - io.dy) * soft

    const aspect = w / h, fit = aspect < 1.45 ? THREE.MathUtils.clamp(1.45 / aspect, 1, 2.1) ** 0.82 : 1
    io.fit = fit
    const intro = 1 - io.intro, calm = (1 - S.aim * 0.75) * k
    const az = THREE.MathUtils.degToRad(S.az - io.dx * 5 * calm + intro * -52)
    const pol = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(S.pol + io.dy * 3.2 * calm + intro * 40 + Math.sin(st.clock.elapsedTime * 0.21) * 0.6 * k, 6, 168))
    const dist = (S.dist + intro * 9 + io.reserve * 2.4) * fit
    v.look.set(S.tx, S.y + S.ty, S.tz)
    cam.position.set(Math.sin(az) * Math.sin(pol), Math.cos(pol), Math.cos(az) * Math.sin(pol)).multiplyScalar(dist).add(v.look)
    cam.position.y = Math.max(cam.position.y, BED_Y + 1.6)
    cam.up.set(Math.sin(THREE.MathUtils.degToRad(S.roll)), 1, 0).normalize(); cam.lookAt(v.look)
    cam.fov = S.fov
    const portrait = THREE.MathUtils.clamp((1.15 - aspect) / 0.35, 0, 1)
    const sx = S.sx * (1 - portrait) - io.reserve * 0.24 * (1 - portrait), sy = S.sy + portrait * 0.15
    cam.setViewOffset(w, h, -sx * w, sy * h, w, h)
    focus.copy(v.look)

    // tie the caption's leader line to the real part in space
    line.current ??= document.querySelector('#leader line'); dot.current ??= document.querySelector('#leader circle')
    if (io.beat >= 0 && line.current && dot.current) {
      cam.updateMatrixWorld(); v.proj.copy(anchor).project(cam)
      const x = (v.proj.x * 0.5 + 0.5) * w, y = (-v.proj.y * 0.5 + 0.5) * h
      const from = document.querySelector(`[data-beat="${io.beat}"] [data-leader]`)?.getBoundingClientRect()
      if (from) { line.current.setAttribute('x1', String(io.compact ? from.left : from.right)); line.current.setAttribute('y1', String(from.top + from.height / 2)) }
      line.current.setAttribute('x2', String(x)); line.current.setAttribute('y2', String(y))
      dot.current.setAttribute('cx', String(x)); dot.current.setAttribute('cy', String(y))
    }
  }, -1.5)
  return null
}

function Caustics() {
  const gl = useThree((s) => s.gl), pass = useMemo(() => new CausticsPass(), [])
  const n = useRef(0)
  useFrame(() => { if (S.sun > 0.03 && n.current++ % 2 === 0) pass.render(gl) }, -3)
  useEffect(() => () => pass.dispose(), [pass])
  return null
}

/** Keeps the frame rate by spending or saving pixels. Changes slowly so it is never seen working. */
function AdaptiveDpr({ range }: { range: readonly [number, number] }) {
  const setDpr = useThree((s) => s.setDpr), s = useRef({ t: 0, n: 0, dpr: Math.min(devicePixelRatio, range[1], 1), good: 0 })
  useEffect(() => { setDpr(s.current.dpr) }, [setDpr])
  useFrame((_, dt) => {
    const c = s.current; if (dt > 0.25 || io.intro < 1) return
    c.t += dt; if (++c.n < 45) return
    const fps = c.n / c.t; c.t = c.n = 0
    let next = c.dpr
    if (fps < 42) { next = c.dpr * 0.86; c.good = 0 }
    else if (fps > 56 && ++c.good >= 4) { next = c.dpr * 1.12; c.good = 0 }
    next = THREE.MathUtils.clamp(next, range[0], Math.min(devicePixelRatio, range[1]))
    if (Math.abs(next - c.dpr) > 0.03) setDpr((c.dpr = next))
  })
  return null
}

function Effects({ tier }: { tier: Tier }) {
  const T = TIERS[tier]
  if (!T.post) return null
  return (
    <EffectComposer multisampling={T.msaa} enableNormalPass={false}>
      {T.ao ? <N8AO halfRes aoRadius={0.7} distanceFalloff={0.6} intensity={2.2} color="#010614" /> : <></>}
      {T.dof ? <DepthOfField target={focus} worldFocusRange={9} bokehScale={2.6} resolutionScale={0.5} /> : <></>}
      <Bloom mipmapBlur luminanceThreshold={1.15} luminanceSmoothing={0.3} intensity={0.5} radius={0.72} levels={6} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.28} darkness={0.55} />
      <Noise premultiply blendFunction={BlendFunction.SCREEN} opacity={0.22} />
    </EffectComposer>
  )
}

/** Compile everything and time a few frames behind the loader, so nothing hitches once the curtain lifts. */
function Ready({ tier, onCompiled, onReady, onSlow }: { tier: Tier; onCompiled: () => void; onReady: () => void; onSlow: () => void }) {
  const { gl, scene, camera } = useThree()
  const st = useRef({ go: false, n: 0, times: [] as number[], done: false })
  useEffect(() => {
    let live = true
    performance.mark('scene:mounted')
    // Shaders differ between the screen and an HDR target. Compile for the one we will draw into, or every program is built twice.
    const rt = TIERS[tier].post ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null
    const tone = gl.toneMapping
    if (rt) gl.toneMapping = THREE.NoToneMapping
    gl.setRenderTarget(rt)
    const compiled = gl.compileAsync(scene, camera)
    gl.setRenderTarget(null); gl.toneMapping = tone
    compiled.then(() => { rt?.dispose(); if (live) { performance.mark('scene:compiled'); st.current.go = true; onCompiled() } })
    return () => { live = false }
  }, [gl, scene, camera, tier, onCompiled])
  useFrame((_, dt) => {
    const s = st.current; if (!s.go || s.done) return
    if (++s.n > 4) s.times.push(dt)
    if (s.times.length < 12) return
    s.done = true; performance.mark('scene:ready')
    const med = s.times.sort((a, b) => a - b)[6]
    if (med > 0.055 && tier !== 'low') onSlow(); else onReady()
  })
  return null
}

export default function Scene({ initialTier, onReady }: { initialTier: Tier; onReady: () => void }) {
  const [tier, setTier] = useState(initialTier), T = TIERS[tier]
  // nothing is drawn until the GPU has every program, so compiling never blocks the main thread
  const [compiled, setCompiled] = useState(false), onCompiled = useCallback(() => setCompiled(true), [])
  const locked = useMemo(() => new URLSearchParams(location.search).has('quality'), [])
  return (
    <Canvas
      key={tier} dpr={1} frameloop={compiled ? 'always' : 'never'} shadows={{ type: THREE.PCFShadowMap }}
      gl={{ antialias: !T.post, powerPreference: 'high-performance', stencil: false, toneMapping: THREE.ACESFilmicToneMapping }}
      camera={{ fov: 34, near: 0.15, far: 140 }}
      onCreated={(s) => { if (import.meta.env.DEV) Object.assign(window, { __S: S, __io: io, __three: s }) }}
    >
      <WaterState /><Caustics /><Rig />
      <Backdrop /><Surface /><SunShafts />
      <Suspense fallback={null}>
        <Craft tier={tier} />
        <School count={T.fish} /><Jellies />
        <SeaFloor tier={tier} />
        <MarineSnow count={T.snow} /><Bubbles count={tier === 'low' ? 160 : 420} />
        <Effects tier={tier} />
        <Ready tier={tier} onCompiled={onCompiled} onReady={onReady} onSlow={() => (locked ? onReady() : (setCompiled(false), setTier('low')))} />
      </Suspense>
      <AdaptiveDpr range={T.dpr} />
    </Canvas>
  )
}
