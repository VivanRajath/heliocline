import * as THREE from 'three'
import { WATER } from './water'

/**
 * The light an object under water would really be surrounded by: a bright rippled
 * window overhead, blue all round, darkness below. Rendered once in HDR, used both
 * as image-based lighting and for the glass sphere's own reflections.
 */
export function makeEnvironment(gl: THREE.WebGLRenderer) {
  const rt = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, depthBuffer: false })
  rt.texture.mapping = THREE.EquirectangularReflectionMapping
  rt.texture.wrapS = THREE.RepeatWrapping
  const mat = new THREE.ShaderMaterial({
    depthTest: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `varying vec2 vUv; ${WATER}
      float box(vec3 d, vec3 c, vec3 rt, vec2 s){ c=normalize(c); rt=normalize(rt); vec3 up=cross(c,rt); float k=dot(d,c); if(k<=0.) return 0.;
        vec2 p=vec2(dot(d,rt),dot(d,up))/k; vec2 q=smoothstep(s,s*.72,abs(p)); return q.x*q.y; }
      void main(){
        float a=(vUv.x-.5)*6.2831853, e=(vUv.y-.5)*3.1415927; vec3 d=vec3(cos(e)*cos(a), sin(e), cos(e)*sin(a));
        vec3 c = waterColor(vec3(.02,.11,.34), d);
        vec2 p = d.xz/max(d.y,.05); float w = sin(p.x*7.+sin(p.y*5.)*1.6)*sin(p.y*6.+sin(p.x*4.)*1.8);
        c += vec3(.45,.82,1.)*smoothstep(.62,.8,d.y+.025*w)*(2.+.5*w);
        c += vec3(.8,.93,1.)*6.*box(d, vec3(-1.,.55,.7), vec3(.6,0.,.9), vec2(.16,.62));
        c += vec3(.35,.66,1.)*4.*box(d, vec3(1.,.25,-.5), vec3(.5,0.,1.), vec2(.1,.8));
        c += vec3(.5,.8,1.)*2.2*box(d, vec3(.7,.5,1.), vec3(1.,0.,-.7), vec2(.7,.07));
        gl_FragColor = vec4(c,1.);
      }`,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false
  const prev = gl.getRenderTarget(), tm = gl.toneMapping; gl.toneMapping = THREE.NoToneMapping
  gl.setRenderTarget(rt); gl.render(quad, new THREE.Camera()); gl.setRenderTarget(prev)
  const pm = new THREE.PMREMGenerator(gl), lit = pm.fromEquirectangular(rt.texture)
  pm.dispose(); mat.dispose(); quad.geometry.dispose(); gl.toneMapping = tm
  return { equirect: rt.texture, pmrem: lit.texture, dispose: () => { rt.dispose(); lit.dispose() } }
}
