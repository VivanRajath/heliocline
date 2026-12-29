import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { S } from '../lib/stage'
import { U, withCaustics } from './water'
import { LAMP } from './Ocean'

/** A loose school turning in the sunlight. One draw call. */
export function School({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const { geo, mat, seeds } = useMemo(() => {
    const body = new THREE.SphereGeometry(1, 14, 10); const p = body.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), taper = z < 0 ? Math.pow(1 + z, 0.6) * 0.92 + 0.08 : 1
      p.setXYZ(i, p.getX(i) * 0.026 * taper, p.getY(i) * 0.062 * taper, z * 0.19)
    }
    body.computeVertexNormals()
    const tail = new THREE.BufferGeometry()
    tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.17, 0, 0.075, -0.27, 0, 0, -0.225, 0, 0, -0.17, 0, 0, -0.225, 0, -0.075, -0.27], 3))
    tail.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill([1, 0, 0]).flat(), 3)); tail.setAttribute('uv', new THREE.Float32BufferAttribute(Array(12).fill(0), 2))
    const flat = body.toNonIndexed(), geo = mergeGeometries([flat, tail]); body.dispose(); flat.dispose(); tail.dispose()
    const mat = withCaustics(new THREE.MeshStandardMaterial({ color: '#8fa9c4', metalness: 0.75, roughness: 0.32, side: THREE.DoubleSide }))
    const base = mat.onBeforeCompile
    mat.onBeforeCompile = (s, r) => {
      base.call(mat, s, r); s.uniforms.uTime = U.uTime
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float id=float(gl_InstanceID); float b=smoothstep(.12,-.27,position.z); transformed.x+=sin(uTime*(7.+fract(id*.37)*3.)+position.z*13.+id)*.045*b; }')
    }
    mat.customProgramCacheKey = () => 'fish'
    const seeds = Array.from({ length: count }, () => ({ a: Math.random() * 6.28, r: 4.6 + Math.random() * 3.4, y: (Math.random() + Math.random() - 1) * 1.7, s: 0.7 + Math.random() * 0.75, v: 0.85 + Math.random() * 0.3 }))
    return { geo, mat, seeds }
  }, [count])
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame(({ clock }) => {
    const on = S.sun > 0.2; ref.current.visible = on; if (!on) return
    const t = clock.elapsedTime * 0.11
    seeds.forEach((s, i) => {
      // keep them bunched on one arc of the circle, stretched by speed
      const a = t * 1.0 + s.a * 0.24 + Math.sin(t * 3 * s.v + s.a) * 0.1, r = s.r + Math.sin(a * 2 + s.a) * 0.6
      o.position.set(Math.cos(a) * r - 2.5, 2.6 + s.y + Math.sin(a * 3 + s.r) * 0.35, Math.sin(a) * r - 4.5)
      o.rotation.set(0, -a, Math.sin(a * 3 + s.r) * 0.12, 'YXZ'); o.scale.setScalar(s.s); o.updateMatrix(); ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />
}

/** Jellyfish of the twilight zone. The pulse, trailing arms and inner light are all in the vertex and fragment shaders. */
export function Jellies() {
  const { geo, mat } = useMemo(() => {
    const parts: THREE.BufferGeometry[] = []
    const tag = (g: THREE.BufferGeometry, kind: number, along: (i: number) => number, id = 0) => {
      const f = g.index ? g : g, n = f.attributes.position.count, a = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) a.set([kind, along(i), id], i * 3)
      f.setAttribute('aP', new THREE.BufferAttribute(a, 3)); parts.push(f)
    }
    // bell: outer dome folding under to a lip
    const prof: THREE.Vector2[] = []
    for (let i = 0; i <= 26; i++) { const a = (i / 26) * 1.95; prof.push(new THREE.Vector2(Math.sin(Math.min(a, 1.75)) * (a > 1.6 ? 1 - (a - 1.6) * 0.35 : 1), Math.cos(a) * 0.78)) }
    const bell = new THREE.LatheGeometry(prof, 72), bp = bell.attributes.position; tag(bell, 0, (i) => 1 - (bp.getY(i) + 0.3) / 1.08)
    const inner = new THREE.SphereGeometry(0.42, 28, 18); inner.scale(1, 0.6, 1); inner.translate(0, 0.28, 0); tag(inner, 1, () => 0)
    for (let k = 0; k < 5; k++) { // frilled oral arms
      const g = new THREE.PlaneGeometry(0.3, 3.1, 8, 90), p = g.attributes.position, a = (k / 5) * 6.283
      const along = new Float32Array(p.count)
      for (let i = 0; i < p.count; i++) {
        const s = 0.5 - p.getY(i) / 3.1, e = p.getX(i); along[i] = s
        const fr = Math.sin(s * 38 + k * 2) * Math.abs(e) * 0.75
        const x = 0.13 + fr, z = e * (1 - s * 0.55); p.setXYZ(i, Math.cos(a) * x - Math.sin(a) * z, 0.1 - s * 3.1, Math.sin(a) * x + Math.cos(a) * z)
      }
      g.computeVertexNormals(); tag(g, 2, (i) => along[i], k)
    }
    for (let k = 0; k < 26; k++) { // hair-fine marginal tentacles
      const g = new THREE.PlaneGeometry(0.014, 1, 1, 40), p = g.attributes.position, a = (k / 26) * 6.283, len = 3 + ((k * 7) % 5) * 0.55
      const along = new Float32Array(p.count)
      for (let i = 0; i < p.count; i++) { const s = 0.5 - p.getY(i), e = p.getX(i); along[i] = s; p.setXYZ(i, Math.cos(a) * 0.93 - Math.sin(a) * e, -0.18 - s * len, Math.sin(a) * 0.93 + Math.cos(a) * e) }
      tag(g, 3, (i) => along[i], k)
    }
    const geo = mergeGeometries(parts); parts.forEach((g) => g.dispose())
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U },
      vertexShader: /* glsl */ `attribute vec3 aP; uniform float uTime; varying vec3 vN,vW,vK; varying float vAng, vPulse;
        void main(){ float id=float(gl_InstanceID)*2.3; float ph=uTime*1.15+id; float pulse=pow(.5+.5*sin(ph),2.); vec3 p=position;
          if(aP.x<1.5){ float s=clamp(aP.y,0.,1.); float lag=pow(.5+.5*sin(ph-s*1.1),2.); p.xz*=1.-.24*lag*s; p.y*=1.+.1*pulse; p.y-=.05*s*lag; }
          else { float s=aP.y; float w=s*s*(aP.x>2.5?.55:.34); p.xz*=mix(1.-.22*pulse,1.,s);
            p.x+=sin(uTime*.8-s*4.6+id+aP.z*.7)*w; p.z+=cos(uTime*.66-s*4.1+id+aP.z*1.3)*w; p.y+=sin(ph-s*3.)*.09*s; }
          vec4 w4=instanceMatrix*vec4(p,1.); vW=(modelMatrix*w4).xyz; vN=normalize(mat3(instanceMatrix)*normal); vK=aP; vAng=atan(position.z,position.x); vPulse=pulse; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vN,vW,vK; varying float vAng,vPulse; uniform float uDensity,uSun,uTime; ${LAMP}
        void main(){ vec3 v=normalize(cameraPosition-vW); float d=length(cameraPosition-vW); float fr=pow(1.-abs(dot(normalize(vN),v)),2.2);
          vec3 c;
          if(vK.x<.5){ float s=vK.y; float ribs=pow(.5+.5*cos(vAng*16.),14.)*smoothstep(.12,.5,s); float lip=smoothstep(.86,1.02,s);
            float spots=smoothstep(.72,.9,sin(vAng*32.)*sin(s*46.))*.12;
            c=vec3(.16,.50,.95)*(fr*.75+.035)+vec3(.38,.78,1.)*(ribs*.10+spots*.5)+vec3(.55,.9,1.)*lip*.28; }
          else if(vK.x<1.5){ float lobes=pow(abs(cos(vAng*2.)),3.); c=vec3(.42,.80,1.)*(fr*.35+.12+lobes*.24)*(.8+.5*vPulse); }
          else if(vK.x<2.5){ c=vec3(.34,.70,1.)*(.10+fr*.28)*(1.-vK.y*.85); }
          else { c=vec3(.45,.82,1.)*.17*(1.-vK.y)*(.6+.9*pow(.5+.5*sin(vK.y*34.-uTime*2.6+vK.z),6.)); }
          c*=.62+uSun*.5+lampAt(vW)*4.; c*=exp(-d*uDensity*1.25)*smoothstep(2.5,7.,d);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    return { geo, mat }
  }, [])
  const ref = useRef<THREE.InstancedMesh>(null!)
  const spots = useMemo(() => [
    // x, y, z, scale, lean
    [3.4, -20.5, -3.2, 0.95, 0.22], [-4.6, -23, 5.6, 0.7, -0.3], [6.6, -26, 3.4, 1.25, 0.12], [-3.4, -28.6, -5.2, 0.85, -0.2],
    [2.4, -31.5, 8.2, 0.6, 0.3], [-8.4, -30, -1.4, 1.5, 0.1], [9.5, -34.5, -6, 1.1, -0.15], [-6.2, -18, -9, 1.2, 0.2],
  ], [])
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame(({ clock }) => {
    ref.current.visible = S.y < -5 && S.y > -46
    if (!ref.current.visible) return
    const t = clock.elapsedTime
    spots.forEach(([x, y, z, s, l], i) => {
      o.position.set(x + Math.sin(t * 0.07 + i) * 0.7, y + Math.sin(t * 0.12 + i * 2) * 0.6 + Math.sin(t * 1.15 + i * 2.3 - 0.9) * 0.08, z + Math.cos(t * 0.06 + i) * 0.7)
      o.rotation.set(l, i, l * 0.7 + Math.sin(t * 0.2 + i) * 0.06); o.scale.setScalar(s); o.updateMatrix(); ref.current.setMatrixAt(i, o.matrix)
    })
    ref.current.instanceMatrix.needsUpdate = true
  })
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  return <instancedMesh ref={ref} args={[geo, mat, spots.length]} frustumCulled={false} renderOrder={2} />
}
