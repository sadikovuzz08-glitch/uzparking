// Ro'yxatdan o'tish / kirish. Parolni faqat Firebase saqlaydi.
const ERR={'auth/invalid-credential':'Login yoki parol xato','auth/email-already-in-use':'Bu email band, “Kirish” bo‘limiga o‘ting','auth/weak-password':'Parol kamida 6 belgi bo‘lsin','auth/invalid-email':'Email noto‘g‘ri yozilgan','auth/too-many-requests':'Juda ko‘p urinish, birozdan keyin qayta urining','auth/network-request-failed':'Internet yo‘q'};
const CSS=`#uzauth{position:fixed;inset:0;z-index:200;display:grid;place-items:center;background:#08111ff2;color:#fff;font:15px system-ui;padding:12px;overflow:auto}
#uzauth .card{display:grid;grid-template-columns:1.1fr 1fr;width:min(860px,100%);background:#101b30;border-radius:22px;overflow:hidden;box-shadow:0 30px 80px #000a}
#uzauth .art{min-height:220px;background:linear-gradient(transparent 40%,#08111fee),url(loading.jpg) center/cover;display:flex;flex-direction:column;justify-content:flex-end;padding:22px}
#uzauth .art b{font-size:34px;font-style:italic;line-height:1}#uzauth .art b:after{content:'';display:block;width:120px;height:8px;margin-top:10px;background:repeating-linear-gradient(115deg,#ffd21f 0 12px,#111 12px 24px)}
#uzauth form{display:flex;flex-direction:column;gap:9px;padding:22px}#uzauth .tabs{display:flex;gap:6px}
#uzauth input,#uzauth button{font:inherit;border-radius:10px;border:1px solid #33476b;background:#0a1324;color:#fff;padding:11px 13px;user-select:text}
#uzauth button{cursor:pointer}#uzauth .tabs button{flex:1}#uzauth .tabs .on,#uzauth .go{background:#ffd21f;color:#111;border-color:#ffd21f;font-weight:700}
#uzauth :focus-visible{outline:3px solid #19c3ad}#uzauth p{margin:0;min-height:1.3em;color:#ff9a8a}#uzauth [hidden]{display:none}
@media(max-width:640px){#uzauth .card{grid-template-columns:1fr}#uzauth .art{min-height:140px}}`;
const cache=()=>{try{return JSON.parse(localStorage.getItem('uzpnames'))||{}}catch{return{}}};
export function openAuth(x,done){
  document.getElementById('uzauth')?.remove();
  const o=document.createElement('div');o.id='uzauth';
  o.innerHTML=`<style>${CSS}</style><div class="card"><div class="art"><b>UzParking</b><span>Mashinangiz, pulingiz va tuningingiz akkauntda saqlanadi</span></div>
<form novalidate><div class="tabs"><button type="button" data-m="in">Kirish</button><button type="button" data-m="up">Ro‘yxatdan o‘tish</button></div>
<input name="login" placeholder="Username yoki email" autocomplete="username">
<input name="email" type="email" placeholder="Email" autocomplete="email">
<input name="username" placeholder="Username (a-z, 0-9, _)" maxlength="16">
<input name="fullname" placeholder="Ismingiz" autocomplete="name" maxlength="40">
<input name="password" type="password" placeholder="Parol (kamida 6 belgi)">
<input name="again" type="password" placeholder="Parolni takrorlang" autocomplete="new-password">
<button class="go"></button><p role="alert"></p>
<button type="button" data-a="google">Google bilan kirish</button><button type="button" data-a="reset">Parolni unutdim</button><button type="button" data-a="guest">Mehmon sifatida o‘ynash</button></form></div>`;
  document.body.append(o);o.onkeydown=o.onkeyup=e=>e.stopPropagation();
  const f=o.querySelector('form'),msg=o.querySelector('p');let mode='in';
  const set=m=>{mode=m;msg.textContent='';for(const n of ['email','username','fullname','again'])f[n].hidden=m==='in';f.login.hidden=m==='up';o.querySelector('[data-a=reset]').hidden=m==='up';o.querySelector('.go').textContent=m==='in'?'Kirish':'Akkaunt yaratish';o.querySelectorAll('[data-m]').forEach(b=>b.className=b.dataset.m===m?'on':'')};
  set('in');if(window.Capacitor||navigator.userAgent.includes('UzParkingApk'))o.querySelector('[data-a=google]').remove();
  const ref=u=>x.D.ref(x.db,'uzrpnames/'+u);
  const emailOf=async v=>{if(v.includes('@'))return v;const u=v.toLowerCase();if(!/^\w{3,16}$/.test(u))throw Error('Username yoki email yozing');
    const s=await x.D.get(ref(u)).catch(()=>null),e=s?.val()?.email||cache()[u];if(!e)throw Error('Bu username topilmadi. Email bilan kiring');return e};
  const run=async fn=>{const b=o.querySelector('.go');b.disabled=true;msg.textContent='Kuting…';try{await fn()}catch(e){msg.textContent=ERR[e.code]||e.message}b.disabled=false};
  f.onsubmit=e=>{e.preventDefault();run(async()=>{
    const pass=f.password.value;
    if(mode==='in'){const r=await x.U.signInWithEmailAndPassword(x.au,await emailOf(f.login.value.trim()),pass);await done(r.user);return o.remove()}
    const email=f.email.value.trim(),u=f.username.value.trim().toLowerCase(),name=f.fullname.value.trim();
    if(!email.includes('@'))throw Error('Email noto‘g‘ri yozilgan');
    if(!/^\w{3,16}$/.test(u))throw Error('Username 3–16 ta harf, raqam yoki _ bo‘lsin');
    if(!name)throw Error('Ismingizni yozing');
    if(pass.length<6)throw Error('Parol kamida 6 belgi bo‘lsin');
    if(pass!==f.again.value)throw Error('Parollar bir xil emas');
    if((await x.D.get(ref(u)).catch(()=>null))?.exists())throw Error('Bu username band');
    const r=await x.U.createUserWithEmailAndPassword(x.au,email,pass);
    await x.U.updateProfile(r.user,{displayName:name}).catch(()=>{});
    await x.D.set(ref(u),{uid:r.user.uid,email}).catch(()=>{});
    localStorage.setItem('uzpnames',JSON.stringify({...cache(),[u]:email}));
    await done(r.user,{name,username:u});o.remove()})};
  o.onclick=e=>{const{m,a}=e.target.dataset||{};if(m)set(m);
    if(a==='guest'){sessionStorage.setItem('uz-guest','1');o.remove()}
    if(a==='google')run(async()=>{const r=await x.U.signInWithPopup(x.au,new x.U.GoogleAuthProvider());await done(r.user);o.remove()});
    if(a==='reset')run(async()=>{await x.U.sendPasswordResetEmail(x.au,await emailOf(f.login.value.trim()));msg.textContent='Tiklash xati yuborildi'})};
}
