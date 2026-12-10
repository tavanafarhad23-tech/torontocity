// Downtown Toronto landmarks built on top of the OSM city: CN Tower, Rogers Centre, BMO Field, Eaton Centre glass roof, Sankofa Square billboards.
// Positions come from real lat/lon (and from OSM footprints when the data has them). Simplified, generic geometry - no logos or trademarked artwork.
import * as THREE from 'three';

const LAT0=43.63509,LON0=-79.46802,KX=111320*Math.cos(LAT0*Math.PI/180),KY=110540;
export const ll=(lat,lon)=>({x:(lon-LON0)*KX,z:-(lat-LAT0)*KY});
const POS={
  cn:ll(43.64258,-79.38715),
  rogers:ll(43.64143,-79.38935),
  bmo:ll(43.63325,-79.41860),
  eaton:ll(43.65440,-79.38070),
  sankofa:ll(43.65610,-79.38020),
  distillery:ll(43.65030,-79.35960),
  cine:{x:4259.4,z:649.0},
  gates:{x:4718,z:40}
};
export const LANDMARK_SPOTS={bmo:POS.bmo,rogers:POS.rogers,sankofa:POS.sankofa,eaton:POS.eaton,cn:POS.cn,distillery:POS.distillery,exhibition:POS.gates,ontario:POS.cine};

const centroid=p=>{let x=0,z=0;for(const q of p){x+=q[0];z+=q[1];}return [x/p.length,z/p.length];};
function pca(p){const [cx,cz]=centroid(p);let sxx=0,szz=0,sxz=0;for(const q of p){const dx=q[0]-cx,dz=q[1]-cz;sxx+=dx*dx;szz+=dz*dz;sxz+=dx*dz;}
  const ang=.5*Math.atan2(2*sxz,sxx-szz);let l1=0,l2=0;const c=Math.cos(ang),s=Math.sin(ang);let mn1=1e9,mx1=-1e9,mn2=1e9,mx2=-1e9;
  for(const q of p){const u=(q[0]-cx)*c+(q[1]-cz)*s,v=-(q[0]-cx)*s+(q[1]-cz)*c;mn1=Math.min(mn1,u);mx1=Math.max(mx1,u);mn2=Math.min(mn2,v);mx2=Math.max(mx2,v);}
  return {cx,cz,ang,len:mx1-mn1,wid:mx2-mn2};}

// buildings the OSM city must not extrude itself (we draw them)
export function skipBuilding(b){
  if(!b.p||b.p.length<3)return false;const [cx,cz]=centroid(b.p),n=(b.n||'').toLowerCase();
  const d=(P)=>Math.hypot(cx-P.x,cz-P.z);
  if(b.part||!b.part){
    if(/cn tower/.test(n)||(d(POS.cn)<40&&b.a<3000))return true;
    if(/rogers centre|skydome/.test(n)||(d(POS.rogers)<130&&b.a>6000))return true;
    if(d(POS.cine)<12&&b.a>3000&&b.a<5000)return true;
    if(/princes' gates/.test(n))return true;
    if(d(POS.cine)<260&&b.a>130&&b.a<200&&b.h<5&&!n)return true;
    if(/bmo field/.test(n)||(d(POS.bmo)<110&&b.a>2500))return true;
  }
  return false;
}

const canvasTex=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;};

export function addLandmarks({scene,city,DATA,camera}){
  const group=new THREE.Group();scene.add(group);
  const hazy=[];                                   // materials that ignore fog (seen from kilometres away) and get tinted by the fog colour instead
  const farMat=(opts,base)=>{const m=new THREE.MeshLambertMaterial({...opts,fog:false});m.userData.base=new THREE.Color(base);hazy.push(m);return m;};
  const upd=[];

  // ---------------- CN Tower (553 m), v3: pod/mast detail modelled on the user's 3D reference renders + real photos.
  // Shaft: warm beige concrete, slender Y section, dark-blue elevator-window strip up one face. Pod (from below): thick cream donut lip with dark hollow + support fins, sloped glazed tier,
  // white band, small-window ribbon, white band, tall glazed band with railing, ribbed brown roof drum with red line, cap, two grey utility boxes + antennas. SkyPod = dark glazed drum with white rims.
  // Mast: grey stem, thick white section, platform, slim white section, red/white bands, red tip.  Night: lit white rings/bands, floodlit shaft, LED strips, strobes.
  {const P=POS.cn,tower=new THREE.Group();tower.position.set(P.x,0,P.z);group.add(tower);
    const lerp=(a,b,t)=>a+(b-a)*t;
    const concT=canvasTex(128,128,(c,w,h)=>{c.fillStyle='#b09f82';c.fillRect(0,0,w,h);for(let i=0;i<1400;i++){const v=140+Math.random()*70|0;c.fillStyle='rgba('+v+','+(v-14)+','+(v-40)+',.4)';c.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*3,1+Math.random()*3);}
      c.fillStyle='rgba(70,60,46,.4)';c.fillRect(0,0,w,2);c.fillRect(0,h/2,w,1);c.fillStyle='rgba(70,60,46,.18)';c.fillRect(0,0,1,h);});
    concT.wrapS=concT.wrapT=THREE.RepeatWrapping;
    const conc=farMat({map:concT,flatShading:true,emissive:0x5a5044,emissiveIntensity:.3,side:THREE.DoubleSide},0xcdbfa6);
    const concDark=farMat({color:0x7d746a,flatShading:true,emissive:0x45403a,emissiveIntensity:.4},0x8a8176);
    const slate=farMat({color:0x4d4944,flatShading:true,emissive:0x1c1a18,emissiveIntensity:.4},0x5a554f);
    const cream=farMat({color:0xe6dccb,emissive:0x8c8478,emissiveIntensity:.35},0xefe6d6);
    const white=farMat({color:0xf1f1f0,emissive:0xffffff,emissiveIntensity:.14},0xf6f6f5);
    const navy=farMat({color:0x1d2b45,emissive:0x0a1020,emissiveIntensity:.35,side:THREE.DoubleSide},0x26365a);
    const WR=t=>lerp(16.5,8.8,Math.pow(t,.9)),Y0=325;
    // --- Y-section shaft (flat-shaded facets)
    {const LV=40,H=Y0,pos=[],uv=[];
      const ring=t=>{const rc=lerp(7.2,5.2,t),rt=WR(t),hwm=lerp(4.2,2.4,t),d=hwm/rt,c=.66,out=[];
        for(let k=0;k<3;k++){const a=k*2*Math.PI/3+Math.PI/6;out.push([a-c,rc],[a-d,rt],[a+d,rt],[a+c,rc]);}
        return out.map(([ang,r])=>[Math.cos(ang)*r,Math.sin(ang)*r]);};
      for(let i=0;i<LV;i++){const t0=i/LV,t1=(i+1)/LV,y0=H*t0,y1=H*t1,A=ring(t0),B=ring(t1);
        for(let e=0;e<12;e++){const a0=A[e],a1=A[(e+1)%12],b0=B[e],b1=B[(e+1)%12],vA=y0/9,vB=y1/9;
          pos.push(a0[0],y0,a0[1],a1[0],y0,a1[1],b1[0],y1,b1[1],a0[0],y0,a0[1],b1[0],y1,b1[1],b0[0],y1,b0[1]);
          uv.push(0,vA,1,vA,1,vB,0,vA,1,vB,0,vB);}}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();
      tower.add(new THREE.Mesh(g,conc));
      // dark-blue elevator-window strip up the south-facing core face (follows the taper)
      for(let i=0;i<LV;i++){const t=(i+.5)/LV,rc=lerp(7.2,5.2,t),zf=rc*Math.cos(.38)+.12,seg=new THREE.Mesh(new THREE.BoxGeometry(1.7,H/LV+.05,.25),navy);seg.position.set(0,H*t,zf);tower.add(seg);}}
    // --- glazing textures
    const winT=canvasTex(512,64,(c,w,h)=>{c.fillStyle='#233044';c.fillRect(0,0,w,h);for(let i=0;i<64;i++){const x=i*8;c.fillStyle=(i*7%5)?'#4a6684':'#385070';c.fillRect(x+1,4,6,h-10);}c.fillStyle='#c9c4b8';for(let i=0;i<64;i+=2)c.fillRect(i*8,0,1.2,h);c.fillStyle='#1a1f28';c.fillRect(0,0,w,3);c.fillRect(0,h-4,w,4);});
    const litT=canvasTex(512,64,(c,w,h)=>{c.fillStyle='#000';c.fillRect(0,0,w,h);for(let i=0;i<64;i++){if(Math.random()<.8){c.fillStyle='rgb('+(210+Math.random()*45|0)+','+(170+Math.random()*50|0)+','+(100+Math.random()*60|0)+')';c.fillRect(i*8+1,4,6,h-10);}}});
    winT.wrapS=litT.wrapS=THREE.RepeatWrapping;winT.repeat.set(3,1);litT.repeat.set(3,1);
    const glassMat=farMat({map:winT,emissiveMap:litT,emissive:0xffffff,emissiveIntensity:0,side:THREE.DoubleSide},0xe8f0f8);
    const lathe=(pts,seg,mat,y)=>{const m=new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r,yy])=>new THREE.Vector2(r,yy)),seg),mat);m.position.y=y;tower.add(m);return m;};
    const cyl=(rt,rb,h,y,mat,seg=48,open=false)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg,1,open),mat);m.position.y=y;tower.add(m);return m;};
    const torus=(R,r,y,mat)=>{const m=new THREE.Mesh(new THREE.TorusGeometry(R,r,6,48),mat);m.rotation.x=Math.PI/2;m.position.y=y;tower.add(m);return m;};
    // --- main pod, 325 m up, radius 25 m
    // 1 cream donut lip with a dark hollow underneath + support fins around the shaft
    lathe([[13,2.4],[14.5,.6],[19,-.4],[23.5,1.2],[25.4,3.4],[24.6,6],[22.5,7.2]],40,cream,Y0);
    cyl(14,14,.4,Y0+2.2,slate,32);
    for(let k=0;k<6;k++){const a=k*Math.PI/3+.3,f=new THREE.Mesh(new THREE.BoxGeometry(1.2,6,9),concDark);f.position.set(Math.cos(a)*10,Y0-2.2,Math.sin(a)*10);f.rotation.y=-a;f.rotation.z=0;tower.add(f);}
    // 2 sloped glazed tier, white band, window ribbon, white band, tall glazed band with railing
    cyl(25.4,23.6,8,Y0+11.2,glassMat,48,true);
    cyl(25.9,25.6,2.4,Y0+16.4,white);
    cyl(25.5,25.5,3.2,Y0+19.4,glassMat,48,true);
    cyl(26,25.8,2.2,Y0+22.1,white);
    cyl(26.2,25.2,7.2,Y0+26.8,glassMat,48,true);
    torus(26.6,.22,Y0+30.6,concDark);torus(26.6,.18,Y0+29.4,concDark);
    for(let k=0;k<36;k++){const a=k*Math.PI/18,p=new THREE.Mesh(new THREE.BoxGeometry(.18,1.2,.18),concDark);p.position.set(Math.cos(a)*26.6,Y0+30,Math.sin(a)*26.6);tower.add(p);}
    // 3 ribbed brown roof drum with a red line at its base, cream cap
    cyl(25,21,6,Y0+34.3,slate,48);
    torus(25.1,.35,Y0+31.5,new THREE.MeshLambertMaterial({color:0x9c3a3a,emissive:0x3a1010}));
    for(let k=0;k<48;k++){const a=k*Math.PI/24,rb=new THREE.Mesh(new THREE.BoxGeometry(.5,5.8,.3),concDark);const rr=23.1;rb.position.set(Math.cos(a)*rr,Y0+34.3,Math.sin(a)*rr);rb.rotation.y=-a;rb.rotation.z=Math.cos(0)*0;tower.add(rb);}
    cyl(20.6,15,3,Y0+39.3,cream,40);cyl(15,15,.5,Y0+41,concDark,40);
    // 4 two grey utility boxes straddling the shaft, antenna ring
    for(const sx of[-1,1]){const bx=new THREE.Mesh(new THREE.BoxGeometry(5.6,9,7.4),slate);bx.position.set(sx*5.2,Y0+46,0);tower.add(bx);const tp=new THREE.Mesh(new THREE.BoxGeometry(5.9,.5,7.7),white);tp.position.set(sx*5.2,Y0+50.6,0);tower.add(tp);}
    for(let k=0;k<6;k++){const a=k*Math.PI/3+.5,an=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,4,6),concDark);an.position.set(Math.cos(a)*14,Y0+43.2,Math.sin(a)*14);tower.add(an);}
    // --- upper shaft to the SkyPod (447 m)
    const UY0=Y0+51,SY=447;
    cyl(5.2,6.2,SY-5-UY0,UY0+(SY-5-UY0)/2,conc,16);
    // --- SkyPod: dark glazed drum with white rims and a dark conical underside
    lathe([[5.2,0],[8,1.7],[9.6,3.6]],28,navy,SY-5);
    cyl(10.2,10.2,.9,SY-1.2,white,32);
    cyl(9.8,9.8,3.4,SY+1.2,glassMat,32,true);
    cyl(10.2,10.2,.9,SY+3.3,white,32);
    lathe([[9.6,0],[6.8,1.1],[4.6,2.4],[3.6,3.2]],28,slate,SY+3.6);
    // --- mast: grey stem + platform, thick white section, platform, slim white section, red/white bands, red tip
    const MY=SY+7;
    cyl(3.2,3.6,9,MY+4.5,concDark,14);cyl(5,4.4,1.3,MY+9.5,concDark,18);
    cyl(4.2,4.8,50,MY+10+25,white,16);
    cyl(5,4.4,1.3,MY+60.5,concDark,18);
    cyl(1.5,2.2,22,MY+61+11,white,12);
    const bandY=MY+83,cols=[0xd33b2b,0xffffff,0xd33b2b,0xffffff];
    cols.forEach((cl,i)=>{const h=i===0?3.6:i===1?5:3.6,ytop=bandY+[0,3.6,8.6,12.2][i];cyl(1.1-i*.06,1.2-i*.05,h,ytop+h/2,new THREE.MeshBasicMaterial({color:cl,fog:false}),12);});
    cyl(.35,.9,553-(bandY+16.2),bandY+16.2+(553-(bandY+16.2))/2,new THREE.MeshBasicMaterial({color:0xd33b2b,fog:false}),10);
    for(const [yy,rr] of[[MY+34,4.8],[MY+60.5,5.2]]){for(let k=0;k<3;k++){const a=k*2.1+yy,dish=new THREE.Mesh(new THREE.SphereGeometry(1.7,10,6,0,Math.PI*2,0,Math.PI/2),new THREE.MeshLambertMaterial({color:0xe6e6e6,emissive:0x444444}));dish.position.set(Math.cos(a)*rr,yy,Math.sin(a)*rr);dish.rotation.x=Math.PI/2.6;tower.add(dish);}}
    // --- base: round glass-and-concrete entrance building + plaza
    const plaza=new THREE.Mesh(new THREE.CircleGeometry(70,48),new THREE.MeshLambertMaterial({color:0xaaa79f,emissive:0x333330,emissiveIntensity:.3}));plaza.rotation.x=-Math.PI/2;plaza.position.y=.08;tower.add(plaza);
    cyl(30,30,7,4.2,glassMat,40,true);cyl(31,31,1.3,8.3,concDark,40);
    for(let k=0;k<3;k++){const a=k*2*Math.PI/3+Math.PI/6,ent=new THREE.Mesh(new THREE.BoxGeometry(18,7,9),concDark);ent.position.set(Math.cos(a)*40,3.5,Math.sin(a)*40);ent.rotation.y=-a;tower.add(ent);}
    city.colCircles.push({x:P.x,z:P.z,r:30});
    // --- night light show: LED strips along the wing edges, lit rings, small lights on the SkyPod / mast
    const leds=[];for(let k=0;k<3;k++){const a=k*2*Math.PI/3+Math.PI/6;for(let i=0;i<42;i++){const t=(i+.5)/42,rt=WR(t)+.35;leds.push([Math.cos(a)*rt,Y0*t,Math.sin(a)*rt,t,k]);}}
    for(let i=0;i<16;i++){const a=i*Math.PI*2/16;leds.push([Math.cos(a)*10.8,SY-1.2,Math.sin(a)*10.8,1.2,3]);}
    for(let i=0;i<8;i++)leds.push([0,MY+10+i*10,0,1.3+i*.02,4]);
    const ledMat=new THREE.MeshBasicMaterial({color:0xffffff,fog:false}),ledGeo=new THREE.BoxGeometry(1,1,1);
    const ledI=new THREE.InstancedMesh(ledGeo,ledMat,leds.length);const m4=new THREE.Matrix4(),col=new THREE.Color(),q0=new THREE.Quaternion(),sc=new THREE.Vector3(),ps=new THREE.Vector3();
    leds.forEach((l,i)=>{const strip=l[4]<3;sc.set(1.5,strip?8.9:1.5,1.5);ps.set(l[0],l[1],l[2]);m4.compose(ps,q0,sc);ledI.setMatrixAt(i,m4);ledI.setColorAt(i,col.setRGB(0,0,0));});ledI.frustumCulled=false;tower.add(ledI);
    const strobeM=[0,1].map(()=>new THREE.MeshBasicMaterial({color:0xffffff,fog:false}));
    const strobe=(y,mm,r)=>{const sph=new THREE.Mesh(new THREE.SphereGeometry(r,10,8),mm);sph.position.y=y;tower.add(sph);};
    strobe(Y0+52,strobeM[0],1.4);strobe(MY+62,strobeM[1],1.3);
    const beacon=new THREE.Mesh(new THREE.SphereGeometry(1.2,10,8),new THREE.MeshBasicMaterial({color:0xff2020,fog:false}));beacon.position.y=554;tower.add(beacon);
    const nightOf=()=>scene.fog?Math.max(0,Math.min(1,1-scene.fog.color.r*2.4)):0;
    upd.push((t)=>{const night=nightOf();
      glassMat.emissiveIntensity=night*1.3;white.emissiveIntensity=.14+night*1.8;cream.emissiveIntensity=.35+night*.7;conc.emissiveIntensity=.3+night*.9;concDark.emissiveIntensity=.4+night*.6;slate.emissiveIntensity=.4+night*.3;navy.emissiveIntensity=.35+night*.8;ledI.visible=night>.04;
      if(ledI.visible){for(let i=0;i<leds.length;i++){const ph=leds[i][3]*1.4-t*.25,wave=.5+.5*Math.sin(ph*5),hue=.78+.14*Math.sin(t*.13+leds[i][4])+.06*wave;
          col.setHSL(hue%1,.55+.35*(1-wave),.5+.12*wave);col.multiplyScalar(night*(2.8+wave*2));ledI.setColorAt(i,col);}ledI.instanceColor.needsUpdate=true;}
      const f1=(Math.floor(t*1.6)%2===0),f2=(Math.floor(t*1.6+.5)%2===0);
      strobeM[0].color.setScalar(f1?3:.15);strobeM[1].color.setScalar(f2?3:.15);
      const on=Math.floor(t*1.1)%2===0;beacon.material.color.set(on?0xff3030:0x300606);if(on)beacon.material.color.multiplyScalar(3);});
  }

  // ---------------- Rogers Centre: round stadium + dome ----------------
  {const P=POS.rogers;const R0=88;const g=new THREE.Group();g.position.set(P.x,0,P.z);group.add(g);
    const wallT=canvasTex(512,64,(c,w,h)=>{c.fillStyle='#9e9a92';c.fillRect(0,0,w,h);for(let i=0;i<64;i++){c.fillStyle=i%2?'#8c887f':'#aaa69d';c.fillRect(i*8,0,4,h);}c.fillStyle='rgba(0,0,0,.25)';for(let i=0;i<64;i++)c.fillRect(i*8+1,h*.55,6,h*.15);});
    wallT.wrapS=THREE.RepeatWrapping;wallT.repeat.set(2,1);
    const wall=new THREE.Mesh(new THREE.CylinderGeometry(R0,R0*1.03,44,64,1,true),new THREE.MeshLambertMaterial({map:wallT,emissive:0x555555,emissiveIntensity:.3,side:THREE.DoubleSide}));wall.position.y=22;g.add(wall);
    const domeT=canvasTex(512,256,(c,w,h)=>{c.fillStyle='#d9dcdf';c.fillRect(0,0,w,h);c.strokeStyle='rgba(90,100,110,.55)';c.lineWidth=2;for(let i=0;i<=16;i++){c.beginPath();c.moveTo(i*w/16,0);c.lineTo(i*w/16,h);c.stroke();}for(let j=1;j<6;j++){c.beginPath();c.moveTo(0,j*h/6);c.lineTo(w,j*h/6);c.stroke();}});
    const domeM=new THREE.MeshLambertMaterial({map:domeT,emissive:0x777777,emissiveIntensity:.35,side:THREE.DoubleSide});
    const dome=new THREE.Mesh(new THREE.SphereGeometry(1,48,20,0,Math.PI*2,0,Math.PI/2),domeM);dome.scale.set(R0*1.06,48,R0*1.06);dome.position.y=44;dome.castShadow=true;g.add(dome);
    // retractable panel seams + rim
    const rim=new THREE.Mesh(new THREE.TorusGeometry(R0*1.03,1.6,6,64),new THREE.MeshLambertMaterial({color:0x7e8186}));rim.rotation.x=Math.PI/2;rim.position.y=44;g.add(rim);
    // surrounding podium/hotel block hint
    const pod=new THREE.Mesh(new THREE.BoxGeometry(60,26,34),new THREE.MeshLambertMaterial({color:0x8d8579,emissive:0x444444,emissiveIntensity:.3}));pod.position.set(R0+22,13,-35);g.add(pod);
    for(let a=0;a<24;a++){const th=a/24*Math.PI*2;city.colCircles.push({x:P.x+Math.cos(th)*R0,z:P.z+Math.sin(th)*R0,r:7});}}

  // ---------------- BMO Field: pitch + stands + floodlights ----------------
  {const P=POS.bmo;let ang=-.45;
    const bs=DATA.buildings.concat(DATA.parks||[]).filter(b=>b.p&&b.p.length>3&&Math.hypot(centroid(b.p)[0]-P.x,centroid(b.p)[1]-P.z)<120);
    let best=null;for(const b of bs){const q=pca(b.p);if(q.len>90&&q.len<260&&(!best||q.len*q.wid>best.len*best.wid))best=q;}
    let cx=P.x,cz=P.z;if(best){ang=best.ang;cx=best.cx;cz=best.cz;}
    const g=new THREE.Group();g.position.set(cx,0,cz);g.rotation.y=-ang;group.add(g);
    const pitchT=canvasTex(1024,672,(c,w,h)=>{const stripe=10;for(let i=0;i<stripe;i++){c.fillStyle=i%2?'#5c9a45':'#66a44d';c.fillRect(i*w/stripe,0,w/stripe,h);}
      c.strokeStyle='rgba(255,255,255,.9)';c.lineWidth=4;c.strokeRect(24,24,w-48,h-48);c.beginPath();c.moveTo(w/2,24);c.lineTo(w/2,h-24);c.stroke();c.beginPath();c.arc(w/2,h/2,70,0,7);c.stroke();
      for(const sd of[0,1]){const x0=sd?w-24-170:24;c.strokeRect(x0,h/2-190,170,380);c.strokeRect(sd?w-24-60:24,h/2-85,60,170);}});
    const pitch=new THREE.Mesh(new THREE.PlaneGeometry(112,74),new THREE.MeshLambertMaterial({map:pitchT,emissive:0x2a4a20,emissiveIntensity:.3}));pitch.rotation.x=-Math.PI/2;pitch.position.y=.12;g.add(pitch);
    // stands: four raked blocks (tiered seats) + two roofs
    const seatT=canvasTex(256,64,(c,w,h)=>{c.fillStyle='#8f1d22';c.fillRect(0,0,w,h);for(let i=0;i<32;i++){c.fillStyle=i%3===0?'#2b2d33':'#a9272d';c.fillRect(i*8,0,6,h);}c.fillStyle='rgba(0,0,0,.25)';for(let j=0;j<8;j++)c.fillRect(0,j*8+6,w,2);});
    seatT.wrapS=seatT.wrapT=THREE.RepeatWrapping;
    const seatM=new THREE.MeshLambertMaterial({map:seatT,emissive:0x3a1214,emissiveIntensity:.4,side:THREE.DoubleSide});
    const stand=(len,w0,x,z,rot,h=16)=>{const sh=new THREE.Shape();sh.moveTo(0,0);sh.lineTo(w0,h);sh.lineTo(w0+3,h);sh.lineTo(w0+3,0);sh.closePath();const ge=new THREE.ExtrudeGeometry(sh,{depth:len,bevelEnabled:false});ge.translate(0,0,-len/2);
      const m=new THREE.Mesh(ge,[seatM,new THREE.MeshLambertMaterial({color:0x8a8d93,emissive:0x333333,emissiveIntensity:.3})].slice(0,2));m.position.set(x,0,z);m.rotation.y=rot;g.add(m);return m;};
    stand(112,18,-56-4,0,0);stand(112,18,56+4,0,Math.PI);stand(74,18,0,-37-4,Math.PI/2);stand(74,18,0,37+4,-Math.PI/2);
    for(const sd of[-1,1]){const roof=new THREE.Mesh(new THREE.BoxGeometry(24,.8,112),new THREE.MeshLambertMaterial({color:0xcfd2d6,emissive:0x555555,emissiveIntensity:.3}));roof.position.set(sd*(56+14),20,0);g.add(roof);
      for(const zz of[-52,0,52]){const col=new THREE.Mesh(new THREE.BoxGeometry(1,20,1),new THREE.MeshLambertMaterial({color:0x5b5f66}));col.position.set(sd*(56+25),10,zz);g.add(col);}}
    // floodlight masts
    for(const [fx,fz] of[[-66,-44],[66,-44],[-66,44],[66,44]]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.5,.8,38,8),new THREE.MeshLambertMaterial({color:0x6b6f76}));m.position.set(fx,19,fz);g.add(m);
      const head=new THREE.Mesh(new THREE.BoxGeometry(7,3,1.2),new THREE.MeshBasicMaterial({color:new THREE.Color(0xfff4d0).multiplyScalar(2.4)}));head.position.set(fx,39,fz);head.rotation.y=Math.atan2(fx,fz)+Math.PI;g.add(head);}
    // colliders around the stands (world positions of the rotated rectangle)
    {const c=Math.cos(ang),sn=Math.sin(ang),W=(lx,lz)=>({x:cx+lx*c-lz*sn,z:cz+lx*sn+lz*c});
     for(let lz=-54;lz<=54;lz+=12){for(const lx of[-82,82]){const p=W(lx,lz);city.colCircles.push({x:p.x,z:p.z,r:7});}}
     for(let lx=-72;lx<=72;lx+=12){for(const lz of[-58,58]){const p=W(lx,lz);city.colCircles.push({x:p.x,z:p.z,r:7});}}}
  }

  // ---------------- Eaton Centre: glass barrel roof over the long mall ----------------
  {let b=null;for(const q of DATA.buildings){if(!q.p||q.p.length<4)continue;const [cx,cz]=centroid(q.p);if(Math.hypot(cx-POS.eaton.x,cz-POS.eaton.z)<160&&q.a>8000&&(!b||q.a>b.a))b=q;}
    const P=b?pca(b.p):{cx:POS.eaton.x,cz:POS.eaton.z,ang:Math.PI/2-.2,len:300,wid:50};const H=Math.max(b?b.h:0,26);
    const g=new THREE.Group();g.position.set(P.cx,H,P.cz);g.rotation.y=-P.ang;group.add(g);
    const L=Math.min(P.len*.92,320);
    const glass=new THREE.MeshPhongMaterial({color:0x9fd0e6,emissive:0x2a4f66,emissiveIntensity:.35,transparent:true,opacity:.42,shininess:120,specular:0xffffff,side:THREE.DoubleSide,depthWrite:false});
    const vault=new THREE.Mesh(new THREE.CylinderGeometry(10,10,L,24,1,true,0,Math.PI),glass);vault.rotation.z=Math.PI/2;vault.rotation.y=0;vault.rotateX(0);g.add(vault);
    vault.rotation.set(0,0,Math.PI/2);vault.rotateOnWorldAxis(new THREE.Vector3(1,0,0),0);
    // ribs
    const ribM=new THREE.MeshLambertMaterial({color:0xe9eef2,emissive:0x777777,emissiveIntensity:.3});
    for(let i=0;i<=Math.floor(L/9);i++){const rb=new THREE.Mesh(new THREE.TorusGeometry(10,.22,5,18,Math.PI),ribM);rb.position.set(-L/2+i*9,0,0);rb.rotation.y=Math.PI/2;g.add(rb);}
  }

  // ---------------- Sankofa Square (Yonge-Dundas): paving + animated LED billboards ----------------
  const screens=[];let adFrames=[];
  {let cx=POS.sankofa.x,cz=POS.sankofa.z,dirx=0,dirz=-1;
    // exact centre: where Yonge Street crosses Dundas Street East
    const yonge=DATA.roads.filter(r=>/^Yonge Street$/.test(r.n||'')&&r.p.length>1),dun=DATA.roads.filter(r=>/^Dundas Street East$/.test(r.n||'')&&r.p.length>1);
    let bestD=1e9;for(const a of yonge)for(const d of dun)for(const p of d.p){for(let i=1;i<a.p.length;i++){const A=a.p[i-1],B=a.p[i];const abx=B[0]-A[0],abz=B[1]-A[1],L=abx*abx+abz*abz||1;let t=((p[0]-A[0])*abx+(p[1]-A[1])*abz)/L;t=Math.max(0,Math.min(1,t));const x=A[0]+abx*t,z=A[1]+abz*t,dd=Math.hypot(p[0]-x,p[1]-z);
      if(dd<bestD&&Math.hypot(x-POS.sankofa.x,z-POS.sankofa.z)<260){bestD=dd;cx=x;cz=z;const l=Math.sqrt(L);dirx=abx/l;dirz=abz/l;}}}
    const ang=Math.atan2(dirz,dirx);
    const g=new THREE.Group();g.position.set(cx,0,cz);g.rotation.y=-ang;group.add(g);
    // paving: light/dark checker plaza east of Yonge (local +z side)
    const pave=canvasTex(256,256,(c,w,h)=>{for(let i=0;i<8;i++)for(let j=0;j<8;j++){c.fillStyle=(i+j)%2?'#b9b5ad':'#9a968e';c.fillRect(i*32,j*32,32,32);}});pave.wrapS=pave.wrapT=THREE.RepeatWrapping;pave.repeat.set(5,4);
    const plaza=new THREE.Mesh(new THREE.PlaneGeometry(46,38),new THREE.MeshLambertMaterial({map:pave,emissive:0x555555,emissiveIntensity:.3}));plaza.rotation.x=-Math.PI/2;plaza.position.set(0,.06,28);g.add(plaza);
    // billboards: 5 canvas ad frames cycling
    const frames=adFrames;const ads=[['SANKOFA','SQUARE','#ff4b8a','#2d0f4a'],['LIVE','TORONTO','#2fe0ff','#08243a'],['GO','RAPTORS','#ff3030','#1b0a0a'],['NEW','FALL','#ffd23a','#241a05'],['SUMMER','FESTIVAL','#7dff6a','#0b2410'],['NOW','PLAYING','#c77dff','#150a24']];
    ads.forEach(([a,b,fg,bg])=>frames.push(canvasTex(512,288,(c,w,h)=>{const gr=c.createLinearGradient(0,0,w,h);gr.addColorStop(0,bg);gr.addColorStop(1,fg+'55');c.fillStyle=gr;c.fillRect(0,0,w,h);
      c.fillStyle=fg;c.font='900 92px Arial Black, Impact, sans-serif';c.textAlign='center';c.fillText(a,w/2,128);c.fillStyle='#fff';c.font='900 70px Arial Black, Impact, sans-serif';c.fillText(b,w/2,215);
      c.strokeStyle=fg;c.lineWidth=8;c.strokeRect(10,10,w-20,h-20);})));
    const mk=(w,h,x,y,z,ry,i)=>{const m=new THREE.MeshBasicMaterial({map:frames[i%frames.length],toneMapped:false,color:new THREE.Color(1.5,1.5,1.5)});
      const s=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m);s.position.set(x,y,z);s.rotation.y=ry;g.add(s);
      const fr=new THREE.Mesh(new THREE.BoxGeometry(w+1.2,h+1.2,.8),new THREE.MeshLambertMaterial({color:0x1a1c20}));fr.position.set(x,y,z-.5*Math.cos(ry)*0-(ry===0?.5:-.5));fr.rotation.y=ry;g.add(fr);
      const post=new THREE.Mesh(new THREE.BoxGeometry(1.2,y-h/2,1.2),new THREE.MeshLambertMaterial({color:0x2a2d33}));post.position.set(x,(y-h/2)/2,z-(ry===0?1:-1));g.add(post);
      screens.push({m,i});};
    mk(24,13.5,-14,17,48,Math.PI,0);mk(24,13.5,14,17,48,Math.PI,1);mk(20,11.3,-30,15,26,Math.PI/2,2);mk(20,11.3,-30,15,6,Math.PI/2,3);mk(20,11.3,30,15,26,-Math.PI/2,4);mk(26,14.6,0,22,-12,0,5);
    city.colCircles.push({x:cx,z:cz,r:.1});city.colCircles.pop();
  }

  // ---------------- Ontario Place: Cinesphere (geodesic dome on pylons) + pods ----------------
  {const P=POS.cine,g=new THREE.Group();g.position.set(P.x,0,P.z);group.add(g);
    const dome=new THREE.Mesh(new THREE.IcosahedronGeometry(19,2),new THREE.MeshLambertMaterial({color:0xdfe3e8,emissive:0x40454d,emissiveIntensity:.35,flatShading:true}));dome.position.y=30;g.add(dome);
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(dome.geometry,12),new THREE.LineBasicMaterial({color:0x6c7480}));edges.position.y=30;g.add(edges);
    const deck=new THREE.Mesh(new THREE.CylinderGeometry(24,24,1.2,32),new THREE.MeshLambertMaterial({color:0xb4b7bb}));deck.position.y=9.6;g.add(deck);
    for(let k=0;k<8;k++){const a=k*Math.PI/4,pl=new THREE.Mesh(new THREE.CylinderGeometry(.9,.9,10,8),new THREE.MeshLambertMaterial({color:0xc9cbcf}));pl.position.set(Math.cos(a)*21,4.6,Math.sin(a)*21);g.add(pl);}
    const ent=new THREE.Mesh(new THREE.BoxGeometry(20,5,9),new THREE.MeshLambertMaterial({color:0x8d9097}));ent.position.set(0,12,-26);g.add(ent);
    const pods=[[-62,-3],[-48,-20],[-30,-34],[34,-34],[50,-20],[64,-3]];   // the five-ish "pods" of Ontario Place: white lens boxes on tall legs over the water
    for(const [px,pz] of pods){const pg=new THREE.Group();pg.position.set(px,0,pz);g.add(pg);
      const box=new THREE.Mesh(new THREE.BoxGeometry(15,5,15),new THREE.MeshLambertMaterial({color:0xf0f1f3,emissive:0x30333a,emissiveIntensity:.3}));box.position.y=15;pg.add(box);
      const win=new THREE.Mesh(new THREE.BoxGeometry(15.2,1.6,15.2),new THREE.MeshLambertMaterial({color:0x6f8aa6,emissive:0x1a2a3c,emissiveIntensity:.4}));win.position.y=15;pg.add(win);
      for(const [ox,oz] of[[-5,-5],[5,-5],[-5,5],[5,5]]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,12.5,6),new THREE.MeshLambertMaterial({color:0xcfd1d4}));leg.position.set(ox,6.2,oz);pg.add(leg);}}
  }
  // ---------------- Exhibition Place: Princes' Gates (triumphal arch) ----------------
  {const P=POS.gates,g=new THREE.Group();g.position.set(P.x,0,P.z);g.rotation.y=-.34;group.add(g);   // gate row runs roughly N-S, the road passes through the arch (local x)
    const st=new THREE.MeshLambertMaterial({color:0xd8cfb8,emissive:0x3b372c,emissiveIntensity:.3}),dk=new THREE.MeshLambertMaterial({color:0xb7ad94});
    const box=(w,h,d,x,y,z,m=st)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);g.add(o);return o;};
    box(7,16,9,0,8,-9);box(7,16,9,0,8,9);                       // two main piers
    box(9,4,32,0,17,0);box(10,1.2,34,0,19.6,0,dk);              // lintel + cornice over the 18 m central opening (z between piers)
    const arch=new THREE.Mesh(new THREE.CylinderGeometry(9,9,7,20,1,false,0,Math.PI),st);arch.rotation.set(Math.PI/2,0,Math.PI/2);arch.position.set(0,14,0);arch.scale.set(.5,1,1);g.add(arch);
    for(const sd of[-1,1]){box(5,11,5,0,5.5,sd*24);box(5.4,1,5.4,0,11.5,sd*24,dk);box(3,8,3,0,6,sd*32);   // side pylons stepping down + colonnade ends
      for(let k=0;k<5;k++)box(1.4,9,1.4,-1.5,4.5,sd*(14+k*3.6));box(4,1,18,-1.5,9.5,sd*22.5,dk);}
    const lady=new THREE.Mesh(new THREE.ConeGeometry(2.2,7,8),new THREE.MeshLambertMaterial({color:0xd9b44a,emissive:0x4a3a10,emissiveIntensity:.5}));lady.position.set(0,24.5,0);g.add(lady);
  }

  const fogC=new THREE.Color();
  return {group,update(t,dt){
    for(const f of upd)f(t);
    if(scene.fog){fogC.copy(scene.fog.color);for(const m of hazy)m.color.copy(m.userData.base).lerp(fogC,.45).multiplyScalar(Math.max(.25,fogC.r*.85+.15));}
    const k=Math.floor(t/2.6);for(const s of screens)s.m.map=adFrames[(k+s.i)%adFrames.length];
  }};
}
