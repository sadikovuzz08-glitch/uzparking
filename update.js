// Ilova (APK/EXE) ichida: fayllarni yuklab olish va GitHub'dagi uzparking-web.zip orqali yangilash.
(() => {
  const APP = location.hostname === 'localhost' && (/UzParkingApk/.test(navigator.userAgent) || location.port === '47831');
  window.UZ_APP = APP;
  if (!APP) return;
  // Internetsiz o'ynash uchun oldindan yuklanadigan modellar: [nom, baytda hajmi]
  const MODELS = [
    ['daewoo_matiz', 13397852], ['lacetti', 1941100], ['nexia', 5097856], ['spark', 4637480], ['malibu', 5319784], ['gentra', 5450288],
    ['onix', 4412156], ['future_car_zis-110', 16445956], ['arms', 3958804], ['car_garage__desert_garage_environment', 8302084],
    ['skidstorm_-_desert_race', 3535068], ['car_driving_simulator_sf_-_san_francisco', 21837928],
    ['chevrolet_corvette_c7_stingray_pre-release', 2581400], ['harlows_chevrolet_corvette_stingray_nfs_unbound', 16250392],
    ['nissan_silvia_s15_custom (1)', 21081100]
  ];
  const list = encodeURIComponent(MODELS.map(([n, s]) => n + '.glb:' + s).join('|'));
  const get = u => fetch(u, { cache: 'no-store' }).then(r => r.json());
  const mb = n => (n / 1048576).toFixed(1);
  const css = `#uzu{position:fixed;left:0;right:0;bottom:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;gap:8px;
padding:14px 16px calc(14px + env(safe-area-inset-bottom));background:linear-gradient(transparent,rgba(6,10,16,.94) 30%);color:#f2f6fa;font:600 14px system-ui,sans-serif;text-align:center}
#uzu .t{width:min(520px,92vw);height:10px;border-radius:9px;background:rgba(255,255,255,.14);overflow:hidden}
#uzu .t i{display:block;height:100%;width:0;background:linear-gradient(90deg,#16d9b8,#73e6ff,#ffd23f);transition:width .25s}
#uzu button{font:700 14px system-ui,sans-serif;border:0;border-radius:10px;padding:10px 18px;margin:0 5px;background:#16d9b8;color:#04110e;cursor:pointer}
#uzu button.g{background:rgba(255,255,255,.14);color:#f2f6fa}`;
  let box;
  const panel = () => {
    if (box) return box;
    const s = document.createElement('style'); s.textContent = css; document.head.append(s);
    box = document.createElement('div'); box.id = 'uzu';
    box.innerHTML = '<div class="m"></div><div class="t" hidden><i></i></div><div class="b"></div>';
    document.body.append(box); return box;
  };
  const show = (msg, pc, buttons = []) => {
    const p = panel(); document.body.append(p); // reklama/oynalar ustida tursin
    const bar = p.querySelector('.t'), b = p.querySelector('.b');
    p.querySelector('.m').textContent = msg;
    bar.hidden = pc == null; if (pc != null) bar.firstChild.style.width = pc + '%';
    b.textContent = '';
    for (const [text, fn, ghost] of buttons) { const e = document.createElement('button'); e.textContent = text; if (ghost) e.className = 'g'; e.onclick = fn; b.append(e); }
  };
  const close = () => { box?.remove(); box = null; };
  // Fon ishini kuzatish: done(), fail()
  const follow = (label, done, fail) => {
    const tick = () => get('__u/status').then(s => {
      if (s.state === 'run') { const pc = s.total ? Math.min(100, s.done / s.total * 100) : 0; show(`${label} ${Math.round(pc)}% · ${mb(s.done)} / ${mb(s.total)} MB`, pc); setTimeout(tick, 400); }
      else if (s.state === 'done') done(); else fail();
    }).catch(() => setTimeout(tick, 1000));
    tick();
  };

  window.UZ_SETUP = () => { // setup.html: birinchi kirishda hamma fayllarni yuklash
    const skip = () => { sessionStorage.setItem('uz-skip', '1'); location.replace('index.html'); };
    const start = () => {
      show('Tayyorlanmoqda…', 0, [['Keyinroq', skip, 1]]);
      get('__u/fetch?f=' + list).then(() => follow('O‘yin fayllari yuklanmoqda', () => location.replace('index.html'),
        () => show('Yuklab bo‘lmadi. Internetni tekshiring.', null, [['Qayta urinish', start], ['Internetsiz davom etish', skip, 1]])));
    };
    start();
  };

  if (/setup\.html$/.test(location.pathname)) return;
  if (!/(tuning|studio)\.html$/.test(location.pathname)) {
    if (!sessionStorage.getItem('uz-skip')) try {
      const x = new XMLHttpRequest(); x.open('GET', '__u/missing?f=' + list, false); x.send();
      if (JSON.parse(x.responseText).missing > 0) return location.replace('setup.html');
    } catch {}
    addEventListener('DOMContentLoaded', () => {
      if (sessionStorage.getItem('uz-checked')) return;
      get('__u/check').then(r => {
        if (r.offline) { window.UZ_OFFLINE = true; return; }
        sessionStorage.setItem('uz-checked', '1');
        if (!r.available) return;
        const later = () => close();
        const run = () => {
          show('Yangilanmoqda…', 0);
          get('__u/update').then(() => follow('Yangilanish yuklanmoqda', () => { show('Yangilandi. Qayta ochilmoqda…', 100); setTimeout(() => location.reload(), 700); },
            () => show('Yangilab bo‘lmadi.', null, [['Qayta urinish', run], ['Keyinroq', later, 1]])));
        };
        show(`Yangilanish keldi (${mb(r.size)} MB). Hozir yangilaysizmi?`, null, [['Yangilash', run], ['Keyinroq', later, 1]]);
      }).catch(() => {});
    });
  }
})();
