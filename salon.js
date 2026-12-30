// Salon: studiya, tuning garaji va o'yin bitta funksiyadan foydalanadi.
export const SALON_DEF = { on: 0, seat: '', panel: '', wheel: '', finish: '', light: '#fff1e0', glow: .55, x: 0, y: 0, z: 0, fov: 70, parts: {} };

const INSIDE = /interior|(^|[^a-z])int([^a-z]|$)|seat|leather|dash|steer|salon|carpet|torpedo|cabin|upholst/i;
const SEAT = /seat|leather|upholst|carpet/i;
const orig = new WeakMap();

// har bir qism uchun barqaror kalit (ko'p modellarda nom yo'q)
export function salonParts(o) {
  const out = []; let n = 0;
  o.traverse(m => {
    if (!m.isMesh || Array.isArray(m.material) || m.userData.spoiler || m.material.visible === false) return;
    const key = (m.name || 'qism') + '#' + (n++);
    const base = orig.get(m) || m.material;
    let chain = '', steer = false;
    for (let q = m; q && q !== o; q = q.parent) { chain += ' ' + q.name; if (/^steer/i.test(q.name)) steer = true; }
    const text = chain + ' ' + base.name;
    out.push({ mesh: m, key, group: steer ? 'wheel' : INSIDE.test(text) ? (SEAT.test(text) ? 'seat' : 'panel') : null });
  });
  return out;
}

export function applySalon(o, cfg) {
  if (!o) return;
  for (const p of salonParts(o)) {
    const m = p.mesh;
    if (orig.has(m)) { m.material = orig.get(m); orig.delete(m); }
    if (!cfg?.on) continue;
    const color = cfg.parts?.[p.key] || (p.group && cfg[p.group]);
    const finish = p.group && cfg.finish;
    if (!color && !finish) continue;
    orig.set(m, m.material);
    const a = m.material = m.material.clone();
    if (color) { a.color.set(color); a.map = null; }
    if (finish) { [a.metalness, a.roughness] = { matte: [0, .95], leather: [.05, .55], gloss: [.35, .15] }[finish]; }
    a.needsUpdate = true;
  }
}

// haydovchi ko'zi: mashina o'lchamidan hisoblanadi, sozlamadagi siljish qo'shiladi
export function salonEye(T, o, cfg) {
  const shift = new T.Vector3(+cfg?.x || 0, +cfg?.y || 0, +cfg?.z || 0);
  // ko'p modellarda haydovchi ko'zi joyi fayl ichida berilgan
  let holder = null;
  o.updateWorldMatrix(true, true);
  o.traverse(m => { const e = m.userData.eye; if (!holder && e && e[1] !== 1.3) holder = m; });
  if (holder) return holder.localToWorld(new T.Vector3(...holder.userData.eye)).add(shift);
  const b = new T.Box3().setFromObject(o), s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
  return new T.Vector3(c.x + s.x * .19, b.min.y + s.y * .76, c.z - s.z * .05).add(shift);
}

export function seeThrough(o, inside) {
  o?.traverse(m => {
    const a = m.material;
    if (!a || Array.isArray(a) || !(a.transparent || /glass|window|oyna/i.test(m.name + a.name))) return;
    a.userData.was ??= { o: a.opacity, t: a.transparent, d: a.depthWrite };
    const w = a.userData.was;
    a.transparent = inside || w.t; a.opacity = inside ? Math.min(w.o, .08) : w.o; a.depthWrite = inside ? false : w.d; a.needsUpdate = true;
  });
}

// Sozlash paneli. cfg o'zgartiriladi, change() preview'ni yangilaydi.
export function salonPanel(box, cfg, change, { part, parts } = {}) {
  const el = (tag, p, text = '') => { const e = document.createElement(tag); e.textContent = text; p.append(e); return e; };
  const head = el('label', box); head.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:flex-start;font-weight:700;cursor:pointer';
  const chk = el('input', head); chk.type = 'checkbox'; chk.checked = !!cfg.on; chk.style.cssText = 'width:20px;height:20px;flex:none';
  el('span', head, 'Salonni ko‘rsatish va sozlash');
  chk.onchange = () => change(() => cfg.on = chk.checked ? 1 : 0, true);
  if (!cfg.on) return;
  const row = (title, key, type, attrs = {}) => {
    const l = el('label', box); l.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:space-between;margin:6px 0';
    el('span', l, title);
    const i = el('input', l); i.type = type; Object.assign(i, attrs); i.style.width = type === 'color' ? '56px' : '130px';
    i.value = cfg[key] || (type === 'color' ? '#777777' : cfg[key] ?? 0);
    i.oninput = () => change(() => cfg[key] = type === 'range' ? +i.value : i.value);
  };
  row('O‘rindiqlar rangi', 'seat', 'color');
  row('Panel va eshik rangi', 'panel', 'color');
  row('Rul rangi', 'wheel', 'color');
  const fin = el('div', box); fin.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap';
  for (const [t, v] of [['Asl', ''], ['Matoviy', 'matte'], ['Charm', 'leather'], ['Yaltiroq', 'gloss']]) {
    const b = el('button', fin, t); if ((cfg.finish || '') === v) b.className = 'on'; b.onclick = () => change(() => cfg.finish = v, true);
  }
  row('Salon chirog‘i rangi', 'light', 'color');
  row('Chiroq kuchi', 'glow', 'range', { min: 0, max: 3, step: .05 });
  row('Ko‘z: chap / o‘ng', 'x', 'range', { min: -.8, max: .8, step: .02 });
  row('Ko‘z: balandlik', 'y', 'range', { min: -.6, max: .6, step: .02 });
  row('Ko‘z: old / orqa', 'z', 'range', { min: -1.2, max: 1.2, step: .02 });
  row('Ko‘rish burchagi', 'fov', 'range', { min: 50, max: 95, step: 1 });
  el('div', box, part ? 'Tanlangan qism: ' + part.split('#')[0] : 'Alohida qismni bo‘yash uchun preview’da ustiga bosing').style.cssText = 'margin:8px 0;opacity:.8';
  if (part) {
    const l = el('label', box); el('span', l, 'Shu qism rangi ');
    const i = el('input', l); i.type = 'color'; i.value = cfg.parts[part] || '#777777';
    i.oninput = () => change(() => cfg.parts[part] = i.value);
    el('button', box, 'Qismni asl holiga qaytarish').onclick = () => change(() => delete cfg.parts[part], true);
  }
  el('button', box, 'Salonni to‘liq asl holiga qaytarish').onclick = () => change(() => Object.assign(cfg, SALON_DEF, { on: 1, parts: {} }), true);
  if (parts && !parts.some(p => p.group)) el('div', box, 'Bu modelda salon qismlari nomlanmagan: qismlarni bosib alohida bo‘yang.').style.opacity = .7;
}
