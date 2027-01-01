// Osmon, kun-tun almashishi, soyalar, ob-havo, shamolda qimirlaydigan daraxt-o'tlar, film effekti.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { fx } from './gfx.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const DAY_SEC = 300, NIGHT_SEC = 300; // har 5 daqiqada kun <-> tun
const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// quyosh balandligi (gradus): ufq yaqinida sekin o'zgaradi, shuning uchun tong va shom cho'ziladi
export function sunElevation(t) {
  const cyc = DAY_SEC + NIGHT_SEC, x = ((t % cyc) + cyc) % cyc;
  const s = x < DAY_SEC ? Math.sin(Math.PI * x / DAY_SEC) : -Math.sin(Math.PI * (x - DAY_SEC) / NIGHT_SEC);
  return Math.sign(s) * Math.abs(s) ** 1.5 * 62;
}

//            balandlik, osmon tepasi, ufq, quyosh rangi
const KEYS = [
  [-30, 0x050b1f, 0x17213c, 0x9db4e6],
  [-8, 0x122052, 0x3a4674, 0x9db4e6],
  [0, 0x284478, 0xd9784a, 0xff7a3a],
  [9, 0x3f6fb5, 0xf2b880, 0xffb56b],
  [28, 0x3d7fd0, 0xbcd6ee, 0xfff0d8],
  [70, 0x2f6fc4, 0xb4d0ea, 0xfff6e8]
].map(k => [k[0], new T.Color(k[1]), new T.Color(k[2]), new T.Color(k[3])]);

export const WEATHER = {
  clear: { cover: .25, fog: 1, rain: 0, snow: 0, wind: .6 },
  cloudy: { cover: .75, fog: .85, rain: 0, snow: 0, wind: 1.1 },
  rain: { cover: .95, fog: .55, rain: 1, snow: 0, wind: 1.7 },
  fog: { cover: .6, fog: .22, rain: 0, snow: 0, wind: .3 },
  snow: { cover: .85, fog: .55, rain: 0, snow: 1, wind: .8 }
};

export const windU = { uTime: { value: 0 }, uWind: { value: 1 } };
function windPatch(mat, amp, byHeight) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, windU);
    sh.vertexShader = 'uniform float uTime; uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{ vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  float ph = wp.x * .31 + wp.z * .23;
  float w = ${amp.toFixed(3)} * uWind * (sin(uTime * 1.6 + ph) + .4 * sin(uTime * 3.7 + ph * 2.7 + wp.y * 1.3)) / length(modelMatrix[0].xyz);
  ${byHeight ? 'w *= clamp(position.y, 0.0, 1.0) * clamp(position.y, 0.0, 1.0);' : ''}
  transformed.x += w; transformed.z += w * .6; }`);
  };
  mat.customProgramCacheKey = () => 'wind' + amp + byHeight;
  mat.needsUpdate = true;
  return mat;
}

function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function createEnv({ R, scene, cam, sun, hemi }) {
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  let quality = 'O‘rta', clock = 45, shown = 45, timeMode = 'auto', weatherMode = 'auto', nextChange = 200, cur = { ...WEATHER.clear }, kind = 'clear', envK = 1, envAt = 0, night = 0;
  const snowSpeed = 1.4;

  // ---------- osmon ----------
  const skyU = { top: { value: new T.Color() }, hor: { value: new T.Color() }, sunCol: { value: new T.Color() }, sunDir: { value: new T.Vector3(0, 1, 0) }, cover: { value: .3 }, night: { value: 0 }, uTime: windU.uTime };
  const sky = new T.Mesh(new T.SphereGeometry(600, 32, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, hor, sunCol, sunDir; uniform float cover, night, uTime; varying vec3 vD;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=.5; } return s; }
void main(){
  vec3 d = normalize(vD); float up = max(d.y, 0.);
  vec3 col = mix(hor, top, pow(up, .55));
  float sd = max(dot(d, sunDir), 0.);
  col += sunCol * (pow(sd, 6.) * .18 + pow(sd, 64.) * .35) * (1. - night);
  col += sunCol * smoothstep(.9994, .9997, sd) * mix(9., 1.6, night) * (1. - cover * .85);
  if (night > .01) {
    vec3 c = floor(d * 260.); float s = fract(sin(dot(c, vec3(12.99,78.23,37.71))) * 43758.5);
    col += vec3(step(.9972, s)) * night * (1. - cover) * smoothstep(0., .2, d.y) * (.6 + .4 * sin(uTime * 2. + s * 90.));
  }
  if (d.y > .01) {
    vec2 p = d.xz / (d.y + .12) * 1.6 + vec2(uTime * .008, uTime * .003);
    float dens = smoothstep(1. - cover, 1.25 - cover * .55, fbm(p) + .08 * cover);
    vec3 cloud = mix(vec3(.96), vec3(.42,.45,.52), smoothstep(.55, 1., cover)) * mix(1., .09, night);
    cloud += sunCol * pow(sd, 8.) * .3 * (1. - night);
    cloud = mix(cloud, hor, .25);
    col = mix(col, cloud, dens * smoothstep(.01, .16, d.y));
  }
  col = mix(col, hor, smoothstep(.06, -.02, d.y));
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // ---------- soyalar ----------
  sun.castShadow = true;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 220;
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .035;
  scene.add(sun.target);
  function shadowSize(n, half) {
    if (sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; }
    const c = sun.shadow.camera;
    if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.updateProjectionMatrix(); }
  }
  function shadowize(root) {
    root.traverse(o => {
      if (!o.isMesh || o.userData.noShadow) return;
      const m = [].concat(o.material)[0];
      o.castShadow = !(m.transparent && m.opacity < .9) && m.visible && !/water|sea|sky|shadow/i.test(o.name + m.name);
      o.receiveShadow = true;
    });
  }
  function windify(root) {
    const done = new Set();
    root.traverse(o => {
      for (const m of [].concat(o.material || [])) {
        if (done.has(m)) continue; done.add(m);
        const amp = /grass/i.test(m.name) ? .05 : /tree(?!.*trunk)|hedge|leaf|leaves|foliage|bush|palm/i.test(m.name) ? .045 : 0;
        if (amp) windPatch(m, amp, false);
      }
    });
  }

  // ---------- yomg'ir va qor ----------
  const RN = 2400, rainPos = new Float32Array(RN * 6), rainBase = new Float32Array(RN * 3).map((_, i) => i % 3 === 1 ? Math.random() * 22 : Math.random() * 44 - 22);
  const rainGeo = new T.BufferGeometry(); rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
  const rain = new T.LineSegments(rainGeo, new T.LineBasicMaterial({ color: 0xaebfd4, transparent: true, opacity: .42, depthWrite: false }));
  const SN = 2000, snowPos = new Float32Array(SN * 3).map((_, i) => i % 3 === 1 ? Math.random() * 20 : Math.random() * 40 - 20);
  const snowGeo = new T.BufferGeometry(); snowGeo.setAttribute('position', new T.BufferAttribute(snowPos, 3));
  const flake = canvasTex(32, g => { const q = g.createRadialGradient(16, 16, 0, 16, 16, 15); q.addColorStop(0, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); });
  const snow = new T.Points(snowGeo, new T.PointsMaterial({ map: flake, size: .13, transparent: true, depthWrite: false }));
  rain.frustumCulled = snow.frustumCulled = false; rain.visible = snow.visible = false; scene.add(rain, snow);
  const rainSound = new Audio('sounds/rain.mp3'); rainSound.loop = true; rainSound.volume = 0;

  function precip(dt, show) {
    rain.visible = show && cur.rain > .03; snow.visible = show && cur.snow > .03;
    const t = windU.uTime.value;
    if (rain.visible) {
      const n = Math.round(RN * cur.rain * (quality === 'Past' ? .35 : 1));
      rainGeo.setDrawRange(0, n * 2);
      for (let i = 0; i < n; i++) {
        let y = rainBase[i * 3 + 1] - 19 * dt; if (y < 0) y += 22; rainBase[i * 3 + 1] = y;
        const x = rainBase[i * 3], z = rainBase[i * 3 + 2];
        rainPos.set([x, y, z, x + .05 * cur.wind, y + .5, z + .03 * cur.wind], i * 6);
      }
      rain.position.set(cam.position.x, cam.position.y - 9, cam.position.z); rainGeo.attributes.position.needsUpdate = true;
    }
    if (snow.visible) {
      const n = Math.round(SN * cur.snow * (quality === 'Past' ? .35 : 1));
      snowGeo.setDrawRange(0, n);
      for (let i = 0; i < n; i++) {
        snowPos[i * 3] += Math.sin(t * .9 + i) * .5 * dt + cur.wind * .3 * dt;
        let y = snowPos[i * 3 + 1] - snowSpeed * dt; if (y < 0) y += 20; snowPos[i * 3 + 1] = y;
        if (snowPos[i * 3] > 20) snowPos[i * 3] -= 40;
      }
      snow.position.set(cam.position.x, cam.position.y - 8, cam.position.z); snowGeo.attributes.position.needsUpdate = true;
    }
  }

  // ---------- Maydon bezaklari ----------
  const arena = new T.Group(); scene.add(arena);
  const colliders = [];
  const HALF = 250;
  let wetMat = null, grassMesh = null;
  const lampMat = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xffdfa8, emissiveIntensity: 0 });
  const lampSpots = [];
  const lights = [0, 1, 2, 3].map(() => { const l = new T.PointLight(0xffd8a0, 0, 26, 1.4); scene.add(l); return l; });

  function buildArena(ground) {
    wetMat = ground;
    const concrete = new T.MeshStandardMaterial({ roughness: .9, map: canvasTex(128, g => { g.fillStyle = '#a9a9a4'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 1500; i++) { const v = 140 + rnd() * 60 | 0; g.fillStyle = `rgb(${v},${v},${v - 6})`; g.fillRect(rnd() * 128, rnd() * 128, 2, 2); } g.fillStyle = '#777'; g.fillRect(0, 0, 3, 128); }, [125, 1]) });
    for (const [x, z, w, d] of [[0, -HALF + 2, HALF * 2, .5], [0, HALF - 2, HALF * 2, .5], [-HALF + 2, 0, .5, HALF * 2], [HALF - 2, 0, .5, HALF * 2]]) {
      const m = new T.Mesh(new T.BoxGeometry(w, 1.1, d), concrete); m.position.set(x, .55, z); arena.add(m);
    }

    // gazon orolchalari
    const soil = new T.MeshStandardMaterial({ color: 0x3d5a2a, roughness: 1 });
    const islands = [[-17, 27, 22, 5], [17, 27, 22, 5], [-17, -27, 22, 5], [17, -27, 22, 5], [-48, 0, 5, 36], [48, 0, 5, 36], [0, 122, 60, 7]];
    for (const [x, z, w, d] of islands) {
      const bed = new T.Mesh(new T.BoxGeometry(w, .08, d), soil); bed.position.set(x, .02, z); arena.add(bed);
      for (const [dx, dz, cw, cd] of [[0, -d / 2, w + .3, .25], [0, d / 2, w + .3, .25], [-w / 2, 0, .25, d], [w / 2, 0, .25, d]]) {
        const curb = new T.Mesh(new T.BoxGeometry(cw, .14, cd), concrete); curb.position.set(x + dx, .07, z + dz); arena.add(curb);
      }
    }
    // o't: har bir tig' shamolda egiladi
    const blade = new T.BufferGeometry();
    blade.setAttribute('position', new T.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, -.3, .55, .05, .5, 0, 0, .3, .55, .05, -.3, .55, .05, -.3, .55, .05, .3, .55, .05, 0, 1, .18], 3));
    blade.computeVertexNormals();
    const bladeMat = windPatch(new T.MeshLambertMaterial({ side: 2 }), .16, true);
    const area = islands.reduce((a, i) => a + i[2] * i[3], 0), GN = 26000;
    grassMesh = new T.InstancedMesh(blade, bladeMat, GN);
    const M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), s = new T.Vector3(), col = new T.Color();
    // aralashtirib joylanadi: past sifatda soni kamaytirilsa ham har yerda o't qoladi
    for (let i = 0; i < GN; i++) {
      let r = rnd() * area, is = islands[0];
      for (const k of islands) { if ((r -= k[2] * k[3]) <= 0) { is = k; break; } }
      p.set(is[0] + (rnd() - .5) * (is[2] - .4), .05, is[1] + (rnd() - .5) * (is[3] - .4));
      q.setFromEuler(e.set((rnd() - .5) * .4, rnd() * 6.28, (rnd() - .5) * .4));
      s.set(.035 + rnd() * .02, .2 + rnd() * .22, .2);
      grassMesh.setMatrixAt(i, M.compose(p, q, s));
      grassMesh.setColorAt(i, col.setHSL(.24 + rnd() * .08, .45 + rnd() * .2, .24 + rnd() * .18));
    }
    grassMesh.userData.noShadow = true; grassMesh.receiveShadow = true; grassMesh.frustumCulled = false; arena.add(grassMesh);

    // daraxtlar
    const spots = [];
    for (const [x, z, w, d] of islands) {
      const long = Math.max(w, d), n = Math.max(2, Math.round(long / 11));
      for (let i = 0; i < n; i++) { const k = (i + .5) / n - .5; spots.push([x + (w >= d ? k * w : 0), z + (d > w ? k * d : 0), .85 + rnd() * .4, true]); }
    }
    for (let i = 0; i < 112; i++) {
      const side = i % 4, t = -HALF + (Math.floor(i / 4) + .5) * (HALF * 2 / 28) + (rnd() - .5) * 8, edge = HALF + 6 + rnd() * 8;
      const at = [[t, -edge], [t, edge], [-edge, t], [edge, t]][side];
      spots.push([at[0], at[1], 1.1 + rnd() * .7, false]);
    }
    const leafTex = canvasTex(128, g => {
      for (let i = 0; i < 46; i++) {
        const x = 20 + rnd() * 88, y = 20 + rnd() * 88;
        g.save(); g.translate(x, y); g.rotate(rnd() * 6.28);
        g.fillStyle = `hsl(${82 + rnd() * 38},${40 + rnd() * 25}%,${24 + rnd() * 22}%)`;
        g.beginPath(); g.ellipse(0, 0, 12, 5.5, 0, 0, 7); g.fill(); g.restore();
      }
    });
    const leafMat = windPatch(new T.MeshLambertMaterial({ map: leafTex, alphaTest: .5, side: 2 }), .11, false);
    const depthMat = windPatch(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: leafTex, alphaTest: .5 }), .11, false);
    const bark = new T.MeshStandardMaterial({ color: 0x5d4330, roughness: 1 });
    const trunk = new T.InstancedMesh(new T.CylinderGeometry(.14, .26, 3.4, 8), bark, spots.length);
    const limb = new T.InstancedMesh(new T.CylinderGeometry(.05, .11, 1.8, 6), bark, spots.length * 4);
    const near = spots.filter(s => s[3]).length, total = near * 420 + (spots.length - near) * 90;
    const leaves = new T.InstancedMesh(new T.PlaneGeometry(1, 1), leafMat, total);
    leaves.customDepthMaterial = depthMat; leaves.frustumCulled = false;
    let li = 0;
    spots.forEach(([x, z, k, island], i) => {
      trunk.setMatrixAt(i, M.compose(p.set(x, 1.7 * k, z), q.identity(), s.setScalar(k)));
      for (let b = 0; b < 4; b++) {
        const a = b * 1.57 + rnd(), tilt = .55 + rnd() * .3;
        q.setFromEuler(e.set(Math.cos(a) * tilt, 0, -Math.sin(a) * tilt));
        limb.setMatrixAt(i * 4 + b, M.compose(p.set(x + Math.sin(a) * .5 * k, (3.3 + b * .15) * k, z + Math.cos(a) * .5 * k), q, s.setScalar(k)));
      }
      const count = island ? 420 : 90;
      for (let j = 0; j < count; j++) {
        const th = rnd() * 6.28, ph = Math.acos(2 * rnd() - 1), r = Math.cbrt(rnd());
        p.set(x + Math.sin(ph) * Math.cos(th) * r * 2.3 * k, (4.5 + Math.cos(ph) * r * 1.7) * k, z + Math.sin(ph) * Math.sin(th) * r * 2.3 * k);
        q.setFromEuler(e.set((rnd() - .5) * 2, rnd() * 6.28, (rnd() - .5) * 2));
        leaves.setMatrixAt(li, M.compose(p, q, s.setScalar((island ? .55 : 1.25) * k)));
        const light = .72 + .28 * clamp01(Math.cos(ph) * r + .5);
        leaves.setColorAt(li++, col.setRGB(light, light, light));
      }
      if (island) colliders.push({ x, z, r: .28 * k, y: 0 });
    });
    arena.add(trunk, limb, leaves);

    // ko'cha chiroqlari
    const metal = new T.MeshStandardMaterial({ color: 0x3b4148, metalness: .7, roughness: .45 });
    for (const x of [-30, 30]) for (const z of [-100, -60, -20, 20, 60, 100]) {
      const pole = new T.Mesh(new T.CylinderGeometry(.09, .14, 7, 10), metal); pole.position.set(x, 3.5, z);
      const arm = new T.Mesh(new T.BoxGeometry(1.6, .09, .09), metal); arm.position.set(x - Math.sign(x) * .75, 6.95, z);
      const head = new T.Mesh(new T.BoxGeometry(.7, .16, .34), lampMat); head.position.set(x - Math.sign(x) * 1.6, 6.9, z);
      head.userData.noShadow = true; arena.add(pole, arm, head);
      lampSpots.push(new T.Vector3(x - Math.sign(x) * 1.6, 6.6, z));
      colliders.push({ x, z, r: .14, y: 0 });
    }

    // uzoqdagi tog'lar
    const hillMat = new T.MeshLambertMaterial({ color: 0x55684f });
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * 6.28 + rnd() * .15, d = 430 + rnd() * 90, h = 30 + rnd() * 60;
      const m = new T.Mesh(new T.ConeGeometry(60 + rnd() * 70, h, 9, 3), hillMat);
      const at = m.geometry.attributes.position;
      for (let v = 0; v < at.count; v++) if (at.getY(v) < h / 2 - 1) at.setX(v, at.getX(v) + Math.sin(at.getZ(v) * .2 + i) * 9);
      m.geometry.computeVertexNormals();
      m.position.set(Math.sin(a) * d, h / 2 - 3, Math.cos(a) * d); m.userData.noShadow = true; arena.add(m);
    }
    shadowize(arena);
    return arena;
  }

  // ---------- film effekti ----------
  let composer = null, bloom = null, size = '', grade = null;
  const sunP = new T.Vector3();
  function makeComposer() {
    const rt = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 });
    composer = new EffectComposer(R, rt);
    composer.addPass(new RenderPass(scene, cam));
    bloom = new UnrealBloomPass(new T.Vector2(256, 256), .2, .45, .92);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.addPass(grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uSun: { value: new T.Vector2() }, uRay: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uBlur, uRay; uniform vec2 uSun; varying vec2 vUv;
void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
  vec2 d = vUv - vec2(.5, .52); float w = uBlur * smoothstep(.15, .6, length(d)); // tezlik xiraligi
  if (w > .0005) { for (int i = 1; i < 7; i++) c += texture2D(tDiffuse, vUv - d * w * float(i) / 6.).rgb; c /= 7.; }
  if (uRay > .01) { vec2 st = (uSun - vUv) / 24.; vec2 p = vUv; float a = 0.; // quyosh nurlari
    for (int i = 0; i < 24; i++) { p += st; a += max(dot(texture2D(tDiffuse, p).rgb, vec3(.333)) - .82, 0.) * (1. - float(i) / 24.); }
    c += vec3(1., .86, .6) * a * .16 * uRay; }
  float l = dot(c, vec3(.299,.587,.114));
  c = mix(vec3(l), c, 1.14); c = mix(c, c * c * (3. - 2. * c), .22);
  c += (l - .5) * vec3(.025, .004, -.025);
  vec2 q = vUv - .5; c *= 1. - dot(q, q) * .38;
  gl_FragColor = vec4(c, 1.); }`
    }));
  }
  function render() {
    if (quality !== 'Yuqori') return R.render(scene, cam);
    if (!composer) { makeComposer(); size = ''; }
    const key = innerWidth + 'x' + innerHeight + '@' + R.getPixelRatio();
    if (key !== size) { size = key; composer.setPixelRatio(R.getPixelRatio()); composer.setSize(innerWidth, innerHeight); }
    grade.uniforms.uBlur.value = Math.min(.045, Math.max(0, Math.abs(fx.speed) - 12) * .0012);
    sunP.copy(skyU.sunDir.value).multiplyScalar(500).add(cam.position).project(cam);
    const seen = sunP.z < 1 && Math.abs(sunP.x) < 1.4 && Math.abs(sunP.y) < 1.4;
    grade.uniforms.uSun.value.set(sunP.x * .5 + .5, sunP.y * .5 + .5);
    grade.uniforms.uRay.value = seen ? (1 - skyU.night.value) * (1 - skyU.cover.value * .7) : 0;
    composer.render();
  }

  const cTop = new T.Color(), cHor = new T.Color(), cSun = new T.Color(), grey = new T.Color(), dir = new T.Vector3();
  function update(dt, focus, { hub, fogNear, fogFar, sound }) {
    windU.uTime.value += dt;
    clock += dt;
    if (weatherMode === 'auto') {
      nextChange -= dt;
      if (nextChange <= 0) {
        const r = Math.random();
        kind = r < .45 ? 'clear' : r < .72 ? 'cloudy' : r < .87 ? 'rain' : r < .93 ? 'fog' : 'snow';
        nextChange = 150 + Math.random() * 150;
      }
    } else kind = weatherMode;
    for (const k in cur) cur[k] += (WEATHER[kind][k] - cur[k]) * Math.min(1, dt / 9);
    windU.uWind.value = cur.wind;

    // vaqt rejimi almashsa ham quyosh sekin ko'chadi
    const cyc = DAY_SEC + NIGHT_SEC;
    const goal = timeMode === 'day' ? DAY_SEC / 2 : timeMode === 'night' ? DAY_SEC + NIGHT_SEC / 2 : clock % cyc;
    let diff = ((goal - shown) % cyc + cyc * 1.5) % cyc - cyc / 2;
    shown += Math.abs(diff) <= 40 * dt ? diff : Math.sign(diff) * 40 * dt;
    const el = sunElevation(shown);
    night = 1 - smooth(-9, 4, el);

    let i = 0; while (i < KEYS.length - 2 && el > KEYS[i + 1][0]) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = clamp01((el - a[0]) / (b[0] - a[0]));
    cTop.lerpColors(a[1], b[1], k); cHor.lerpColors(a[2], b[2], k); cSun.lerpColors(a[3], b[3], k);
    const gloom = smooth(.35, 1, cur.cover);
    grey.setScalar(.36 * (1 - night) + .012);
    cTop.lerp(grey, gloom * .7); cHor.lerp(grey, gloom * .6);

    const az = (((shown % cyc) + cyc) % cyc) / cyc * Math.PI * 2 + .7, up = Math.max(.07, Math.sin(Math.abs(el) * Math.PI / 180) + (el < 0 ? .25 : 0));
    dir.set(Math.cos(az), 0, Math.sin(az)).multiplyScalar(Math.sqrt(Math.max(0, 1 - up * up))).setY(up).normalize();
    skyU.top.value.copy(cTop); skyU.hor.value.copy(cHor); skyU.sunCol.value.copy(cSun); skyU.sunDir.value.copy(dir);
    skyU.cover.value = cur.cover; skyU.night.value = night;
    sky.position.copy(cam.position); sky.visible = !hub;

    if (hub) {
      sun.color.set(0xfff2dd); sun.intensity = 1.2; hemi.intensity = .75; hemi.color.set(0xdcecff); hemi.groundColor.set(0x55504a);
      dir.set(.35, .85, .4).normalize(); R.toneMappingExposure = 1; envK = .8;
      scene.background.set(0x0a0f16);
    } else {
      // gorizont yaqinida kuch nolga tushadi, shuning uchun quyosh <-> oy almashishi sezilmaydi
      const day = smooth(0, 14, el), moon = smooth(0, -14, el);
      sun.color.copy(el > 0 ? cSun : KEYS[0][3]);
      sun.intensity = (day * 2.9 + moon * .85) * (1 - gloom * .85);
      hemi.color.copy(cHor).lerp(cTop, .5).lerp(new T.Color(0xffffff), .35 * (1 - night));
      hemi.groundColor.set(0x6a6053).multiplyScalar(1 - night * .75);
      hemi.intensity = .95 - night * .22 + gloom * .2 * (1 - night);
      R.toneMappingExposure = 1.02 + night * .16;
      envK = .85 - night * .72;
      scene.background.copy(cHor);
      scene.fog.color.copy(cHor);
      scene.fog.near = fogNear * cur.fog * cur.fog; scene.fog.far = fogFar * cur.fog;
    }
    const q = quality === 'Yuqori' ? [3072, 38] : [1536, 30];
    shadowSize(q[0], hub ? 12 : q[1]);
    sun.castShadow = quality !== 'Past';
    // soya to'rini teksel bo'yicha qadab, miltillashni yo'qotamiz
    const step = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
    sun.target.position.set(Math.round(focus.x / step) * step, focus.y, Math.round(focus.z / step) * step);
    sun.position.copy(sun.target.position).addScaledVector(dir, 90);

    precip(dt, !hub);
    const vol = hub || !sound ? 0 : cur.rain * .55;
    if (vol > .02 && rainSound.paused) rainSound.play().catch(() => {});
    if (vol <= .02 && !rainSound.paused) rainSound.pause();
    rainSound.volume = clamp01(vol);

    // Maydon: chiroqlar va ho'l asfalt
    lampMat.emissiveIntensity = night * 3.2;
    const on = !hub && arena.visible && night > .05 && quality !== 'Past';
    if (on) lampSpots.sort((m, n) => m.distanceToSquared(focus) - n.distanceToSquared(focus));
    lights.forEach((l, j) => { l.intensity = on ? 90 * night : 0; if (on) l.position.copy(lampSpots[j]); });
    if (wetMat) { wetMat.roughness = .93 - cur.rain * .42; wetMat.metalness = cur.rain * .08; wetMat.color.setScalar(1 - cur.rain * .35 + cur.snow * .9); }
    if (grassMesh) grassMesh.count = quality === 'Past' ? 6000 : quality === 'Yuqori' ? 26000 : 15000;
    if (bloom) bloom.strength = .1 + night * .35;

    envAt -= dt;
    if (envAt <= 0) {
      envAt = 2;
      scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial) m.envMapIntensity = envK; });
    }
  }

  return {
    update, render, shadowize, windify, buildArena, colliders, arena,
    set quality(v) { quality = v; }, get quality() { return quality; },
    set time(v) { timeMode = v; }, set weather(v) { weatherMode = v; if (v === 'auto') nextChange = 90; },
    get night() { return night; }, get grip() { return 1 - cur.rain * .28 - cur.snow * .5; },
    get kind() { return kind; }, get clockText() {
      const x = ((shown % 600) + 600) % 600, h = x < 300 ? 6 + x / 300 * 14 : (20 + (x - 300) / 300 * 10) % 24;
      return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 60)).padStart(2, '0');
    }
  };
}
