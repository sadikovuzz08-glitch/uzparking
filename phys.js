// Haqiqiy avtomobil dinamikasi: massa, aylantiruvchi moment, uzatmalar, havo qarshiligi, qiyalik.
// Sof funksiyalar: brauzersiz ham sinab ko'rish mumkin.
export const G = 9.81;
const RHO = 1.2, CRR = 0.013, EFF = 0.86, MU = 0.95;

// m: massa (kg), kw: quvvat, nm: moment, top: maksimal tezlik (km/soat), red: aylanish chegarasi
// man: mexanika uzatmalari, fin: bosh uzatma, rw: g'ildirak radiusi, drive: yetakchi o'q
export const SPECS = {
  matiz:   { m: 870,  kw: 38,  nm: 72,  top: 145, red: 6200, tq: 3500, rw: .27, fin: 4.44, man: [3.82, 2.21, 1.42, 1.03, .84], drive: 'F', shift: .55 },
  lacetti: { m: 1300, kw: 92,  nm: 172, top: 195, red: 6300, tq: 4000, rw: .31, fin: 3.94, man: [3.55, 1.95, 1.28, .97, .76], drive: 'F', shift: .45 },
  nexia:   { m: 1090, kw: 79,  nm: 145, top: 180, red: 6200, tq: 3800, rw: .29, fin: 3.94, man: [3.55, 1.95, 1.28, .97, .76], drive: 'F', shift: .45 },
  spark:   { m: 1040, kw: 62,  nm: 112, top: 164, red: 6300, tq: 4400, rw: .29, fin: 4.18, man: [3.91, 2.16, 1.48, 1.12, .89], drive: 'F', shift: .5 },
  malibu:  { m: 1500, kw: 184, nm: 350, top: 230, red: 6500, tq: 3000, rw: .34, fin: 3.45, man: [3.82, 2.36, 1.55, 1.12, .84], drive: 'F', shift: .35 },
  gentra:  { m: 1270, kw: 82,  nm: 148, top: 180, red: 6200, tq: 3800, rw: .31, fin: 4.18, man: [3.55, 1.95, 1.28, .97, .76], drive: 'F', shift: .5 },
  onix:    { m: 1150, kw: 97,  nm: 190, top: 195, red: 6200, tq: 2500, rw: .31, fin: 3.87, man: [3.73, 2.14, 1.41, 1.04, .82], drive: 'F', shift: .4 },
  'future_car_zis-110': { m: 2600, kw: 88, nm: 310, top: 140, red: 3900, tq: 2000, rw: .39, fin: 4.36, man: [3.11, 1.77, 1.0, .82, .72], drive: 'R', shift: .7 }
};
// studiyada qo'shilgan mashinalar: maksimal tezlikdan kelib chiqib taxmin qilinadi
export function specFor(id, top = 180) {
  if (SPECS[id]) return SPECS[id];
  const kw = Math.max(45, Math.min(420, 79 * (top / 180) ** 3));
  return { m: 1250 + Math.max(0, top - 180) * 2.5, kw, nm: kw * 1.85, top, red: 6800, tq: 3800, rw: .32, fin: 3.9, man: [3.55, 2.05, 1.38, 1.03, .81], drive: top > 220 ? 'R' : 'F', shift: .35 };
}

const lerp = (a, b, k) => a + (b - a) * k;
// dvigatel momenti egri chizig'i (N·m): maksimal momentdan keyin quvvat chegarasida pasayadi
export function torque(s, rpm) {
  const x = Math.min(1, Math.max(0, (rpm - 800) / (s.tq - 800)));
  let t = s.nm * lerp(.62, 1, Math.sin(x * Math.PI / 2));
  if (rpm > s.tq) t = s.nm * (1 - .12 * (rpm - s.tq) / (s.red - s.tq));
  return Math.min(t, s.kw * 1000 / Math.max(1, rpm * Math.PI / 30));
}
// havo qarshiligi koeffitsienti: maksimal tezlik pasportdagiga teng chiqadigan qilib
export function dragK(s) {
  const v = s.top / 3.6;
  return Math.max(.25, (s.kw * 1000 * EFF - CRR * s.m * G * v) / (.5 * RHO * v ** 3));
}
export const resist = (s, v) => (v > .05 ? CRR * s.m * G : 0) + .5 * RHO * dragK(s) * v * v;
export const wheelRpm = (s, ratio, v) => Math.abs(v) / s.rw * ratio * s.fin * 30 / Math.PI;
// shina yopishishi beradigan eng katta tortish kuchi
export const traction = (s, mu = MU) => mu * s.m * G * (s.drive === 'R' ? .56 : .54);

export const REV = 3.6;
export const AUTO = s => [s.man[0] * .98, s.man[1] * 1.04, s.man[2] * 1.05, s.man[3], s.man[4], s.man[4] * .82];

// Holat: { gearN, shiftT, rpm, thr }
export const newBox = () => ({ n: 1, shiftT: 0, rpm: 0, thr: 0, hold: 0 });

// Natija: g'ildirakdagi kuch (N, harakat yo'nalishi bo'yicha) va dvigatel aylanishi
export function powertrain(s, box, inp, dt) {
  const { auto, gear, gas, clutch, on, v, power = 1, mu = MU } = inp;
  const idle = 850;
  // gaz javobi (drossel va turbina kechikishi)
  box.thr += (gas - box.thr) * Math.min(1, dt / (gas > box.thr ? .28 : .1));
  const thr = box.thr;
  if (!on) { box.rpm += (0 - box.rpm) * Math.min(1, dt * 5); box.thr = 0; return { force: 0, rpm: box.rpm }; }
  const free = idle + thr * (s.red - idle - 500);
  let ratio = 0, dir = 1, e = 1;
  if (auto) {
    if (gear === 'R') { ratio = REV; dir = -1; }
    else if (gear === 'D') {
      const R = AUTO(s);
      box.n = Math.min(R.length, Math.max(1, box.n));
      box.hold = Math.max(0, box.hold - dt);
      const r = wheelRpm(s, R[box.n - 1], v);
      const up = 2100 + thr * thr * (s.red - 2400), down = 1150 + thr * thr * (s.red * .5 - 900);
      if (box.shiftT <= 0 && box.hold <= 0) {
        if (r > up && box.n < R.length) { box.n++; box.shiftT = s.shift; box.hold = 1; }
        else if (r < down && box.n > 1 && wheelRpm(s, R[box.n - 2], v) < up * .9) { box.n--; box.shiftT = s.shift * .6; box.hold = .6; }
      }
      ratio = R[box.n - 1];
    } else { box.rpm += (free - box.rpm) * Math.min(1, dt * 4); return { force: 0, rpm: box.rpm }; }
  } else {
    e = 1 - clutch;
    if (gear === 'R') { ratio = REV; dir = -1; }
    else if (gear !== 'N') { box.n = +gear; ratio = s.man[box.n - 1]; }
    if (!ratio) { box.rpm += (free - box.rpm) * Math.min(1, dt * 4.5); return { force: 0, rpm: box.rpm }; }
  }
  const along = v * dir, wr = wheelRpm(s, ratio, Math.max(0, along));
  let eng;
  if (auto) {
    // gidrotransformator: past tezlikda dvigatel erkinroq aylanadi
    eng = Math.max(wr, idle + thr * (s.tq * .65 - idle));
  } else {
    const target = e > .98 && wr > idle ? wr : lerp(free, Math.max(wr, idle + thr * 1700), Math.min(1, e * 1.25));
    eng = target;
  }
  eng = Math.min(eng, s.red);
  box.rpm += (eng - box.rpm) * Math.min(1, dt * (e > .98 && !auto ? 14 : 6));
  let T = torque(s, Math.max(idle, box.rpm)) * thr * power;
  if (!auto) T *= Math.min(1, e * 1.6);
  if (auto && wr < s.tq * .65) T *= 1 + .45 * (1 - wr / (s.tq * .65)); // moment ko'payishi
  if (wr >= s.red - 50) T = 0; // cheklagich
  let force = T * ratio * s.fin * EFF * (auto ? .9 : 1) / s.rw;
  // sudralish (creep): gazsiz ham asta yuradi
  const creepV = auto ? 1.9 : 1.2;
  if (thr < .08 && along < creepV && e > .2) force += s.m * (auto ? .75 : .6 * e) * Math.min(1, (creepV - along) / creepV);
  // dvigatel bilan tormozlash
  if (thr < .05 && along > creepV + 1 && e > .5) force -= Math.min(s.m * 1.6, s.nm * .16 * (box.rpm / 3000) * ratio * s.fin / s.rw) * e;
  if (box.shiftT > 0) { box.shiftT -= dt; if (force > 0) force *= .15; }
  force = Math.min(force, traction(s, mu));
  return { force: force * dir, rpm: box.rpm };
}

// Bitta qadam: v (m/s, orqaga manfiy), pitch (rad, tumshug'i yuqoriga musbat)
export function longitudinal(s, v, drive, brakeDecel, pitch, dt) {
  const gravity = -G * Math.sin(pitch);
  let nv = v + (drive / (s.m * 1.04) + gravity) * dt;
  // qarshiliklar va tormoz har doim harakatga teskari, tezlik ishorasini o'zgartira olmaydi
  const oppose = (resist(s, Math.abs(nv)) / s.m + brakeDecel) * dt;
  const hold = Math.abs(v) < .25 && brakeDecel > Math.abs(drive / s.m + gravity);
  if (hold || Math.abs(nv) <= oppose) return 0;
  return nv - Math.sign(nv) * oppose;
}
