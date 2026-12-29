import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { S, SURFACE_Y, BED_Y, io } from '../lib/stage'
import { NOISE, U, WATER } from './water'

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>'

/** How brightly the lamps light a point in the water. */
export const LAMP = /* glsl */ `
uniform vec3 uLampPos, uLampDir; uniform float uLamp;
float lampAt(vec3 w){ vec3 d=w-uLampPos; float l=length(d)+1e-3; return uLamp*smoothstep(.87,.985,dot(d/l,uLampDir))*exp(-l*.055)/(1.+l*l*.012); }
`

function useShader(make: () => THREE.ShaderMaterialParameters) {
  const m = useMemo(() => new THREE.ShaderMaterial(make()), []) // eslint-disable-line
  useEffect(() => () => m.dispose(), [m])
  return m
}

/** Open water in every direction. Matches the fog exactly, with a dither to kill banding. */
export function Backdrop() {
  const ref = useRef<THREE.Mesh>(null!)
  const mat = useShader(() => ({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uFog; uniform float uTime; ${NOISE} ${WATER}
      void main(){ vec3 d=normalize(vD); vec3 c=waterColor(uFog,d);
        c*=.86+.28*fbm(d.xy*2.4+d.z+uTime*.015);
        c+=(h21(gl_FragCoord.xy+fract(uTime))-.5)*.0025; gl_FragColor=vec4(max(c,0.),1.); ${OUT} }`,
  }))
  useFrame(({ camera }) => ref.current.position.copy(camera.position))
  return <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}><sphereGeometry args={[60, 32, 24]} /></mesh>
}

/** The surface seen from underneath: Snell's window inside, total internal reflection outside. */
export function Surface() {
  const ref = useRef<THREE.Mesh>(null!)
  const mat = useShader(() => ({
    side: THREE.DoubleSide, uniforms: U,
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime, uDensity, uSun; uniform vec3 uFog; ${NOISE} ${WATER}
      vec2 slope(vec2 p){ vec2 s=vec2(0.); float a=.095, f=.42, t=uTime*.8; float r=0.;
        for(int i=0;i<8;i++){ vec2 d=vec2(cos(r),sin(r)); float ph=dot(p,d)*f+t*sqrt(f)*1.5; s+=d*cos(ph+sin(ph*.5)*.8)*a; p+=d.yx*sin(ph)*.12; r+=2.399; f*=1.52; a*=.84; }
        return s; }
      void main(){
        vec3 v=vW-cameraPosition; float dist=length(v); v/=dist;
        float calm=1./(1.+dist*.018);
        vec2 s=slope(vW.xz)*calm; s+=(vec2(vnoise(vW.xz*3.1+uTime*.5),vnoise(vW.xz*3.1-uTime*.4+9.))-.5)*.16*calm;
        vec3 n=normalize(vec3(-s.x,-1.,-s.y));            // facing down, toward us
        float ci=max(dot(-v,n),0.);
        vec3 tr=refract(v,n,1.333);
        vec3 under=waterColor(uFog*.8,reflect(v,n));
        vec3 c=under;
        if(dot(tr,tr)>0.){
          float ct=max(tr.y,0.); float F=pow(1.-ct,4.);
          float sd=max(dot(normalize(tr),normalize(vec3(.42,.86,-.34))),0.);
          vec3 sky=mix(vec3(.16,.56,1.),vec3(.05,.34,.86),ct)*1.15+vec3(.9,.97,1.)*(pow(sd,14.)*1.3+pow(sd,260.)*16.);
          c=mix(sky*uSun,under,F);
        }
        float od=uDensity*dist*.82;
        c*=exp(-od*vec3(1.1,.32,.12));
        c=mix(c,waterColor(uFog,v),1.-exp(-od*od));
        gl_FragColor=vec4(c,1.); ${OUT}
      }`,
  }))
  useFrame(({ camera }) => { ref.current.visible = camera.position.y > -34; ref.current.position.set(camera.position.x, SURFACE_Y, camera.position.z) })
  return <mesh ref={ref} material={mat} rotation-x={Math.PI / 2} renderOrder={-5}><planeGeometry args={[260, 260]} /></mesh>
}

/** Shafts of sun at staggered distances, so they slide over each other as the camera moves. */
export function SunShafts() {
  const group = useRef<THREE.Group>(null!)
  const mat = useShader(() => ({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: U,
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; uniform float uTime,uSun,uDensity; ${NOISE}
      void main(){ float x=vW.x*.8+vW.z*.63+vW.y*-.36; float spread=mix(1.,.72,vUv.y);
        float a=vnoise(vec2(x*.55*spread,uTime*.09))*vnoise(vec2(x*1.7*spread+7.,uTime*.14+3.));
        a=smoothstep(.2,.72,a)*(.55+.45*vnoise(vec2(x*5.2,uTime*.2)));
        a*=smoothstep(0.,.75,vUv.y)*smoothstep(1.,.8,vUv.y)*smoothstep(0.,.25,vUv.x)*smoothstep(1.,.75,vUv.x);
        float d=length(vW-cameraPosition); a*=smoothstep(2.,9.,d)*exp(-d*uDensity*.8);
        gl_FragColor=vec4(vec3(.32,.70,1.)*a*uSun*uSun*.34,1.); ${OUT} }`,
  }))
  const layers = useMemo(() => [[-7, 0, 4], [3, 0, -5], [9, 0, 7], [-4, 0, -12], [10, 0, -13], [-15, 0, 2], [1, 0, 13]] as const, [])
  useFrame(({ camera }) => {
    group.current.visible = S.sun > 0.05
    for (const m of group.current.children) m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z)
  })
  return <group ref={group}>{layers.map((p, i) => <mesh key={i} position={[p[0], SURFACE_Y - 17, p[2]]} material={mat} renderOrder={3}><planeGeometry args={[17, 34]} /></mesh>)}</group>
}

/** Marine snow: a box of drifting specks that wraps around the camera forever. */
export function MarineSnow({ count }: { count: number }) {
  const { geo, size } = useMemo(() => {
    const seed = new Float32Array(count * 3), size = new Float32Array(count)
    for (let i = 0; i < count; i++) { seed.set([Math.random(), Math.random(), Math.random()], i * 3); size[i] = 0.35 + Math.pow(Math.random(), 6) * 2.4 }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3)); geo.setAttribute('aS', new THREE.BufferAttribute(size, 1))
    return { geo, size }
  }, [count])
  void size
  const mat = useShader(() => ({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: /* glsl */ `attribute float aS; uniform float uTime,uPx,uSun; varying float vA; ${LAMP}
      void main(){ const float B=22.; vec3 p=position*B; p.y-=uTime*.09*(.5+aS*.3); p.x+=sin(uTime*.21+position.z*40.)*.35; p.z+=cos(uTime*.17+position.x*40.)*.35;
        p=mod(p-cameraPosition,B)-B*.5+cameraPosition;
        vec4 mv=viewMatrix*vec4(p,1.); float d=-mv.z; gl_Position=projectionMatrix*mv;
        float px=aS*.017*projectionMatrix[1][1]*uPx/max(d,.1);
        gl_PointSize=clamp(px,1.,26.*uPx/900.+4.);
        float edge=smoothstep(B*.5,B*.32,length(p-cameraPosition));
        vA=edge*smoothstep(.25,1.6,d)*min(px,1.)*(.05+.2*uSun+2.6*lampAt(p))/(1.+max(px-5.,0.)*.12);
      }`,
    fragmentShader: `varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.25,r); gl_FragColor=vec4(vec3(.68,.88,1.)*a*vA,1.); ${OUT} }`,
  }))
  useEffect(() => () => geo.dispose(), [geo])
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />
}

/** Exhaust and ballast air. Rises past the hull; floods the frame on the way home. */
export function Bubbles({ count }: { count: number }) {
  const geo = useMemo(() => {
    const seed = new Float32Array(count * 3), k = new Float32Array(count)
    for (let i = 0; i < count; i++) { seed.set([Math.random(), Math.random(), Math.random()], i * 3); k[i] = Math.random() }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(seed, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1)); return g
  }, [count])
  const uniforms = useMemo(() => ({ ...U, uSub: { value: new THREE.Vector3() }, uAmount: { value: 0 } }), [])
  const mat = useShader(() => ({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: /* glsl */ `attribute float aK; uniform float uTime,uPx,uAmount,uSun; uniform vec3 uSub; varying float vA; varying float vK; ${LAMP}
      void main(){ float sp=.75+position.x*.7; float t=fract(uTime*sp*.11+position.y);
        float side=position.z>.5?1.:-1.; float wob=sin(t*26.+aK*50.)*(.05+t*.32);
        vec3 p=uSub+vec3(side*1.36+(position.x-.5)*.5*(1.+t*5.)+wob, -.8+t*13., (fract(position.z*2.)-.5)*3.6*(1.+t*.8)+cos(t*21.+aK*40.)*.12);
        vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv; float d=-mv.z;
        float r=mix(.012,.075,pow(position.x,4.))*(1.+t*.7);
        gl_PointSize=clamp(r*projectionMatrix[1][1]*uPx/max(d,.2),1.,70.);
        vA=step(aK,uAmount)*smoothstep(0.,.05,t)*smoothstep(1.,.7,t)*smoothstep(.6,2.,d)*(.16+uSun*.8+lampAt(p)*3.); vK=aK; }`,
    fragmentShader: /* glsl */ `varying float vA,vK; void main(){ if(vA<.003) discard; vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard;
      float rim=pow(r,5.)*smoothstep(1.,.93,r); float hi=smoothstep(.34,.0,length(q-vec2(-.32,-.42))); float lo=smoothstep(.6,.1,length(q-vec2(.2,.55)))*.25;
      gl_FragColor=vec4(vec3(.62,.86,1.)*(rim*.8+hi*1.3+lo+.03)*vA,1.); ${OUT} }`,
  }))
  useFrame(() => { uniforms.uSub.value.set(0, S.y, 0); uniforms.uAmount.value = S.bubbles })
  useEffect(() => () => geo.dispose(), [geo])
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={7} />
}

/** Drives the shared water state from the stage. */
const shallow = new THREE.Color('#0b4fb0'), mid = new THREE.Color('#052c60'), abyss = new THREE.Color('#010611')
export function WaterState() {
  const fog = useMemo(() => new THREE.FogExp2('#0b4fb0', 0.04), [])
  const scene = useThree((s) => s.scene)
  useEffect(() => { scene.fog = fog; return () => { scene.fog = null } }, [scene, fog])
  useFrame((st, dt) => {
    U.uTime.value += Math.min(dt, 0.05)
    U.uSun.value = S.sun
    if (S.sun > 0.35) fog.color.lerpColors(mid, shallow, (S.sun - 0.35) / 0.65)
    else fog.color.lerpColors(abyss, mid, S.sun / 0.35)
    fog.density = S.y < BED_Y + 12 ? 0.034 : 0.036 + 0.012 * (1 - S.sun)
    fog.density /= io.fit // standing further back must not mean seeing less
    U.uFog.value.copy(fog.color); U.uDensity.value = fog.density
    U.uPx.value = st.size.height * st.viewport.dpr * 0.5
  }, -2)
  return null
}
