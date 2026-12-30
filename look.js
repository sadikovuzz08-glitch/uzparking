import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {applySalon} from './salon.js';
const PACK=[];
export const spoilersReady=new GLTFLoader().loadAsync('spoilers.glb').then(g=>{g.scene.updateMatrixWorld(true);g.scene.traverse(m=>{if(!m.isMesh)return;const q=m.geometry.clone().applyMatrix4(m.matrixWorld);q.computeBoundingBox();const b=q.boundingBox;q.translate(-(b.min.x+b.max.x)/2,-b.min.y,-(b.min.z+b.max.z)/2);PACK.push({q,m:m.material,w:b.max.x-b.min.x})})}).catch(()=>{});
// Tuning ko'rinishi: o'yin va tuning garaji bir xil funksiyadan foydalanadi
export const SRC=new WeakMap();
export function applyLook(T,o,k){
  if(!o)return;
  const all=[];o.traverse(m=>m.isMesh&&!Array.isArray(m.material)&&!m.userData.spoiler&&all.push(m));
  // kuzov nomi topilmasa, eng katta qism kuzov hisoblanadi (o'yindagi paint kabi)
  const named=all.some(m=>/paint|body|kuzov/i.test((SRC.get(m)||m.material).name)),n0=m=>m.geometry.attributes.position.count;
  const big=named?null:all.reduce((a,b)=>!a||n0(b)>n0(a)?b:a,null),bigMat=big&&(SRC.get(big)||big.material);
  o.traverse(m=>{if(!m.isMesh||Array.isArray(m.material)||m.userData.spoiler)return;
    const n=m.name+' '+m.material.name,paint=named?/paint|body|kuzov/i.test(n):(SRC.get(m)||m.material)===bigMat,rim=/rim|disk|alloy/i.test(n),glass=/glass|window|oyna/i.test(n);
    if(!(paint||rim||glass))return;
    if(!SRC.has(m))SRC.set(m,m.material);m.material=SRC.get(m).clone();const a=m.material;
    if(paint&&m.userData.col)a.color.set(m.userData.col);
    if(rim&&k?.rim)a.color.set(k.rim);
    if(glass&&k?.tint){a.color.multiplyScalar(1-k.tint);a.transparent=true;a.opacity=Math.min(1,(a.opacity||1)+k.tint*.6)}
    if(paint&&k?.finish){[a.metalness,a.roughness]={gloss:[.3,.12],metal:[.9,.28],matte:[0,.9]}[k.finish]}
  });
  if(k?.salon)applySalon(o,k.salon);
  o.position.y=k?.h||0;
  o.getObjectByName('uzSpoiler')?.removeFromParent();
  const sp=k?.spoiler&&PACK[k.spoiler-1];
  if(sp){const b=new T.Box3().setFromObject(o),s=b.getSize(new T.Vector3()),g=new T.Group();g.name='uzSpoiler';
const p=o.clone();p.position.set(0,0,0);p.rotation.set(0,0,0);p.updateMatrixWorld(true);
    const pb=new T.Box3().setFromObject(p),z=pb.min.z+s.z*.08,r=new T.Raycaster(new T.Vector3(0,pb.max.y+1,z),new T.Vector3(0,-1,0));
    const top=r.intersectObject(p,true)[0],y=top?top.point.y:s.y*.66;
    const q=new T.Mesh(sp.q,sp.m);q.userData.spoiler=1;q.scale.setScalar(s.x*.82/sp.w);q.position.set(0,y-.02,z);g.add(q);o.add(g)}
}

// studiyada o'zgartirilgan standart mashina (uzrpconfig/base/{i})
export function applyEdit(T,o,b){
  if(!b?.edit)return;
  if(b.salon?.on)applySalon(o,b.salon);
  const t=new T.Group(),k=b.k||1;t.add(...o.children);o.add(t);
  t.scale.set(k*(b.sx||1),k*(b.sy||1),k);t.position.y=b.y||0;t.rotation.y=(b.rot||0)*Math.PI/180;
  t.traverse(m=>{if(!m.isMesh)return;if(b.hide?.includes(m.name))m.visible=false;
    const paint=b.color&&/paint|body|kuzov/i.test(m.material.name);
    if(!(b.metal>=0||b.rough>=0||paint))return;
    m.material=m.material.clone();if(b.metal>=0)m.material.metalness=b.metal;if(b.rough>=0)m.material.roughness=b.rough;if(paint)m.material.color.set(b.color)});
}
