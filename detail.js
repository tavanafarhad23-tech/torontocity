// Extra street / park detail around Mirabella + Sunnyside from OpenStreetMap (osm/detail_local.json, fetched by osm/fetch_detail.py).
// Parking lots with painted stalls and parked cars, benches, bins, picnic tables, bike racks, bollards, a washroom building, fences,
// playground equipment, breakwater rocks and shrubs along the park paths.   Reference for the look: Google Earth screenshots (viewed only).
import * as THREE from 'three';
import {parkedCarProtos} from './vehicles.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

const inPoly=(p,x,z)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
const rng=(s=7)=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const centroid=p=>{let x=0,z=0;for(const q of p){x+=q[0];z+=q[1];}return [x/p.length,z/p.length];};

export function addDetail({scene,city,detail}){
  if(!detail)return null;
  const rnd=rng(11),group=new THREE.Group();scene.add(group);
  const col=(g,hex)=>{g=g.index?g.toNonIndexed():g;const c=new THREE.Color(hex),n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++){a[i*3]=c.r;a[i*3+1]=c.g;a[i*3+2]=c.b;}g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;};
  const box=(w,h,d,x,y,z,hex)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);return col(g,hex);};
  const cyl=(r,h,x,y,z,hex,seg=10)=>{const g=new THREE.CylinderGeometry(r,r,h,seg);g.translate(x,y,z);return col(g,hex);};
  const merge=l=>mergeGeometries(l,false);
  const lam=(o={})=>new THREE.MeshLambertMaterial({vertexColors:true,emissive:0x333333,emissiveIntensity:.35,...o});
  const free=(x,z,r)=>!city.collide(x,z,r).hit;
  const offRoad=(x,z)=>{const n=city.nearest(x,z,r=>r.drive);return !n||n.d>n.road.w/2+2.6;};
  const freeG=(x,z,r)=>free(x,z,r)&&offRoad(x,z);   // for scenery that must not stand on a road

  // ---------- parking lots
  const lots=detail.parking.filter(l=>l.p.length>=4).map(l=>l.p.slice(0,l.p.length>1&&l.p[0][0]===l.p[l.p.length-1][0]&&l.p[0][1]===l.p[l.p.length-1][1]?-1:undefined));
  const asphalt=new THREE.MeshLambertMaterial({color:0x5a5b5e,emissive:0x1c1c1e,emissiveIntensity:.6,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const lineQuads=[],carList=[];
  for(const P of lots){
    const sh=new THREE.Shape(P.map(p=>new THREE.Vector2(p[0],-p[1])));const g=new THREE.ShapeGeometry(sh);g.rotateX(-Math.PI/2);g.translate(0,.035,0);
    const m=new THREE.Mesh(g,asphalt);m.receiveShadow=true;group.add(m);
    // axis = longest edge
    let best=0,ux=1,uz=0;for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l>best){best=l;ux=(b[0]-a[0])/l;uz=(b[1]-a[1])/l;}}
    const vx=-uz,vz=ux;let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;
    for(const p of P){const u=p[0]*ux+p[1]*uz,v=p[0]*vx+p[1]*vz;u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);}
    const W=2.7,D=5.2,A=6.6,pt=(u,v)=>[u*ux+v*vx,u*uz+v*vz];
    const inside=(u,v)=>{const q=pt(u,v);return inPoly(P,q[0],q[1]);};
    const seg=(ua,va,ub,vb)=>{const a=pt(ua,va),b=pt(ub,vb),dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),nx=-dz/l*.055,nz=dx/l*.055;
      lineQuads.push(a[0]+nx,.05,a[1]+nz, b[0]+nx,.05,b[1]+nz, b[0]-nx,.05,b[1]-nz, a[0]+nx,.05,a[1]+nz, b[0]-nx,.05,b[1]-nz, a[0]-nx,.05,a[1]-nz);};
    for(let vs=v0+.6;vs<v1;vs+=2*D+A){
      for(const [va,vb] of [[vs,vs+D],[vs+D+A,vs+2*D+A]]){
        for(let u=u0+1;u<u1;u+=W){
          const cu=u+W/2,cv=(va+vb)/2;
          if(!(inside(u,va+.3)&&inside(u+W,va+.3)&&inside(u,vb-.3)&&inside(u+W,vb-.3)&&inside(cu,cv)))continue;
          seg(u,va,u,vb);
          if(rnd()<.55){const q=pt(cu,cv);if(free(q[0],q[1],1)){const flip=va>vs+D;carList.push([q[0],q[1],Math.atan2(-vz,vx)+(flip?Math.PI:0)+(rnd()-.5)*.06]);}}
        }
        // closing line at the stall rows' far end
        if(inside(u0+2,va+.3)&&inside(u1-2,va+.3))seg(u0+1,va,u1,va);
      }
    }
  }
  if(lineQuads.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(lineQuads,3));
    const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0xe9e9e4,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}));group.add(m);}
  if(carList.length){
    const protos=parkedCarProtos();
    const tints=[[1,1,1],[1,1,1],[.85,.9,1],[1,.9,.85],[.9,1,.9],[.8,.8,.8],[1,.95,.8]];
    if(protos.length){
      const buckets=protos.map(()=>[]);carList.forEach(it=>buckets[(rnd()*protos.length)|0].push(it));
      protos.forEach((pr,k)=>{const L=buckets[k];if(!L.length)return;
        // one InstancedMesh per material of the model (real models have several); only the biggest part (body) casts shadows
        const ims=pr.parts.map((p,pi)=>{const im=new THREE.InstancedMesh(p.geo,p.mat,L.length);im.castShadow=pi===0;im.userData.noCull=true;return im;});
        ims.forEach(im=>{im.userData.parts=ims;});
        const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),c=new THREE.Color();
        L.forEach((it,i)=>{e.set(0,it[2],0);q.setFromEuler(e);m4.compose(new THREE.Vector3(it[0],0,it[1]),q,new THREE.Vector3(1,1,1));const t=tints[(rnd()*tints.length)|0];c.setRGB(t[0],t[1],t[2]);for(const im of ims){im.setMatrixAt(i,m4);im.setColorAt(i,c);}it.col=c.clone();
          const ax=Math.cos(it[2]),az=-Math.sin(it[2]);it.im=ims[0];it.i=i;it.m=m4.clone();it.circ=[];for(const kk of[-1.2,1.2]){const cc={x:it[0]+ax*kk,z:it[1]+az*kk,r:.95};city.colCircles.push(cc);it.circ.push(cc);}});
        ims.forEach(im=>group.add(im));});
    }else{   // fallback: box cars (Kenney models missing)
      const car=merge([box(4.2,.7,1.75,0,.62,0,0xffffff),box(2.2,.62,1.55,-.2,1.25,0,0x3b4650),
        ...[[1.35,.82],[1.35,-.82],[-1.35,.82],[-1.35,-.82]].map(([x,z])=>{const g=new THREE.CylinderGeometry(.33,.33,.24,10);g.rotateX(Math.PI/2);g.translate(x,.33,z);return col(g,0x151515);})]);
      const im=new THREE.InstancedMesh(car,lam({emissiveIntensity:.3}),carList.length);im.castShadow=true;const pal=[0xf2f2f0,0xd9dcde,0x24272b,0x8e9399,0x9c2b2b,0x2f4d85,0x2d5a45,0xcfc3a5,0x55595f];
      const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),c=new THREE.Color();
      carList.forEach((it,i)=>{e.set(0,it[2],0);q.setFromEuler(e);m4.compose(new THREE.Vector3(it[0],0,it[1]),q,new THREE.Vector3(1,1,1));im.setMatrixAt(i,m4);im.setColorAt(i,c.setHex(pal[(rnd()*pal.length)|0]));
        const ax=Math.cos(it[2]),az=-Math.sin(it[2]);for(const k of[-1.2,1.2])city.colCircles.push({x:it[0]+ax*k,z:it[1]+az*k,r:.95});});
      group.add(im);}
  }

  const pathWays=detail.ways.filter(w=>['footway','path','cycleway'].includes(w.k));for(let i=pathWays.length-1;i>0;i--){const j=(rnd()*(i+1))|0;[pathWays[i],pathWays[j]]=[pathWays[j],pathWays[i]];}   // shuffled so caps spread over the whole map
  // ---------- point furniture
  const G={
    bench:merge([box(1.7,.07,.5,0,.46,0,0x8a5a32),box(1.7,.4,.06,0,.72,-.24,0x8a5a32),box(.07,.46,.46,-.78,.23,0,0x2a2a2e),box(.07,.46,.46,.78,.23,0,0x2a2a2e)]),
    waste_basket:merge([cyl(.3,.85,0,.45,0,0x2d5a3a,14),cyl(.33,.06,0,.9,0,0x1c3a26,14)]),
    picnic_table:merge([box(1.9,.06,.8,0,.78,0,0x9a6a3c),box(1.9,.05,.3,0,.45,.7,0x9a6a3c),box(1.9,.05,.3,0,.45,-.7,0x9a6a3c),box(.07,.78,1.5,-.7,.4,0,0x6e4a2a),box(.07,.78,1.5,.7,.4,0,0x6e4a2a)]),
    bicycle_parking:merge([box(.05,.8,.05,-.35,.4,0,0x8a9096),box(.05,.8,.05,.35,.4,0,0x8a9096),box(.75,.05,.05,0,.82,0,0x8a9096),box(.05,.8,.05,-1,.4,0,0x8a9096),box(.05,.8,.05,-.3,.4,0,0x8a9096),box(.7,.05,.05,-.65,.82,0,0x8a9096)]),
    bollard:merge([cyl(.1,.9,0,.45,0,0x44484d,8),cyl(.105,.08,0,.86,0,0xe8c020,8)]),
    drinking_water:merge([cyl(.11,.95,0,.48,0,0x9aa3ab,8),box(.4,.1,.4,0,.98,0,0x7f8a92)]),
    toilets:merge([box(6,3,3.6,0,1.5,0,0xd9d3c5),box(6.6,.25,4.2,0,3.1,0,0x7a4a3a),box(1.1,2.1,.06,-1.6,1.05,1.83,0x4b5f70),box(1.1,2.1,.06,1.6,1.05,1.83,0x4b5f70)])
  };
  const foot={bench:.5,waste_basket:.3,picnic_table:.9,bicycle_parking:.5,bollard:.15,drinking_water:.2,toilets:3};
  const bucket={};for(const k of Object.keys(G))bucket[k]=[];
  for(const p of detail.points){if(!G[p.k])continue;if(!free(p.p[0],p.p[1],foot[p.k]*.6))continue;
    bucket[p.k].push([p.p[0],p.p[1],p.k==='bench'?0:(p.k==='picnic_table'?(rnd()<.5?0:Math.PI/2):rnd()*6.28)]);city.colCircles.push({x:p.p[0],z:p.p[1],r:foot[p.k]});}
  // bollards along the edge of the large lot and along fences are cheap extras: skip.  Instancing:
  for(const k of Object.keys(G)){const L=bucket[k];if(!L.length)continue;const im=new THREE.InstancedMesh(G[k],lam(),L.length);im.castShadow=true;
    const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler();L.forEach((it,i)=>{e.set(0,it[2],0);q.setFromEuler(e);m4.compose(new THREE.Vector3(it[0],0,it[1]),q,new THREE.Vector3(1,1,1));im.setMatrixAt(i,m4);});group.add(im);}

  // ---------- fences / walls
  {const parts=[];
    for(const w of detail.ways){if(w.k!=='fence'&&w.k!=='wall'&&w.k!=='hedge')continue;
      for(let i=0;i<w.p.length-1;i++){const a=w.p[i],b=w.p[i+1],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<.3)continue;const ang=Math.atan2(-dz,dx);
        const add=(g)=>{g.rotateY(ang);g.translate((a[0]+b[0])/2,0,(a[1]+b[1])/2);parts.push(g);};
        add(box(l,.06,.06,0,1.05,0,0x50555a));add(box(l,.06,.06,0,.55,0,0x50555a));
        for(let s=0;s<=l;s+=2.4){const px=a[0]+dx/l*s,pz=a[1]+dz/l*s;parts.push(box(.07,1.15,.07,px,.58,pz,0x3e4348));}}}
    if(parts.length){const m=new THREE.Mesh(merge(parts),lam());m.castShadow=true;group.add(m);}}

  // ---------- playground equipment
  for(const w of detail.ways){if(w.k!=='playground')continue;const [cx,cz]=centroid(w.p);
    const parts=[box(3.4,.1,.1,0,2.3,0,0x3c6ea8),box(.1,2.3,.1,-1.6,1.15,.5,0x3c6ea8),box(.1,2.3,.1,-1.6,1.15,-.5,0x3c6ea8),box(.1,2.3,.1,1.6,1.15,.5,0x3c6ea8),box(.1,2.3,.1,1.6,1.15,-.5,0x3c6ea8),
      box(.5,.05,.25,-.6,.55,0,0x222222),box(.5,.05,.25,.6,.55,0,0x222222),box(.02,1.75,.02,-.6,1.4,0,0x888888),box(.02,1.75,.02,.6,1.4,0,0x888888),
      box(1.2,.12,1.2,5,1.6,0,0xd8b030),box(.1,1.6,.1,4.5,.8,.5,0xc03a2a),box(.1,1.6,.1,4.5,.8,-.5,0xc03a2a),box(.9,.08,3.2,6.1,.9,0,0xc03a2a).rotateZ(-.45)];
    const m=new THREE.Mesh(merge(parts),lam());m.position.set(cx-2,0,cz);m.castShadow=true;group.add(m);city.colCircles.push({x:cx+3,z:cz,r:1});}

  // ---------- breakwater rocks (lakeshore)
  {const rocks=[];for(const w of detail.ways){if(w.k!=='breakwater'&&w.k!=='groyne')continue;
      for(let i=0;i<w.p.length-1;i++){const a=w.p[i],b=w.p[i+1],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<1)continue;const nx=-dz/l,nz=dx/l;
        for(let s=0;s<l;s+=1.1)for(let k=0;k<3;k++){const o=(rnd()-.5)*(k===1?1.2:3.4),r=.55+rnd()*.7;rocks.push([a[0]+dx/l*s+nx*o,a[1]+dz/l*s+nz*o,r,k===1?.6:.2]);}}}
    if(rocks.length){const im=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),new THREE.MeshLambertMaterial({color:0xffffff,emissive:0x2b2b2b,emissiveIntensity:.5}),rocks.length);
      const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),c=new THREE.Color();
      rocks.forEach((r,i)=>{e.set(rnd()*3,rnd()*6,rnd()*3);q.setFromEuler(e);m4.compose(new THREE.Vector3(r[0],r[2]*r[3]+.1,r[1]),q,new THREE.Vector3(r[2],r[2]*.65,r[2]));im.setMatrixAt(i,m4);const v=.45+rnd()*.3;im.setColorAt(i,c.setRGB(v,v*.97,v*.92));});group.add(im);}}

  // ---------- shrubs along the park paths
  {const bushes=[];
    for(const w of pathWays){if(bushes.length>1500)break;
      for(let i=0;i<w.p.length-1;i++){const a=w.p[i],b=w.p[i+1],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<1)continue;const nx=-dz/l,nz=dx/l;
        for(let s=rnd()*5;s<l;s+=5+rnd()*8){if(rnd()<.45)continue;const side=rnd()<.5?-1:1,o=side*(2.3+rnd()*2.6),x=a[0]+dx/l*s+nx*o,z=a[1]+dz/l*s+nz*o;
          if(!freeG(x,z,.7))continue;let inLot=false;for(const P of lots)if(inPoly(P,x,z)){inLot=true;break;}if(inLot)continue;
          const n=1+((rnd()*3)|0);for(let k=0;k<n;k++)bushes.push([x+(rnd()-.5)*1.6,z+(rnd()-.5)*1.6,.45+rnd()*.7]);}}}
    if(bushes.length){const im=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshLambertMaterial({color:0xffffff,emissive:0x1c3a10,emissiveIntensity:.5}),bushes.length);
      const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),c=new THREE.Color();
      bushes.forEach((b,i)=>{q.setFromAxisAngle(new THREE.Vector3(0,1,0),rnd()*6);m4.compose(new THREE.Vector3(b[0],b[2]*.6,b[1]),q,new THREE.Vector3(b[2]*1.1,b[2]*.8,b[2]*1.1));im.setMatrixAt(i,m4);
        c.setHSL(.24+rnd()*.07,.45+rnd()*.2,.22+rnd()*.12);im.setColorAt(i,c);});group.add(im);}}
  // ---------- denser park canopy along the paths (Earth shows a near-continuous tree belt along the shore)
  {const T=[];
    for(const w of pathWays){if(T.length>1100)break;
      for(let i=0;i<w.p.length-1;i++){const a=w.p[i],b=w.p[i+1],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<1)continue;const nx=-dz/l,nz=dx/l;
        for(let s=rnd()*6;s<l;s+=7+rnd()*9){if(rnd()<.35)continue;const o=(rnd()<.5?-1:1)*(4.5+rnd()*13),x=a[0]+dx/l*s+nx*o,z=a[1]+dz/l*s+nz*o;
          if(!freeG(x,z,1.2))continue;let bad=false;for(const P of lots)if(inPoly(P,x,z)){bad=true;break;}if(bad)continue;
          for(const q of T)if(Math.abs(q[0]-x)<4&&Math.abs(q[1]-z)<4){bad=true;break;}if(bad)continue;
          T.push([x,z,2+rnd()*2,4+rnd()*3]);}}}
    if(T.length){
      // broadleaf crown = 6 lumpy lobes merged, shaded dark at the bottom -> light at the top (vertex colours); conifer = 4 stacked cones
      const lobe=(x,y,z,r)=>{let g=new THREE.IcosahedronGeometry(r,1);g.deleteAttribute('normal');g.deleteAttribute('uv');g=mergeVertices(g,.01);const p=g.attributes.position;for(let i=0;i<p.count;i++){const px=p.getX(i),py=p.getY(i),pz=p.getZ(i),k=1+Math.sin(px*7.7+py*5.3+pz*9.1+x*3+z*2)*.14;p.setXYZ(i,px*k+x,py*.85*k+y,pz*k+z);}
        g.computeVertexNormals();g=g.toNonIndexed();const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++){const t=Math.max(0,Math.min(1,(g.attributes.position.getY(i)+.2)/2.4));const v=.5+.6*t;a[i*3]=v;a[i*3+1]=v;a[i*3+2]=v;}g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;};
      const crown=merge([lobe(0,1.0,0,1),lobe(.8,.7,.3,.7),lobe(-.7,.9,-.4,.72),lobe(.2,1.7,.1,.7),lobe(-.3,.5,.8,.6),lobe(.4,.4,-.8,.6)]);
      const cone=(r,h,y)=>{let g=new THREE.ConeGeometry(r,h,8).toNonIndexed();g.translate(0,y,0);const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++){const v=.45+.7*Math.max(0,Math.min(1,g.attributes.position.getY(i)/4));a[i*3]=v;a[i*3+1]=v;a[i*3+2]=v;}g.setAttribute('color',new THREE.BufferAttribute(a,3));g.deleteAttribute('uv');return g;};
      const conif=merge([cone(1.6,2.2,1.2),cone(1.3,2,2.3),cone(.95,1.8,3.3),cone(.6,1.5,4.2)]);
      const B=T.filter((t,i)=>i%4!==0),C=T.filter((t,i)=>i%4===0);
      const mkF=(geo,list,em)=>{const im=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,color:0xffffff,emissive:em,emissiveIntensity:.5}),list.length);im.castShadow=true;return im;};
      const fol=mkF(crown,B,0x24401a),con=mkF(conif,C,0x0c1c0c);
      const trk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.18,.32,1,6),new THREE.MeshLambertMaterial({color:0x4a3a2a}),B.length);
      const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),c=new THREE.Color(),id=new THREE.Quaternion(),Y=new THREE.Vector3(0,1,0);
      B.forEach((t,i)=>{const hh=t[3]*.8,r=t[2]*.9;trk.setMatrixAt(i,m4.compose(new THREE.Vector3(t[0],hh*.5,t[1]),id,new THREE.Vector3(1,hh,1)));
        q.setFromAxisAngle(Y,rnd()*6);fol.setMatrixAt(i,m4.compose(new THREE.Vector3(t[0],hh*.8,t[1]),q,new THREE.Vector3(r,r*(.9+rnd()*.3),r)));
        fol.setColorAt(i,c.setHSL(.2+rnd()*.1,.4+rnd()*.2,.26+rnd()*.12));city.colCircles.push({x:t[0],z:t[1],r:.35});});
      C.forEach((t,i)=>{const s=.55+rnd()*.5;q.setFromAxisAngle(Y,rnd()*6);con.setMatrixAt(i,m4.compose(new THREE.Vector3(t[0],0,t[1]),q,new THREE.Vector3(s,s*(1+rnd()*.3),s)));
        con.setColorAt(i,c.setHSL(.29+rnd()*.04,.4+rnd()*.15,.16+rnd()*.07));city.colCircles.push({x:t[0],z:t[1],r:.4});});
      group.add(fol,trk,con);}}
  // ---------- zebra crossings (OSM crossing nodes that lie on a driving road) + bus shelters
  {const q=[];const place=(p)=>{const n=city.nearest(p.p[0],p.p[1],r=>r.drive&&r.type!=='motorway'&&r.type!=='motorway_link');return n&&n.d<n.road.w/2+3?n:null;};
    for(const p of detail.points){
      if(p.k==='crossing'){const n=place(p);if(!n||n.d>n.road.w/2+.5)continue;const c=city.pointAt(n.road,n.s),tx=c.tx,tz=c.tz,nx=-tz,nz=tx,w=n.road.w;
        for(let o=-w/2+.7;o<w/2-.5;o+=1.05){const cx=c.x+nx*o,cz=c.z+nz*o,hx=tx*1.5,hz=tz*1.5,wx=nx*.28,wz=nz*.28;
          q.push(cx-hx-wx,.058,cz-hz-wz, cx+hx-wx,.058,cz+hz-wz, cx+hx+wx,.058,cz+hz+wz, cx-hx-wx,.058,cz-hz-wz, cx+hx+wx,.058,cz+hz+wz, cx-hx+wx,.058,cz-hz+wz);}}
    }
    if(q.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(q,3));group.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0xe9e9e4,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4})));}
    const shelter=merge([box(3.2,.1,1.6,0,2.5,0,0x2b3036),box(.08,2.5,.08,-1.5,1.25,.7,0x2b3036),box(.08,2.5,.08,1.5,1.25,.7,0x2b3036),box(.08,2.5,.08,-1.5,1.25,-.7,0x2b3036),box(.08,2.5,.08,1.5,1.25,-.7,0x2b3036),box(3,1.7,.04,0,1.45,-.75,0x9ec4d6),box(1.8,.07,.45,0,.5,-.5,0x8a5a32),box(.5,2.4,.05,2.3,1.4,0,0x1e5fae)]);
    const L=[];for(const p of detail.points){if(p.k!=='bus_stop')continue;const n=place(p);if(!n)continue;const c=city.pointAt(n.road,n.s);const side=((p.p[0]-c.x)*(-c.tz)+(p.p[1]-c.z)*c.tx)>0?1:-1;
      const x=c.x-c.tz*side*(n.road.w/2+2.6),z=c.z+c.tx*side*(n.road.w/2+2.6);if(!free(x,z,1))continue;L.push([x,z,Math.atan2(c.tz*side,-c.tx*side)]);city.colCircles.push({x,z,r:1.2});}
    if(L.length){const im=new THREE.InstancedMesh(shelter,lam(),L.length);im.castShadow=true;const m4=new THREE.Matrix4(),qq=new THREE.Quaternion(),e=new THREE.Euler();
      L.forEach((it,i)=>{e.set(0,it[2],0);qq.setFromEuler(e);im.setMatrixAt(i,m4.compose(new THREE.Vector3(it[0],0,it[1]),qq,new THREE.Vector3(1,1,1)));});group.add(im);}}
  // ---------- street planters / flower beds: stone-rimmed beds with shrubs and coloured flowers just outside the sidewalk
  {const sph=(r,x,y,z,hex)=>{const g=new THREE.SphereGeometry(r,7,5);g.translate(x,y,z);return col(g,hex);};
   const greens=[0x3f6a2c,0x4c7a32,0x2f5a2a,0x5a8a3a],flow=[0xe34a6f,0xf2d23a,0xffffff,0xb06ae0,0xff8a3a,0xe8e050];
   const parts=[box(4.4,.34,.3,0,.17,.66,0x9a968c),box(4.4,.34,.3,0,.17,-.66,0x9a968c),box(.3,.34,1.6,-2.1,.17,0,0x9a968c),box(.3,.34,1.6,2.1,.17,0,0x9a968c),box(3.9,.3,1.3,0,.18,0,0x45362a)];
   for(let k=0;k<5;k++)parts.push(sph(.4+rnd()*.2,-1.6+k*.8+(rnd()-.5)*.2,.62+rnd()*.1,(rnd()-.5)*.5,greens[(rnd()*greens.length)|0]));
   for(let k=0;k<30;k++)parts.push(sph(.13+rnd()*.05,-1.8+rnd()*3.6,1.05+rnd()*.32,(rnd()-.5)*1.1,flow[(rnd()*flow.length)|0]));
   const bed=merge(parts),L=[];let tries=0;
   for(const r of city.roads){if(!['primary','secondary','tertiary','residential'].includes(r.type)||r.elevated||r.len<50)continue;
     for(let s=16+rnd()*10;s<r.len-14;s+=32+rnd()*24){if(rnd()<.45)continue;if(++tries>2600)break;const p=city.pointAt(r,s),side=rnd()<.5?-1:1,off=r.w/2+3.7;
       const x=p.x-p.tz*side*off,z=p.z+p.tx*side*off;if(!free(x,z,2.4)||!offRoad(x,z))continue;L.push([x,z,Math.atan2(-p.tz,p.tx)]);if(L.length>1500)break;}
     if(L.length>1500||tries>2600)break;}
   if(L.length){const im=new THREE.InstancedMesh(bed,lam({emissiveIntensity:.3}),L.length);im.castShadow=false;const m4=new THREE.Matrix4(),qq=new THREE.Quaternion(),e=new THREE.Euler();
     L.forEach((it,i)=>{e.set(0,it[2],0);qq.setFromEuler(e);im.setMatrixAt(i,m4.compose(new THREE.Vector3(it[0],0,it[1]),qq,new THREE.Vector3(1,1,1)));});group.add(im);window.__planters=L.length;}}
  group.userData.lotSlots=carList;   // parking-lot stalls: toronto.html swaps the cheap instanced cars for real drivable cars near the player
  return group;
}
