// City builder: turns OpenStreetMap data (local metres, x=east, z=south) into game geometry + collision + road graph.
// Map data (c) OpenStreetMap contributors (ODbL).
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const ROAD_TYPES={
  motorway:{lanes:3,y:.06},motorway_link:{lanes:1,y:.055},trunk:{lanes:3,y:.055},trunk_link:{lanes:1,y:.05},
  primary:{lanes:3,y:.05},primary_link:{lanes:1,y:.045},secondary:{lanes:2,y:.04},secondary_link:{lanes:1,y:.036},
  tertiary:{lanes:2,y:.03},tertiary_link:{lanes:1,y:.028},residential:{lanes:2,y:.022},unclassified:{lanes:2,y:.022},
  service:{lanes:1,y:.016,narrow:5}
};
const PATH_TYPES={footway:2.0,path:2.0,cycleway:2.6,pedestrian:3,steps:1.6,track:2.5};
const SIDEWALK_ON=new Set(['primary','secondary','tertiary','residential','unclassified']);
const DRIVABLE=new Set(['motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link','residential','unclassified','service']);
const LANE_W=3.4;

// ---------- small helpers
let _seed=7;const rnd=()=>{_seed=(_seed*16807)%2147483647;return (_seed-1)/2147483646;};
const dist2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function clean(pts){const o=[pts[0]];for(let i=1;i<pts.length;i++)if(dist2(pts[i],o[o.length-1])>.05)o.push(pts[i]);return o;}
function cumLen(pts){const c=[0];for(let i=1;i<pts.length;i++)c.push(c[i-1]+dist2(pts[i],pts[i-1]));return c;}
export function yAtRoad(road,s){const c=road.cum,ys=road.ys;if(!ys)return 0;s=Math.max(0,Math.min(c[c.length-1],s));let i=1;while(i<c.length-1&&c[i]<s)i++;const t=(s-c[i-1])/((c[i]-c[i-1])||1);return ys[i-1]+(ys[i]-ys[i-1])*t;}
export function pointAt(road,s){
  const {pts,cum}=road;s=Math.max(0,Math.min(cum[cum.length-1],s));
  let i=1;while(i<cum.length-1&&cum[i]<s)i++;
  const a=pts[i-1],b=pts[i],seg=cum[i]-cum[i-1]||1,t=(s-cum[i-1])/seg;
  const tx=(b[0]-a[0])/seg,tz=(b[1]-a[1])/seg;
  return {x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,tx,tz};
}
function offsetPts(pts,d){                      // miter offset to the left of travel (x,z)
  const out=[];
  for(let i=0;i<pts.length;i++){
    const p=pts[i];let n1=null,n2=null;
    if(i>0){const dx=p[0]-pts[i-1][0],dz=p[1]-pts[i-1][1],l=Math.hypot(dx,dz)||1;n1=[-dz/l,dx/l];}
    if(i<pts.length-1){const dx=pts[i+1][0]-p[0],dz=pts[i+1][1]-p[1],l=Math.hypot(dx,dz)||1;n2=[-dz/l,dx/l];}
    let nx,nz;if(n1&&n2){nx=n1[0]+n2[0];nz=n1[1]+n2[1];const l=Math.hypot(nx,nz)||1;nx/=l;nz/=l;const m=Math.max(.55,nx*n1[0]+nz*n1[1]);nx/=m;nz/=m;}
    else{const n=n1||n2;nx=n[0];nz=n[1];}
    out.push([p[0]+nx*d,p[1]+nz*d]);
  }
  return out;
}

export const CHUNKS=[];
class Mesher{
  constructor(){this.pos=[];this.uv=[];this.idx=[];this.col=[];this.cc=[1,1,1];}
  get n(){return this.pos.length/3;}
  v(x,y,z,u=0,v=0){this.pos.push(x,y,z);this.uv.push(u,v);this.col.push(this.cc[0],this.cc[1],this.cc[2]);return this.n-1;}
  tri(a,b,c){this.idx.push(a,b,c);}
  quad(a,b,c,d){this.idx.push(a,b,c,a,c,d);}
  box(cx,cy,cz,sx,sy,sz){const x0=cx-sx/2,x1=cx+sx/2,y0=cy-sy/2,y1=cy+sy/2,z0=cz-sz/2,z1=cz+sz/2;
    const f=(p)=>this.v(p[0],p[1],p[2]);
    const P=[[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]].map(f);
    this.quad(P[0],P[1],P[2],P[3]);this.quad(P[5],P[4],P[7],P[6]);this.quad(P[4],P[0],P[3],P[7]);this.quad(P[1],P[5],P[6],P[2]);this.quad(P[3],P[2],P[6],P[7]);this.quad(P[4],P[5],P[1],P[0]);}
  ribbon(pts,w,y,uvLen=8){
    const L=offsetPts(pts,w/2),R=offsetPts(pts,-w/2);let d=0;const ids=[];
    for(let i=0;i<pts.length;i++){if(i)d+=dist2(pts[i],pts[i-1]);ids.push([this.v(L[i][0],y,L[i][1],0,d/uvLen),this.v(R[i][0],y,R[i][1],1,d/uvLen)]);}
    for(let i=0;i<ids.length-1;i++)this.quad(ids[i][0],ids[i+1][0],ids[i+1][1],ids[i][1]);
  }
  ribbonY(pts,w,ys,uvLen=8){
    const L=offsetPts(pts,w/2),R=offsetPts(pts,-w/2);let d=0;const ids=[];
    for(let i=0;i<pts.length;i++){if(i)d+=dist2(pts[i],pts[i-1]);ids.push([this.v(L[i][0],ys[i],L[i][1],0,d/uvLen),this.v(R[i][0],ys[i],R[i][1],1,d/uvLen)]);}
    for(let i=0;i<ids.length-1;i++)this.quad(ids[i][0],ids[i+1][0],ids[i+1][1],ids[i][1]);
  }
  ribbonYW(pts,w,ys,sc=7){                       // road surface with world-planar UVs (no stretching, no per-road tiling)
    const L=offsetPts(pts,w/2),R=offsetPts(pts,-w/2);const ids=[];
    for(let i=0;i<pts.length;i++)ids.push([this.v(L[i][0],ys[i],L[i][1],L[i][0]/sc,L[i][1]/sc),this.v(R[i][0],ys[i],R[i][1],R[i][0]/sc,R[i][1]/sc)]);
    for(let i=0;i<ids.length-1;i++)this.quad(ids[i][0],ids[i+1][0],ids[i+1][1],ids[i][1]);
  }
  wallStrip(pts,ys,off,dn,up){                   // vertical strip along an offset path (deck skirt / parapet)
    const o=offsetPts(pts,off);const ids=o.map((p,i)=>[this.v(p[0],ys[i]-dn[i],p[1]),this.v(p[0],ys[i]+up[i],p[1])]);
    for(let i=0;i<ids.length-1;i++)this.quad(ids[i][0],ids[i+1][0],ids[i+1][1],ids[i][1]);
  }
  boxR(cx,cy,cz,sx,sy,sz,ang){                    // box rotated about Y (local x -> (cos,-sin))
    const c=Math.cos(ang),sn=Math.sin(ang);const hx=sx/2,hy=sy/2,hz=sz/2;
    const f=(x,y,z)=>this.v(cx+x*c+z*sn,cy+y,cz-x*sn+z*c);
    const P=[f(-hx,-hy,-hz),f(hx,-hy,-hz),f(hx,hy,-hz),f(-hx,hy,-hz),f(-hx,-hy,hz),f(hx,-hy,hz),f(hx,hy,hz),f(-hx,hy,hz)];
    this.quad(P[0],P[1],P[2],P[3]);this.quad(P[5],P[4],P[7],P[6]);this.quad(P[4],P[0],P[3],P[7]);this.quad(P[1],P[5],P[6],P[2]);this.quad(P[3],P[2],P[6],P[7]);this.quad(P[4],P[5],P[1],P[0]);
  }
  // Large meshes are cut into 300 m chunks (by triangle centre): the GPU can frustum-cull them, and toronto.html hides chunks beyond the load radius (see CHUNKS).
  mesh(mat,{cast=false,recv=true,flat=false}={}){
    if(!this.pos.length)return null;
    const build=(pos,uv,col,idx)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);
      g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,mat);m.castShadow=cast;m.receiveShadow=recv;return m;};
    const ntri=this.idx.length/3;if(ntri<2500)return build(this.pos,this.uv,this.col,this.idx);
    const CH=300,cells=new Map(),P=this.pos,I=this.idx;
    for(let t=0;t<I.length;t+=3){const a=I[t]*3,b=I[t+1]*3,c=I[t+2]*3;const cx=Math.floor((P[a]+P[b]+P[c])/3/CH),cz=Math.floor((P[a+2]+P[b+2]+P[c+2])/3/CH),k=cx+','+cz;let C=cells.get(k);if(!C){C={tris:[],cx,cz};cells.set(k,C);}C.tris.push(I[t],I[t+1],I[t+2]);}
    const grp=new THREE.Group();
    for(const C of cells.values()){const map=new Map(),pos=[],uv=[],col=[],idx=[];
      for(const o of C.tris){let n=map.get(o);if(n===undefined){n=pos.length/3;map.set(o,n);pos.push(P[o*3],P[o*3+1],P[o*3+2]);uv.push(this.uv[o*2],this.uv[o*2+1]);col.push(this.col[o*3],this.col[o*3+1],this.col[o*3+2]);}idx.push(n);}
      const m=build(pos,uv,col,idx);grp.add(m);const bs=m.geometry.boundingSphere;CHUNKS.push({m,x:bs.center.x,z:bs.center.z,r:bs.radius});}
    return grp;
  }
}


function facadeTexture(kind){
  const c=document.createElement('canvas');c.width=256;c.height=512;const g=c.getContext('2d');
  const R=16,C=8,cw=32,rh=32;                                   // 16 floors x 8 bays per tile
  const rnd2=()=>Math.random();
  if(kind==='dark'){                                              // charcoal balcony tower (Mirabella style)
    g.fillStyle='#4a4f57';g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++)for(let q=0;q<C;q++){const x=q*cw,y=r*rh;
      g.fillStyle=rnd2()<.1?'#7d8791':'#262c34';g.fillRect(x+3,y+5,cw-6,rh-12);          // window
      g.fillStyle='rgba(120,150,175,.22)';g.fillRect(x+3,y+5,cw-6,6);                     // sky reflection
      g.fillStyle='#b4b8bc';g.fillRect(x,y+rh-5,cw,5);                                    // balcony slab
      g.fillStyle='#35393f';g.fillRect(x+4,y+rh-12,cw-8,7);}                              // railing glass
    g.fillStyle='#6e747b';for(let q=0;q<=C;q++)g.fillRect(q*cw-1,0,2,512);
  }else if(kind==='teal'){                                       // light curtain-wall glass (NXT style)
    const gr=g.createLinearGradient(0,0,0,512);gr.addColorStop(0,'#9cc7c6');gr.addColorStop(1,'#6ea2a6');g.fillStyle=gr;g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++)for(let q=0;q<C;q++){const x=q*cw,y=r*rh;
      g.fillStyle=rnd2()<.12?'#e8d9a8':(rnd2()<.5?'#86b7b8':'#79abad');g.fillRect(x+1,y+3,cw-2,rh-9);
      g.fillStyle='rgba(255,255,255,.18)';g.fillRect(x+1,y+3,cw-2,5);
      g.fillStyle='#dfe9e8';g.fillRect(x,y+rh-5,cw,5);}
    g.fillStyle='#cfdcdc';for(let q=0;q<=C;q++)g.fillRect(q*cw-1,0,2,512);
  }else if(kind==='white'){                                      // white concrete mid-rise with balconies
    g.fillStyle='#dcd9d2';g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++)for(let q=0;q<C;q++){const x=q*cw,y=r*rh;
      g.fillStyle='#55697a';g.fillRect(x+5,y+6,cw-10,rh-14);g.fillStyle='rgba(255,255,255,.18)';g.fillRect(x+5,y+6,cw-10,5);
      g.fillStyle='#bdbab2';g.fillRect(x,y+rh-5,cw,5);g.fillStyle='#8b8f93';g.fillRect(x+3,y+rh-11,cw-6,6);}
  }else if(kind==='loft'){                                       // Liberty Village brick lofts: red brick, tall steel-framed industrial windows, stone sills
    g.fillStyle='#8c4f3c';g.fillRect(0,0,256,512);
    for(let y=0;y<512;y+=4){g.fillStyle=y%8?'rgba(60,25,18,.20)':'rgba(220,170,140,.10)';g.fillRect(0,y,256,1);}
    for(let i=0;i<900;i++){g.fillStyle=Math.random()<.5?'rgba(120,60,44,.35)':'rgba(70,32,24,.30)';g.fillRect(Math.random()*256,Math.random()*512,5+Math.random()*9,3);}
    for(let r=0;r<R;r++)for(let q=0;q<C;q++){const x=q*cw,y=r*rh;
      g.fillStyle='#2b3138';g.fillRect(x+3,y+4,cw-6,rh-9);
      const gr=g.createLinearGradient(0,y,0,y+rh);gr.addColorStop(0,'#7f98aa');gr.addColorStop(1,'#46586a');g.fillStyle=gr;g.fillRect(x+5,y+6,cw-10,rh-13);
      g.fillStyle='#2b3138';g.fillRect(x+cw/2-1,y+6,2,rh-13);g.fillRect(x+5,y+rh*.38,cw-10,1.5);
      g.fillStyle='rgba(255,255,255,.16)';g.fillRect(x+5,y+6,cw-10,5);
      g.fillStyle='#c9bfae';g.fillRect(x+2,y+rh-5,cw-4,3);}
  }else if(kind==='office'){                                     // Liberty Village newer offices: terracotta-brown frame + big blue-green glass panes
    g.fillStyle='#b0694a';g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++)for(let q=0;q<C;q++){const x=q*cw,y=r*rh;
      const gr=g.createLinearGradient(0,y,0,y+rh);gr.addColorStop(0,Math.random()<.2?'#a8c3cf':'#86a8bb');gr.addColorStop(1,'#587a90');g.fillStyle=gr;g.fillRect(x+2,y+3,cw-4,rh-11);
      g.fillStyle='rgba(255,255,255,.2)';g.fillRect(x+2,y+3,cw-4,5);g.fillStyle='#d8d3c8';g.fillRect(x,y+rh-6,cw,6);}
    g.fillStyle='#94533a';for(let q=0;q<=C;q++)g.fillRect(q*cw-1,0,3,512);
  }else if(kind==='mira'){                                       // Mirabella towers (from Google Earth views): white slab-and-pier frame, recessed dark glazing, glass balcony rails
    g.fillStyle='#eeeeeb';g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++)for(let q=0;q<C;q++){const x=q*cw,y=r*rh,v=rnd2();
      g.fillStyle=v<.15?'#6f8499':(v<.55?'#4a5c70':'#566a7f');g.fillRect(x+5,y+4,cw-10,rh-15);          // recessed window
      g.fillStyle='rgba(255,255,255,.2)';g.fillRect(x+5,y+4,cw-10,5);
      g.fillStyle='#2f3a47';g.fillRect(x+5,y+4,cw-10,2);                                               // shadow under slab above
      g.fillStyle='#fbfbf9';g.fillRect(x,y+rh-8,cw,8);                                                  // balcony slab
      g.fillStyle='rgba(160,195,212,.85)';g.fillRect(x+2,y+rh-15,cw-4,7);                               // glass rail
      g.fillStyle='#c4c6c4';g.fillRect(x,y+rh-1,cw,1);}
    g.fillStyle='#fbfbf9';for(let q=0;q<=C;q++)g.fillRect(q*cw-2,0,4,512);
  }else if(kind==='mirapod'){                                    // Mirabella podium: white concrete wall with big framed window panels, taller glazing on the ground floor
    g.fillStyle='#f1f1ee';g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++){const y=r*rh;
      for(let q=0;q<C;q++){const x=q*cw;
        if(r===0){g.fillStyle='#2f4a5f';g.fillRect(x+1,y+2,cw-2,rh-3);g.fillStyle='rgba(255,255,255,.22)';g.fillRect(x+1,y+2,cw-2,7);g.fillStyle='#e6e6e2';g.fillRect(x+cw/2-1,y+2,2,rh-3);}
        else{g.fillStyle='#3d424a';g.fillRect(x+3,y+3,cw-6,rh-9);                                       // dark frame
          const gr=g.createLinearGradient(0,y,0,y+rh);gr.addColorStop(0,'#7d97ab');gr.addColorStop(1,'#4d6377');g.fillStyle=gr;g.fillRect(x+5,y+5,cw-10,rh-13);
          g.fillStyle='rgba(255,255,255,.18)';g.fillRect(x+5,y+5,cw-10,6);g.fillStyle='#3d424a';g.fillRect(x+cw/2-.5,y+5,1,rh-13);}}
      g.fillStyle='#dcdcd8';g.fillRect(0,y+rh-2,256,2);}
  }else{                                                          // podium: big glazing at the bottom, strip windows above
    g.fillStyle='#cfccc4';g.fillRect(0,0,256,512);
    for(let r=0;r<R;r++){const y=r*rh;
      if(r===0){g.fillStyle='#2b343c';g.fillRect(0,y+4,256,rh-6);g.fillStyle='rgba(255,255,255,.15)';g.fillRect(0,y+4,256,6);g.fillStyle='#8d8a84';for(let q=0;q<=C;q++)g.fillRect(q*cw-1,y,2,rh);}
      else{for(let q=0;q<C;q++){const x=q*cw;g.fillStyle='#3a4650';g.fillRect(x+3,y+8,cw-6,rh-16);g.fillStyle='#e4e1da';g.fillRect(x,y+rh-4,cw,4);}}}
  }
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;return t;
}
function grassTexture(){
  const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.fillStyle='#7f9a55';g.fillRect(0,0,128,128);
  for(let i=0;i<1800;i++){const v=Math.random();g.fillStyle=v<.5?'rgba(96,124,60,.55)':'rgba(150,170,92,.45)';g.fillRect(Math.random()*128,Math.random()*128,2,2);}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(160,160);t.anisotropy=8;return t;
}

function parkGrassTexture(){   // seamless, patchy mown-grass look; 1 tile = 48 m (UVs of the park shapes are in metres)
  const S=512,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');g.fillStyle='#86a45a';g.fillRect(0,0,S,S);
  const blob=(x,y,r,col)=>{for(const ox of[-S,0,S])for(const oy of[-S,0,S]){const gr=g.createRadialGradient(x+ox,y+oy,0,x+ox,y+oy,r);gr.addColorStop(0,col);gr.addColorStop(1,col.replace(/[\d.]+\)$/,'0)'));g.fillStyle=gr;g.fillRect(x+ox-r,y+oy-r,2*r,2*r);}};
  for(let i=0;i<46;i++)blob(Math.random()*S,Math.random()*S,50+Math.random()*90,Math.random()<.5?'rgba(120,150,70,.5)':'rgba(176,184,104,.42)');
  for(let i=0;i<30;i++)blob(Math.random()*S,Math.random()*S,25+Math.random()*40,Math.random()<.5?'rgba(70,104,50,.4)':'rgba(190,190,110,.3)');
  for(let i=0;i<5200;i++){g.fillStyle=Math.random()<.5?'rgba(80,112,50,.5)':'rgba(170,190,100,.45)';g.fillRect(Math.random()*S,Math.random()*S,2,2+Math.random()*3);}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1/48,1/48);t.anisotropy=8;return t;
}

const paintedMat=(map,k=.38,color=0xbdbdbd)=>new THREE.MeshLambertMaterial({map,color,emissive:0xffffff,emissiveMap:map,emissiveIntensity:k,side:THREE.DoubleSide});
const flatMat=(c,k=.3)=>new THREE.MeshLambertMaterial({color:c,emissive:c,emissiveIntensity:k,side:THREE.DoubleSide});

// point in polygon + push-out
function polyInfo(pts){let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of pts){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);}return {pts,x0,x1,z0,z1};}
function inPoly(pts,x,z){let c=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const a=pts[i],b=pts[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}

export function buildCity(scene,data,T,hooks={}){
  const R=data.R||270;
  // world bounds from the data (the map is now a long strip, not a disc)
  const BOUNDS=(()=>{let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;const add=pts=>{for(const p of pts){if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];if(p[1]<z0)z0=p[1];if(p[1]>z1)z1=p[1];}};
    for(const r of data.roads)add(r.p);for(const b of data.buildings)add(b.p);for(const q of data.parks)add(q.p);
    if(x0>x1){return {x0:-R,x1:R,z0:-R,z1:R};}return {x0:x0-60,x1:x1+60,z0:z0-60,z1:z1+160};})();
  const colPolys=[],colCircles=[];
  // ---------- procedural normal maps (from the albedo images) and wave normals for water
  const normalFrom=(url,strength=2,size=512,repeat=1)=>{
    const cv=document.createElement('canvas');cv.width=cv.height=size;const cx=cv.getContext('2d');cx.fillStyle='rgb(128,128,255)';cx.fillRect(0,0,size,size);
    const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.MirroredRepeatWrapping;t.anisotropy=8;
    const img=new Image();img.onload=()=>{try{cx.drawImage(img,0,0,size,size);const d=cx.getImageData(0,0,size,size),h=new Float32Array(size*size);
      for(let i=0;i<size*size;i++)h[i]=(d.data[i*4]*.3+d.data[i*4+1]*.59+d.data[i*4+2]*.11)/255;
      const o=cx.createImageData(size,size),at=(x,y)=>h[((y+size)%size)*size+((x+size)%size)];
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){const dx=(at(x+1,y-1)+2*at(x+1,y)+at(x+1,y+1))-(at(x-1,y-1)+2*at(x-1,y)+at(x-1,y+1)),dy=(at(x-1,y+1)+2*at(x,y+1)+at(x+1,y+1))-(at(x-1,y-1)+2*at(x,y-1)+at(x+1,y-1));
        let nx=-dx*strength,ny=-dy*strength,nz=1;const l=Math.hypot(nx,ny,nz);const i=(y*size+x)*4;o.data[i]=(nx/l*.5+.5)*255;o.data[i+1]=(ny/l*.5+.5)*255;o.data[i+2]=(nz/l*.5+.5)*255;o.data[i+3]=255;}
      cx.putImageData(o,0,0);t.needsUpdate=true;}catch(e){}};
    img.src=url;return t;};
  const waveNormal=()=>{const S=256,cv=document.createElement('canvas');cv.width=cv.height=S;const cx=cv.getContext('2d'),o=cx.createImageData(S,S);
    const hgt=(x,y)=>{const u=x/S*Math.PI*2,v=y/S*Math.PI*2;return Math.sin(u*2+Math.sin(v*3)*1.7)*.5+Math.sin(v*3+u*1.3+Math.sin(u*2)*.9)*.4+Math.sin((u+v*2)*3+.7)*.22+Math.sin((u*3-v)*2+1.3)*.14;};
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const dx=hgt(x+1,y)-hgt(x-1,y),dy=hgt(x,y+1)-hgt(x,y-1);let nx=-dx*1.6,ny=-dy*1.6,nz=1;const l=Math.hypot(nx,ny,nz),i=(y*S+x)*4;o.data[i]=(nx/l*.5+.5)*255;o.data[i+1]=(ny/l*.5+.5)*255;o.data[i+2]=(nz/l*.5+.5)*255;o.data[i+3]=255;}
    cx.putImageData(o,0,0);const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;};
  // ---------- ground, parks, water
  const groundMat=new THREE.MeshLambertMaterial({map:grassTexture(),color:0xc8c8c8,emissive:0x7f9a55,emissiveIntensity:.28});
  const gw=Math.max(2600,BOUNDS.x1-BOUNDS.x0+1200),gh=Math.max(2600,BOUNDS.z1-BOUNDS.z0+1200);groundMat.map.repeat.set(gw/16,gh/16);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(gw,gh),groundMat);ground.position.set((BOUNDS.x0+BOUNDS.x1)/2,0,(BOUNDS.z0+BOUNDS.z1)/2);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  const flatShape=(pts,y,mat,receive=true)=>{const sh=new THREE.Shape(pts.map(p=>new THREE.Vector2(p[0],-p[1])));const m=new THREE.Mesh(new THREE.ShapeGeometry(sh),mat);m.rotation.x=-Math.PI/2;m.position.y=y;m.receiveShadow=receive;scene.add(m);return m;};
  const parkMat={park:flatMat(0x8fb065,.3),garden:flatMat(0x8fb065,.3),grass:flatMat(0x8cae62,.3),pitch:flatMat(0x78a45a,.3),playground:flatMat(0xb9a98a,.3),wood:flatMat(0x5f8040,.3),forest:flatMat(0x5f8040,.3),scrub:flatMat(0x738a48,.3),beach:flatMat(0xe3cf9d,.3),recreation_ground:flatMat(0x88aa60,.3)};
  {const gt=parkGrassTexture();for(const k of['park','garden','grass','recreation_ground'])parkMat[k]=new THREE.MeshLambertMaterial({map:gt,color:0xdfe6d0,emissive:0xffffff,emissiveMap:gt,emissiveIntensity:.3,side:THREE.DoubleSide});}
  for(const p of data.parks)flatShape(p.p,.006,parkMat[p.k]||parkMat.park);
  const waveN=waveNormal();waveN.repeat.set(.016,.016);
  const waterMat=new THREE.MeshStandardMaterial({color:0x1f6a99,emissive:0x0e3550,emissiveIntensity:.55,roughness:.12,metalness:.05,normalMap:waveN,normalScale:new THREE.Vector2(.3,.3),envMapIntensity:.9});
  for(const w of data.water)flatShape(w.p,.02,waterMat,false);
  // ---------- Lake Ontario: the OSM extract stops at the shore, so the lake is built south of the southernmost land (shore line fitted per 60 m column)
  {
    const BINW=60,hasRoads=(data.roads||[]).filter(r=>r.t!=='motorway_link');
    const south=new Map();const add=pts=>{for(const p of pts){const k=Math.floor(p[0]/BINW);const v=south.get(k);if(v===undefined||p[1]>v)south.set(k,p[1]);}};
    for(const r of hasRoads)add(r.p);for(const q of data.parks)add(q.p);for(const b of data.buildings)add(b.p);for(const w of data.rails||[])add(w.p||w);
    const ks=[...south.keys()].sort((a,b)=>a-b);
    if(ks.length>4){
      const k0=ks[0]-28,k1=ks[ks.length-1]+28,raw=[];
      for(let k=k0;k<=k1;k++){let v=south.get(k);
        if(v===undefined){let l=k,r=k;while(south.get(l)===undefined&&l>ks[0])l--;while(south.get(r)===undefined&&r<ks[ks.length-1])r++;
          const vl=south.get(l)!==undefined?south.get(l):south.get(ks[0]),vr=south.get(r)!==undefined?south.get(r):south.get(ks[ks.length-1]);
          v=k<ks[0]?south.get(ks[0]):k>ks[ks.length-1]?south.get(ks[ks.length-1]):vl+(vr-vl)*((k-l)/Math.max(1,r-l));}
        raw.push(v);}
      const sm=raw.map((v,i)=>{let a=0,n=0;for(let j=-4;j<=4;j++){const q=raw[i+j];if(q!==undefined){a+=q;n++;}}return a/n;});
      const shore=sm.map((v,i)=>[(k0+i+.5)*BINW,Math.min(v+16,420)]);
      const poly=[...shore,[shore[shore.length-1][0]+2500,4500],[shore[0][0]-2500,4500]];
      const lake=flatShape(poly,.02,waterMat,false);lake.receiveShadow=false;
      // sand strip + foam line along the shore
      const sand=new Mesher(),foam=new Mesher();
      for(let i=1;i<shore.length;i++){const a=shore[i-1],b=shore[i];
        const q=(m,y,d0,d1)=>{const i0=m.v(a[0],y,a[1]+d0),i1=m.v(b[0],y,b[1]+d0),i2=m.v(b[0],y,b[1]+d1),i3=m.v(a[0],y,a[1]+d1);m.quad(i0,i3,i2,i1);};
        q(sand,.012,-14,2);q(foam,.024,-.8,2.8);}
      const sm2=sand.mesh(flatMat(0xe3cf9d,.35));if(sm2)scene.add(sm2);
      const fm=foam.mesh(new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.35,depthWrite:false}));if(fm){fm.traverse(o=>{o.renderOrder=2;});scene.add(fm);}
    }
  }

  // ---------- roads, paths, sidewalks, markings
  const mKerb=new Mesher();
  const mAsphalt=new Mesher(),mWalk=new Mesher(),mPath=new Mesher(),mWhite=new Mesher(),mYellow=new Mesher(),mRail=new Mesher(),mRailMetal=new Mesher();
  const roads=[],paths=[];
  const asphaltTex=T.asphalt.clone();asphaltTex.needsUpdate=true;asphaltTex.wrapS=asphaltTex.wrapT=THREE.MirroredRepeatWrapping;
  // build per-road meshers by class height so layering is correct
  const classMeshers={};
  const meshFor=y=>{const k=y.toFixed(3);return classMeshers[k]||(classMeshers[k]=new Mesher());};
  const dashes=(m,pts,off,w,y,dash=3,gap=5)=>{
    const cum=cumLen(pts);const road={pts,cum};let s=0;const total=cum[cum.length-1];
    while(s+dash<total){const a=pointAt(road,s),b=pointAt(road,s+dash);
      const na=[-a.tz,a.tx],nb=[-b.tz,b.tx];const hw=w/2;
      const A=[a.x+na[0]*off,a.z+na[1]*off],B=[b.x+nb[0]*off,b.z+nb[1]*off];
      const i0=m.v(A[0]+na[0]*hw,y,A[1]+na[1]*hw),i1=m.v(A[0]-na[0]*hw,y,A[1]-na[1]*hw),i2=m.v(B[0]-nb[0]*hw,y,B[1]-nb[1]*hw),i3=m.v(B[0]+nb[0]*hw,y,B[1]+nb[1]*hw);
      m.quad(i0,i3,i2,i1);s+=dash+gap;}
  };
  const lines=(m,pts,off,w,y)=>{const o=offsetPts(pts,off);m.ribbon(o,w,y,10);};
  for(const r of data.roads){
    const pts=clean(r.p);if(pts.length<2)continue;
    if(PATH_TYPES[r.t]){ if(r.t!=='steps'){mPath.ribbon(pts,PATH_TYPES[r.t],.024,6);const c=cumLen(pts);if(c[c.length-1]>20)paths.push({pts,cum:c,len:c[c.length-1],type:r.t});}continue; }
    const rt=ROAD_TYPES[r.t];if(!rt)continue;
    const lanes=r.l||rt.lanes;const w=rt.narrow?rt.narrow:lanes*LANE_W+(r.o?0:.6);
    const road={id:roads.length,pts,cum:cumLen(pts),type:r.t,name:r.n,oneway:r.o,lanes,w,y:rt.y,drive:DRIVABLE.has(r.t)};
    road.len=road.cum[road.cum.length-1];roads.push(road);
    road.rr=r;road.rt=rt;
  }
  // ---- elevation: bridges sit at deck height, connected roads ramp down (5% grade)
  const H_BRIDGE=7.0,SLOPE=.085;const keyP=p=>p[0].toFixed(1)+','+p[1].toFixed(1);
  const vElev=new Map();
  for(const r of roads){r.ys=r.pts.map(()=>0);r.bridge=!!(r.rr.br&&!r.rr.tn&&['motorway','motorway_link','primary','secondary','trunk'].includes(r.type));
    if(r.bridge){r.ys=r.pts.map(()=>H_BRIDGE);r.pts.forEach(p=>vElev.set(keyP(p),H_BRIDGE));}}
  for(let it=0;it<14;it++){for(const r of roads){if(r.bridge)continue;
    r.pts.forEach((p,i)=>{const e=vElev.get(keyP(p))||0;if(e>r.ys[i])r.ys[i]=e;});
    for(let i=1;i<r.pts.length;i++)r.ys[i]=Math.max(r.ys[i],r.ys[i-1]-SLOPE*dist2(r.pts[i],r.pts[i-1]));
    for(let i=r.pts.length-2;i>=0;i--)r.ys[i]=Math.max(r.ys[i],r.ys[i+1]-SLOPE*dist2(r.pts[i],r.pts[i+1]));
    r.pts.forEach((p,i)=>{const k=keyP(p);if(r.ys[i]>(vElev.get(k)||0))vElev.set(k,r.ys[i]);});}}
  for(const r of roads){r.maxElev=Math.max(...r.ys);r.elevated=r.maxElev>.3;
    let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of r.pts){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);}r.bx0=x0-r.w;r.bx1=x1+r.w;r.bz0=z0-r.w;r.bz1=z1+r.w;}
  // ---- meshing
  const mConc=new Mesher();
  const dashesR=(m,road,off,w,add,dash=3,gap=5)=>{let s0=0;const total=road.len;
    while(s0+dash<total){const a=pointAt(road,s0),b=pointAt(road,s0+dash);const ya=yAtRoad(road,s0)+add,yb=yAtRoad(road,s0+dash)+add;
      const na=[-a.tz,a.tx],nb=[-b.tz,b.tx];const hw=w/2;const A=[a.x+na[0]*off,a.z+na[1]*off],B=[b.x+nb[0]*off,b.z+nb[1]*off];
      const i0=m.v(A[0]+na[0]*hw,ya,A[1]+na[1]*hw),i1=m.v(A[0]-na[0]*hw,ya,A[1]-na[1]*hw),i2=m.v(B[0]-nb[0]*hw,yb,B[1]-nb[1]*hw),i3=m.v(B[0]+nb[0]*hw,yb,B[1]+nb[1]*hw);
      m.quad(i0,i3,i2,i1);s0+=dash+gap;}};
  const linesR=(m,road,off,w,add)=>{m.ribbonY(offsetPts(road.pts,off),w,road.ys.map(e=>e+add),10);};
  // ---------- junctions: where 3+ road legs meet. Markings stop before them, and their corners are rounded with curb-radius fillets.
  const JKEY=p=>p[0].toFixed(2)+','+p[1].toFixed(2);
  const JROADS=new Set(['motorway','primary','secondary','tertiary','residential','unclassified']);
  const jmap=new Map();
  for(const r of roads){if(!JROADS.has(r.type)||r.elevated)continue;
    const n=r.pts.length;
    r.pts.forEach((p,i)=>{const k=JKEY(p);let J=jmap.get(k);if(!J){J={x:p[0],z:p[1],legs:[]};jmap.set(k,J);}
      const add=(q)=>{const dx=q[0]-p[0],dz=q[1]-p[1],l=Math.hypot(dx,dz);if(l<.5)return;J.legs.push({dx:dx/l,dz:dz/l,hw:r.w/2,y:r.rt.y,road:r});};
      if(i>0)add(r.pts[i-1]);if(i<n-1)add(r.pts[i+1]);});}
  const junctions=[...jmap.values()].filter(J=>J.legs.length>=3);
  for(const J of junctions){J.r=Math.max(...J.legs.map(l=>l.hw))+3.2;}
  const jcell=new Map();
  for(const J of junctions){const cx=Math.floor(J.x/40),cz=Math.floor(J.z/40);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const k=(cx+a)+','+(cz+b);(jcell.get(k)||jcell.set(k,[]).get(k)).push(J);}}
  const inJ=(x,z)=>{const L=jcell.get(Math.floor(x/40)+','+Math.floor(z/40));if(!L)return false;for(const J of L)if(Math.hypot(x-J.x,z-J.z)<J.r)return true;return false;};
  const markRuns=road=>{const runs=[];let st=null;const e=road.len;
    for(let s=0;s<=e+1e-6;s+=1.2){const q=pointAt(road,Math.min(s,e));const out=!inJ(q.x,q.z);if(out&&st===null)st=s;if(!out&&st!==null){if(s-st>3)runs.push([st,s-1.2]);st=null;}}
    if(st!==null&&e-st>3)runs.push([st,e]);return runs;};
  const subOf=(road,a,b)=>{const pts=[],ys=[];for(let s=a;s<b;s+=4){const q=pointAt(road,s);pts.push([q.x,q.z]);ys.push(yAtRoad(road,s));}const q=pointAt(road,b);pts.push([q.x,q.z]);ys.push(yAtRoad(road,b));return {pts,ys};};
  const lineRuns=(m,road,runs,off,w,add)=>{for(const [a,b] of runs){const sp=subOf(road,a,b);if(sp.pts.length>1)m.ribbonY(offsetPts(sp.pts,off),w,sp.ys.map(e=>e+add),10);}};
  const dashRuns=(m,road,runs,off,w,add,dash=3,gap=5)=>{for(const [a,b] of runs){let s0=a+.3;while(s0+dash<=b){const p0=pointAt(road,s0),p1=pointAt(road,s0+dash);const ya=yAtRoad(road,s0)+add,yb=yAtRoad(road,s0+dash)+add;
      const na=[-p0.tz,p0.tx],nb=[-p1.tz,p1.tx],hw=w/2,A=[p0.x+na[0]*off,p0.z+na[1]*off],B=[p1.x+nb[0]*off,p1.z+nb[1]*off];
      const i0=m.v(A[0]+na[0]*hw,ya,A[1]+na[1]*hw),i1=m.v(A[0]-na[0]*hw,ya,A[1]-na[1]*hw),i2=m.v(B[0]-nb[0]*hw,yb,B[1]-nb[1]*hw),i3=m.v(B[0]+nb[0]*hw,yb,B[1]+nb[1]*hw);m.quad(i0,i3,i2,i1);s0+=dash+gap;}}};
  for(const road of roads){
    const {rt,rr:r,pts,w,lanes}=road;
    meshFor(rt.y).ribbonYW(pts,w,road.ys.map(e=>e+rt.y),7);
    if(road.elevated){
      const dn=road.ys.map(e=>Math.min(1.3,e)),up=road.ys.map(e=>e>.8?.9:0),ysd=road.ys.map(e=>e+rt.y);
      for(const side of[1,-1])mConc.wallStrip(pts,ysd,side*w/2,dn,up);
      mConc.ribbonY(pts,w,ysd.map((y,i)=>y-dn[i]),12);
    }else if(SIDEWALK_ON.has(r.t)){mWalk.ribbon(offsetPts(pts,w/2+1.2),2.3,.012,6);mWalk.ribbon(offsetPts(pts,-(w/2+1.2)),2.3,.012,6);
      if(w>=6){for(const [ra,rb] of markRuns(road)){const sp=subOf(road,ra,rb);if(sp.pts.length<2)continue;   // kerb block (17 cm x 32 cm), interrupted at junctions where the fillets take over
        const ysc=sp.ys.map(e=>e+rt.y),z0=ysc.map(()=>0),uK=ysc.map(()=>.17);
        for(const side of[1,-1]){mKerb.wallStrip(sp.pts,ysc,side*(w/2),z0,uK);mKerb.wallStrip(sp.pts,ysc,side*(w/2+.32),z0,uK);mKerb.ribbon(offsetPts(sp.pts,side*(w/2+.16)),.32,.172,6);}}}}    const ym=rt.y+.012;
    if(['motorway','primary','secondary','tertiary','residential','unclassified'].includes(r.t)&&road.len>12){
      const runs=markRuns(road);
      if(r.o){ for(let k=1;k<lanes;k++){dashRuns(mWhite,road,runs,(k-lanes/2)*LANE_W,.14,ym);}
               lineRuns(mWhite,road,runs,w/2-.25,.16,ym);lineRuns(mWhite,road,runs,-(w/2-.25),.16,ym); }
      else{ if(lanes>=3){lineRuns(mYellow,road,runs,.18,.12,ym);lineRuns(mYellow,road,runs,-.18,.12,ym);for(let k=1;k<lanes/2;k++){dashRuns(mWhite,road,runs,k*LANE_W,.12,ym);dashRuns(mWhite,road,runs,-k*LANE_W,.12,ym);}}
            else dashRuns(mYellow,road,runs,0,.14,ym,4,6);
            lineRuns(mWhite,road,runs,w/2-.25,.14,ym);lineRuns(mWhite,road,runs,-(w/2-.25),.14,ym); }
    }
  }
  // ---- rounded junction corners: asphalt fillets + curb stripe (radius from the road widths)
  const mCurb=new Mesher();
  for(const J of junctions){
    const legs=J.legs.filter(l=>true).map(l=>({...l,ang:Math.atan2(l.dz,l.dx)})).sort((a,b)=>a.ang-b.ang);
    // merge legs pointing the same way (two roads sharing the node)
    const L=[];for(const l of legs){const q=L[L.length-1];if(q&&Math.abs(l.ang-q.ang)<.12){if(l.hw>q.hw)Object.assign(q,l);}else L.push(l);}
    if(L.length>1&&Math.abs(L[0].ang+2*Math.PI-L[L.length-1].ang)<.12)L.pop();
    const n=L.length;if(n<3)continue;
    for(let i=0;i<n;i++){
      const A=L[i],B=L[(i+1)%n];let gap=B.ang-A.ang;if(gap<=0)gap+=2*Math.PI;
      if(gap<.45||gap>2.55)continue;
      const nA=[-A.dz,A.dx],nB=[B.dz,-B.dx];
      const Rx=nB[0]*B.hw-nA[0]*A.hw,Rz=nB[1]*B.hw-nA[1]*A.hw;
      const det=A.dx*(-B.dz)-(-B.dx)*A.dz;if(Math.abs(det)<1e-4)continue;
      const tA=(Rx*(-B.dz)-(-B.dx)*Rz)/det;
      const Px=J.x+nA[0]*A.hw+A.dx*tA,Pz=J.z+nA[1]*A.hw+A.dz*tA;
      const r=Math.max(4.2,Math.min(9,Math.min(A.hw,B.hw)*1.7)),th=gap,t=r/Math.tan(th/2);
      if(!isFinite(t)||t>26)continue;
      const T1=[Px+A.dx*t,Pz+A.dz*t],T2=[Px+B.dx*t,Pz+B.dz*t];
      let bx=A.dx+B.dx,bz=A.dz+B.dz;const bl=Math.hypot(bx,bz)||1;bx/=bl;bz/=bl;
      const Cd=r/Math.sin(th/2),C=[Px+bx*Cd,Pz+bz*Cd];
      let a1=Math.atan2(T1[1]-C[1],T1[0]-C[0]),a2=Math.atan2(T2[1]-C[1],T2[0]-C[0]),da=a2-a1;while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;
      const y=Math.max(A.y,B.y)+.0015,m=meshFor(Math.max(A.y,B.y)),sc=7,SEG=12;
      const vP=m.v(Px,y,Pz,Px/sc,Pz/sc);let prev=m.v(T1[0],y,T1[1],T1[0]/sc,T1[1]/sc),pc=prev;
      const arc=[[T1[0],T1[1]]];
      for(let k=1;k<=SEG;k++){const a=a1+da*k/SEG,x=C[0]+Math.cos(a)*r,z=C[1]+Math.sin(a)*r;arc.push([x,z]);const cur=m.v(x,y,z,x/sc,z/sc);m.tri(vP,prev,cur);prev=cur;}
      // curb stripe along the arc
      for(let k=1;k<arc.length;k++){const p0=arc[k-1],p1=arc[k];const ix=C[0],iz=C[1];
        const f=(p,rr)=>{const dx=p[0]-ix,dz=p[1]-iz,l=Math.hypot(dx,dz)||1;return [ix+dx/l*rr,iz+dz/l*rr];};
        const o0=f(p0,r),o1=f(p1,r),i0=f(p0,r-.32),i1=f(p1,r-.32),yy=y+.172,yb=y+.01;
        const q0=mCurb.v(o0[0],yy,o0[1]),q1=mCurb.v(o1[0],yy,o1[1]),q2=mCurb.v(i1[0],yy,i1[1]),q3=mCurb.v(i0[0],yy,i0[1]);mCurb.quad(q0,q1,q2,q3);
        mCurb.quad(mCurb.v(o0[0],yb,o0[1]),mCurb.v(o1[0],yb,o1[1]),mCurb.v(o1[0],yy,o1[1]),mCurb.v(o0[0],yy,o0[1]));   // outer face
        mCurb.quad(mCurb.v(i0[0],yb,i0[1]),mCurb.v(i1[0],yb,i1[1]),mCurb.v(i1[0],yy,i1[1]),mCurb.v(i0[0],yy,i0[1]));}   // inner face
    }
  }
  const elevRoads=roads.filter(r=>r.elevated);
  const nearOnRoad=(r,x,z)=>{let bd=1e9,bs=0;for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i];const abx=b[0]-a[0],abz=b[1]-a[1],L=abx*abx+abz*abz||1;let t=((x-a[0])*abx+(z-a[1])*abz)/L;t=Math.max(0,Math.min(1,t));const d=Math.hypot(x-(a[0]+abx*t),z-(a[1]+abz*t));if(d<bd){bd=d;bs=r.cum[i-1]+t*Math.sqrt(L);}}return {d:bd,s:bs};};
  function heightAt(x,z,curY){let best=0;for(const r of elevRoads){if(x<r.bx0||x>r.bx1||z<r.bz0||z>r.bz1)continue;const n=nearOnRoad(r,x,z);if(n.d<=r.w/2+.5){const yy=yAtRoad(r,n.s)+r.rt.y;if(Math.abs(yy-curY)<3.4&&yy>best)best=yy;}}return best;}
  const asphaltN=normalFrom('assets/asphalt.jpg',2.4,512);
  const asphaltMat=new THREE.MeshStandardMaterial({map:asphaltTex,color:0xb5b5b5,emissive:0xffffff,emissiveMap:asphaltTex,emissiveIntensity:.33,roughness:.95,metalness:0,normalMap:asphaltN,normalScale:new THREE.Vector2(.5,.5),envMapIntensity:.25,side:THREE.DoubleSide});
  asphaltMat.onBeforeCompile=(sh)=>{
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
      float aHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float aNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(aHash(i),aHash(i+vec2(1.,0.)),f.x),mix(aHash(i+vec2(0.,1.)),aHash(i+vec2(1.,1.)),f.x),f.y);}
      vec4 aTile(sampler2D t,vec2 uv){
        float m=smoothstep(.38,.62,aNoise(uv*.23));
        float m2=smoothstep(.40,.60,aNoise(uv*.17+7.3));
        vec4 a=texture2D(t,uv);
        vec4 b=texture2D(t,uv*.71+vec2(.37,.61));
        vec4 c=texture2D(t,uv*1.37+vec2(.83,.19));
        return mix(mix(a,b,m),c,m2*.55);
      }`);
    sh.fragmentShader=sh.fragmentShader.replace(/texture2D\( map, vMapUv \)/g,'aTile( map, vMapUv )')
      .replace(/texture2D\( emissiveMap, vEmissiveMapUv \)/g,'aTile( emissiveMap, vEmissiveMapUv )')
      .replace(/texture2D\( normalMap, vNormalMapUv \)/g,'aTile( normalMap, vNormalMapUv )');
    // large-scale wear / patches / oil: darker and lighter blotches, extra darkening along the tyre tracks is left to markings
    sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      {float eL=dot(totalEmissiveRadiance,vec3(.299,.587,.114));totalEmissiveRadiance*=mix(1.,clamp(.023/max(eL,.002),.6,2.4),.85);}`);
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      {float aL=dot(diffuseColor.rgb,vec3(.299,.587,.114));diffuseColor.rgb*=mix(1.,clamp(.071/max(aL,.004),.6,2.4),.85);   // calm the repair-patch blotches in the photo texture (keeps cracks, loses the mud-patch look)
       float wv=aNoise(vMapUv*.06)*.5+aNoise(vMapUv*.21+3.1)*.3+aNoise(vMapUv*.9+9.7)*.2;
       diffuseColor.rgb*=.93+.14*wv;
       float pch=smoothstep(.62,.7,aNoise(vMapUv*.11+11.));diffuseColor.rgb*=1.-.1*pch;}`);
  };
  asphaltMat.customProgramCacheKey=()=>'asphalt-v5';
  for(const k of Object.keys(classMeshers)){const m=classMeshers[k].mesh(asphaltMat);if(m)scene.add(m);}
  const add=(m,mat,opt)=>{const x=m.mesh(mat,opt);if(x)scene.add(x);};
  // sidewalk = light concrete slabs with joints (was the dark asphalt photo, which read as brown dirt)
  const walkTex=(()=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle='#b8b5ad';g.fillRect(0,0,256,256);
    for(let i=0;i<2600;i++){const v=170+Math.random()*40|0;g.fillStyle='rgba('+v+','+(v-2)+','+(v-8)+',.22)';g.fillRect(Math.random()*256,Math.random()*256,2+Math.random()*3,2+Math.random()*3);}
    g.fillStyle='rgba(60,58,54,.55)';for(let k=0;k<4;k++)g.fillRect(0,k*64,256,2);g.fillRect(126,0,2,256);
    for(let k=0;k<4;k++){g.fillStyle='rgba(255,255,255,'+(.04+Math.random()*.06)+')';g.fillRect(2,k*64+3,122,58);g.fillStyle='rgba(0,0,0,'+(.03+Math.random()*.05)+')';g.fillRect(130,k*64+3,124,58);}
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;return t;})();
  add(mWalk,paintedMat(walkTex,.3,0xe2dfd8));
  add(mPath,flatMat(0xc2b58f,.35));
  add(mCurb,flatMat(0xa7a398,.35));add(mKerb,flatMat(0xb4b0a6,.35));
  add(mWhite,flatMat(0xeeeadf,.7));add(mYellow,flatMat(0xe6b93a,.7));add(mConc,flatMat(0x9d9a92,.35),{cast:true});

  // ---------- rails
  const rails=[];
  for(const r of data.rails){
    const pts=clean(r.p);if(pts.length<2)continue;
    if(r.t==='platform')continue;
    const tram=r.t==='tram';
    mRail.ribbon(pts,tram?2.6:4.2,tram?.034:.03,6);
    for(const o of[-.72,.72]){mRailMetal.ribbon(offsetPts(pts,o),.12,tram?.04:.036,6);}
    rails.push({pts,cum:cumLen(pts),type:r.t});rails[rails.length-1].len=rails[rails.length-1].cum.slice(-1)[0];
  }
  add(mRail,flatMat(0x8a8478,.3));add(mRailMetal,flatMat(0xb7b2a8,.5));
  // anti z-fighting: decals stacked a few millimetres apart need a depth offset (unit-based, so it works at every distance); later layers win
  {const PO=(m,f)=>{if(m){m.polygonOffset=true;m.polygonOffsetFactor=f;m.polygonOffsetUnits=f;}};PO(asphaltMat,-2);
   for(const o of scene.children){const m=o.material;if(!m||!o.isMesh)continue;const c=m.color&&m.color.getHex();
     if(c===0xc2b58f||c===0xdad2c2)PO(m,-1);else if(c===0xa7a398||c===0xb4b0a6)PO(m,-3);else if(c===0xeeeadf||c===0xe6b93a)PO(m,-5);else if(c===0x8a8478)PO(m,-3);else if(c===0xb7b2a8)PO(m,-5);}}

  // ---------- crosswalks at traffic signals + signal poles + street lamps
  const mDark=new Mesher(),mLight=new Mesher(),mRed=new Mesher(),mGreen=new Mesher();
  // spatial grid over road bounding boxes (150 m cells): nearest() only scans roads in the ring of cells around the query point
  const NG=150,ngrid=new Map();let ngReady=false;
  const ngBuild=()=>{ngReady=true;for(const r of roads){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const p of r.pts){if(p[0]<a)a=p[0];if(p[0]>c)c=p[0];if(p[1]<b)b=p[1];if(p[1]>d)d=p[1];}
    for(let gx=Math.floor(a/NG);gx<=Math.floor(c/NG);gx++)for(let gz=Math.floor(b/NG);gz<=Math.floor(d/NG);gz++){const k=gx+','+gz;let L=ngrid.get(k);if(!L)ngrid.set(k,L=[]);L.push(r);}}};
  const nearestIn=(x,z,pred,list,seen)=>{let best=null,bd=1e9;for(const r of list){if(seen){if(seen.has(r))continue;seen.add(r);}if(pred&&!pred(r))continue;let s=0;for(let i=1;i<r.pts.length;i++){const a=r.pts[i-1],b=r.pts[i];const abx=b[0]-a[0],abz=b[1]-a[1],L=abx*abx+abz*abz||1;let t=((x-a[0])*abx+(z-a[1])*abz)/L;t=Math.max(0,Math.min(1,t));const px=a[0]+abx*t,pz=a[1]+abz*t,d=Math.hypot(x-px,z-pz);if(d<bd){bd=d;best={road:r,s:r.cum[i-1]+t*Math.sqrt(L),d,px,pz,i};}}}return best;};
  const nearest=(x,z,pred)=>{if(!ngReady)ngBuild();const cx=Math.floor(x/NG),cz=Math.floor(z/NG);
    for(let ring=1;ring<=3;ring++){const list=[],seen=new Set();for(let gx=cx-ring;gx<=cx+ring;gx++)for(let gz=cz-ring;gz<=cz+ring;gz++){const L=ngrid.get(gx+','+gz);if(L)for(const r of L)if(!seen.has(r)){seen.add(r);list.push(r);}}
      const b=nearestIn(x,z,pred,list);if(b&&b.d<=ring*NG)return b;}   // anything outside the ring is at least ring*NG metres away
    return nearestIn(x,z,pred,roads);};
  // ---- elevated roads (Gardiner etc.): bent piers every ~24 m (cap beam + two columns down to the ground), skipped where the column would stand on a ground-level road
  {const mPier=new Mesher();let np=0;
   for(const road of roads){if(!road.elevated||!(road.type==='motorway'||road.type==='trunk'||road.type==='primary'||road.type==='secondary'))continue;
     if(road.len<30)continue;const w=road.w;
     for(let s=10;s<road.len-6;s+=24){const p=pointAt(road,s),yd=yAtRoad(road,s)+road.rt.y,top=yd-1.3;if(top<2.2)continue;
       const rx=-p.tz,rz=p.tx,ang=Math.atan2(rz,-rx);
       const cap=Math.min(w*.92,w-1);
       mPier.boxR(p.x,top-.45,p.z,cap,.9,1.5,ang);                                 // cap beam under the deck
       for(const k of[-.27,.27]){const cx=p.x+rx*w*k,cz=p.z+rz*w*k;
         const n=nearest(cx,cz,r=>r.drive&&!r.elevated);if(n&&n.d<n.road.w/2+1.4)continue;
         mPier.boxR(cx,(top-.9)/2,cz,1.3,top-.9,1.3,ang);colCircles.push({x:cx,z:cz,r:.85});np++;}}}
   add(mPier,flatMat(0x8d8a83,.3),{cast:true});window.__piers=np;}
  // traffic signals: mast arm over the approach lanes, 3-lamp heads facing oncoming traffic, two phase groups
  const LAMP_ON={r:0xff2414,a:0xffb000,g:0x18e070},LAMP_OFF={r:0x3d0e0a,a:0x3d2c08,g:0x0a3318};
  const lampI=[0,1].map(()=>({r:[],a:[],g:[]}));   // round lamp lenses are instanced discs
  const lampMat=[0,1].map(()=>({r:new THREE.MeshBasicMaterial({color:LAMP_OFF.r}),a:new THREE.MeshBasicMaterial({color:LAMP_OFF.a}),g:new THREE.MeshBasicMaterial({color:LAMP_OFF.g})}));
  const sigs=[],usedSig=[];
  const candAll=roads.filter(r=>r.drive&&r.type!=='motorway'&&r.type!=='motorway_link'&&!r.elevated&&!/_link$/.test(r.type)&&r.type!=='service');
  for(const r of candAll){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const p of r.pts){if(p[0]<a)a=p[0];if(p[0]>c)c=p[0];if(p[1]<b)b=p[1];if(p[1]>d)d=p[1];}r._bb=[a,b,c,d];}
  for(const sg of data.signals){
    // every signalised road that passes through this node gets its own approach pair (so cross traffic stops too)
    const cand=candAll.filter(r=>{const b=r._bb;return sg[0]>b[0]-6&&sg[0]<b[2]+6&&sg[1]>b[1]-6&&sg[1]<b[3]+6;});   // bbox pre-filter: the exact distance test below only runs for roads near this signal
    const here=[];
    for(const r0 of cand){const nr=nearest(sg[0],sg[1],r=>r===r0);if(nr&&nr.d<5)here.push({road:r0,s:nr.s,d:nr.d});}
    if(!here.length)continue;
    for(const h of here){
      const road=h.road;if(usedSig.some(u=>u.road===road&&Math.abs(u.s-h.s)<16))continue;usedSig.push({road,s:h.s});
      const p=pointAt(road,h.s),half=road.w/2,g=Math.abs(p.tx)>Math.abs(p.tz)?0:1;
      // half-width of the crossing road(s) = how far the stop line has to sit back from the node
      let crossHalf=3.2;for(const o of here){if(o.road===road)continue;const q=pointAt(o.road,o.s);if(Math.abs(q.tx*p.tx+q.tz*p.tz)<.8)crossHalf=Math.max(crossHalf,o.road.w/2);}
      const stopD=crossHalf+3.4,two=!road.oneway;
      for(const dir of[1,-1]){
        if(road.oneway&&dir<0)continue;
        const Tx=p.tx*dir,Tz=p.tz*dir,rx=-Tz,rz=Tx;            // travel direction and its right-hand side
        // zebra crossing just before the intersection (across the whole road), stop line before the zebra
        {const cxp=p.x-Tx*(stopD-1.9),czp=p.z-Tz*(stopD-1.9);
         for(let k=-half+.8;k<half-.2;k+=1.5){const cx=cxp+rx*k,cz=czp+rz*k;const a1=1.5,b1=.4;
           const i0=mWhite.v(cx-Tx*a1-rx*b1,.075,cz-Tz*a1-rz*b1),i1=mWhite.v(cx+Tx*a1-rx*b1,.075,cz+Tz*a1-rz*b1),i2=mWhite.v(cx+Tx*a1+rx*b1,.075,cz+Tz*a1+rz*b1),i3=mWhite.v(cx-Tx*a1+rx*b1,.075,cz-Tz*a1+rz*b1);mWhite.quad(i0,i1,i2,i3);}}
        {const bx=p.x-Tx*stopD+(two?rx*half/2:0),bz=p.z-Tz*stopD+(two?rz*half/2:0);const hw=(two?half/2:half)-.2;
         const i0=mWhite.v(bx-rx*hw-Tx*.25,.075,bz-rz*hw-Tz*.25),i1=mWhite.v(bx+rx*hw-Tx*.25,.075,bz+rz*hw-Tz*.25),i2=mWhite.v(bx+rx*hw+Tx*.25,.075,bz+rz*hw+Tz*.25),i3=mWhite.v(bx-rx*hw+Tx*.25,.075,bz-rz*hw+Tz*.25);mWhite.quad(i0,i1,i2,i3);}
        // pole on the far right corner of the intersection (as in Toronto), mast arm over this approach's lanes, heads face the oncoming traffic
        const px=p.x+rx*(half+2.3)+Tx*(crossHalf+1.6),pz=p.z+rz*(half+2.3)+Tz*(crossHalf+1.6);
        mDark.box(px,3.4,pz,.22,6.8,.22);
        const armLen=Math.min(half*(two?.8:1)+1.2,5.4);
        mDark.boxR(px-rx*armLen/2,6.3,pz-rz*armLen/2,armLen,.16,.16,Math.atan2(rz,-rx));
        const F=[-Tx,-Tz],fang=Math.atan2(-F[1],F[0]);
        for(const frac of [.5,.93]){const hx=px-rx*armLen*frac,hz=pz-rz*armLen*frac;
          mDark.boxR(hx,5.45,hz,.36,1.35,.42,fang);
          mDark.boxR(hx+F[0]*.2,5.45,hz+F[1]*.2,.04,1.5,.58,fang);                 // black backplate frame around the three lenses
          for(const [c,dy] of[['r',.44],['a',0],['g',-.44]]){lampI[g][c].push([hx+F[0]*.235,5.45+dy,hz+F[1]*.235,fang]);
            mDark.boxR(hx+F[0]*.34,5.45+dy+.19,hz+F[1]*.34,.3,.035,.4,fang);}}     // sun visor over each lens
        {const hx=px-rx*.55,hz=pz-rz*.55,hy=3.5;                                   // second head on the pole itself (eye level for the first car at the line)
         mDark.boxR(hx,hy,hz,.36,1.35,.42,fang);mDark.boxR(hx+F[0]*.2,hy,hz+F[1]*.2,.04,1.5,.58,fang);
         for(const [c,dy] of[['r',.44],['a',0],['g',-.44]]){lampI[g][c].push([hx+F[0]*.235,hy+dy,hz+F[1]*.235,fang]);mDark.boxR(hx+F[0]*.34,hy+dy+.19,hz+F[1]*.34,.3,.035,.4,fang);}}
        // pedestrian head on the pole (small, facing the crossing)
        colCircles.push({x:px,z:pz,r:.35});
      }
      sigs.push({road,s:h.s,g,d:stopD});(road.sigs||(road.sigs=[])).push({s:h.s,g,d:stopD});
    }
  }
  // phase: 24 s cycle, group 0 = east-west, group 1 = north-south
  const lightState=(g,t)=>{const u=((t%24)+24)%24;if(g===0)return u<10?'g':u<12?'a':'r';return u<12?'r':u<22?'g':'a';};
  const lights={state:lightState,update(t){for(const g of[0,1]){const st=lightState(g,t);for(const c of['r','a','g']){const m=lampMat[g][c];m.color.set(c===st?LAMP_ON[c]:LAMP_OFF[c]);if(c===st)m.color.multiplyScalar(c==='a'?2.2:2.6);}}}};
  lights.update(0);
  {const geo=new THREE.CylinderGeometry(.155,.155,.1,20);geo.rotateZ(Math.PI/2);   // lens disc, axis = local x = facing direction
   const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),one=new THREE.Vector3(1,1,1),p=new THREE.Vector3();
   for(const g of[0,1])for(const c of['r','a','g']){const L=lampI[g][c];if(!L.length)continue;const im=new THREE.InstancedMesh(geo,lampMat[g][c],L.length);
     L.forEach((it,i)=>{e.set(0,it[3],0);q.setFromEuler(e);p.set(it[0],it[1],it[2]);im.setMatrixAt(i,m4.compose(p,q,one));});scene.add(im);}}
  const lampPos=[];
  const lampAt=(x,z,ang)=>{lampPos.push([x+Math.cos(ang)*1.5,6.3,z+Math.sin(ang)*1.5]);mDark.box(x,3.3,z,.14,6.6,.14);const ax=Math.cos(ang),az=Math.sin(ang);mDark.box(x+ax*.8,6.6,z+az*.8,1.7*Math.abs(ax)+.14,.12,1.7*Math.abs(az)+.14);mLight.box(x+ax*1.5,6.5,z+az*1.5,.5,.14,.4);colCircles.push({x,z,r:.3});};
  for(const l of data.lamps)lampAt(l[0],l[1],0);
  for(const r of roads){ if(!['primary','secondary','tertiary','residential'].includes(r.type)||r.len<30)continue;
    for(let s=14;s<r.len-8;s+=46){const p=pointAt(r,s);const n=[-p.tz,p.tx];const side=((s/46|0)%2)?1:-1;lampAt(p.x+n[0]*side*(r.w/2+3.2),p.z+n[1]*side*(r.w/2+3.2),Math.atan2(-n[1]*side,-n[0]*side));} }
  add(mDark,flatMat(0x2a2a2e,.25),{cast:true});add(mLight,new THREE.MeshBasicMaterial({color:new THREE.Color(0xfff2c8).multiplyScalar(3.2)}));add(mRed,new THREE.MeshBasicMaterial({color:0xff3b2a}));add(mGreen,new THREE.MeshBasicMaterial({color:0x3dd96a}));

  // ---------- buildings (OSM outlines + building:parts, height from levels)
  const TINTS={white:[1,1,1],grey:[.82,.82,.85],gray:[.82,.82,.85],red:[1,.74,.66],brown:[.9,.72,.6],beige:[1,.92,.78],tan:[.98,.88,.74],yellow:[1,.95,.75],orange:[1,.8,.62],black:[.55,.55,.58],glass:[1,1,1]};
  const tintOf=str=>{if(!str)return null;const w=String(str).toLowerCase().split(/[,; ]+/).filter(x=>TINTS[x]);if(!w.length)return null;const t=[0,0,0];for(const k of w){t[0]+=TINTS[k][0];t[1]+=TINTS[k][1];t[2]+=TINTS[k][2];}return t.map(v=>v/w.length);};
  // per-building look for the towers around Windermere (matched to Google Earth views): NXT glass towers, pale-blue glass tower by the park, white balcony tower
  const NEAR_STYLE=[[-262,-78,40,'teal'],[-185,-114,40,'teal'],[115,-135,45,'teal'],[164,-160,45,'teal'],[-80,-196,45,'white']];
  const texes={dark:facadeTexture('dark'),teal:facadeTexture('teal'),white:facadeTexture('white'),podium:facadeTexture('podium'),mira:facadeTexture('mira'),mirapod:facadeTexture('mirapod'),loft:facadeTexture('loft'),office:facadeTexture('office')};
  const mkMat=(map,k=.4)=>new THREE.MeshLambertMaterial({map,color:0xffffff,emissive:0xffffff,emissiveMap:map,emissiveIntensity:k,side:THREE.DoubleSide,vertexColors:true});
  const mkStd=(map,url,k=.4)=>new THREE.MeshStandardMaterial({map,color:0xffffff,emissive:0xffffff,emissiveMap:map,emissiveIntensity:k,roughness:.88,metalness:0,normalMap:normalFrom(url,3.2,512),normalScale:new THREE.Vector2(.8,.8),envMapIntensity:.2,side:THREE.DoubleSide,vertexColors:true});
  const mats={dark:mkMat(texes.dark,.34),teal:mkMat(texes.teal,.45),white:mkMat(texes.white,.4),podium:mkMat(texes.podium,.4),mira:mkMat(texes.mira,.42),mirapod:mkMat(texes.mirapod,.42),loft:mkMat(texes.loft,.4),office:mkMat(texes.office,.4),
              brick1:mkStd(T.brick1.clone(),'assets/brick1.jpg',.4),brick2:mkStd(T.brick2.clone(),'assets/brick2.jpg',.4),store:mkMat(T.store.clone(),.4)};
  for(const k of ['brick1','brick2','store']){mats[k].map.wrapS=mats[k].map.wrapT=THREE.MirroredRepeatWrapping;mats[k].emissiveMap=mats[k].map;}
  const wallM={};for(const k of Object.keys(mats))wallM[k]=new Mesher();
  const roofM=new Mesher(),capM=new Mesher(),gableM=new Mesher();
  // outlines that are replaced by their parts
  const parts=data.buildings.filter(b=>b.part),outlines=data.buildings.filter(b=>!b.part);
  const cen=b=>{let x=0,z=0;for(const p of b.p){x+=p[0];z+=p[1];}return [x/b.p.length,z/b.p.length];};
  const partC=parts.map(cen);
  const skip=new Set();
  outlines.forEach((o,i)=>{const inside=parts.reduce((a,p,k)=>a+((inPoly(o.p,partC[k][0],partC[k][1]))?p.a:0),0);if(inside>o.a*.35)skip.add(o);});
  const list=parts.concat(outlines.filter(o=>!skip.has(o)));
  let bi=0;
  for(const b of list){
    if(hooks.skipBuilding&&hooks.skipBuilding(b))continue;
    let pts=clean(b.p);if(pts.length<3)continue;
    if(!(pts.length===4&&b.h<14&&(b.rs||'')!=='flat'&&b.a<400&&b.a>35)&&pts.length<40){   // soften sharp corners (chamfer) so towers are not razor-edged boxes
      const rr=b.h>=14?1.3:.6,np=[];const n=pts.length;
      for(let i=0;i<n;i++){const p0=pts[(i+n-1)%n],p1=pts[i],p2=pts[(i+1)%n];const l1=dist2(p0,p1),l2=dist2(p1,p2);
        if(l1>4*rr&&l2>4*rr){const u1=[(p0[0]-p1[0])/l1,(p0[1]-p1[1])/l1],u2=[(p2[0]-p1[0])/l2,(p2[1]-p1[1])/l2];
          if(u1[0]*u2[0]+u1[1]*u2[1]>-.8){np.push([p1[0]+u1[0]*rr,p1[1]+u1[1]*rr],[p1[0]+u2[0]*rr,p1[1]+u2[1]*rr]);continue;}}
        np.push(p1);}
      pts=np;}
    const h=b.h,y0=Math.min(b.mh||0,h-2),levels=h/3.3;
    const lowrise=h<14&&['house','detached','terrace','semidetached_house','residential','yes','apartments','garage','shed','garages'].includes(b.k)||h<10;
    let key,U,V,roofCol=null;
    const col=(b.c||'')+' '+(b.m||'');
    if(h>=40){key=/glass/i.test(col)?'teal':'dark';U=18;V=52.8;roofCol=key==='dark'?[.42,.29,.24]:[.55,.6,.62];}
    else if(h>=14&&!lowrise){key=/glass/i.test(col)?'teal':(b.k==='yes'&&b.a>500&&levels<=10)?'podium':'white';U=18;V=52.8;}
    else if(b.k==='retail'||b.k==='commercial'){key='store';U=9;V=16;}
    else{key=(bi%2)?'brick1':'brick2';U=9;V=16;}
    const [bcx,bcz]=cen(b);const isMira=Math.hypot(bcx-35,bcz+85)<95&&h>=14;   // Mirabella condos (Lake Shore / Windermere)
    if(isMira){if(h>=40){key='mira';roofCol=[.78,.79,.8];U=28;V=52.8;}else{key='mirapod';U=26;V=65.6;}}   // real bay ~3.5 m, podium storeys ~4.1 m
    if(!isMira&&bcx>3470&&bcx<4520&&bcz>-770&&bcz<-100&&h>=11&&h<48&&b.k!=='house'&&b.k!=='detached'){   // Liberty Village: brick lofts + brown-framed glass offices (Google Earth reference)
      const hv=Math.abs(Math.sin(bcx*12.9898+bcz*78.233))*43758.5453%1;if(hv<.55){key='loft';U=29;V=64;}else if(hv<.85){key='office';U=29;V=64;}}
    if(!isMira&&h>=30){for(const o of NEAR_STYLE){if(Math.hypot(bcx-o[0],bcz-o[1])<o[2]){key=o[3];U=18;V=52.8;roofCol=key==='teal'?[.55,.6,.62]:null;break;}}}
    bi++;
    const m=wallM[key];
    let tint=tintOf(b.c);if(!tint){const v=.88+Math.random()*.12;tint=(key==='brick1'||key==='brick2')?[v,v*.9,v*.82]:[v,v,v];}
    m.cc=tint;
    const base0=y0/V;
    for(let i=0;i<pts.length;i++){
      const a=pts[i],c2=pts[(i+1)%pts.length];const len=dist2(a,c2);if(len<.05)continue;
      const i0=m.v(a[0],y0,a[1],0,base0),i1=m.v(c2[0],y0,c2[1],len/U,base0),i2=m.v(c2[0],h,c2[1],len/U,h/V),i3=m.v(a[0],h,a[1],0,h/V);m.quad(i0,i1,i2,i3);
    }
    // roof: gable on small rectangles, flat otherwise
    const roofTint=roofCol||((h<14&&b.a<420)?[.5+Math.random()*.15,.3+Math.random()*.1,.26]:[.56+Math.random()*.06,.56+Math.random()*.06,.55+Math.random()*.05]);   // big flat roofs = grey gravel, small houses keep red/brown
    const rs=b.rs||'';
    if(pts.length===4&&h<14&&rs!=='flat'&&b.a<400&&b.a>35){
      const L=[0,1,2,3].map(k=>dist2(pts[k],pts[(k+1)%4]));
      const sh=(L[0]+L[2])<(L[1]+L[3])?0:1;                        // short edge pair index
      const A=[pts[sh],pts[(sh+1)%4]],Bb=[pts[(sh+2)%4],pts[(sh+3)%4]];
      const rh=Math.min(3.2,Math.min(L[sh],L[(sh+2)%4])*.45);
      const ra=[(A[0][0]+A[1][0])/2,(A[0][1]+A[1][1])/2],rb=[(Bb[0][0]+Bb[1][0])/2,(Bb[0][1]+Bb[1][1])/2];
      gableM.cc=roofTint;
      const q=[gableM.v(A[1][0],h,A[1][1]),gableM.v(Bb[0][0],h,Bb[0][1]),gableM.v(rb[0],h+rh,rb[1]),gableM.v(ra[0],h+rh,ra[1])];gableM.quad(q[0],q[1],q[2],q[3]);
      const q2=[gableM.v(Bb[1][0],h,Bb[1][1]),gableM.v(A[0][0],h,A[0][1]),gableM.v(ra[0],h+rh,ra[1]),gableM.v(rb[0],h+rh,rb[1])];gableM.quad(q2[0],q2[1],q2[2],q2[3]);
      m.cc=tint;const t1=[m.v(A[0][0],h,A[0][1],0,h/V),m.v(A[1][0],h,A[1][1],L[sh]/U,h/V),m.v(ra[0],h+rh,ra[1],L[sh]/2/U,(h+rh)/V)];m.tri(t1[0],t1[1],t1[2]);
      const t2=[m.v(Bb[0][0],h,Bb[0][1],0,h/V),m.v(Bb[1][0],h,Bb[1][1],L[sh]/U,h/V),m.v(rb[0],h+rh,rb[1],L[sh]/2/U,(h+rh)/V)];m.tri(t2[0],t2[1],t2[2]);
    }else{
      const contour=pts.map(p=>new THREE.Vector2(p[0],p[1]));
      const tris=THREE.ShapeUtils.triangulateShape(contour,[]);
      const target=roofCol&&h>=40?capM:roofM;target.cc=roofTint;
      const base=target.n;for(const p of pts)target.v(p[0],h+.02,p[1]);
      for(const t of tris)target.tri(base+t[0],base+t[1],base+t[2]);
      if(key!=='mira'&&h>=8&&b.a>160&&!(b.k==='house'||b.k==='detached')){                      // rooftop units (HVAC boxes, stair/elevator head) so flat roofs are not blank slabs
        let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of pts){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);}
        const nU=Math.min(5,1+Math.floor(b.a/500)),seed=Math.abs(Math.sin(x0*3.1+z0*7.7))*1e4;let placed=0;
        for(let k=0;k<14&&placed<nU;k++){const r1=(Math.sin(seed+k*12.7)*.5+.5),r2=(Math.sin(seed*1.7+k*9.3)*.5+.5),r3=(Math.sin(seed*.6+k*5.1)*.5+.5);
          const cx=x0+(x1-x0)*(.15+.7*r1),cz=z0+(z1-z0)*(.15+.7*r2),w=1.6+r3*2.6,d=1.4+r1*2.2,hh=.9+r2*1.6;
          if(!inPoly(pts,cx-w/2,cz-d/2)||!inPoly(pts,cx+w/2,cz+d/2)||!inPoly(pts,cx-w/2,cz+d/2)||!inPoly(pts,cx+w/2,cz-d/2))continue;placed++;
          capM.cc=r3<.5?[.55,.57,.58]:[.68,.68,.66];const y1=h+hh,A=[[cx-w/2,cz-d/2],[cx+w/2,cz-d/2],[cx+w/2,cz+d/2],[cx-w/2,cz+d/2]];
          for(let i=0;i<4;i++){const p=A[i],q=A[(i+1)%4];capM.quad(capM.v(p[0],h,p[1]),capM.v(q[0],h,q[1]),capM.v(q[0],y1,q[1]),capM.v(p[0],y1,p[1]));}
          capM.quad(capM.v(A[0][0],y1,A[0][1]),capM.v(A[1][0],y1,A[1][1]),capM.v(A[2][0],y1,A[2][1]),capM.v(A[3][0],y1,A[3][1]));}}
      if(key==='mira'){                                            // roof crown: pale parapet band + mechanical penthouse
        let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;for(const p of pts){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);}
        const cx=(x0+x1)/2,cz=(z0+z1)/2,hx=(x1-x0)*.2,hz=(z1-z0)*.2,y1=h+5.5;capM.cc=[.62,.64,.66];
        const A=[[cx-hx,cz-hz],[cx+hx,cz-hz],[cx+hx,cz+hz],[cx-hx,cz+hz]];
        for(let i=0;i<4;i++){const a=A[i],c=A[(i+1)%4];capM.quad(capM.v(a[0],h,a[1]),capM.v(c[0],h,c[1]),capM.v(c[0],y1,c[1]),capM.v(a[0],y1,a[1]));}
        capM.quad(capM.v(A[0][0],y1,A[0][1]),capM.v(A[1][0],y1,A[1][1]),capM.v(A[2][0],y1,A[2][1]),capM.v(A[3][0],y1,A[3][1]));}
    }
    colPolys.push(polyInfo(pts));
  }
  for(const k of Object.keys(wallM)){const x=wallM[k].mesh(mats[k],{cast:true});if(x)scene.add(x);}
  const roofMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,emissive:0x555555,emissiveIntensity:.5,side:THREE.DoubleSide});
  add(roofM,roofMat,{cast:true});add(capM,roofMat,{cast:true});add(gableM,roofMat,{cast:true});

  // ---------- trees (instanced)
  const trees=[];
  for(const t of data.trees)trees.push(t);
  const inAnyPoly=(pts,x,z)=>inPoly(pts,x,z);
  { // trees concentrate along roads/paths that pass through parks and woods (where the player can see them)
    const pp=data.parks.filter(p=>['wood','forest','scrub','park','garden','grass','recreation_ground'].includes(p.k)).map(p=>({k:p.k,info:polyInfo(p.p),pts:p.p}));
    const wood=k=>k==='wood'||k==='forest'||k==='scrub';
    const lines=data.roads.map(r=>clean(r.p)).filter(l=>l.length>1);
    outer:for(const l of lines){const cum=cumLen(l);const road={pts:l,cum};const len=cum[cum.length-1];
      for(let s=0;s<len;s+=7){const q=pointAt(road,s);
        for(let k=0;k<3;k++){const off=(rnd()<.5?-1:1)*(4+rnd()*(k===2?45:22));const x=q.x-q.tz*off,z=q.z+q.tx*off;
          for(const p of pp){const f=p.info;if(x<f.x0||x>f.x1||z<f.z0||z>f.z1)continue;if(!inPoly(p.pts,x,z))continue;
            if(rnd()<(wood(p.k)?.85:.4)){trees.push([x,z]);}break;}
          if(trees.length>3800)break outer;}}}
  }
  for(const r of roads){ if(!['residential','tertiary'].includes(r.type))continue;
    for(let s=10;s<r.len;s+=17){const p=pointAt(r,s);const n=[-p.tz,p.tx];const side=((s/17|0)%2)?1:-1;trees.push([p.x+n[0]*side*(r.w/2+4.2),p.z+n[1]*side*(r.w/2+4.2)]);} }
  // street trees along streets + small groves around park trees
  for(const r of roads){ if(!['primary','secondary','tertiary','residential','unclassified'].includes(r.type)||r.elevated)continue;
    for(let s0=6;s0<r.len-6;s0+=10+rnd()*6){const p=pointAt(r,s0);const n=[-p.tz,p.tx];
      for(const side of[-1,1]){if(rnd()<.35)continue;const off=side*(r.w/2+3.4+rnd()*2.6);trees.push([p.x+n[0]*off,p.z+n[1]*off]);}} }
  { const extra=[];for(const t of trees){if(rnd()<.45){const a=rnd()*6.28,d=3.5+rnd()*3.5;extra.push([t[0]+Math.cos(a)*d,t[1]+Math.sin(a)*d]);}}trees.push(...extra); }
  // scatter trees over the whole area of wooded / park polygons (High Park and the lakeshore parks were nearly bare: trees only stood along roads and paths)
  {const kinds=['wood','forest','scrub','park','garden','recreation_ground','grass'];const bud=[6000,12000,2000,1500];let budget=0;const pri=k=>k==='wood'||k==='forest'||k==='scrub'?0:(k==='park'||k==='recreation_ground')?1:k==='garden'?2:3;
   const parkList=data.parks.map(p=>{const f=p.p&&p.p.length>2?polyInfo(p.p):null;return {p,a:f?(f.x1-f.x0)*(f.z1-f.z0):0};}).sort((u,v)=>v.a-u.a).map(o=>o.p);   // biggest parks first so High Park is served before the small ones
   for(const p of parkList){budget=bud[pri(p.k)];if(budget<=0)continue;if(!kinds.includes(p.k)||!p.p||p.p.length<4)continue;const f=polyInfo(p.p);if((f.x1-f.x0)*(f.z1-f.z0)<900)continue;
     const dense=p.k==='wood'||p.k==='forest'||p.k==='scrub',cell=dense?8:(p.k==='park'||p.k==='recreation_ground')?18:p.k==='garden'?30:44,prob0=dense?.78:p.k==='park'?.4:.25;let n=0;const cells=((f.x1-f.x0)/cell)*((f.z1-f.z0)/cell),prob=Math.min(prob0,3000/Math.max(1,cells*.45));   // big parks: thin out evenly instead of filling only the first columns
     
     for(let x=f.x0+cell/2;x<f.x1;x+=cell)for(let z=f.z0+cell/2;z<f.z1;z+=cell){if(n>2600||bud[pri(p.k)]<=0)break;if(rnd()>prob)continue;const tx=x+(rnd()-.5)*cell*.8,tz=z+(rnd()-.5)*cell*.8;if(!inPoly(p.p,tx,tz))continue;trees.push([tx,tz]);n++;bud[pri(p.k)]--;budget--;}}}
  if(trees.length>26000)trees.length=26000;
  // drop trees inside buildings / on roads
  const cpG=new Map(),bigPolys=[];for(const b of colPolys){if(!(isFinite(b.x0)&&isFinite(b.x1)&&isFinite(b.z0)&&isFinite(b.z1))||b.x1<b.x0||(b.x1-b.x0)>2500||(b.z1-b.z0)>2500){if(b.x1>=b.x0)bigPolys.push(b);continue;}for(let gx=Math.floor((b.x0-2)/60);gx<=Math.floor((b.x1+2)/60);gx++)for(let gz=Math.floor((b.z0-2)/60);gz<=Math.floor((b.z1+2)/60);gz++){const k=gx+','+gz;let L=cpG.get(k);if(!L)cpG.set(k,L=[]);L.push(b);}}
  const okTrees=trees.filter(t=>{if(t[0]<BOUNDS.x0||t[0]>BOUNDS.x1||t[1]<BOUNDS.z0||t[1]>BOUNDS.z1)return false;const cl=(cpG.get(Math.floor(t[0]/60)+','+Math.floor(t[1]/60))||[]).concat(bigPolys);for(const b of cl){if(t[0]<b.x0-2||t[0]>b.x1+2||t[1]<b.z0-2||t[1]>b.z1+2)continue;if(inPoly(b.pts,t[0],t[1]))return false;}
    const nr=nearest(t[0],t[1],r=>r.drive);if(nr&&nr.d<nr.road.w/2+1.8)return false;return true;});
  // ambience helpers: how built-up / how green it is around a point (used by the sound system)
  const treeG=new Map();for(const t of okTrees){const k=Math.floor(t[0]/40)+','+Math.floor(t[1]/40);treeG.set(k,(treeG.get(k)||0)+1);}
  const greenAt=(x,z)=>{let n=0;const gx=Math.floor(x/40),gz=Math.floor(z/40);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)n+=treeG.get((gx+a)+','+(gz+b))||0;return Math.min(1,n/26);};
  const urbanAt=(x,z)=>{let n=0;const gx=Math.floor(x/60),gz=Math.floor(z/60);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const L=cpG.get((gx+a)+','+(gz+b));if(L)n+=L.length;}return Math.min(1,n/32);};
  const leafC=document.createElement('canvas');leafC.width=leafC.height=128;
  {const g=leafC.getContext('2d');g.fillStyle='#5f7f3a';g.fillRect(0,0,128,128);
   for(let i=0;i<1400;i++){const v=Math.random();g.fillStyle=v<.4?'rgba(28,50,22,.75)':v<.7?'rgba(120,150,70,.6)':'rgba(70,100,40,.7)';const r=2+Math.random()*4;g.beginPath();g.ellipse(Math.random()*128,Math.random()*128,r,r*.6,Math.random()*3,0,6.3);g.fill();}}
  const leafT=new THREE.CanvasTexture(leafC);leafT.colorSpace=THREE.SRGBColorSpace;leafT.wrapS=leafT.wrapT=THREE.RepeatWrapping;leafT.repeat.set(3,3);
  const BL=4;
  const foliage=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,5),new THREE.MeshLambertMaterial({map:leafT,color:0xffffff,emissive:0x31491c,emissiveIntensity:.45}),okTrees.length*BL);
  const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.2,.32,1,6),flatMat(0x4a3a2a,.2),okTrees.length);
  foliage.castShadow=false;trunk.castShadow=true;foliage.userData.noCull=true;trunk.userData.noCull=true;const dm=new THREE.Object3D(),col=new THREE.Color();
  // species mix: ~13% spruce (stacked cones, own instanced mesh), ~10% tall poplars/lindens, ~7% pale birches, rest round deciduous with hue / size variety
  const coneList=[];
  okTrees.forEach((t,i)=>{
    const r0=rnd(),kind=r0<.13?'conif':r0<.23?'poplar':r0<.30?'birch':'round';
    const R=(kind==='poplar'?1.5+rnd()*.7:kind==='birch'?1.7+rnd()*.9:2.3+rnd()*1.9),tH=(kind==='poplar'?3.4+rnd()*1.6:kind==='birch'?3+rnd()*1.5:2.6+rnd()*1.6);
    dm.position.set(t[0],tH/2,t[1]);dm.scale.set(kind==='birch'?.7:1,tH,kind==='birch'?.7:1);dm.rotation.set(0,0,0);dm.updateMatrix();trunk.setMatrixAt(i,dm.matrix);
    let blobs;
    if(kind==='poplar')blobs=[[0,tH+R*.9,0,R*.95],[0,tH+R*2.1,0,R*.85],[R*.15,tH+R*3.2,0,R*.62],[-R*.15,tH+R*.3,0,R*.8]];
    else if(kind==='conif')blobs=[[0,-5,0,.001],[0,-5,0,.001],[0,-5,0,.001],[0,-5,0,.001]];
    else blobs=[[0,tH+R*.45,0,R*.9],[R*.6,tH+R*.1,R*.25,R*.65],[-R*.45,tH+R*.7,-R*.35,R*.62],[R*.1,tH+R*1.05,-R*.4,R*.55]];
    const hue=kind==='birch'?.2+rnd()*.03:.2+rnd()*.12,sat=kind==='birch'?.5:.4+rnd()*.2,lit=kind==='birch'?.34+rnd()*.08:.18+rnd()*.14;
    blobs.forEach((b,k)=>{dm.position.set(t[0]+b[0],b[1],t[1]+b[2]);dm.scale.set(b[3],b[3]*(kind==='poplar'?1.15:.85),b[3]);dm.rotation.set(rnd(),rnd()*6,rnd());dm.updateMatrix();foliage.setMatrixAt(i*BL+k,dm.matrix);
      col.setHSL(hue+rnd()*.02,sat,lit+k*.025);foliage.setColorAt(i*BL+k,col);});
    if(kind==='conif'){const H=7+rnd()*4.5,rb=1.9+rnd()*.8;for(let k=0;k<3;k++){const f=k/3,hh=H*(.5-.07*k),ry=H*.18+f*H*.3;coneList.push([t[0],tH*.5+ry+hh/2,t[1],rb*(1-.28*k),hh,.15+rnd()*.05,.3+rnd()*.06]);}}
    colCircles.push({x:t[0],z:t[1],r:.7});});
  if(coneList.length){const cones=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,9),new THREE.MeshLambertMaterial({map:leafT,color:0xffffff,emissive:0x142a14,emissiveIntensity:.4}),coneList.length);
    coneList.forEach((c,i)=>{dm.position.set(c[0],c[1],c[2]);dm.scale.set(c[3],c[4],c[3]);dm.rotation.set(0,rnd()*6,0);dm.updateMatrix();cones.setMatrixAt(i,dm.matrix);col.setHSL(.33+rnd()*.03,.45,c[5]+.0);cones.setColorAt(i,col);});
    cones.frustumCulled=false;scene.add(cones);}
  scene.add(foliage);scene.add(trunk);
  // distance culling for the instanced trees: only trees near the camera are submitted, far ones use fewer blobs
  const fAll=new Float32Array(foliage.instanceMatrix.array),tAll=new Float32Array(trunk.instanceMatrix.array),cAll=foliage.instanceColor?new Float32Array(foliage.instanceColor.array):null;
  function cullTrees(cx,cz,radius){
    const R2=radius*radius,far2=Math.min(radius,95)*Math.min(radius,95);let nf=0,nt=0;
    const fa=foliage.instanceMatrix.array,ta=trunk.instanceMatrix.array,ca=foliage.instanceColor?foliage.instanceColor.array:null;
    for(let i=0;i<okTrees.length;i++){const dx=okTrees[i][0]-cx,dz=okTrees[i][1]-cz,d2=dx*dx+dz*dz;if(d2>R2)continue;
      ta.set(tAll.subarray(i*16,i*16+16),nt*16);nt++;
      const nb=d2>far2?2:BL;
      for(let k=0;k<nb;k++){const src=i*BL+k;fa.set(fAll.subarray(src*16,src*16+16),nf*16);if(ca)ca.set(cAll.subarray(src*3,src*3+3),nf*3);nf++;}}
    foliage.count=nf;trunk.count=nt;foliage.instanceMatrix.needsUpdate=true;trunk.instanceMatrix.needsUpdate=true;if(foliage.instanceColor)foliage.instanceColor.needsUpdate=true;
    foliage.frustumCulled=false;trunk.frustumCulled=false;
  }

  // ---------- collision helpers
  // collision circles (lamps, trees, poles...) live in a 24 m grid so collide() only tests the ones nearby; big circles (r>8) are scanned always
  let cpStamp=0;
  const CCS=24;let ccGrid=new Map(),ccBig=[],ccLen=-1;
  function ccAdd(c){if(c.r>8){ccBig.push(c);return;}const k=Math.floor(c.x/CCS)+','+Math.floor(c.z/CCS);let L=ccGrid.get(k);if(!L)ccGrid.set(k,L=[]);L.push(c);}
  function ccRebuild(){if(colCircles.length<ccLen||ccLen<0){ccGrid=new Map();ccBig=[];ccLen=0;}for(let i=ccLen;i<colCircles.length;i++)ccAdd(colCircles[i]);ccLen=colCircles.length;}   // incremental: circles are appended during the build
  const WORLD_R=R+25;
  function collide(x,z,r){
    let ox=0,oz=0,hit=false;
    const g0=Math.floor((x-r)/60),g1=Math.floor((x+r)/60),h0=Math.floor((z-r)/60),h1=Math.floor((z+r)/60);cpStamp++;
    for(let gx=g0;gx<=g1+1;gx++)for(let gz=h0;gz<=h1;gz++){const CL=gx>g1?bigPolys:cpG.get(gx+','+gz);if(!CL)continue;
    for(const b of CL){
      if(b._s===cpStamp)continue;b._s=cpStamp;
      if(x<b.x0-r||x>b.x1+r||z<b.z0-r||z>b.z1+r)continue;
      const pts=b.pts;let best=1e9,bx=0,bz=0;
      for(let i=0;i<pts.length;i++){const a=pts[i],c=pts[(i+1)%pts.length];const abx=c[0]-a[0],abz=c[1]-a[1],L=abx*abx+abz*abz||1;let t=((x-a[0])*abx+(z-a[1])*abz)/L;t=Math.max(0,Math.min(1,t));const px=a[0]+abx*t,pz=a[1]+abz*t,d=Math.hypot(x-px,z-pz);if(d<best){best=d;bx=px;bz=pz;}}
      const inside=inPoly(pts,x,z);
      if(inside){const dx=bx-x,dz=bz-z,l=Math.hypot(dx,dz)||1;ox+=dx/l*(best+r);oz+=dz/l*(best+r);hit=true;}
      else if(best<r){const dx=x-bx,dz=z-bz,l=Math.hypot(dx,dz)||1;ox+=dx/l*(r-best);oz+=dz/l*(r-best);hit=true;}
    }}
    if(ccLen!==colCircles.length)ccRebuild();
    {const gx=Math.floor(x/CCS),gz=Math.floor(z/CCS);
     const test=c=>{const dx=x-c.x,dz=z-c.z;if(Math.abs(dx)>c.r+r||Math.abs(dz)>c.r+r)return;const d=Math.hypot(dx,dz),m=c.r+r;if(d<m&&d>1e-4){ox+=dx/d*(m-d);oz+=dz/d*(m-d);hit=true;}};
     for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const L=ccGrid.get((gx+a)+','+(gz+b));if(L)for(const c of L)test(c);}
     for(const c of ccBig)test(c);}
    if(x<BOUNDS.x0+r){ox+=BOUNDS.x0+r-x;hit=true;}if(x>BOUNDS.x1-r){ox-=x-(BOUNDS.x1-r);hit=true;}if(z<BOUNDS.z0+r){oz+=BOUNDS.z0+r-z;hit=true;}if(z>BOUNDS.z1-r){oz-=z-(BOUNDS.z1-r);hit=true;}
    return {hit,ox,oz};
  }

  // ---------- street furniture along the sidewalks: hydrants, mailboxes, benches, bins, parking meters, bus shelters, utility poles with wires
  {
    const col=(geo,hex)=>{const g=geo.index?geo.toNonIndexed():geo;const c=new THREE.Color(hex),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++){a[i*3]=c.r;a[i*3+1]=c.g;a[i*3+2]=c.b;}g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;};
    const cyl=(r,h,x,y,z,hex,seg=12)=>{const g=new THREE.CylinderGeometry(r,r,h,seg);g.translate(x,y,z);return col(g,hex);};
    const box=(w,h,d,x,y,z,hex)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return col(g,hex);};
    const sph=(r,x,y,z,hex,sy=1)=>{const g=new THREE.SphereGeometry(r,12,8);g.scale(1,sy,1);g.translate(x,y,z);return col(g,hex);};
    const merge=list=>mergeGeometries(list,false);
    const G={
      hydrant:merge([cyl(.13,.55,0,.3,0,0xc8281e),sph(.15,0,.6,0,0xc8281e,.8),cyl(.05,.12,0,.72,0,0xe8c020),cyl(.05,.3,0,.4,0,0xc8281e,8).rotateZ(Math.PI/2),cyl(.17,.1,0,.08,0,0x8c1a14)]),
      mailbox:merge([box(.55,.95,.62,0,.78,0,0x1f4f9c),sph(.31,0,1.26,0,0x1f4f9c,.7),box(.1,.5,.1,-.2,.25,0,0x444444),box(.1,.5,.1,.2,.25,0,0x444444),box(.35,.06,.03,0,1.0,.32,0xd8d8d8)]),
      bench:merge([box(1.7,.07,.5,0,.46,0,0x8a5a32),box(1.7,.4,.06,0,.72,-.24,0x8a5a32),box(.07,.46,.46,-.78,.23,0,0x2a2a2e),box(.07,.46,.46,.78,.23,0,0x2a2a2e)]),
      bin:merge([cyl(.3,.85,0,.45,0,0x2d5a3a,14),cyl(.33,.06,0,.9,0,0x1c3a26,14),box(.3,.12,.02,0,.75,.3,0x111111)]),
      meter:merge([cyl(.035,1.25,0,.62,0,0x555a60,8),box(.2,.3,.12,0,1.38,0,0x30343a),box(.12,.1,.02,0,1.42,.07,0x9fd0ff)]),
      pole:merge([cyl(.16,9,0,4.5,0,0x6a4a2e,10),box(2.3,.14,.14,0,8.4,0,0x5a3e26),box(2.3,.14,.14,0,7.4,0,0x5a3e26),cyl(.05,.2,-1,8.55,0,0xcfd8dc,6),cyl(.05,.2,0,8.55,0,0xcfd8dc,6),cyl(.05,.2,1,8.55,0,0xcfd8dc,6),box(.5,.8,.35,.35,6.4,0,0x3a3a3e)]),
      shelter:merge([box(3.2,.1,1.5,0,2.5,0,0x2b3036),box(.08,2.5,.08,-1.5,1.25,.65,0x2b3036),box(.08,2.5,.08,1.5,1.25,.65,0x2b3036),box(.08,2.5,.08,-1.5,1.25,-.65,0x2b3036),box(.08,2.5,.08,1.5,1.25,-.65,0x2b3036),box(3.0,1.7,.04,0,1.45,-.7,0x9ec4d6),box(2.4,.06,.4,0,.5,-.4,0x8a5a32),box(.1,.1,.4,-1.0,.25,-.4,0x2b3036),box(.1,.1,.4,1.0,.25,-.4,0x2b3036),cyl(.04,2.8,1.8,1.4,.9,0x555a60,8),box(.5,.35,.05,1.8,2.7,.9,0x1f6fb5)])
    };
    const items={};for(const k of Object.keys(G))items[k]=[];
    const foot={hydrant:.22,mailbox:.35,bench:0,bin:.3,meter:.1,pole:.2,shelter:0};
    const polePos=[];
    const ok=(x,z,r)=>{if(collide(x,z,r).hit)return false;for(const c of colCircles){if(Math.abs(c.x-x)<c.r+r+.6&&Math.abs(c.z-z)<c.r+r+.6)return false;}return true;};
    const put=(k,x,z,ry)=>{if(!ok(x,z,foot[k]||.3))return false;items[k].push([x,z,ry]);if(foot[k])colCircles.push({x,z,r:foot[k]});return true;};
    for(const r of roads){
      if(!['primary','secondary','tertiary','residential'].includes(r.type)||r.len<28||r.elevated||r.type==='motorway')continue;
      const main=r.type==='primary'||r.type==='secondary';
      let s=9+rnd()*10;
      while(s<r.len-7){
        const p=pointAt(r,s),n=[-p.tz,p.tx],side=rnd()>.5?1:-1,ang=Math.atan2(-p.tx*side*0,1);const ry=Math.atan2(n[0]*side,n[1]*side);   // faces the road
        const o=(d)=>[p.x+n[0]*side*(r.w/2+d),p.z+n[1]*side*(r.w/2+d)];
        const roll=rnd();
        if(roll<.28){const q=o(.95);put('hydrant',q[0],q[1],0);}
        else if(roll<.42){const q=o(2.0);put('mailbox',q[0],q[1],Math.atan2(-n[0]*side,-n[1]*side));}
        else if(roll<.58&&main){const q=o(2.3);put('bench',q[0],q[1],Math.atan2(-n[0]*side,-n[1]*side)+Math.PI);}
        else if(roll<.72){const q=o(1.8);put('bin',q[0],q[1],0);}
        else if(roll<.84&&main){const q=o(.85);put('meter',q[0],q[1],ry);}
        else if(roll<.9&&main&&r.len>90){const q=o(2.6);put('shelter',q[0],q[1],Math.atan2(n[0]*side,n[1]*side)+Math.PI);}
        s+=24+rnd()*36;
      }
      if(r.type==='residential'||r.type==='tertiary'){      // wooden utility poles on one side, 40 m apart, with wires
        const side=rnd()>.5?1:-1;let last=null;
        for(let ps=12;ps<r.len-8;ps+=40){const p=pointAt(r,ps),n=[-p.tz,p.tx],x=p.x+n[0]*side*(r.w/2+4.3),z=p.z+n[1]*side*(r.w/2+4.3);
          if(!ok(x,z,.25)){last=null;continue;}
          items.pole.push([x,z,Math.atan2(p.tx,p.tz)]);colCircles.push({x,z,r:.22});polePos.push([x,z,last,p]);last=[x,z,p];}
      }
    }
    for(const k of Object.keys(G)){const L=items[k];if(!L.length)continue;
      const mat=new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x333333,emissiveIntensity:.35,transparent:k==='shelter'?false:false});
      const im=new THREE.InstancedMesh(G[k],mat,L.length);im.castShadow=true;const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler();
      L.forEach((it,i)=>{e.set(0,it[2],0);q.setFromEuler(e);m4.compose(new THREE.Vector3(it[0],0,it[1]),q,new THREE.Vector3(1,1,1));im.setMatrixAt(i,m4);});
      scene.add(im);}
    // sagging wires between neighbouring poles (3 lines each)
    const wp=[];
    for(const q of polePos){if(!q[2])continue;const a=q[2],b=[q[0],q[1]];
      // crossarm runs along the road tangent -> offset wires along it is not needed; spread 3 wires across the arm
      for(const dy of[8.6,8.6,7.6]){for(const off of[-1,0,1]){if(dy===7.6&&off!==0)continue;
        const x0=a[0],z0=a[1],x1=b[0],z1=b[1],seg=8;let px=x0,pz=z0,py=dy;
        for(let i=1;i<=seg;i++){const t=i/seg,x=x0+(x1-x0)*t,z=z0+(z1-z0)*t,y=dy-Math.sin(t*Math.PI)*.55;wp.push(px,py,pz,x,y,z);px=x;pz=z;py=y;}
        break;}}
    }
    if(wp.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(wp,3));scene.add(new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:0x202226})));}
  }

  // ---------- road graph (for traffic and pedestrians)
  const key=p=>p[0].toFixed(2)+','+p[1].toFixed(2);
  const nodes=new Map();
  for(const r of roads){ if(!r.drive)continue; r.pts.forEach((p,i)=>{const k=key(p);if(!nodes.has(k))nodes.set(k,[]);nodes.get(k).push({road:r,s:r.cum[i],end:i===0?'s':i===r.pts.length-1?'e':'m'});}); }
  // wetness 0..1: darker, glossier, more reflective roads / walls
  const asphaltBase=new THREE.Color(0xb5b5b5);
  function setWet(w){asphaltMat.roughness=.95-.52*w;asphaltMat.color.copy(asphaltBase).multiplyScalar(1-.42*w);asphaltMat.envMapIntensity=.25+.5*w;asphaltMat.normalScale.setScalar(.9-.55*w);
    for(const k of['brick1','brick2']){mats[k].roughness=.88-.35*w;mats[k].envMapIntensity=.2+.5*w;mats[k].color.setScalar(1-.2*w);}}
  function tickWater(t){waveN.offset.set(t*.0022,t*.0015);}
  function nextRoad(road,atEnd,dir){            // returns {road,s,dir} or null
    const p=dir>0?road.pts[road.pts.length-1]:road.pts[0];
    const list=(nodes.get(key(p))||[]).filter(n=>n.road!==road);
    const opts=[];
    for(const n of list){
      if(n.end==='s')opts.push({road:n.road,s:0,dir:1});
      else if(n.end==='e'){if(!n.road.oneway)opts.push({road:n.road,s:n.road.len,dir:-1});}
      else{opts.push({road:n.road,s:n.s,dir:1});if(!n.road.oneway)opts.push({road:n.road,s:n.s,dir:-1});}
    }
    const ok=opts.filter(o=>o.road.drive&&o.road.type!=='service'&&!(o.road.oneway&&o.dir<0)&&!(o.s>=o.road.len-.01&&o.dir>0)&&!(o.s<=.01&&o.dir<0));
    if(!ok.length)return null;
    // prefer going straight on, turn sometimes, U-turns almost never
    const cur=pointAt(road,dir>0?road.len:0),cx=cur.tx*dir,cz=cur.tz*dir;
    const wts=ok.map(o=>{const q=pointAt(o.road,o.s),dot=q.tx*o.dir*cx+q.tz*o.dir*cz;const w=dot>.9?5:dot>.35?2.2:dot>-.5?2:.03;return o.road.elevated!==road.elevated?w*.4:w;});
    let tot=0;for(const w of wts)tot+=w;let r=rnd()*tot;for(let i=0;i<ok.length;i++){r-=wts[i];if(r<=0)return ok[i];}
    return ok[ok.length-1];
  }
  // ---------- GPS routing: A* over the drivable road polylines (one-ways respected); returns [[x,z],...] or null
  let G=null;
  function buildGraph(){
    const id=new Map(),P=[],adj=[];
    const nid=p=>{const k=key(p);let i=id.get(k);if(i===undefined){i=P.length;id.set(k,i);P.push(p);adj.push([]);}return i;};
    for(const r of roads){if(!r.drive||r.type==='service')continue;
      for(let i=1;i<r.pts.length;i++){const a=nid(r.pts[i-1]),b=nid(r.pts[i]);const d=Math.hypot(r.pts[i][0]-r.pts[i-1][0],r.pts[i][1]-r.pts[i-1][1]);
        adj[a].push([b,d]);if(!r.oneway)adj[b].push([a,d]);}}
    G={P,adj};
  }
  function route(fx,fz,tx,tz){
    if(!G)buildGraph();const {P,adj}=G;
    const near=(x,z)=>{let bi=-1,bd=1e18;for(let i=0;i<P.length;i++){const dx=P[i][0]-x,dz=P[i][1]-z,d=dx*dx+dz*dz;if(d<bd){bd=d;bi=i;}}return bi;};
    const s=near(fx,fz),t=near(tx,tz);if(s<0||t<0)return null;
    const g=new Float64Array(P.length).fill(1e18),prev=new Int32Array(P.length).fill(-1),closed=new Uint8Array(P.length);
    const h=i=>Math.hypot(P[i][0]-P[t][0],P[i][1]-P[t][1]);
    // binary heap of [f,i]
    const heap=[[h(s),s]];g[s]=0;
    const push=x=>{heap.push(x);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){let l=2*i+1,r=l+1,m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
    while(heap.length){const [,u]=pop();if(closed[u])continue;closed[u]=1;if(u===t)break;
      for(const [v,d] of adj[u]){const ng=g[u]+d;if(ng<g[v]){g[v]=ng;prev[v]=u;push([ng+h(v),v]);}}}
    if(prev[t]<0&&s!==t)return null;
    const out=[];for(let i=t;i>=0;i=prev[i]){out.push(P[i]);if(i===s)break;}
    out.reverse();return out;
  }
  // start position: closest Windermere Avenue point to the Mirabella towers (home)
  let start=null;{let bd=1e9;for(const r of roads){if(r.name==='Windermere Avenue'){for(let s=0;s<r.len;s+=2){const p=pointAt(r,s);const d=Math.hypot(p.x-35,p.z+70);if(d<bd){bd=d;start={x:p.x,z:p.z,tx:p.tx,tz:p.tz,road:r,s};}}}}}
  if(!start){const r=roads.find(r=>r.drive)||roads[0];const p=pointAt(r,r.len/2);start={x:p.x,z:p.z,tx:p.tx,tz:p.tz,road:r,s:r.len/2};}
  return {R,WORLD_R,BOUNDS,heightAt,lights,sigs,roads,paths,rails,collide,colPolys,colCircles,nearest,nextRoad,route,lampPos,cullTrees,setWet,tickWater,start,pointAt,greenAt,urbanAt,trees:okTrees};
}
