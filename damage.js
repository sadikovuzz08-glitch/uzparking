// Haqiqiy urilish: kuzov aynan tekkan joyidan eziladi, oyna darz ketadi, parchalar sochiladi.
// Mashina modeli qanday bo'lishidan qat'i nazar ishlaydi (o'lcham har safar modeldan olinadi).
import * as T from 'three';

const GLASS = /glass|window|windshield|oyna/i, WHEEL = /^wheel|tire|tyre|^rim/i;

export function createDamage({ scene, car, body, groundY }) {
  let bent = [], boxCache = null, boxKey = null;
  const state = { front: 0, rear: 0, side: 0, shake: 0, spin: 0 };

  function meshes() {
    const out = [];
    const walk = o => {
      if (WHEEL.test(o.name) || o.userData.noDent) return;
      if (o.isMesh && !o.isSkinnedMesh && o.visible && !Array.isArray(o.material) && o.material.visible) out.push(o);
      o.children.forEach(walk);
    };
    body.children.forEach(walk);
    return out;
  }
  const toCar = m => new T.Matrix4().copy(car.matrixWorld).invert().multiply(m.matrixWorld);

  function bounds(list) {
    if (boxKey === body.children[0] && boxCache) return boxCache;
    const b = new T.Box3();
    for (const m of list) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(toCar(m))); }
    boxKey = body.children[0];
    return boxCache = b;
  }

  // Yirik uchburchaklar maydalanadi: aks holda kam polygonli model ezilmaydi
  function tessellate(geo, maxLen) {
    const src = geo.index ? geo.toNonIndexed() : geo;
    const names = Object.keys(src.attributes), size = names.map(n => src.attributes[n].itemSize);
    const read = i => names.map((n, k) => { const a = src.attributes[n]; return [a.getX(i), a.getY(i), a.getZ(i), a.getW?.(i)].slice(0, size[k]); });
    const p = names.indexOf('position'), out = names.map(() => []);
    const dist = (a, b) => Math.hypot(a[p][0] - b[p][0], a[p][1] - b[p][1], a[p][2] - b[p][2]);
    const mid = (a, b) => a.map((v, k) => v.map((x, j) => (x + b[k][j]) / 2));
    let tris = 0;
    const emit = (a, b, c, depth) => {
      const l = [dist(a, b), dist(b, c), dist(c, a)], L = Math.max(...l);
      if (L <= maxLen || depth > 9 || tris > 14000) { for (const v of [a, b, c]) v.forEach((x, k) => out[k].push(...x)); tris++; return; }
      if (L === l[0]) { const m = mid(a, b); emit(a, m, c, depth + 1); emit(m, b, c, depth + 1); }
      else if (L === l[1]) { const m = mid(b, c); emit(a, b, m, depth + 1); emit(a, m, c, depth + 1); }
      else { const m = mid(c, a); emit(a, b, m, depth + 1); emit(m, b, c, depth + 1); }
    };
    const n = src.attributes.position.count;
    for (let i = 0; i < n; i += 3) emit(read(i), read(i + 1), read(i + 2), 0);
    const g = new T.BufferGeometry();
    names.forEach((name, k) => g.setAttribute(name, new T.Float32BufferAttribute(out[k], size[k])));
    return g;
  }

  function own(m) {
    if (m.userData.orig) return;
    m.userData.orig = m.geometry; m.userData.origMat = m.material;
    let g = m.geometry;
    if (g.attributes.position.count < 6000) {
      const s = new T.Vector3().setFromMatrixScale(toCar(m));
      g = tessellate(g, .22 / Math.max(1e-6, (s.x + s.y + s.z) / 3));
    } else g = g.clone();
    for (const name of ['position', 'normal']) {
      const a = g.attributes[name]; if (!a) continue;
      const f = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
      g.setAttribute(name, new T.BufferAttribute(f, 3));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count, col = new Float32Array(count * 3).fill(1), c = g.attributes.color;
    if (c) for (let i = 0; i < count; i++) col.set([c.getX(i), c.getY(i), c.getZ(i)], i * 3);
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    m.geometry = g;
    m.material = m.material.clone(); m.material.vertexColors = true;
    bent.push(m);
  }

  function crack(m) {
    if (m.userData.cracked) return;
    m.userData.cracked = 1;
    const s = new T.Vector3().setFromMatrixScale(toCar(m)), k = (s.x + s.y + s.z) / 3 * 7;
    const mat = m.material;
    mat.transparent = true; mat.opacity = Math.max(mat.opacity, .55); mat.roughness = .35;
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCr;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvCr = position * ${k.toFixed(6)};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCr;
vec3 h3(vec3 p){return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))))*43758.55);}`)
        .replace('#include <opaque_fragment>', `vec3 i=floor(vCr), f=fract(vCr); float a=9., b=9.;
for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec3 o=vec3(x,y,z); float d=length(o+h3(i+o)-f); if(d<a){b=a;a=d;} else if(d<b) b=d;}
float line = 1.0 - smoothstep(0.0, 0.07, b-a);
outgoingLight = mix(outgoingLight, vec3(0.85,0.9,0.95), line); diffuseColor.a = max(diffuseColor.a, line*0.95);
#include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'crack' + k.toFixed(3);
    mat.needsUpdate = true;
  }

  const bits = [];
  const shardGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(-.5, 0, -.3), new T.Vector3(.6, 0, -.1), new T.Vector3(0, 0, .55)]);
  shardGeo.computeVertexNormals();
  function shard(pos, color, size, vel, glass) {
    if (bits.length > 220) { scene.remove(bits[0].m); bits.shift().m.material.dispose(); }
    const m = new T.Mesh(shardGeo, new T.MeshStandardMaterial({ color, side: 2, roughness: glass ? .05 : .4, metalness: glass ? .2 : .6, transparent: true, opacity: glass ? .65 : 1 }));
    m.position.copy(pos); m.scale.setScalar(size); m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    scene.add(m);
    bits.push({ m, vel, life: 25, floor: groundY() + .02, spin: new T.Vector3(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7) });
  }

  // nx, nz: dunyo koordinatasida to'siq tomonga yo'nalish; dv: shu yo'nalishdagi tezlik (m/s)
  function impact(nx, nz, dv, yaw, at) {
    const len = Math.hypot(nx, nz) || 1, c = Math.cos(yaw), sn = Math.sin(yaw);
    const d = new T.Vector3((nx / len) * c - (nz / len) * sn, 0, (nx / len) * sn + (nz / len) * c);
    car.updateMatrixWorld(true);
    const list = meshes();
    if (!list.length) return { depth: 0 };
    const b = bounds(list), ctr = b.getCenter(new T.Vector3()), half = b.getSize(new T.Vector3()).multiplyScalar(.5);
    // tegish nuqtasi: to'siqqa eng yaqin burchak(lar)
    const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => new T.Vector3(ctr.x + x * half.x, b.min.y + half.y * .75, ctr.z + z * half.z));
    const sup = corners.map(p => p.dot(d)), top = Math.max(...sup), w = sup.map(v => Math.exp((v - top) / .18));
    const C = new T.Vector3(); corners.forEach((p, i) => C.addScaledVector(p, w[i])); C.divideScalar(w.reduce((a, x) => a + x, 0));
    if (at) { C.x = at.x; C.z = at.z; } // ustun yoki daraxt: aynan tekkan joy
    const depth = Math.min(.75, Math.max(0, (dv * 3.6 - 9) * .0085));

    // aylanma zarba: markazdan chetga tekkan urilish mashinani buradi
    const rx = C.x - ctr.x, rz = C.z - ctr.z, inertia = (half.x * half.x + half.z * half.z) / 3;
    state.spin = Math.max(-2.4, Math.min(2.4, state.spin + (rz * -d.x - rx * -d.z) * dv / inertia * .22));
    state.shake = Math.min(1, state.shake + dv / 16);
    if (depth <= .005) return { depth: 0 };

    const reach = depth * 2.1 + .28, radius = at ? .42 + depth * .6 : .72 + depth * .9;
    const v = new T.Vector3(), o = new T.Vector3(), n = new T.Vector3();
    for (const m of list) {
      const M = toCar(m);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const mb = m.geometry.boundingBox.clone().applyMatrix4(M);
      if (mb.distanceToPoint(C) > Math.max(reach, radius)) continue;
      const isGlass = GLASS.test(m.name + ' ' + m.material.name);
      own(m);
      const inv = M.clone().invert(), at = m.geometry.attributes.position, col = m.geometry.attributes.color;
      const oldN = m.geometry.attributes.normal.array.slice(), moved = new Uint8Array(at.count);
      let most = 0;
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).applyMatrix4(M);
        o.subVectors(v, C);
        const along = -o.dot(d), lat = Math.hypot(o.x + d.x * along, (o.y) * 1.15, o.z + d.z * along);
        const fa = 1 - Math.max(0, along) / reach, fl = 1 - lat / radius;
        if (fa <= 0 || fl <= 0) continue;
        const f = fa * fa * (3 - 2 * fa) * fl * fl * (3 - 2 * fl);
        // bir nuqtadagi takroriy uchlar bir xil siljiydi (yoriq paydo bo'lmaydi)
        const n1 = Math.sin(v.x * 9.3 + v.z * 7.1) * Math.sin(v.y * 11.7 + v.x * 5.3), n2 = Math.sin(v.z * 13.1 + v.y * 8.9 + 1.7);
        const push = depth * f * (1 + .28 * n1);
        v.addScaledVector(d, -push);
        v.y += push * (.22 * n2 + (v.y > b.min.y + half.y ? .18 : 0));
        v.x += push * .16 * n1 * d.z; v.z += push * .16 * n2 * d.x;
        v.applyMatrix4(inv); at.setXYZ(i, v.x, v.y, v.z); moved[i] = 1;
        most = Math.max(most, push);
        const k = Math.max(.35, 1 - Math.max(0, push - .03) * (1.1 + n2));
        col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
      }
      if (!most) continue;
      at.needsUpdate = col.needsUpdate = true;
      m.geometry.computeVertexNormals();
      const na = m.geometry.attributes.normal;
      for (let i = 0; i < at.count; i++) if (!moved[i]) na.setXYZ(i, oldN[i * 3], oldN[i * 3 + 1], oldN[i * 3 + 2]);
      na.needsUpdate = true;
      m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox();
      if (isGlass && (most > .03 || depth > .22)) crack(m);
    }
    const share = depth / .75;
    if (Math.abs(d.z) > Math.abs(d.x)) state[d.z > 0 ? 'front' : 'rear'] += share; else state.side += share;

    // parchalar
    const world = car.localToWorld(C.clone()), away = car.localToWorld(C.clone().addScaledVector(d, -1)).sub(world).normalize();
    const paint = list.find(m => /paint|body|primary|kuzov/i.test(m.material.name))?.material.color || new T.Color(0x9aa3ad);
    const count = Math.round(depth * 90);
    for (let i = 0; i < count; i++) {
      const glass = i % 3 === 0, dark = i % 5 === 1;
      const vel = away.clone().multiplyScalar(Math.random() * dv * .25).add(new T.Vector3(Math.random() * 4 - 2, Math.random() * 3.5 + .5, Math.random() * 4 - 2));
      shard(world.clone().add(new T.Vector3(Math.random() * .6 - .3, Math.random() * .4, Math.random() * .6 - .3)), glass ? 0xcfe8f5 : dark ? 0x15171a : paint, glass ? .03 + Math.random() * .04 : .05 + Math.random() * depth * .28, vel, glass);
    }
    return { depth, front: d.z > .5, rear: d.z < -.5 };
  }

  function repair() {
    for (const m of bent) {
      m.geometry.dispose();
      m.userData.origMat.color?.copy(m.material.color);
      m.material.dispose();
      m.geometry = m.userData.orig; m.material = m.userData.origMat;
      delete m.userData.orig; delete m.userData.origMat; delete m.userData.cracked;
    }
    bent = []; boxCache = null;
    Object.assign(state, { front: 0, rear: 0, side: 0, shake: 0, spin: 0 });
  }

  function tick(dt) {
    state.shake *= Math.exp(-dt * 5);
    state.spin *= Math.exp(-dt * 2.6);
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]; b.life -= dt;
      if (b.vel.lengthSq() > .001 || b.m.position.y > b.floor + .01) {
        b.vel.y -= 9.81 * dt; b.m.position.addScaledVector(b.vel, dt);
        b.m.rotation.x += b.spin.x * dt; b.m.rotation.y += b.spin.y * dt; b.m.rotation.z += b.spin.z * dt;
        if (b.m.position.y < b.floor) {
          b.m.position.y = b.floor; b.vel.y *= -.3; b.vel.x *= .6; b.vel.z *= .6; b.spin.multiplyScalar(.4);
          if (Math.abs(b.vel.y) < .5) { b.vel.set(0, 0, 0); b.m.rotation.x = 0; b.m.rotation.z = 0; }
        }
      }
      if (b.life < 2) { b.m.material.transparent = true; b.m.material.opacity = Math.max(0, b.life / 2); }
      if (b.life <= 0) { scene.remove(b.m); b.m.material.dispose(); bits.splice(i, 1); }
    }
  }
  return { impact, repair, tick, state, get damaged() { return bent.length > 0; } };
}
