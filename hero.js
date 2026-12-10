// Hero character: real sculpted mesh + procedural skeleton, skin weights, GTA-style locomotion blend.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Joint positions in MODEL space (front = +z, character's left = +x).
const J={root:[0,.82,0],spine:[0,1.02,0],chest:[0,1.30,0],neck:[0,1.58,0],head:[0,1.68,0],headTop:[0,1.97,0],
  sh:[.27,1.50,0],el:[.40,1.18,0],wr:[.53,.91,0],tip:[.58,.76,0],
  hip:[.12,.80,0],kn:[.15,.41,0],an:[.15,.10,0],toe:[.15,.03,.18]};
const mir=p=>[-p[0],p[1],p[2]];
// bone table: name, parent, joint (head), tail
const B=[['root',null,J.root,J.spine],['spine','root',J.spine,J.chest],['chest','spine',J.chest,J.neck],['neck','chest',J.neck,J.head],['head','neck',J.head,J.headTop]];
for(const s of['L','R']){const f=s==='L'?p=>p:mir;
  B.push(['upperArm'+s,'chest',f(J.sh),f(J.el)],['forearm'+s,'upperArm'+s,f(J.el),f(J.wr)],['hand'+s,'forearm'+s,f(J.wr),f(J.tip)],
         ['thigh'+s,'root',f(J.hip),f(J.kn)],['shin'+s,'thigh'+s,f(J.kn),f(J.an)],['foot'+s,'shin'+s,f(J.an),f(J.toe)]);}

function segDist(p,a,b){const abx=b[0]-a[0],aby=b[1]-a[1],abz=b[2]-a[2];const apx=p[0]-a[0],apy=p[1]-a[1],apz=p[2]-a[2];
  const L=abx*abx+aby*aby+abz*abz||1e-9;let t=(apx*abx+apy*aby+apz*abz)/L;t=Math.max(0,Math.min(1,t));
  const dx=apx-abx*t,dy=apy-aby*t,dz=apz-abz*t;return Math.sqrt(dx*dx+dy*dy+dz*dz);}

function skinGeometry(geo,sigma=.045){
  const pos=geo.attributes.position,n=pos.count;
  const idx=new Uint16Array(n*4),wt=new Float32Array(n*4),uv=new Float32Array(n*2);
  geo.computeBoundingBox();const bb=geo.boundingBox;const W=bb.max.x-bb.min.x,H=bb.max.y-bb.min.y;
  const p=[0,0,0];
  for(let i=0;i<n;i++){
    p[0]=pos.getX(i);p[1]=pos.getY(i);p[2]=pos.getZ(i);
    const c=[];
    for(let b=0;b<B.length;b++){
      const nm=B[b][0];const side=nm.endsWith('L')?1:nm.endsWith('R')?-1:0;
      if(side&&p[0]*side<-.07)continue;                         // never skin to the opposite side
      if((nm.startsWith('thigh')||nm.startsWith('shin')||nm.startsWith('foot'))&&p[1]>.95)continue;
      if((nm.startsWith('upperArm')||nm.startsWith('forearm')||nm.startsWith('hand'))&&p[1]<.6)continue;
      c.push([segDist(p,B[b][2],B[b][3]),b]);
    }
    c.sort((x,y)=>x[0]-y[0]);
    const d0=c[0][0];let sum=0;const k=[];
    for(let j=0;j<Math.min(4,c.length);j++){const w=Math.exp(-(c[j][0]-d0)/sigma);if(w<.02)break;k.push([c[j][1],w]);sum+=w;}
    for(let j=0;j<4;j++){idx[i*4+j]=j<k.length?k[j][0]:0;wt[i*4+j]=j<k.length?k[j][1]/sum:0;}
    uv[i*2]=(p[0]-bb.min.x)/W;uv[i*2+1]=(p[1]-bb.min.y)/H;
  }
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(idx,4));
  geo.setAttribute('skinWeight',new THREE.Float32BufferAttribute(wt,4));
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}

function heroMaterial(texF,texB){
  const m=new THREE.MeshLambertMaterial({map:texF,color:0xcfcfcf,emissive:0xffffff,emissiveIntensity:.30});
  const hook=sh=>{
    sh.uniforms.mapB={value:texB};
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRestN;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRestN=normal;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vRestN;\nuniform sampler2D mapB;')
      .replace('#include <map_fragment>','vec4 sF=texture2D(map,vMapUv);vec4 sB=texture2D(mapB,vMapUv);float fw=smoothstep(-0.45,0.45,vRestN.z);vec4 pmix=mix(sB,sF,fw);float sideW=max(1.0-smoothstep(0.22,0.65,abs(vRestN.z)),smoothstep(0.28,0.62,abs(vRestN.y)));vec4 blurC=mix(textureLod(mapB,vMapUv,7.0),textureLod(map,vMapUv,7.0),fw);pmix=mix(pmix,blurC,sideW);diffuseColor*=pmix;')
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance*=pmix.rgb;');
  };
  m.onBeforeCompile=hook;m.userData.hook=hook;
  m.customProgramCacheKey=()=>'heroMat';
  return m;
}

export async function loadHeroAssets(basePath=''){
  const tl=new THREE.TextureLoader();
  const ld=u=>{const t=tl.load(basePath+u);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;};
  const texF=ld('assets/hero_front.jpg'),texB=ld('assets/hero_back.jpg');
  await Promise.all([texF,texB].map(t=>new Promise(res=>{const im=t.image;if(im&&im.complete&&im.naturalWidth)return res();if(im&&im.addEventListener){im.addEventListener('load',res,{once:true});im.addEventListener('error',res,{once:true});}else res();})));
  const gl=new GLTFLoader();
  const loadGeo=async u=>{const g=await gl.loadAsync(basePath+u);let geo=null;g.scene.traverse(o=>{if(o.isMesh&&!geo)geo=o.geometry;});
    geo=geo.clone();geo.computeVertexNormals();skinGeometry(geo);return geo;};
  const [full,ped]=await Promise.all([loadGeo('model/hero_game.glb'),loadGeo('model/hero_ped.glb')]);
  return {full,ped,texF,texB,mat:heroMaterial(texF,texB)};
}


// ---------- pedestrian looks: recolour the hero texture regions (skin / hair / shirt / trousers / shoes) -> many different people from one texture
const LOOK_CACHE=new Map();
export const PALETTE={
  skin:[0xf3cfb3,0xe6b999,0xd29b6e,0xb57a4c,0x8a5a36,0x5e3b25],
  hair:[0x2a1c13,0x4a3020,0x6b4a2a,0xc9a45e,0x1a1a1a,0x7e3a22,0x8d8d8d],
  shirt:[0xf4f4f4,0x1f2226,0xb83a2e,0x2d68c4,0x2f9a58,0xe6b422,0x7d52b3,0xe27a24,0x19b394,0xd96a9a,0x8b97a3,0x34476a,0xe8e2cf,0x6a3d2d,0x4a6b3a,0xc2c7cf],
  pants:[0x4a6a9a,0x22252b,0x6b5b45,0x4b5a3a,0x8a8f98,0xb8a98a,0x1f2d4b,0x7a3b3b,0x39414d],
  shoes:[0xf2f2f2,0x1f1f1f,0x4a3a2a,0xb8b8b8,0xa8382d]
};
function recolorTexture(tex,look,W=512){
  const img=tex.image;if(!img||!img.width)return tex;
  const H=Math.round(W*img.height/img.width),cv=document.createElement('canvas');cv.width=W;cv.height=H;const cx=cv.getContext('2d');cx.drawImage(img,0,0,W,H);
  const d=cx.getImageData(0,0,W,H),p=d.data;
  const C=h=>[(h>>16)&255,(h>>8)&255,h&255],sk=C(look.skin),hr=C(look.hair),sh=C(look.shirt),pa=C(look.pants),so=C(look.shoes);
  for(let y=0;y<H;y++){const yy=y/H;for(let x=0;x<W;x++){const i=(y*W+x)*4;const r=p[i],g=p[i+1],b=p[i+2];
    const mx=Math.max(r,g,b),mn=Math.min(r,g,b),sat=(mx-mn)/(mx||1),lum=(.3*r+.59*g+.11*b)/255;
    let t=null,k=1;
    if(yy<.21&&lum<.34&&r>=b-6){t=hr;k=lum/.17;}
    else if(r>g&&g>b&&sat>.2&&sat<.62&&lum>.33){p[i]=Math.min(255,r*sk[0]/214);p[i+1]=Math.min(255,g*sk[1]/152);p[i+2]=Math.min(255,b*sk[2]/116);continue;}
    else if(yy>.42&&yy<.935&&b>=r-4&&sat>.1){t=pa;k=lum/.5;}
    else if(yy>.9&&sat<.22){t=so;k=lum/.85;}
    else if(yy<.56&&sat<.17&&lum>.28){t=sh;k=lum/.88;}
    if(t){p[i]=Math.min(255,t[0]*k);p[i+1]=Math.min(255,t[1]*k);p[i+2]=Math.min(255,t[2]*k);}}}
  cx.putImageData(d,0,0);const out=new THREE.CanvasTexture(cv);out.colorSpace=THREE.SRGBColorSpace;out.anisotropy=4;out.flipY=tex.flipY;return out;
}
function lookMaterial(assets,look){
  const key=[look.skin,look.hair,look.shirt,look.pants,look.shoes].join('-');let m=LOOK_CACHE.get(key);if(m)return m;
  m=heroMaterial(recolorTexture(assets.texF,look),recolorTexture(assets.texB,look));LOOK_CACHE.set(key,m);return m;
}
export function randomLook(rnd){
  const pick=a=>a[Math.floor(rnd()*a.length)];
  const kind=rnd();   // body build
  let h=.93+(rnd()-.5)*.1,w=1,d=1;
  if(kind<.16){w=.9;d=.9;}                                   // slim
  else if(kind<.34){w=1.22;d=1.28;h-=.01;}                   // heavier build
  else if(kind<.42){h*=1.07;w=.96;d=.98;}                    // tall
  else if(kind<.5){h*=.9;w=1.02;d=1.02;}                     // short
  else if(kind<.56){h*=.74;w=.78;d=.78;}                     // child
  return {look:{skin:pick(PALETTE.skin),hair:pick(PALETTE.hair),shirt:pick(PALETTE.shirt),pants:pick(PALETTE.pants),shoes:pick(PALETTE.shoes)},body:{h,w,d}};
}
export function createHero(assets,{ped=false,tint=0xffffff,scale=.93,look=null,body=null}={}){
  const geo=ped?assets.ped:assets.full;
  let mat=assets.mat;
  if(look)mat=lookMaterial(assets,look);
  else if(tint!==0xffffff){mat=assets.mat.clone();mat.color.set(0xcfcfcf).multiply(new THREE.Color(tint));mat.onBeforeCompile=assets.mat.userData.hook;mat.customProgramCacheKey=assets.mat.customProgramCacheKey;}
  const mesh=new THREE.SkinnedMesh(geo,mat);mesh.frustumCulled=false;mesh.castShadow=true;
  const bones={},list=[];
  for(const [name,parent,joint] of B){
    const b=new THREE.Bone();b.name=name;
    const pj=parent?B.find(x=>x[0]===parent)[2]:[0,0,0];
    b.position.set(joint[0]-pj[0],joint[1]-pj[1],joint[2]-pj[2]);
    bones[name]=b;list.push(b);if(parent)bones[parent].add(b);
  }
  mesh.add(bones.root);mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  const inner=new THREE.Group();inner.rotation.y=Math.PI;if(body)inner.scale.set(body.w,body.h,body.d);else inner.scale.setScalar(scale);inner.add(mesh);
  const group=new THREE.Group();group.add(inner);
  const rest={rootY:bones.root.position.y};
  return {group,bones,mesh,rest,phase:Math.random()*6,t:0,speed:0};
}

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};

// speed in m/s; turn = signed turn rate (rad/s) for banking.
export function animateHero(h,dt,speed,turn=0){
  const b=h.bones;h.t+=dt;h.speed=speed;
  const a=sstep(.05,1.6,speed);                  // 0 idle .. 1 walking
  const g=clamp((speed-1.8)/(6.2-1.8),0,1);      // 0 walk .. 1 sprint
  const cyc=lerp(1.45,3.5,g);                    // metres per full gait cycle
  h.phase+=Math.PI*2*speed*dt/cyc;
  const ph=h.phase;
  const A=lerp(.48,.98,g)*a, K=lerp(.60,1.35,g)*a, ARM=lerp(.42,.95,g)*a, ELB=lerp(.18,1.5,g)*a, LEAN=lerp(.02,.30,g)*a, BOB=lerp(.022,.07,g)*a;
  const armDown=.42;
  for(const [s,sg] of[['L',1],['R',-1]]){
    const p=ph+(s==='L'?0:Math.PI);
    const sw=Math.sin(p),cs=Math.cos(p);
    const thigh=-(A*sw);                                   // forward swing = negative x (model front +z)
    const knee=K*Math.max(0,cs)*(.55+.45*Math.abs(sw))+.05*a;
    b['thigh'+s].rotation.set(thigh,0,0);
    b['shin'+s].rotation.set(knee,0,0);
    b['foot'+s].rotation.set(-(thigh+knee)*.8+.12*Math.max(0,-sw)*a,0,0);
    b['upperArm'+s].rotation.set(ARM*sw,0,-sg*armDown);    // opposite to the same-side leg
    b['forearm'+s].rotation.set(-(.20+ELB*(.5+.5*Math.max(0,-sw))),0,0);
    b['hand'+s].rotation.set(0,0,0);
  }
  const idle=1-a, br=Math.sin(h.t*1.7);
  b.root.position.y=h.rest.rootY-BOB*Math.abs(Math.cos(ph))+idle*.004*br;
  b.root.position.x=idle*Math.sin(h.t*.55)*.012;
  b.root.rotation.set(0,Math.sin(ph)*.09*a,clamp(-turn*.035,-.18,.18)*a);
  b.spine.rotation.set(LEAN*.55+idle*.012*br,-Math.sin(ph)*.10*a,0);
  b.chest.rotation.set(LEAN*.45+idle*.018*br,-Math.sin(ph)*.12*a,clamp(turn*.03,-.15,.15)*a);
  b.neck.rotation.set(-LEAN*.4,Math.sin(ph)*.05*a,0);
  b.head.rotation.set(-LEAN*.3+idle*.01*Math.sin(h.t*.8),Math.sin(h.t*.4)*.12*idle,0);
  if(idle>0){for(const s of['L','R']){b['upperArm'+s].rotation.x+=idle*.03*Math.sin(h.t*1.7+(s==='L'?0:1));b['forearm'+s].rotation.x-=idle*.12;}}
}

export {B,J};
