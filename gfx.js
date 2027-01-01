// Qo'shimcha grafika: shovqin, normal/roughness/AO, SSS, suvdagi aks, zarralar, fara nuri
import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export const fx = { on: { value: 1 }, speed: 0, quality: 'O‘rta' };

const NOISE = `
float gH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
  return mix(mix(mix(gH(i), gH(i+vec3(1,0,0)), f.x), mix(gH(i+vec3(0,1,0)), gH(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(gH(i+vec3(0,0,1)), gH(i+vec3(1,0,1)), f.x), mix(gH(i+vec3(0,1,1)), gH(i+vec3(1,1,1)), f.x), f.y), f.z); }`;

// s: rang dog'lari, bump: relyef, rough: g'adir-budurlik, scale: donacha o'lchami, ao: pastki soya, sss: barg nuri
export function surface(m, { s = .12, bump = .02, rough = .25, scale = 3, ao = 0, sss = 0 } = {}) {
  if (!m.isMeshStandardMaterial || m.userData.gfx) return;
  m.userData.gfx = 1;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.uniforms.uFx = fx.on;
    sh.vertexShader = 'varying vec3 gW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const f = v => v.toFixed(3);
    sh.fragmentShader = 'uniform float uFx; varying vec3 gW;' + NOISE + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
float gFade = uFx * (1. - smoothstep(25., 70., length(vViewPosition)));
float gG = gN(gW * ${f(scale)}) * .6 + gN(gW * ${f(scale * 4)}) * .4;
float gB = gN(gW * .18);
diffuseColor.rgb *= 1. + uFx * ${f(s)} * ((gG - .5) * 1.4 * step(.001, gFade) + (gB - .5));
diffuseColor.rgb *= 1. - uFx * ${f(ao)} * (1. - smoothstep(0., 2.6, gW.y));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + uFx * ${f(rough)} * (gB - .62), .08, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (gFade > .001) {
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
  float det = dot(px, r1), h = gG * ${f(bump)} * gFade;
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#if NUM_DIR_LIGHTS > 0
totalEmissiveRadiance += uFx * ${f(sss)} * diffuseColor.rgb * directionalLights[0].color * (.25 + pow(max(dot(normalize(vViewPosition), directionalLights[0].direction), 0.), 3.));
#endif`);
  };
  m.customProgramCacheKey = () => key + 'gfx' + [s, bump, rough, scale, ao, sss];
  m.needsUpdate = true;
}

export function dressCity(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      const n = m.name || '';
      if (/water|sky|glass|window/i.test(n)) continue;
      if (/road/i.test(n)) surface(m, { s: .3, bump: .025, rough: .5, scale: 5 });
      else if (/pave|ground/i.test(n)) surface(m, { s: .22, bump: .03, scale: 2.5 });
      else if (/leaf|green/i.test(n)) surface(m, { s: .25, bump: .05, scale: 2, sss: .25 });
      else if (!/line/i.test(n)) surface(m, { s: .1, bump: .012, scale: 3, ao: .3 });
    }
  });
}

// kanal suvida haqiqiy aks (faqat "Yuqori")
export function waterMirror(root) {
  let src = null; root.updateMatrixWorld(true);
  root.traverse(o => { if (o.isMesh && /water/i.test(o.material.name || '')) src = o; });
  if (!src) return;
  const p = src.geometry.attributes.position, ix = src.geometry.index, v = new T.Vector3(), pos = [];
  const toRoot = root.matrixWorld.clone().invert().multiply(src.matrixWorld), tri = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
    tri.forEach((q, k) => q.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(toRoot));
    if (Math.max(...tri.map(q => q.y)) - Math.min(...tri.map(q => q.y)) < .3) for (const q of tri) pos.push(q.x, -q.z, q.y - .4 + .015);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  const shader = { ...Reflector.ReflectorShader, fragmentShader: Reflector.ReflectorShader.fragmentShader.replace('blendOverlay( base.rgb, color ), 1.0', 'mix( color, base.rgb, .65 ), .6') };
  const m = new Reflector(g, { textureWidth: 512, textureHeight: 512, color: 0x2a5a70, shader });
  m.material.transparent = true; m.material.depthWrite = false;
  m.rotation.x = -Math.PI / 2; m.position.y = .4; m.userData.mirror = true;
  m.userData.noShadow = true; root.add(m);
  return m;
}

// zarralar (chang, barg, tutun) va fara nurining hajmi
export function makeAir(scene, car) {
  const N = 260, pos = new Float32Array(N * 3), pts = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: 0xffe3a8, size: .07, transparent: true, opacity: .7, depthWrite: false }));
  pts.geometry.setAttribute('position', new T.BufferAttribute(pos, 3)); pts.frustumCulled = false; scene.add(pts);
  for (let i = 0; i < N * 3; i++) pos[i] = Math.random() * 30 - 15;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff9'); gr.addColorStop(1, '#fff0'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c);
  const smoke = Array.from({ length: 16 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: tex, color: 0x9aa0a8, transparent: true, depthWrite: false })); s.visible = false; s.userData.t = 9; scene.add(s); return s; });
  const beamMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
    vertexShader: 'varying float vL; void main(){ vL = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float vL; void main(){ gl_FragColor = vec4(1., .93, .75, .16 * vL * vL); }' });
  const cone = new T.CylinderGeometry(.09, 1.1, 8, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 4);
  const beams = [-.62, .62].map(x => { const b = new T.Mesh(cone, beamMat); b.position.set(x, .68, 2.05); b.rotation.x = .05; b.userData.noShadow = true; car.add(b); return b; });
  let next = 0, k = 0;
  const back = new T.Vector3();
  return (dt, { x, y, z, speed, lights, hub }) => {
    const on = !hub && fx.on.value > 0;
    pts.visible = on; for (const b of beams) b.visible = on && lights;
    if (!on) { for (const s of smoke) s.visible = false; return; }
    pts.position.set(x, y, z);
    for (let i = 0; i < N; i++) {
      const j = i * 3; pos[j] += dt * (.4 + Math.sin(i) * .2); pos[j + 1] -= dt * (.12 + (i % 7) * .03);
      if (pos[j] > 15) pos[j] -= 30; if (pos[j + 1] < 0) pos[j + 1] += 7;
    }
    pts.geometry.attributes.position.needsUpdate = true;
    if ((next -= dt) <= 0 && Math.abs(speed) < 25) {
      next = .09; const s = smoke[k++ % smoke.length];
      back.set(.45, .35, -2.15).applyMatrix4(car.matrixWorld); s.position.copy(back); s.userData.t = 0;
    }
    for (const s of smoke) { const t = s.userData.t += dt; s.visible = t < 1; s.position.y += dt * .5; s.scale.setScalar(.18 + t * .9); s.material.opacity = Math.max(0, .35 * (1 - t)); }
  };
}
