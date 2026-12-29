import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { BED_Y, S, io } from '../lib/stage'
import { reducedMotion, type Tier, TIERS } from '../lib/env'
import { buildSub, SPHERE_C, SPHERE_R, type PartName } from './buildSub'
import { makeEnvironment } from './environment'
import { glowMap } from './textures'
import { NOISE, SUN_DIR, U } from './water'

/** Points the craft captions refer to, as [part, local position]. */
const ANCHORS: [PartName, THREE.Vector3][] = [
  ['sphere', SPHERE_C.clone().add(new THREE.Vector3(0.35, 0.55, 0.86).multiplyScalar(SPHERE_R / 1.08))],
  ['aft', new THREE.Vector3(-0.62, 0.38, -2.2)],
  ['lamps', new THREE.Vector3(0.17, 1.5, 1.05)],
  ['body', new THREE.Vector3(0, 1.0, -0.8)],
]
export const anchor = new THREE.Vector3()

export function Craft({ tier }: { tier: Tier }) {
  const { gl, scene, camera } = useThree()
  const holder = useRef<THREE.Group>(null!)
  const { env, sub, flare, cone } = useMemo(() => {
    const env = makeEnvironment(gl), sub = buildSub(env.equirect), flare = glowMap()
    const cone = new THREE.ConeGeometry(3.6, 15, 40, 1, true)
    cone.translate(0, -7.5, 0); cone.rotateX(-Math.PI / 2) // apex at origin, opening along +Z
    return { env, sub, flare, cone }
  }, [gl])

  useEffect(() => {
    scene.environment = env.pmrem
    return () => { scene.environment = null; env.dispose(); sub.dispose(); flare.dispose(); cone.dispose() }
  }, [scene, env, sub, flare, cone])

  const coneMat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { ...U },
    vertexShader: 'varying vec3 vP,vN,vW; void main(){ vP=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `varying vec3 vP,vN,vW; uniform float uTime,uLamp; ${NOISE}
      void main(){ vec3 v=normalize(cameraPosition-vW); float z=vP.z;
        float soft=pow(abs(dot(normalize(vN),v)),2.4);
        float a=soft*exp(-z*.26)*smoothstep(0.,.5,z)*smoothstep(15.,8.,z);
        a*=.6+.8*fbm(vW.xz*.7+vec2(vW.y*.6,uTime*.12));
        a*=smoothstep(.5,3.,length(cameraPosition-vW));
        gl_FragColor=vec4(vec3(.24,.62,1.)*a*uLamp*.17,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), [])
  const flareMat = useMemo(() => new THREE.SpriteMaterial({ map: flare, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), [flare])
  useEffect(() => () => { coneMat.dispose(); flareMat.dispose() }, [coneMat, flareMat])

  const sun = useRef<THREE.DirectionalLight>(null!), rim = useRef<THREE.DirectionalLight>(null!), key = useRef<THREE.DirectionalLight>(null!)
  const spot = useRef<THREE.SpotLight>(null!), cabin = useRef<THREE.PointLight>(null!), hemi = useRef<THREE.HemisphereLight>(null!)
  const beams = useRef<THREE.Group>(null!)
  const aim = useMemo(() => ({ dir: new THREE.Vector3(0, -0.2, 1), want: new THREE.Vector3(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), hit: new THREE.Vector3(), tmp: new THREE.Vector3(), z: new THREE.Vector3(0, 0, 1) }), [])
  const T = TIERS[tier]

  useFrame((st, rawDt) => {
    const dt = Math.min(rawDt, 0.05), t = st.clock.elapsedTime, k = reducedMotion ? 0 : 1
    const g = holder.current

    // hang in the water like seven tonnes, not like a balloon
    g.position.set(Math.sin(t * 0.23) * 0.07 * k, S.y + Math.sin(t * 0.41) * 0.055 * k, Math.cos(t * 0.19) * 0.05 * k)
    const steer = (1 - S.aim) * (1 - S.explode) * k
    g.rotation.set(
      THREE.MathUtils.degToRad(S.pitch) + Math.sin(t * 0.37) * 0.012 * k - io.dy * 0.045 * steer,
      THREE.MathUtils.degToRad(S.yaw) + io.dx * 0.16 * steer + Math.sin(t * 0.17) * 0.02 * k,
      Math.sin(t * 0.31) * 0.014 * k - io.dx * 0.035 * steer,
    )
    sub.explode(S.explode)
    for (const p of sub.props) p.node.rotation.z += dt * p.dir * (0.6 + S.thrust * 15) * (reducedMotion ? 0.1 : 1)
    g.updateMatrixWorld()

    // lights follow the depth
    const target = g.position
    sun.current.position.copy(target).addScaledVector(SUN_DIR, 14); sun.current.target.position.copy(target); sun.current.target.updateMatrixWorld()
    sun.current.intensity = 3.4 * S.sun
    sun.current.shadow.autoUpdate = S.sun > 0.04
    // rim stays opposite the lens, so the silhouette always separates from the dark
    aim.tmp.copy(target).sub(camera.position).setY(0).normalize()
    rim.current.position.copy(target).addScaledVector(aim.tmp, 8).add(aim.want.set(aim.tmp.z * 5, 4.5, -aim.tmp.x * 5)); rim.current.target.position.copy(target); rim.current.target.updateMatrixWorld()
    rim.current.intensity = S.rim * 2.3
    // the pointer carries a soft key light across the hull
    key.current.position.copy(camera.position).add(aim.want.set(io.dx * 7, 3 + io.dy * 4, 0).applyQuaternion(camera.quaternion)); key.current.target.position.copy(target); key.current.target.updateMatrixWorld()
    key.current.intensity = 0.16 + S.studio * 1.5 + S.sun * 0.35
    hemi.current.intensity = 0.1 + S.sun * 0.9 + S.studio * 0.25
    scene.environmentIntensity = 0.09 + S.sun * 0.62 + S.studio * 0.5
    sub.glass.uniforms.uEnvI.value = 0.1 + S.sun * 0.75 + S.studio * 0.55
    cabin.current.intensity = 0.7 + (1 - S.sun) * 1.1

    // searchlight: straight ahead by default, handed to the pointer on the sea floor
    aim.want.set(0, -0.17, 1).applyQuaternion(g.quaternion).normalize()
    if (S.aim > 0.01) {
      const idle = !io.pointerSeen || reducedMotion && !io.pointerSeen
      aim.ndc.set(idle ? Math.sin(t * 0.32) * 0.55 * k : io.dx, idle ? -0.12 : io.dy)
      aim.ray.setFromCamera(aim.ndc, camera)
      const { origin, direction } = aim.ray.ray, h = BED_Y + 1.2
      const reach = direction.y < -0.03 ? Math.min((h - origin.y) / direction.y, 34) : 34
      aim.hit.copy(origin).addScaledVector(direction, reach).sub(U.uLampPos.value).normalize()
      aim.want.lerp(aim.hit, S.aim).normalize()
    }
    aim.dir.lerp(aim.want, 1 - Math.exp(-dt * 5)).normalize()

    const lampOn = S.lamp
    U.uLampPos.value.set(0, 1.42, 1.3).applyMatrix4(g.matrixWorld)
    U.uLampDir.value.copy(aim.dir); U.uLamp.value = lampOn
    spot.current.position.copy(U.uLampPos.value).addScaledVector(aim.dir, 0.35)
    spot.current.target.position.copy(U.uLampPos.value).addScaledVector(aim.dir, 10); spot.current.target.updateMatrixWorld()
    spot.current.intensity = lampOn * (420 + 2300 * THREE.MathUtils.smoothstep(-S.y, 48, 57))
    spot.current.shadow.autoUpdate = S.y < BED_Y + 14
    sub.lensMat.color.setRGB(0.12 + lampOn * 5.2, 0.16 + lampOn * 6, 0.2 + lampOn * 6.8)
    sub.screenMat.color.setScalar(1.5); sub.signalMat.color.setRGB(0.4, 1.7, 2.2).multiplyScalar(0.7 + 0.5 * Math.sin(t * 2.2) ** 2 * k)

    // beams and flares ride with the lamp bar, even when it lifts away
    const lamps = sub.parts.lamps
    beams.current.position.copy(lamps.position)
    beams.current.visible = lampOn > 0.01
    aim.tmp.copy(aim.dir).applyQuaternion(g.quaternion.clone().invert())
    for (const c of beams.current.children) {
      if (c.type === 'Mesh') c.quaternion.setFromUnitVectors(aim.z, aim.tmp)
      else {
        c.getWorldPosition(aim.hit)
        const facing = Math.max(aim.hit.subVectors(camera.position, aim.hit).normalize().dot(aim.dir), 0)
        c.scale.setScalar((0.14 + facing ** 3 * 1.5) * lampOn)
      }
    }

    if (io.beat >= 0) { const [part, p] = ANCHORS[io.beat]; anchor.copy(p).applyMatrix4(sub.parts[part].matrixWorld) }
  }, -1)

  return (
    <>
      <group ref={holder}>
        <primitive object={sub.root} />
        <pointLight ref={cabin} position={[0, 0.72, 0.1]} color="#cfe9ff" distance={2.6} decay={1.8} />
        <group ref={beams}>
          {sub.lampPoints.filter((_, i) => i % 2 === (i < 3 ? 0 : 1)).map((p, i) => <mesh key={i} geometry={cone} material={coneMat} position={p} renderOrder={4} frustumCulled={false} />)}
          {sub.lampPoints.map((p, i) => <sprite key={i} material={flareMat} position={[p.x, p.y, p.z + 0.03]} renderOrder={8} />)}
        </group>
      </group>
      <directionalLight ref={sun} color="#cfeaff" castShadow shadow-mapSize={[T.shadow, T.shadow]} shadow-bias={-0.0006} shadow-normalBias={0.025} shadow-radius={5}>
        <orthographicCamera attach="shadow-camera" args={[-4.5, 4.5, 4.5, -4.5, 2, 26]} />
      </directionalLight>
      <directionalLight ref={rim} color="#3d92ff" />
      <directionalLight ref={key} color="#d9ecff" />
      <hemisphereLight ref={hemi} color="#5fb0ff" groundColor="#03112a" />
      <spotLight ref={spot} color="#dcf0ff" angle={0.46} penumbra={0.85} decay={1.75} distance={46}
        castShadow={tier !== 'low'} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0008} shadow-normalBias={0.03} shadow-camera-near={0.6} />
    </>
  )
}
