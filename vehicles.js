// Vehicles: 5 original (brand-free) car models with their own shape AND physics, plus the streetcar.
import * as THREE from 'three';
import {mergeGeometries as _mg} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';   // the web build ships meshopt-compressed car models (gltfpack)
const UNIT=new THREE.BoxGeometry(1,1,1);
let ENV=null;const ENVMATS=[];
export function setCarEnv(t){ENV=t;}
export function setCarReflect(k){for(const [m,b] of ENVMATS)m.reflectivity=b*k;}
const _avgCache=new WeakMap();
function avgMapColor(map){
  if(_avgCache.has(map))return _avgCache.get(map);
  let c=new THREE.Color(0x8a8f98);
  try{const cv=document.createElement('canvas');cv.width=cv.height=8;const g=cv.getContext('2d');g.drawImage(map.image,0,0,8,8);const d=g.getImageData(0,0,8,8).data;let r=0,gg=0,b=0,n=0;
    for(let i=0;i<d.length;i+=4){if(d[i+3]<128)continue;r+=d[i];gg+=d[i+1];b+=d[i+2];n++;}
    if(n)c=new THREE.Color().setRGB(r/n/255,gg/n/255,b/n/255,THREE.SRGBColorSpace);}catch(e){}
  _avgCache.set(map,c);return c;}
const solid=(c,k=.25)=>new THREE.MeshLambertMaterial({color:c,emissive:c,emissiveIntensity:k});
const shiny=(c,k=.25,s=40)=>new THREE.MeshPhongMaterial({color:c,emissive:c,emissiveIntensity:k,shininess:s,specular:0x443322});

// body/cabin = side profiles in metres (x along the car, front = +x, y up).  phys: acc m/s2 at standstill, drag so that acc-drag*v ~ 1.2 at vmax,
// brake m/s2, steer = max wheel angle at low speed, steerSpeed = steering fall-off with speed, L = wheelbase (turn rate), roll = body lean, bump = speed kept after a hit.
const mk=(acc,vmax)=>(acc-1.2)/vmax;
export const CAR_TYPES={
  sedan:{name:'Sedan',len:4.4,wid:1.76,fz:1.45,rz:1.4,wr:.36,
    body:[[-2.2,.34],[2.2,.34],[2.2,.8],[1.9,.93],[1.0,.97],[-1.0,.97],[-1.75,.97],[-2.2,.88]],cabin:[[-1.05,.95],[-.62,1.46],[.66,1.46],[1.2,.95]],roof:{x:.03,len:1.3,y:1.49},
    ySill:.34,yBelt:.97,vSill:.18,vBelt:.63,weight:30,snd:48,
    phys:{acc:12,drag:mk(12,46),vmax:46,brake:21,grip:1.35,steer:.62,steerSpeed:.045,L:2.9,roll:.006,bump:.55,ai:1}},
  hatch:{name:'Compact',len:3.8,wid:1.68,fz:1.2,rz:1.12,wr:.32,
    body:[[-1.9,.3],[1.9,.3],[1.9,.74],[1.6,.88],[.8,.93],[-1.3,.93],[-1.9,.95]],cabin:[[-1.5,.92],[-1.3,1.5],[.45,1.5],[1.05,.92]],roof:{x:-.45,len:1.7,y:1.53},
    ySill:.3,yBelt:.93,vSill:.24,vBelt:.62,weight:26,snd:58,
    phys:{acc:11,drag:mk(11,42),vmax:42,brake:20,grip:1.4,steer:.72,steerSpeed:.04,L:2.4,roll:.009,bump:.45,ai:.9}},
  suv:{name:'SUV',len:4.7,wid:1.9,fz:1.5,rz:1.4,wr:.4,
    body:[[-2.35,.42],[2.35,.42],[2.35,.96],[2.0,1.1],[1.1,1.15],[-2.0,1.15],[-2.35,1.02]],cabin:[[-2.0,1.12],[-1.85,1.9],[.95,1.9],[1.5,1.12]],roof:{x:-.45,len:2.7,y:1.93},
    ySill:.42,yBelt:1.15,vSill:.27,vBelt:.63,weight:20,snd:42,
    phys:{acc:10,drag:mk(10,40),vmax:40,brake:19,grip:1.25,steer:.52,steerSpeed:.05,L:3.0,roll:.013,bump:.62,ai:.95}},
  pickup:{name:'Pickup',len:5.3,wid:1.95,fz:1.75,rz:1.55,wr:.42,
    body:[[-2.65,.48],[2.65,.48],[2.65,1.0],[2.3,1.12],[1.5,1.16],[-.4,1.16],[-2.65,1.16]],cabin:[[-.5,1.12],[-.28,1.85],[1.0,1.85],[1.55,1.12]],roof:{x:.5,len:1.2,y:1.88},
    ySill:.48,yBelt:1.16,vSill:.14,vBelt:.5,weight:12,snd:36,
    phys:{acc:10,drag:mk(10,38),vmax:38,brake:18,grip:1.2,steer:.5,steerSpeed:.055,L:3.4,roll:.012,bump:.66,ai:.95}},
  sports:{name:'Coupe',len:4.3,wid:1.86,fz:1.3,rz:1.25,wr:.34,
    body:[[-2.15,.28],[2.15,.28],[2.15,.6],[1.7,.74],[.6,.8],[-1.4,.82],[-2.15,.78]],cabin:[[-.95,.8],[-.3,1.2],[.55,1.2],[1.05,.8]],roof:{x:.1,len:1.0,y:1.23},
    ySill:.28,yBelt:.8,vSill:.19,vBelt:.48,weight:8,snd:66,
    phys:{acc:17,drag:mk(17,62),vmax:62,brake:25,grip:1.5,steer:.56,steerSpeed:.04,L:2.6,roll:.004,bump:.5,ai:1.15}}
};
CAR_TYPES.ambulance={...CAR_TYPES.suv,name:'Ambulance',len:5.3,wid:2.0,fz:1.8,rz:1.55,wr:.4,weight:1.5,snd:36,phys:{...CAR_TYPES.suv.phys,acc:8.5,vmax:34,grip:1.1,steer:.45}};
export const CAR_KEYS=Object.keys(CAR_TYPES);
let carTex={};                                   // type -> [THREE.Texture variants]
export const setCarTextures=t=>{carTex=t;};
export const pickCarType=r=>{const tot=CAR_KEYS.reduce((a,k)=>a+CAR_TYPES[k].weight,0);let x=r*tot;for(const k of CAR_KEYS){x-=CAR_TYPES[k].weight;if(x<=0)return k;}return 'sedan';};

function paintGeo(geo,sp){
  const pos=geo.attributes.position,nor=geo.attributes.normal,uv=new Float32Array(pos.count*2);
  const cl=(x,a,b)=>Math.min(b,Math.max(a,x));
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),nz=nor.getZ(i);
    if(Math.abs(nz)>.5){uv[i*2]=cl((sp.len/2-x)/sp.len,0,1);uv[i*2+1]=sp.vSill+(cl(y,sp.ySill,sp.yBelt)-sp.ySill)/(sp.yBelt-sp.ySill)*(sp.vBelt-sp.vSill);}
    else{uv[i*2]=.5;uv[i*2+1]=(sp.vSill+sp.vBelt)/2;}
  }
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}
const poly=pts=>{const s=new THREE.Shape();pts.forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));return s;};

const mergeGeometries=_mg;

// per-model extra details (x values are along the car, front = +x)
const DETAILS={
  sedan:{hood:[1.0,1.85,.975],trunk:[-1.75,-1.0,.975],doors:[1.12,.1,-.98],extra:'none'},
  hatch:{hood:[.8,1.6,.93],trunk:null,doors:[.98,-.28],extra:'none'},
  suv:{hood:[1.1,2.05,1.15],trunk:null,doors:[1.42,.38,-.62,-1.86],extra:'rails'},
  pickup:{hood:[1.5,2.35,1.16],trunk:null,doors:[1.45,.4,-.42],extra:'bed'},
  sports:{hood:[.55,1.8,.795],trunk:[-1.9,-1.3,.83],doors:[1.0,-.55],extra:'spoiler'}
};
class Parts{
  constructor(){this.map=new Map();}
  add(mat,geo,{p=[0,0,0],r=[0,0,0],s=[1,1,1]}={}){
    const g=geo.index?geo.toNonIndexed():geo;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p[0],p[1],p[2]),new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0],r[1],r[2])),new THREE.Vector3(s[0],s[1],s[2])));
    for(const k of Object.keys(g.attributes))if(k!=='position'&&k!=='normal'&&k!=='uv')g.deleteAttribute(k);
    if(!g.attributes.uv)g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
    if(!this.map.has(mat))this.map.set(mat,[]);this.map.get(mat).push(g);
  }
  box(mat,w,h,d,x,y,z,r){this.add(mat,new THREE.BoxGeometry(w,h,d),{p:[x,y,z],r:r||[0,0,0]});}
  build(parent,cast=true){for(const [mat,list] of this.map){const m=new THREE.Mesh(mergeGeometries(list,false),mat);m.castShadow=cast;parent.add(m);}}
}
const constUV=(geo,u,v)=>{const n=geo.attributes.position.count,a=new Float32Array(n*2);for(let i=0;i<n;i++){a[i*2]=u;a[i*2+1]=v;}geo.setAttribute('uv',new THREE.BufferAttribute(a,2));return geo;};
const MAT={rubber:solid(0x161616,.1),rim:new THREE.MeshPhongMaterial({color:0xcdd0d4,emissive:0x555555,emissiveIntensity:.4,shininess:90,specular:0xffffff}),
  plastic:solid(0x1d1f23,.25),chrome:new THREE.MeshPhongMaterial({color:0xdfe3e8,emissive:0x666a70,emissiveIntensity:.5,shininess:120,specular:0xffffff}),
  inside:solid(0x2a2c31,.3),plate:solid(0xdad8d0,.4),amber:new THREE.MeshBasicMaterial({color:0xff9a1a}),reverse:new THREE.MeshBasicMaterial({color:0xe8e8e8}),
  headLens:new THREE.MeshBasicMaterial({color:0xfff4c8}),fog:new THREE.MeshBasicMaterial({color:0xf2e6a8})};

function makeWheel(wr,tw){
  const spin=new THREE.Group();const P=new Parts();
  const tire=new THREE.CylinderGeometry(wr,wr,tw,20);tire.rotateZ(Math.PI/2);P.add(MAT.rubber,tire);
  for(let k=0;k<18;k++){const b=new THREE.BoxGeometry(tw*.96,.05,wr*.34);b.translate(0,wr+.01,0);P.add(MAT.rubber,b,{r:[k/18*Math.PI*2,0,0]});}   // tread blocks
  const rim=new THREE.CylinderGeometry(wr*.64,wr*.64,tw+.03,18);rim.rotateZ(Math.PI/2);P.add(MAT.rim,rim);
  for(let k=0;k<5;k++){const sp=new THREE.BoxGeometry(tw+.07,wr*.62,.055);sp.translate(0,wr*.33,0);P.add(MAT.chrome,sp,{r:[k/5*Math.PI*2,0,0]});}      // spokes
  const hub=new THREE.CylinderGeometry(wr*.16,wr*.16,tw+.09,10);hub.rotateZ(Math.PI/2);P.add(MAT.chrome,hub);
  const disc=new THREE.CylinderGeometry(wr*.5,wr*.5,tw-.04,14);disc.rotateZ(Math.PI/2);P.add(MAT.plastic,disc);                                       // brake disc behind spokes
  P.build(spin);return spin;
}

// ---------- smooth lofted bodies: rounded-box cross-sections along the car (hood slope, shoulders, tumblehome) ----------
const clampN=(x,a,b)=>Math.min(b,Math.max(a,x));
const polyFn=pts=>{const p=[...pts].sort((a,b)=>a[0]-b[0]);return x=>{if(x<=p[0][0])return p[0][1];for(let i=0;i<p.length-1;i++)if(x<=p[i+1][0]){const t=(x-p[i][0])/((p[i+1][0]-p[i][0])||1);return p[i][1]+(p[i+1][1]-p[i][1])*t;}return p[p.length-1][1];};};
const smoothArr=(a,passes)=>{let b=a.slice();for(let k=0;k<passes;k++){const c=b.slice();for(let i=1;i<b.length-1;i++)c[i]=(b[i-1]+2*b[i]+b[i+1])/4;b=c;}return b;};
function makeShape(o){
  const N=o.stations,A=o.around,L=o.L;
  const xs=[];for(let i=0;i<=N;i++)xs.push(-L/2+L*(1-Math.cos(Math.PI*i/N))/2);
  const tops=smoothArr(xs.map(o.top),o.smooth||3),bots=xs.map(o.bot),hws=smoothArr(xs.map(o.hw),2);
  const envAt=x=>{const d=Math.min(x+L/2,L/2-x);return d>=o.endR?1:Math.sqrt(Math.max(0,1-((o.endR-d)/o.endR)**2));};
  const lerpArr=(arr,x)=>{let lo=0,hi=N;while(hi-lo>1){const m=(lo+hi)>>1;if(xs[m]<=x)lo=m;else hi=m;}const t=(x-xs[lo])/((xs[hi]-xs[lo])||1);return arr[lo]+(arr[hi]-arr[lo])*clampN(t,0,1);};
  const at=x=>({top:lerpArr(tops,x),bot:lerpArr(bots,x),hw:lerpArr(hws,x),env:envAt(x)});
  const lat=(x,y)=>{const q=at(x);const yc=(q.top+q.bot)/2,hh=(q.top-q.bot)/2;const r=Math.abs((y-yc)/hh);if(r>=1)return 0;const n=y>=yc?o.nTop:o.nBot;
    return q.hw*q.env*Math.pow(1-Math.pow(r,n),1/n)*(y>yc?(1-o.tumble*r*r):1);};
  const pos=[],idx=[];
  for(let i=0;i<=N;i++){const x=xs[i],env=envAt(x),yc=(tops[i]+bots[i])/2,hh=(tops[i]-bots[i])/2;
    for(let j=0;j<A;j++){const th=j/A*Math.PI*2,c=Math.cos(th),sn=Math.sin(th);const nn=sn>=0?o.nTop:o.nBot,ex=2/nn;
      const sv=Math.sign(sn)*Math.pow(Math.abs(sn),ex),cv=Math.sign(c)*Math.pow(Math.abs(c),ex);
      const lx=hws[i]*env*cv*(sn>0?1-o.tumble*sv*sv:1),ly=yc+hh*env*sv;pos.push(lx,ly,-x);}}
  for(let i=0;i<N;i++)for(let j=0;j<A;j++){const a=i*A+j,b=i*A+(j+1)%A,c=(i+1)*A+j,d=(i+1)*A+(j+1)%A;idx.push(a,c,b,b,c,d);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();
  return {geo,at,lat,xs,N,A};
}
const ell=(P,mat,sx,sy,sz,x,y,z,r)=>P.add(mat,new THREE.SphereGeometry(1,14,10),{p:[x,y,z],s:[sx,sy,sz],r:r||[0,0,0]});
const cap=(P,mat,rad,len,x,y,z,rot,sc)=>{const g=new THREE.CapsuleGeometry(rad,len,4,8);P.add(mat,g,{p:[x,y,z],r:rot||[0,0,0],s:sc||[1,1,1]});};

function makeCarOld(type,color=0xe8e4dc,{variant=0,taxi=false,paintTex=null}={}){
  const sp=CAR_TYPES[type]||CAR_TYPES.sedan,D=DETAILS[type]||DETAILS.sedan;
  const g=new THREE.Group();const body=new THREE.Group();g.add(body);
  const w=sp.wid,hw=w/2,L=sp.len,Z=x=>-x;
  const tex=paintTex||(carTex[type]&&carTex[type][variant%carTex[type].length]);
  const nT={sedan:2.7,hatch:2.7,suv:3.4,pickup:4.4,sports:2.3}[type]||2.8;
  // ---- body loft ----
  const topPts=sp.body.slice(2).map(q=>[q[0],q[1]]);
  const bodyShape=makeShape({L,stations:64,around:30,top:polyFn(topPts),bot:x=>sp.ySill+.05*Math.pow(Math.abs(x)/(L/2),6),hw:x=>hw*(1-.07*Math.pow(Math.abs(x)/(L/2),2.5)),nTop:nT,nBot:7,tumble:.1,endR:.42});
  const bgeo=bodyShape.geo;
  let mat=new THREE.MeshPhongMaterial({color,emissive:color,emissiveIntensity:.28,shininess:70,specular:0x665544,side:THREE.DoubleSide});
  if(tex){                                       // painted side texture projected from the side; hood/roof/ends use a flat patch
    const pos=bgeo.attributes.position,nor=bgeo.attributes.normal,uv=new Float32Array(pos.count*2);
    for(let k=0;k<pos.count;k++){const x=-pos.getZ(k),y=pos.getY(k),nx=Math.abs(nor.getX(k));
      if(nx>.5){uv[k*2]=clampN((L/2-x)/L,0,1);uv[k*2+1]=sp.vSill+(clampN(y,sp.ySill,sp.yBelt)-sp.ySill)/(sp.yBelt-sp.ySill)*(sp.vBelt-sp.vSill);}
      else{uv[k*2]=.5;uv[k*2+1]=(sp.vSill+sp.vBelt)/2;}}
    bgeo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    mat=new THREE.MeshPhongMaterial({map:tex,color:0xc8c8c8,emissive:0xffffff,emissiveMap:tex,emissiveIntensity:.33,shininess:45,specular:0x554433,side:THREE.DoubleSide});}
  else bgeo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(bgeo.attributes.position.count*2),2));
  const bm=new THREE.Mesh(bgeo,mat);bm.castShadow=true;body.add(bm);
  const panel=mat,uPatch=.5,vPatch=(sp.vSill+sp.vBelt)/2,mkPanel=geo=>tex?constUV(geo,uPatch,vPatch):geo;
  // ---- greenhouse loft (glass sides, body-colour roof) ----
  const cabTop=polyFn(sp.cabin.map(q=>[q[0],q[1]]));
  const top=Math.max(...sp.cabin.map(q=>q[1])),cb=sp.cabin[0][1],cxF=sp.cabin[3][0],cxR=sp.cabin[0][0];
  const cabW=hw-.15;
  const cabShape=makeShape({L:cxF-cxR,stations:44,around:24,top:x=>cabTop(x+(cxF+cxR)/2),bot:()=>cb-.06,hw:()=>cabW,nTop:2.2,nBot:3,tumble:.26,endR:.1,smooth:4});
  const cx0=(cxF+cxR)/2;
  const cgeo=cabShape.geo;{const pos=cgeo.attributes.position;pos.array.forEach((v,k)=>{if(k%3===2)pos.array[k]=-(-v+cx0);});pos.needsUpdate=true;}
  const gIdx=[],rIdx=[];{const ix=cgeo.index.array,pos=cgeo.attributes.position;for(let k=0;k<ix.length;k+=3){const a=ix[k],b=ix[k+1],c=ix[k+2];
      const ay=pos.getY(a),by=pos.getY(b),cy=pos.getY(c);const ux=pos.getX(b)-pos.getX(a),uy=by-ay,uz=pos.getZ(b)-pos.getZ(a),vx=pos.getX(c)-pos.getX(a),vy=cy-ay,vz=pos.getZ(c)-pos.getZ(a);
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,nl=Math.hypot(nx,ny,nz)||1;
      ((Math.abs(ny)/nl>.8&&(ay+by+cy)/3>cb+.55*(top-cb))?rIdx:gIdx).push(a,b,c);}}
  const mkSub=ids=>{const q=new THREE.BufferGeometry();q.setAttribute('position',cgeo.attributes.position);q.setAttribute('normal',cgeo.attributes.normal);q.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(cgeo.attributes.position.count*2),2));q.setIndex(ids);return q;};
  const glassMat=new THREE.MeshPhongMaterial({color:0x1e2f45,emissive:0x0c1626,shininess:120,specular:0xcfd8e4,transparent:true,opacity:.78,depthWrite:false,side:THREE.DoubleSide});
  const gm=new THREE.Mesh(mkSub(gIdx),glassMat);gm.renderOrder=2;body.add(gm);
  const roofMat=tex?new THREE.MeshPhongMaterial({color:0xd0d0d0,emissive:0x808080,emissiveIntensity:.35,shininess:50,side:THREE.DoubleSide}):mat;
  const rgeo=mkSub(rIdx);if(tex)constUV(rgeo,.5,(sp.vSill+sp.vBelt)/2);const rm=new THREE.Mesh(rgeo,tex?mat:roofMat);rm.castShadow=true;body.add(rm);
  const cabLat=(x,y)=>{const xx=x-cx0;const q=cabShape.at(xx);const yc=(q.top+q.bot)/2,hh=(q.top-q.bot)/2;const r=Math.abs((y-yc)/hh);if(r>=1)return 0;return q.hw*q.env*Math.pow(1-Math.pow(r,y>=yc?2.2:3),1/(y>=yc?2.2:3))*(y>yc?(1-.26*r*r):1);};
  // ---- details (merged per material) ----
  const P=new Parts(),plastic=MAT.plastic,chrome=MAT.chrome;
  const tailM=new THREE.MeshBasicMaterial({color:0x7a1010});
  const bAt=x=>bodyShape.at(x),frontTop=bAt(L/2-.25).top,rearTop=bAt(-L/2+.25).top;
  // lamps as integrated ellipsoids
  for(const sd of[-1,1]){
    const fx=L/2-.24,fl=bodyShape.lat(fx,frontTop-.13)*.78;
    ell(P,chrome,.23,.115,.085,sd*fl,frontTop-.13,Z(fx+.03));ell(P,MAT.headLens,.19,.085,.07,sd*fl,frontTop-.13,Z(fx+.075));
    ell(P,MAT.amber,.075,.04,.05,sd*(fl+.19),frontTop-.17,Z(fx+.05));ell(P,MAT.fog,.07,.045,.05,sd*(fl*.9),sp.ySill+.15,Z(L/2-.1));
    const rx=-L/2+.22,rl=bodyShape.lat(rx,rearTop-.12)*.8;
    ell(P,chrome,.24,.12,.08,sd*rl,rearTop-.12,Z(rx-.03));ell(P,MAT.reverse,.07,.04,.05,sd*(rl*.45),rearTop-.26,Z(rx-.06));
    // mirrors
    const mx=cxF-.08,my=cb+.1,ml=cabLat(mx,cb+.02)+.04;
    P.box(plastic,.1,.03,.03,sd*(ml+.05),my,Z(mx));ell(P,plastic,.07,.06,.04,sd*(ml+.14),my+.02,Z(mx-.02));
    // handles
    const ds=D.doors;for(let k=0;k<ds.length-1;k++){const hx=(ds[k]+ds[k+1])/2-.13,hy=cb-.07;cap(P,chrome,.013,.12,sd*(bodyShape.lat(hx,hy)+.012),hy,Z(hx),[Math.PI/2,0,0]);}
    // door seams when not painted
    if(!tex){for(const dx of ds){for(let yy=sp.ySill+.08;yy<cb-.02;yy+=.07)P.box(plastic,.012,.065,.014,sd*(bodyShape.lat(dx,yy)+.004),yy,Z(dx));}}
  }
  // tail lenses use tailM (brake colour)
  const tailG=new THREE.Group();for(const sd of[-1,1]){const rx=-L/2+.22,rl=bodyShape.lat(rx,rearTop-.12)*.8;const m=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),tailM);m.scale.set(.19,.085,.06);m.position.set(sd*rl,rearTop-.12,Z(rx-.07));tailG.add(m);}body.add(tailG);
  // bumpers (capsules), grille, plates, exhaust
  const bump=(z,dir)=>{const c=new THREE.CapsuleGeometry(.1,w-.5,4,10);c.rotateZ(Math.PI/2);P.add(plastic,c,{p:[0,sp.ySill+.1,z],s:[1,1,1.2]});P.box(chrome,w-.6,.03,.04,0,sp.ySill+.2,z+dir*.08);};
  bump(Z(L/2+.01),-1);bump(Z(-L/2-.01),1);
  ell(P,plastic,.36,.085,.07,0,frontTop-.28,Z(L/2-.04));for(let k=0;k<3;k++)P.box(chrome,.62,.014,.03,0,frontTop-.33+k*.065,Z(L/2+.02));
  P.box(MAT.plate,.5,.13,.02,0,sp.ySill+.21,Z(L/2+.13));P.box(MAT.plate,.5,.13,.02,0,sp.ySill+.22,Z(-L/2-.13));
  {const ex=new THREE.CylinderGeometry(.045,.045,.22,10);ex.rotateX(Math.PI/2);P.add(chrome,ex,{p:[-hw+.35,sp.ySill-.02,Z(-L/2-.1)]});}
  // wheel arches + dark wheel wells on the (rounded) body side
  const axles=[[-1,-sp.fz],[1,-sp.fz],[-1,sp.rz],[1,sp.rz]];
  for(const [sx,sz] of axles){const lx=bodyShape.lat(-sz,sp.wr+.12)+.012;
    const arch=new THREE.TorusGeometry(sp.wr+.08,.045,8,20,Math.PI);arch.rotateY(Math.PI/2);P.add(plastic,arch,{p:[sx*lx,sp.wr,sz]});
    const well=new THREE.CircleGeometry(sp.wr+.1,20);well.rotateY(sx>0?Math.PI/2:-Math.PI/2);P.add(plastic,well,{p:[sx*(lx-.004),sp.wr,sz]});}
  // ---- interior ----
  const seatMat=new THREE.MeshLambertMaterial({color:0x3b3f46,emissive:0x23262b,emissiveIntensity:.5});
  {const cabMid=(cxF+cxR)/2,rowF=cabMid+.45,rowR=cabMid-.55;
   const seat=(x,lat)=>{cap(P,seatMat,.2,.0,lat,cb-.02,Z(x),[0,0,Math.PI/2],[1,.55,1.15]);   // cushion
     cap(P,seatMat,.2,.28,lat,cb+.3,Z(x-.3),[.2,0,0],[1,1,.45]);ell(P,seatMat,.11,.09,.07,lat,cb+.62,Z(x-.35));};
   const dl=Math.min(.45,cabW-.35);seat(rowF,-dl);seat(rowF,dl);if(L>3.9&&type!=='sports'){seat(rowR,-dl);seat(rowR,dl);}
   // dashboard (smooth extruded profile), console, steering wheel + column, door cards, rear-view mirror
   const sh=new THREE.Shape();[[-.5,0],[0,0],[.02,.17],[-.1,.27],[-.32,.25],[-.5,.14]].forEach(([x,y],k)=>k?sh.lineTo(x,y):sh.moveTo(x,y));
   const dg=new THREE.ExtrudeGeometry(sh,{depth:cabW*2-.2,bevelEnabled:true,bevelThickness:.03,bevelSize:.03,bevelSegments:2});dg.translate(0,0,-(cabW-.1));dg.rotateY(Math.PI/2);
   P.add(MAT.inside,dg,{p:[0,cb-.04,Z(cxF-.07)]});
   P.box(MAT.inside,.15,.13,.7,0,cb+.02,Z(cabMid+.2));
   const wh=new THREE.TorusGeometry(.17,.024,8,18);P.add(plastic,wh,{p:[-dl,cb+.25,Z(cxF-.42)],r:[1.05,0,0]});
   const col=new THREE.CylinderGeometry(.02,.02,.3,6);P.add(plastic,col,{p:[-dl,cb+.17,Z(cxF-.3)],r:[1.05,0,0]});
   for(const sd of[-1,1])P.box(MAT.inside,.04,.38,Math.max(.5,cxF-cxR-.4),sd*(cabLat(cabMid,cb+.2)-.03),cb+.12,Z(cabMid));
   P.box(plastic,.18,.05,.04,0,top-.12,Z(cxF-.22));}
  // pillars along the slanted edges of the greenhouse
  for(const sd of[-1,1]){for(const [a0,a1] of[[sp.cabin[3],sp.cabin[2]],[sp.cabin[0],sp.cabin[1]]]){
      const dx=a1[0]-a0[0],dy=a1[1]-a0[1],Ln=Math.hypot(dx,dy),mx=(a0[0]+a1[0])/2,my=(a0[1]+a1[1])/2;
      P.add(plastic,new THREE.BoxGeometry(.05,.06,Ln),{p:[sd*(cabLat(mx,my)+.005),my,Z(mx)],r:[Math.atan2(-dy,-dx),0,0]});}
    P.box(plastic,.05,.045,sp.cabin[2][0]-sp.cabin[1][0],sd*(cabLat((sp.cabin[1][0]+sp.cabin[2][0])/2,top-.03)+.005),top-.025,Z((sp.cabin[1][0]+sp.cabin[2][0])/2));
    const ds=D.doors;ds.forEach((x,k)=>{if(k>0&&k<ds.length-1&&x<cxF-.2&&x>cxR+.2)P.box(plastic,.05,top-cb,.07,sd*(cabLat(x,cb+(top-cb)/2)+.005),(cb+top)/2,Z(x));});}
  // ---- model specific ----
  if(D.extra==='rails'){const rl=cabLat(-sp.roof.x,top-.02)*.8;for(const sd of[-1,1])cap(P,chrome,.02,sp.roof.len-.2,sd*rl,top+.07,Z(sp.roof.x),[Math.PI/2,0,0]);for(const k of[-.8,.8])cap(P,chrome,.018,rl*2-.1,0,top+.09,Z(sp.roof.x+k),[0,0,Math.PI/2]);}
  if(D.extra==='bed'){const bx0=-L/2+.05,bx1=-.4,by=sp.body[sp.body.length-2][1];const wl=bodyShape.lat(-1.2,by-.04)-.03;
    for(const sd of[-1,1])P.add(panel,mkPanel(new THREE.BoxGeometry(.07,.42,bx1-bx0)),{p:[sd*wl,by+.2,Z((bx0+bx1)/2)]});
    P.add(panel,mkPanel(new THREE.BoxGeometry(wl*2,.42,.07)),{p:[0,by+.2,Z(bx0+.03)]});P.add(panel,mkPanel(new THREE.BoxGeometry(wl*2,.4,.07)),{p:[0,by+.2,Z(bx1-.02)]});
    for(let k=0;k<7;k++)P.box(plastic,wl*2-.1,.02,.07,0,by+.01,Z(bx0+.25+k*.3));}
  if(D.extra==='spoiler'){for(const sd of[-1,1])P.box(plastic,.05,.16,.1,sd*(hw-.45),rearTop+.06,Z(-L/2+.4));P.add(panel,mkPanel(new THREE.BoxGeometry(w-.4,.04,.3)),{p:[0,rearTop+.16,Z(-L/2+.4)]});}
  P.build(body);
  if(taxi){
    const c=document.createElement('canvas');c.width=64;c.height=24;const x=c.getContext('2d');x.fillStyle='#fff6d8';x.fillRect(0,0,64,24);x.fillStyle='#222';x.font='bold 16px Arial';x.textAlign='center';x.fillText('TAXI',32,19);
    const tt=new THREE.CanvasTexture(c);tt.colorSpace=THREE.SRGBColorSpace;tt.magFilter=THREE.NearestFilter;
    const sign=new THREE.Mesh(new THREE.BoxGeometry(.7,.2,.3),new THREE.MeshBasicMaterial({map:tt}));sign.position.set(0,top+.12,0);body.add(sign);
  }
  // ---- wheels ----
  const wheels=[],fronts=[],tw=Math.min(.32,.22+sp.wr*.25);
  for(const [sx,sz] of axles){
    const piv=new THREE.Group();piv.position.set(sx*(hw-.06),sp.wr,sz);g.add(piv);
    const spin=makeWheel(sp.wr,tw);spin.userData.isWheel=true;if(sx<0)spin.scale.x=-1;piv.add(spin);
    wheels.push(spin);if(sz<0)fronts.push(piv);
  }
  g.userData={body,wheels,fronts,tailM,type,spec:sp,wheelR:sp.wr};
  return g;
}

export function makeTram(){
  const g=new THREE.Group();
  const red=shiny(0xc4161c,.3,30),whiteM=solid(0xf2efe8,.4),dark=new THREE.MeshPhongMaterial({color:0x1c2634,shininess:70});
  const mk=(w,h,d,m,x,y,z)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=true;g.add(b);return b;};
  mk(2.4,2.3,15,red,0,1.9,0);                 // lower body
  mk(2.42,.5,15.02,whiteM,0,1.35,0);           // white stripe
  mk(2.44,.95,14.2,dark,0,2.75,0);             // windows
  mk(2.3,.12,14.8,whiteM,0,3.4,0);             // roof
  mk(2.2,.9,.1,dark,0,2.75,-7.52);             // front windshield
  mk(.9,.14,.1,solid(0xfff2c0,.9),0,1.2,-7.55);
  mk(.14,.8,.14,solid(0x222,.1),0,3.85,1);mk(1.4,.06,.06,solid(0x222,.1),0,4.2,1);
  for(const z of[-4.8,4.8])mk(2.2,.5,2.2,solid(0x222,.1),0,.4,z);
  return g;
}



// ---- Kenney Car Kit (CC0, kenney.nl) real modelled cars; wheels are separate nodes so they spin and steer ----
const KMAP={sedan:['sedan'],hatch:['hatchback-sports'],suv:['suv','suv-luxury'],pickup:['truck-flat'],sports:['sedan-sports']};
const KM={};
try{const ld=new GLTFLoader();ld.setMeshoptDecoder(MeshoptDecoder);const names=new Set([...Object.values(KMAP).flat(),'taxi']);
  await Promise.all([...names].map(n=>new Promise(res=>ld.load('assets/kenney/'+n+'.glb',gl=>{KM[n]=gl.scene;res();},undefined,()=>res()))));}catch(e){}
// ---- performance: merge all static meshes of a model that share a material (30 draw calls -> ~8); done once on the source, clones share the geometry
const LIGHT_RE=/brake|taillight|reverse|headlight|blinker/i,WHEEL_RE=/(wheel|hubcap).*?_?(FL|FR|RL|RR)\d*(?:_\d+)?$/i;
function mergeMeshes(root,skip){
  root.updateMatrixWorld(true);
  const inv=new THREE.Matrix4().copy(root.matrixWorld).invert(),list=[];
  root.traverse(o=>{if(o!==root&&o.isMesh&&o.geometry&&!Array.isArray(o.material)&&!(skip&&skip(o)))list.push(o);});
  const groups=new Map();for(const o of list){let g=groups.get(o.material);if(!g){g={items:[],names:[]};groups.set(o.material,g);}g.items.push(o);g.names.push(o.name);}
  const nm=new THREE.Matrix3(),v=new THREE.Vector3(),n=new THREE.Vector3(),m=new THREE.Matrix4();
  for(const [mat,g] of groups){
    let total=0;for(const o of g.items){const gi=o.geometry;total+=gi.index?gi.index.count:gi.attributes.position.count;}
    const P=new Float32Array(total*3),N=new Float32Array(total*3),U=new Float32Array(total*2);let k=0;
    for(const o of g.items){m.multiplyMatrices(inv,o.matrixWorld);nm.getNormalMatrix(m);
      const gi=o.geometry,pos=gi.attributes.position,nor=gi.attributes.normal,uv=gi.attributes.uv,idx=gi.index,cnt=idx?idx.count:pos.count;
      for(let i=0;i<cnt;i++){const vi=idx?idx.getX(i):i;
        v.fromBufferAttribute(pos,vi).applyMatrix4(m);P[k*3]=v.x;P[k*3+1]=v.y;P[k*3+2]=v.z;
        if(nor){n.fromBufferAttribute(nor,vi).applyMatrix3(nm).normalize();N[k*3]=n.x;N[k*3+1]=n.y;N[k*3+2]=n.z;}
        if(uv){U[k*2]=uv.getX(vi);U[k*2+1]=uv.getY(vi);}k++;}}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(P,3));geo.setAttribute('normal',new THREE.BufferAttribute(N,3));geo.setAttribute('uv',new THREE.BufferAttribute(U,2));
    const mesh=new THREE.Mesh(geo,mat);mesh.name=g.names.join(' ');mesh.castShadow=true;root.add(mesh);
    for(const o of g.items)if(o.parent)o.parent.remove(o);
  }
}
function mergeSource(src){
  const wheels=[];src.traverse(o=>{if(WHEEL_RE.test(o.name))wheels.push(o);});
  const inWheel=o=>{for(let p=o;p;p=p.parent)if(wheels.includes(p))return true;return false;};
  mergeMeshes(src,o=>LIGHT_RE.test(o.name)&&!/glass/i.test(o.name)||inWheel(o));
  for(const w of wheels)if(!w.isMesh)mergeMeshes(w);
}


// Cheap but real-looking parked cars for the parking lots: the Kenney low-poly cars (about 500 vertices each, one shared colour-map texture), one merged geometry per model,
// normalised to length along +x, wheels on y=0. detail.js draws them as InstancedMeshes (replaces the old box cars).
// Parking-lot cars now use the SAME real car models as the drivable cars (assets/lot/*.glb = ~2000 triangle, texture-free copies made by gltfpack; the paint textures
// come from the full models loaded above, matched by material name), instanced one InstancedMesh per material. The old Kenney bubble cars are only a fallback.
const LOT_LEN={sedan:4.4,hatch:3.8,suv:4.7,pickup:5.3,classic:4.3,negotiator:4.4,lasley:4.4,phoenix:4.3};
const LOT={};
try{const ld=new GLTFLoader();ld.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(Object.keys(LOT_LEN).map(n=>new Promise(res=>ld.load('assets/lot/'+n+'.glb',gl=>{LOT[n]=gl.scene;res();},undefined,()=>res()))));}catch(e){}
function lotProtosReal(){
  const out=[];
  for(const n of Object.keys(LOT_LEN)){const src=LOT[n];if(!src)continue;
    try{
      src.updateMatrixWorld(true);
      const byName=new Map();if(RM[n])RM[n].traverse(o=>{if(o.isMesh)for(const m of(Array.isArray(o.material)?o.material:[o.material]))if(m&&m.name&&!byName.has(m.name))byName.set(m.name,m);});
      const cen=o=>new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      const wn={};src.traverse(o=>{const m=WHEEL_RE.exec(o.name);if(m){const k=m[2].toUpperCase();if(!wn[k])wn[k]=o;else if(k==='RL'&&!wn.RR&&wn.RL!==o)wn.RR=o;}});
      const meshes=[];src.traverse(o=>{if(o.isMesh&&o.geometry&&!Array.isArray(o.material)&&!/shadow/i.test(o.name))meshes.push(o);});
      if(!meshes.length)continue;
      let th=0;
      if(wn.FL&&wn.FR&&wn.RL&&wn.RR){const f=cen(wn.FL).add(cen(wn.FR)).multiplyScalar(.5).sub(cen(wn.RL).add(cen(wn.RR)).multiplyScalar(.5));th=Math.atan2(f.z,f.x);}
      else{const bb=new THREE.Box3().setFromObject(src),sz=bb.getSize(new THREE.Vector3());if(sz.z>sz.x)th=Math.PI/2;}
      const c=Math.cos(th),s=Math.sin(th),m=new THREE.Matrix4(),nm=new THREE.Matrix3(),v=new THREE.Vector3();
      const groups=new Map();let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,y0=1e9;
      for(const o of meshes){
        let g=groups.get(o.material);if(!g){g={P:[],N:[],U:[],mat:o.material};groups.set(o.material,g);}
        m.copy(o.matrixWorld);nm.getNormalMatrix(m);const ge=o.geometry,pos=ge.attributes.position,nor=ge.attributes.normal,uv=ge.attributes.uv,idx=ge.index,cnt=idx?idx.count:pos.count;
        for(let i=0;i<cnt;i++){const vi=idx?idx.getX(i):i;
          v.fromBufferAttribute(pos,vi).applyMatrix4(m);const x=v.x*c+v.z*s,z=-v.x*s+v.z*c;g.P.push(x,v.y,z);
          x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);y0=Math.min(y0,v.y);
          if(nor){v.fromBufferAttribute(nor,vi).applyMatrix3(nm).normalize();g.N.push(v.x*c+v.z*s,v.y,-v.x*s+v.z*c);}else g.N.push(0,1,0);
          if(uv)g.U.push(uv.getX(vi),uv.getY(vi));else g.U.push(0,0);}}
      const sc=LOT_LEN[n]/(x1-x0),cx=(x0+x1)/2,cz=(z0+z1)/2,parts=[];
      for(const g of groups.values()){
        const P=g.P;for(let i=0;i<P.length;i+=3){P[i]=(P[i]-cx)*sc;P[i+1]=(P[i+1]-y0)*sc;P[i+2]=(P[i+2]-cz)*sc;}
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(P,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(g.N,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(g.U,2));
        const nmn=g.mat.name||'',ref=byName.get(nmn),isG=/glass|window|windshield/i.test(nmn);
        let mat;
        if(isG)mat=new THREE.MeshLambertMaterial({color:0x1c2c40,transparent:true,opacity:.6,depthWrite:false});
        else{const col=ref&&ref.color?ref.color.clone():(g.mat.color?g.mat.color.clone():new THREE.Color(0x888888));
          mat=new THREE.MeshLambertMaterial({map:ref&&ref.map||null,color:col,emissive:ref&&ref.map?0xffffff:col,emissiveMap:ref&&ref.map||null,emissiveIntensity:ref&&ref.map?.2:.22});
          if(ref&&ref.transparent){mat.transparent=true;mat.opacity=ref.opacity;mat.alphaTest=.2;}}
        parts.push({geo,mat,tris:P.length/9,glass:isG});}
      parts.sort((a,b)=>b.tris-a.tris);
      out.push({name:n,parts,len:LOT_LEN[n]});
    }catch(e){console.warn('lot proto failed',n,e);}}
  return out;
}
const KENNEY_LEN={sedan:4.5,'hatchback-sports':4.0,suv:4.8,'suv-luxury':4.9,'truck-flat':5.4,van:5.0,'sedan-sports':4.4};
export function parkedCarProtos(){
  const real=lotProtosReal();if(real.length)return real;
  const out=[];
  for(const n of Object.keys(KENNEY_LEN)){const src=KM[n];if(!src)continue;src.updateMatrixWorld(true);
    const ms=[];src.traverse(o=>{if(o.isMesh&&o.geometry)ms.push(o);});if(!ms.length)continue;
    const P=[],N=[],U=[];const m=new THREE.Matrix4(),nm=new THREE.Matrix3(),v=new THREE.Vector3();
    for(const o of ms){m.copy(o.matrixWorld);nm.getNormalMatrix(m);const g=o.geometry,pos=g.attributes.position,nor=g.attributes.normal,uv=g.attributes.uv,idx=g.index,cnt=idx?idx.count:pos.count;
      for(let i=0;i<cnt;i++){const vi=idx?idx.getX(i):i;v.fromBufferAttribute(pos,vi).applyMatrix4(m);P.push(v.x,v.y,v.z);
        if(nor){v.fromBufferAttribute(nor,vi).applyMatrix3(nm).normalize();N.push(v.x,v.y,v.z);}else N.push(0,1,0);
        if(uv)U.push(uv.getX(vi),uv.getY(vi));else U.push(0,0);}}
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,y0=1e9;for(let i=0;i<P.length;i+=3){x0=Math.min(x0,P[i]);x1=Math.max(x1,P[i]);y0=Math.min(y0,P[i+1]);z0=Math.min(z0,P[i+2]);z1=Math.max(z1,P[i+2]);}
    const rot=(z1-z0)>(x1-x0);const L=rot?z1-z0:x1-x0,s=KENNEY_LEN[n]/L,cx=(x0+x1)/2,cz=(z0+z1)/2;
    for(let i=0;i<P.length;i+=3){let x=P[i]-cx,z=P[i+2]-cz,nx=N[i],nz=N[i+2];if(rot){[x,z]=[z,-x];[nx,nz]=[nz,-nx];}P[i]=x*s;P[i+1]=(P[i+1]-y0)*s;P[i+2]=z*s;N[i]=nx;N[i+2]=nz;}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(P,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));
    const m0=Array.isArray(ms[0].material)?ms[0].material[0]:ms[0].material;
    const mat=new THREE.MeshLambertMaterial({map:m0.map||null,color:0xffffff,emissive:0x333333,emissiveIntensity:.25});
    out.push({name:n,parts:[{geo,mat,tris:P.length/9}],len:KENNEY_LEN[n]});}
  return out;
}


// ---- driver's door: the models only have the hood/trunk as separate parts, so the left front door is CUT out of the merged body/glass geometry once per model
// (triangles whose centre lies in the door box), the rest keeps the shared geometry, and every clone gets a hinged door mesh (front edge = hinge). Works for any of the models.
function carveDoor(src){
  try{
    src.updateMatrixWorld(true);
    const wheels=[];src.traverse(o=>{const m=WHEEL_RE.exec(o.name);if(m)wheels.push([m[2].toUpperCase(),o]);});
    const W={};for(const [k,o] of wheels){if(!W[k])W[k]=o;else if(k==='RL'&&!W.RR)W.RR=o;}
    if(!(W.FL&&W.FR&&W.RL&&W.RR))return;
    const cen=o=>new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    const cFL=cen(W.FL),cFR=cen(W.FR),cRL=cen(W.RL),cRR=cen(W.RR);
    const cf=cFL.clone().add(cFR).multiplyScalar(.5),cr=cRL.clone().add(cRR).multiplyScalar(.5),mid=cf.clone().add(cr).multiplyScalar(.5);
    const f=cf.clone().sub(cr);f.y=0;const WB=f.length();if(WB<1e-3)return;f.divideScalar(WB);
    const sx=f.z,sz=-f.x;                                   // left of the travel direction (up x forward)
    const ht=Math.abs((cFL.x-cFR.x)*sx+(cFL.z-cFR.z)*sz)/2;   // half track
    const bb=new THREE.Box3().setFromObject(src),H=bb.max.y-bb.min.y;
    const aF=.33*WB,aR=-.07*WB,lthr=ht*.72,yLo=bb.min.y+.26*H,yHi=bb.max.y-.015*H;
    const isWheelish=o=>{for(let p=o;p;p=p.parent)if(W.FL===p||W.FR===p||W.RL===p||W.RR===p)return true;return false;};
    const parts=[],hx=mid.x+f.x*aF+sx*ht,hz=mid.z+f.z*aF+sz*ht;
    src.traverse(o=>{
      if(!o.isMesh||!o.geometry||Array.isArray(o.material)||isWheelish(o)||LIGHT_RE.test(o.name)&&!/glass/i.test(o.name))return;
      const g=o.geometry;if(g.index)return;                  // merged geometry is non-indexed
      const pos=g.attributes.position,nor=g.attributes.normal,uv=g.attributes.uv,n=pos.count;
      const keep={p:[],n:[],u:[]},door={p:[],n:[],u:[]};
      for(let t=0;t<n;t+=3){let cx=0,cy=0,cz=0;for(let k=0;k<3;k++){cx+=pos.getX(t+k);cy+=pos.getY(t+k);cz+=pos.getZ(t+k);}cx/=3;cy/=3;cz/=3;
        const a=(cx-mid.x)*f.x+(cz-mid.z)*f.z,l=(cx-mid.x)*sx+(cz-mid.z)*sz;
        const inDoor=a<aF&&a>aR&&l>lthr&&cy>yLo&&cy<yHi;const tgt=inDoor?door:keep;
        for(let k=0;k<3;k++){const i=t+k;tgt.p.push(pos.getX(i)-(inDoor?hx:0),pos.getY(i),pos.getZ(i)-(inDoor?hz:0));if(nor)tgt.n.push(nor.getX(i),nor.getY(i),nor.getZ(i));if(uv)tgt.u.push(uv.getX(i),uv.getY(i));}}
      if(door.p.length<9*6)return;                            // nothing meaningful in the door box
      const mk=d=>{const ge=new THREE.BufferGeometry();ge.setAttribute('position',new THREE.Float32BufferAttribute(d.p,3));if(d.n.length)ge.setAttribute('normal',new THREE.Float32BufferAttribute(d.n,3));if(d.u.length)ge.setAttribute('uv',new THREE.Float32BufferAttribute(d.u,2));return ge;};
      parts.push({geo:mk(door),mat:o.material,name:o.name});
      o.geometry=mk(keep);                                    // the body keeps a window-shaped hole where the door was
    });
    if(!parts.length)return;
    // open outward: rotate the door's centre about the hinge and pick the sign that moves it to the left side
    const r=new THREE.Vector3(-f.x*.5,0,-f.z*.5),ang=.9;let rx=r.x*Math.cos(ang)+r.z*Math.sin(ang),rz=-r.x*Math.sin(ang)+r.z*Math.cos(ang);
    const sign=(rx*sx+rz*sz)>(r.x*sx+r.z*sz)?1:-1;
    src.userData.door={parts,pivot:[hx,0,hz],sign};
  }catch(e){console.warn('carveDoor failed',e);}
}

const REAL={ambulance:['ambulance'],sedan:['sedan','negotiator','lasley','taxi75'],hatch:['hatch','sialia','fairheaven'],suv:['suv','lightbody','doutrive'],pickup:['pickup','lightbody'],sports:['classic','phoenix']};
const NEW_MODELS=['police','ambulance','negotiator','lasley','taxi75','sialia','fairheaven','lightbody','doutrive','phoenix'];
const RM={};
try{const ld=new GLTFLoader();ld.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(['sedan','hatch','suv','pickup','classic',...NEW_MODELS].map(n=>new Promise(res=>ld.load((NEW_MODELS.includes(n)?'assets/new/':'assets/real/')+n+'.glb',gl=>{RM[n]=gl.scene;try{mergeSource(gl.scene);}catch(e){console.warn('merge failed',n,e);}try{carveDoor(RM[n]);}catch(e){console.warn('door carve failed',n,e);}res();},undefined,()=>res()))));}catch(e){}
try{const d=document.createElement('div');const ok=Object.keys(RM).length;d.textContent=ok===15?'Real car models loaded: 15/15':'Car models loaded: '+ok+'/15 (old cars used for the rest)';
  d.style.cssText='position:fixed;left:12px;top:12px;z-index:99999;padding:6px 10px;font:14px Arial;color:#fff;border-radius:6px;background:'+(ok===15?'#1a7f37':'#b42318');document.body.appendChild(d);setTimeout(()=>d.remove(),8000);}catch(e){}

export function fromReal(n,sp,color,taxi,cop){
  const src=RM[n];if(!src)return null;
  const model=src.clone(true);
  let doorPivot=null;if(src.userData.door){const D=src.userData.door;doorPivot=new THREE.Group();doorPivot.position.set(D.pivot[0],D.pivot[1],D.pivot[2]);for(const p of D.parts){const m=new THREE.Mesh(p.geo,p.mat);m.name=p.name;m.castShadow=true;doorPivot.add(m);}model.add(doorPivot);}
  // phong materials (no environment map in the scene), glass transparent, hide baked shadow planes
  const mc=new Map();const lights={};const glassMats=[];let barMat=null;
  model.traverse(o=>{if(!o.isMesh)return;
    if(/shadow/i.test(o.name)){o.visible=false;return;}
    if(cop==='native'&&/lightbar_glass/i.test(o.name)){const lm=new THREE.MeshBasicMaterial({color:0x3a6bff,transparent:true,opacity:.92,side:THREE.DoubleSide});o.material=lm;o.castShadow=false;barMat=lm;return;}
    const nmL=o.name;const kind=/glass/i.test(nmL)?null:/brake|taillight/i.test(nmL)?'brake':/reverse/i.test(nmL)?'rev':/headlight/i.test(nmL)?'head':/blinker/i.test(nmL)?'blink':null;
    if(kind){const m0=Array.isArray(o.material)?o.material[0]:o.material;
      const lm=new THREE.MeshPhongMaterial({map:null,color:m0.color?m0.color.clone():0xffffff,emissive:0x000000,shininess:90,side:THREE.DoubleSide});
      const base=kind==='brake'?[0x3a0606,0xff2a12]:kind==='rev'?[0x222222,0xffffff]:kind==='head'?[0x6a6450,0xfff1c0]:[0x331a00,0xff9a1a];
      lm.emissive.set(base[0]);lm.userData={off:base[0],on:new THREE.Color(base[1]).multiplyScalar(kind==='head'?2.6:2.2)};(lights[kind]=lights[kind]||[]).push(lm);o.material=lm;o.castShadow=false;return;}
    const arr=Array.isArray(o.material)?o.material:[o.material];
    const out=arr.map(m=>{if(mc.has(m))return mc.get(m);
      const isG=/glass|window|windshield/i.test(m.name+o.name);
      const nm=new THREE.MeshPhongMaterial({map:m.map||null,color:m.color?m.color.clone():0xffffff,emissive:isG?0x0a1220:0xffffff,emissiveMap:isG?null:(m.map||null),emissiveIntensity:isG?1:.18,shininess:isG?120:55,specular:isG?0xaabbcc:0x333333,side:THREE.DoubleSide});
      if(ENV){nm.envMap=ENV;nm.combine=THREE.MixOperation;nm.reflectivity=isG?.5:(m.map?.2:.1);ENVMATS.push([nm,nm.reflectivity]);}
      if(isG)glassMats.push(nm);
      if(isG){nm.transparent=true;nm.opacity=.55;nm.depthWrite=false;nm.color.set(0x1c2c40);nm.map=null;}
      else if(m.transparent){nm.transparent=true;nm.opacity=m.opacity;nm.alphaTest=.2;}
      if(!isG&&/body/i.test(m.name+o.name)&&(taxi||(cop&&cop!=='native'))){const c=new THREE.Color(taxi?0xffcf2a:0x27365e);nm.color.copy(c);}
      mc.set(m,nm);return nm;});
    o.material=Array.isArray(o.material)?out:out[0];o.castShadow=true;});
  const holder=new THREE.Group();holder.add(model);holder.updateMatrixWorld(true);
  // find wheel nodes (name contains wheel/hubcap + FL/FR/RL/RR)
  const wn={};model.traverse(o=>{const m=/(wheel|hubcap).*?_?(FL|FR|RL|RR)\d*(?:_\d+)?$/i.exec(o.name);if(m){const k=m[2].toUpperCase();if(!wn[k])wn[k]=o;else if(k==='RL'&&!wn.RR&&wn.RL!==o)wn.RR=o;}});   // some models name both rear wheels RL: the 2nd one is RR
  if(!(wn.FL&&wn.FR&&wn.RL&&wn.RR)){{const nn=[];model.traverse(o=>{if(/wheel|hubcap/i.test(o.name))nn.push(o.name+(o.isMesh?"(mesh)":""));});console.warn("fromReal: wheels not found "+n+" "+Object.keys(wn)+" :: "+nn.join("|"));}return null;}
  const ctr=o=>new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  const cf=ctr(wn.FL).add(ctr(wn.FR)).multiplyScalar(.5),cr=ctr(wn.RL).add(ctr(wn.RR)).multiplyScalar(.5);
  const fwd=cf.clone().sub(cr);fwd.y=0;fwd.normalize();
  // rotate so that forward = -z
  const ang=Math.atan2(fwd.x,-fwd.z);holder.rotation.y=ang;holder.updateMatrixWorld(true);
  const bb=new THREE.Box3().setFromObject(holder),sz=bb.getSize(new THREE.Vector3());
  const s=sp.len/sz.z;holder.scale.setScalar(s);holder.position.y=0;holder.updateMatrixWorld(true);
  const bb2=new THREE.Box3().setFromObject(holder);holder.position.y=-bb2.min.y;holder.position.x=-(bb2.min.x+bb2.max.x)/2;holder.position.z=-(bb2.min.z+bb2.max.z)/2;holder.updateMatrixWorld(true);
  const g=new THREE.Group(),body=new THREE.Group();g.add(body);body.add(holder);
  const wheels=[],fronts=[],pivs=[];let wR=0;
  for(const k of['FL','FR','RL','RR']){
    const w=wn[k],c=new THREE.Box3().setFromObject(w);const cc=c.getCenter(new THREE.Vector3());const rad=(c.max.y-c.min.y)/2;
    const piv=new THREE.Group();piv.position.copy(body.worldToLocal(cc.clone()));body.add(piv);pivs.push(piv);
    const spin=new THREE.Group();spin.userData.isWheel=true;piv.add(spin);spin.attach(w);
    wheels.push(spin);if(k[0]==='F')fronts.push(piv);wR=Math.max(wR,rad);}
  // models without separate brake-light meshes get two glowing red patches at the rear
  const glows=[];if(!lights.brake){const gb=new THREE.Box3().setFromObject(holder);const w=gb.max.x-gb.min.x,h=gb.max.y-gb.min.y;
    for(const sd of[-1,1]){const m=new THREE.Mesh(new THREE.PlaneGeometry(w*.2,h*.1),new THREE.MeshBasicMaterial({color:0xff2010,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
      m.position.set(sd*w*.33,gb.min.y+h*.52,gb.max.z+.03);m.rotation.y=Math.PI;body.add(m);glows.push(m);}}
  const setLights=(brake,rev,head,blink)=>{
    for(const m of lights.brake||[])m.emissive.set(brake?m.userData.on:m.userData.off);
    for(const m of lights.rev||[])m.emissive.set(rev?m.userData.on:m.userData.off);
    for(const m of lights.head||[])m.emissive.set(head?m.userData.on:m.userData.off);
    for(const m of lights.blink||[])m.emissive.set(blink?m.userData.on:m.userData.off);
    for(const m of glows)m.material.opacity=brake?.85:0;};
  setLights(false,false,true,false);
  // distance LOD proxy: a ~100 triangle box car in the paint colour
  const colHex=taxi?0xffcf2a:(cop&&cop!=='native')?0x27365e:null;let pcol=new THREE.Color(0x8a8f98);
  if(colHex!==null)pcol.set(colHex);else{let best=null;for(const [m0,m1] of mc){if(m1.map&&/body/i.test(m0.name||'')){best=m1;break;}}if(!best)for(const [,m1] of mc){if(m1.map){best=m1;break;}}if(best)pcol=avgMapColor(best.map);}
  const proxy=new THREE.Group();{const gb=new THREE.Box3().setFromObject(holder),W=gb.max.x-gb.min.x,Hh=gb.max.y-gb.min.y,Ll=gb.max.z-gb.min.z,cz=(gb.min.z+gb.max.z)/2;
    const pm=new THREE.MeshLambertMaterial({color:pcol,emissive:pcol,emissiveIntensity:.22}),gm=new THREE.MeshLambertMaterial({color:0x1b2636}),tm=new THREE.MeshLambertMaterial({color:0x141414});
    const bx=(mat,w,h,d,x,y,z)=>{const m=new THREE.Mesh(UNIT,mat);m.scale.set(w,h,d);m.position.set(x,y,z);proxy.add(m);};
    bx(pm,W*.97,Hh*.36,Ll*.98,0,gb.min.y+Hh*.3,cz);bx(gm,W*.82,Hh*.3,Ll*.5,0,gb.min.y+Hh*.62,cz+Ll*.03);
    for(const sx of[-1,1])for(const sz of[-1,1])bx(tm,W*.12,(wR||.33)*2,(wR||.33)*2,sx*W*.46,(wR||.33),cz+sz*Ll*.32);
    proxy.visible=false;body.add(proxy);}
  let copFlash=null;
  if(cop==='native'&&barMat){copFlash=t=>{const ph=Math.floor(t*6)%2;barMat.color.set(ph?0xff0606:0x1233ff).multiplyScalar(ph?1.5:2.0);};}
  else if(cop){const gb=new THREE.Box3().setFromObject(holder);const H=gb.max.y;
    const mk=(hex,x)=>{const m=new THREE.MeshBasicMaterial({color:hex});const b=new THREE.Mesh(new THREE.BoxGeometry(.5,.13,.3),m);b.position.set(x,H+.06,(gb.min.z+gb.max.z)/2);body.add(b);return m;};
    const base=new THREE.Mesh(new THREE.BoxGeometry(1.25,.06,.34),new THREE.MeshLambertMaterial({color:0x111111}));base.position.set(0,H+.02,(gb.min.z+gb.max.z)/2);body.add(base);
    const red=mk(0xff2020,-.3),blue=mk(0x2a5bff,.3);
    copFlash=t=>{const ph=Math.floor(t*7)%2;red.color.set(ph?0xff2020:0x330808);blue.color.set(ph?0x08103a:0x3a6bff);};}
  g.userData={body,wheels,fronts,tailM:{color:new THREE.Color()},type:n,spec:sp,wheelR:wR||sp.wr,setLights,glassMats,copFlash,proxy,lodFull:[holder,...pivs],real:true,hw:(new THREE.Box3().setFromObject(holder)).getSize(new THREE.Vector3()).x/2,door:doorPivot?{pivot:doorPivot,sign:src.userData.door.sign,a:0}:null};
  return g;
}
export function makeCar(type,color,opt={}){
  const sp=CAR_TYPES[type]||CAR_TYPES.sedan;
  const rl=(opt.taxi||opt.cop)?REAL.sedan:(REAL[type]||REAL.sedan);
  let g=null;try{if(opt.cop&&RM.police)g=fromReal('police',sp,null,false,'native');if(!g)g=fromReal(rl[(opt.variant||0)%rl.length],sp,opt.taxi?null:color,opt.taxi,opt.cop);}catch(e){console.warn('real car failed',e);}
  if(g)return g;
  return makeCarOld(type,color,opt);
}


// Deform a car's body around a hit point (lp = point in the car's local space, dir = push direction in local space).
export function dentCar(g,lp,dir,R=1.1,depth=.2){
  g.updateMatrixWorld(true);
  const inv=new THREE.Matrix4().copy(g.matrixWorld).invert(),m=new THREE.Matrix4(),im=new THREE.Matrix4(),t=new THREE.Vector3();
  g.traverse(o=>{
    if(!o.isMesh||!o.geometry||!o.geometry.attributes.position)return;
    let p=o.parent,wheel=false;while(p&&p!==g){if(p.userData&&p.userData.isWheel){wheel=true;break;}p=p.parent;}
    if(wheel)return;
    m.multiplyMatrices(inv,o.matrixWorld);
    const P0=o.geometry.attributes.position;let any=false;
    for(let i=0;i<P0.count;i+=1){t.fromBufferAttribute(P0,i).applyMatrix4(m);const dx=t.x-lp.x,dy=t.y-lp.y,dz=t.z-lp.z;if(dx*dx+dy*dy+dz*dz<R*R){any=true;break;}}
    if(!any)return;
    if(!o.userData.geoOwn){o.geometry=o.geometry.clone();o.userData.geoOwn=true;}
    im.copy(m).invert();const P=o.geometry.attributes.position;
    for(let i=0;i<P.count;i++){t.fromBufferAttribute(P,i).applyMatrix4(m);
      const dx=t.x-lp.x,dy=t.y-lp.y,dz=t.z-lp.z,d2=dx*dx+dy*dy+dz*dz;if(d2>=R*R)continue;
      const k=1-Math.sqrt(d2)/R,amt=depth*k*k*(.75+.25*Math.sin(i*12.9898+dz*7));
      t.x+=dir.x*amt;t.y+=dir.y*amt*.4-amt*.15*(dy>0?1:0);t.z+=dir.z*amt;
      t.applyMatrix4(im);P.setXYZ(i,t.x,t.y,t.z);}
    P.needsUpdate=true;o.geometry.computeVertexNormals();o.geometry.computeBoundingSphere();o.geometry.computeBoundingBox();
  });
}
// cracked / shattered look for the glass once the car is badly damaged
export function crackGlass(g,level){
  const gm=g.userData&&g.userData.glassMats;if(!gm)return;
  for(const m of gm){m.color.set(level>.7?0xb7c3cf:0x6f7f92);m.opacity=level>.7?.9:.72;m.needsUpdate=true;}
}
