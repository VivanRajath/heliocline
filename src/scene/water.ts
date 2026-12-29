import * as THREE from 'three'

/** Uniforms shared by every material in the world. One write per frame updates all of them. */
export const U = {
  uTime: { value: 0 },
  uSun: { value: 1 },
  uCaustics: { value: null as THREE.Texture | null },
  uFog: { value: new THREE.Color() },
  uDensity: { value: 0.04 },
  uLampPos: { value: new THREE.Vector3() },
  uLampDir: { value: new THREE.Vector3(0, 0, 1) },
  uLamp: { value: 0 },
  uPx: { value: 1 },
}

export const SUN_DIR = new THREE.Vector3(0.34, 0.9, -0.28).normalize()
const sunGLSL = `vec3(${SUN_DIR.toArray().map((n) => n.toFixed(4)).join(',')})`

export const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }
`

/** Colour of open water in a view direction. Fog and backdrop share it, so distant silhouettes dissolve instead of cutting out. */
export const WATER = /* glsl */ `
vec3 waterColor(vec3 base, vec3 dir){
  float up = dir.y;
  float g = mix(.16, 1., smoothstep(-1., .15, up));
  g += 1.1 * pow(max(up, 0.), 1.6);
  float s = max(dot(dir, ${sunGLSL}), 0.);
  g += .75 * pow(s, 4.) + .9 * pow(s, 18.);
  return base * g;
}
`

/**
 * Replace three's flat fog with directional water colour, plus the way sea water
 * actually eats light: red goes first, blue last.
 */
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
varying float vFogDepth; varying vec3 vFogDir;
#endif`
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
vFogDepth = length(mvPosition.xyz);
vFogDir = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;
#endif`
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogDir; uniform float fogDensity;
${WATER}
#endif`
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{
  float od = fogDensity * vFogDepth;
  gl_FragColor.rgb *= exp(-od * vec3(1.25, .38, .16));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, waterColor(fogColor, normalize(vFogDir)), 1. - exp(-od * od));
}
#endif`

/** Project animated caustics down through a material, only where it faces the sun. */
export function withCaustics<T extends THREE.Material>(mat: T, strength = 1): T {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uCaustics = U.uCaustics
    s.uniforms.uSun = U.uSun
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCw; varying vec3 vCn;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        { vec4 cw = vec4(transformed, 1.); vec3 cn = objectNormal;
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw; cn = mat3(instanceMatrix) * cn;
        #endif
        vCw = (modelMatrix * cw).xyz; vCn = mat3(modelMatrix) * cn; }`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCw; varying vec3 vCn; uniform sampler2D uCaustics; uniform float uSun;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 L = ${sunGLSL};
          vec2 cuv = (vCw.xz - L.xz / L.y * vCw.y) * .19;
          float c = texture2D(uCaustics, cuv).r;
          float k = max(dot(normalize(vCn), L), 0.) * uSun * uSun;
          reflectedLight.directDiffuse += material.diffuseColor * vec3(.62,.9,1.) * c * k * ${(2.4 * strength).toFixed(2)};
          reflectedLight.directSpecular += vec3(.5,.8,1.) * c * k * ${(0.18 * strength).toFixed(2)}; }`)
  }
  mat.customProgramCacheKey = () => 'caustics' + strength
  return mat
}

/** Renders the caustic pattern once per frame into a small tiling texture. */
export class CausticsPass {
  private rt = new THREE.WebGLRenderTarget(256, 256, {
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false, type: THREE.HalfFloatType,
  })
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uTime;
      void main(){
        float t = uTime * .55 + 23.;
        vec2 p = mod(vUv * 6.28318, 6.28318) - 250.; vec2 i = p; float c = 1.;
        for(int n=0;n<5;n++){ float k = t * (1. - 3.5/float(n+1));
          i = p + vec2(cos(k-i.x)+sin(k+i.y), sin(k-i.y)+cos(k+i.x));
          c += 1./length(vec2(p.x/(sin(i.x+k)/.005), p.y/(cos(i.y+k)/.005))); }
        c = 1.17 - pow(c/5., 1.4);
        gl_FragColor = vec4(vec3(min(pow(abs(c), 8.), 3.)), 1.);
      }`,
  })
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
  constructor() { this.quad.frustumCulled = false; this.scene.add(this.quad); U.uCaustics.value = this.rt.texture }
  render(gl: THREE.WebGLRenderer) {
    const prev = gl.getRenderTarget()
    gl.setRenderTarget(this.rt); gl.render(this.scene, this.cam); gl.setRenderTarget(prev)
  }
  dispose() { this.rt.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); U.uCaustics.value = null }
}
