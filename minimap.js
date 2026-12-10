// Minimap (bottom-right, rotates with the camera) + full map (M) with waypoint + GPS route drawn on both.
import * as THREE from 'three';

export function initMinimap({city,DATA,scene,getPos,getYaw,getCars,police}){
  const css=document.createElement('style');
  css.textContent=`
  #mini{position:absolute;right:22px;bottom:22px;width:236px;height:236px;border-radius:50%;pointer-events:none;filter:drop-shadow(0 6px 14px rgba(0,0,0,.45))}
  #miniInfo{position:absolute;right:22px;bottom:268px;width:236px;text-align:center;color:#fff;font:600 13px "Segoe UI",Arial;text-shadow:0 1px 3px #000;pointer-events:none}
  #bigWrap{position:absolute;inset:0;background:rgba(5,8,14,.72);display:none;align-items:center;justify-content:center;z-index:20}
  #bigMap{background:#0d1118;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.6);cursor:crosshair}
  #bigHint{position:absolute;top:14px;left:0;right:0;text-align:center;color:#fff;font:600 15px "Segoe UI",Arial;opacity:.85}`;
  document.head.appendChild(css);
  const wrap=document.getElementById('wrap');
  const mini=document.createElement('canvas');mini.id='mini';mini.width=472;mini.height=472;wrap.appendChild(mini);
  const info=document.createElement('div');info.id='miniInfo';wrap.appendChild(info);
  const bigWrap=document.createElement('div');bigWrap.id='bigWrap';
  bigWrap.innerHTML='<div id="bigHint">Click = set GPS waypoint · Right-click = clear · M = close</div>';
  const big=document.createElement('canvas');big.id='bigMap';big.width=860;big.height=860;big.style.width='min(86vh,860px)';big.style.height='min(86vh,860px)';bigWrap.appendChild(big);wrap.appendChild(bigWrap);

  const mx=mini.getContext('2d'),bx=big.getContext('2d');
  const roads=city.roads.filter(r=>r.pts&&r.pts.length>1);
  const bbox=pts=>{let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const p of pts){if(p[0]<a)a=p[0];if(p[0]>c)c=p[0];if(p[1]<b)b=p[1];if(p[1]>d)d=p[1];}return [a,b,c,d];};
  roads.forEach(r=>{r.mb=bbox(r.pts);});
  const blds=(DATA.buildings||[]).filter(b=>!b.part&&b.p&&b.p.length>2).map(b=>({p:b.p,bb:bbox(b.p)}));
  const parks=(DATA.parks||[]).filter(p=>p.p&&p.p.length>2).map(p=>({p:p.p,k:p.k,bb:bbox(p.p)}));
  const ROADCOL={motorway:'#e6a64a',motorway_link:'#e6a64a',primary:'#f2d36b',primary_link:'#f2d36b',secondary:'#f4f4f4',tertiary:'#e4e6ea'};
  const roadW=r=>({motorway:7,motorway_link:4,primary:6,primary_link:4,secondary:5,tertiary:4.2,residential:3.4,unclassified:3.4,service:2}[r.type]||3);

  // full-map framing: fit the real extent of the roads
  const ext=(()=>{let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const r of roads){const m=r.mb;if(m[0]<a)a=m[0];if(m[1]<b)b=m[1];if(m[2]>c)c=m[2];if(m[3]>d)d=m[3];}return {cx:(a+c)/2,cz:(b+d)/2,size:Math.max(c-a,d-b,200)*1.08};})();
  const bigScale=()=>big.width/ext.size;
  // ---------- waypoint + route
  let way=null,route=null,routeT=0,beacon=null;
  const setWay=(x,z)=>{way={x,z};routeT=0;
    if(!beacon){beacon=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,120,16,1,true),new THREE.MeshBasicMaterial({color:0x35d6ff,transparent:true,opacity:.35,depthWrite:false,side:THREE.DoubleSide,fog:false}));scene.add(beacon);}
    beacon.position.set(x,60,z);beacon.visible=true;};
  const clearWay=()=>{way=null;route=null;if(beacon)beacon.visible=false;};
  const routeLen=r=>{let L=0;for(let i=1;i<r.length;i++)L+=Math.hypot(r[i][0]-r[i-1][0],r[i][1]-r[i-1][1]);return L;};

  function drawView(ctx,cx,cy,R,scale,pos,rot,{full=false}={}){
    // world -> screen: (x-pos.x)*scale, (z-pos.z)*scale, then rotated by rot, then translated to (cx,cy)
    const half=R/scale*1.5,x0=pos.x-half,x1=pos.x+half,z0=pos.z-half,z1=pos.z+half;
    ctx.save();ctx.translate(cx,cy);ctx.rotate(rot);ctx.scale(scale,scale);ctx.translate(-pos.x,-pos.z);
    const vis=b=>!(b[2]<x0||b[0]>x1||b[3]<z0||b[1]>z1);
    ctx.fillStyle='#2d4a35';for(const p of parks){if(!vis(p.bb))continue;ctx.beginPath();p.p.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.closePath();ctx.fill();}
    if(!full){ctx.fillStyle='#3a4150';for(const b of blds){if(!vis(b.bb))continue;ctx.beginPath();b.p.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.closePath();ctx.fill();}}
    ctx.lineJoin='round';ctx.lineCap='round';
    const draw=(pred,col,wm)=>{ctx.strokeStyle=col;for(const r of roads){if(!vis(r.mb)||!pred(r))continue;ctx.lineWidth=Math.max(roadW(r)*wm,full?1.2/scale:2.2/scale);ctx.beginPath();r.pts.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.stroke();}};
    draw(r=>r.drive&&r.type!=='service'&&!ROADCOL[r.type],'#8b93a1',1);
    draw(r=>!!ROADCOL[r.type]&&r.type.indexOf('motorway')<0,'#d8dde5',1);
    draw(r=>r.type.indexOf('motorway')>=0,'#e6a64a',1);
    // route
    if(route&&route.length>1){ctx.strokeStyle='rgba(53,214,255,.35)';ctx.lineWidth=(full?9:12)/scale*(full?1:.55);ctx.beginPath();route.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.stroke();
      ctx.strokeStyle='#35d6ff';ctx.lineWidth=(full?4.5:6)/scale*(full?1:.55);ctx.stroke();}
    // traffic dots (minimap only) + police
    if(!full){for(const c of getCars()){if(c.type==='player')continue;const dx=c.x-pos.x,dz=c.z-pos.z;if(dx*dx+dz*dz>half*half)continue;
        ctx.fillStyle=c.cop?'#4d8dff':'rgba(255,255,255,.55)';ctx.beginPath();ctx.arc(c.x,c.z,(c.cop?4.2:2.6),0,7);ctx.fill();}}
    // waypoint
    if(way){ctx.fillStyle='#ff4d6d';ctx.strokeStyle='#fff';ctx.lineWidth=2/scale;ctx.beginPath();ctx.arc(way.x,way.z,(full?9:7)/scale*(full?1:1),0,7);ctx.fill();ctx.stroke();}
    ctx.restore();
  }
  function arrow(ctx,x,y,ang,size,col){ctx.save();ctx.translate(x,y);ctx.rotate(ang);ctx.fillStyle=col;ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size*.72,size*.8);ctx.lineTo(0,size*.4);ctx.lineTo(-size*.72,size*.8);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();}

  let frame=0,showBig=false;
  function update(dt){
    const pos=getPos(),yaw=getYaw();
    // reroute every 3 s (or when the waypoint changes)
    routeT-=dt;
    if(way&&routeT<=0){routeT=3;
      const arrived=Math.hypot(pos.x-way.x,pos.z-way.z)<14;
      if(arrived){clearWay();}
      else{try{route=city.route(pos.x,pos.z,way.x,way.z);}catch(e){route=null;}}}
    if(beacon&&beacon.visible)beacon.material.opacity=.28+.1*Math.sin(performance.now()/300);
    frame++;if(frame%2&&!showBig)return;
    const f={x:-Math.sin(yaw),z:-Math.cos(yaw)},rot=-Math.PI/2-Math.atan2(f.z,f.x);
    // ---- minimap (circular)
    const S=mini.width,C=S/2;mx.clearRect(0,0,S,S);
    mx.save();mx.beginPath();mx.arc(C,C,C-3,0,7);mx.clip();
    mx.fillStyle='#161b24';mx.fillRect(0,0,S,S);
    drawView(mx,C,C,C,2.0,pos,rot);
    mx.restore();
    mx.lineWidth=5;mx.strokeStyle='rgba(255,255,255,.55)';mx.beginPath();mx.arc(C,C,C-3,0,7);mx.stroke();
    mx.lineWidth=2;mx.strokeStyle='rgba(0,0,0,.5)';mx.beginPath();mx.arc(C,C,C-8,0,7);mx.stroke();
    arrow(mx,C,C,0,14,'#ffd54a');
    // north marker (rotates)
    {const a=rot-Math.PI/2;const nx=C+Math.cos(a)*(C-22),ny=C+Math.sin(a)*(C-22);mx.fillStyle='#fff';mx.font='bold 20px "Segoe UI",Arial';mx.textAlign='center';mx.textBaseline='middle';mx.fillText('N',nx,ny);}
    // waypoint off-screen pointer
    if(way){const dx=way.x-pos.x,dz=way.z-pos.z,d=Math.hypot(dx,dz);
      if(d*2.0>C-30){const a=Math.atan2(dz,dx)+rot;arrow(mx,C+Math.cos(a)*(C-26),C+Math.sin(a)*(C-26),a+Math.PI/2,11,'#ff4d6d');}
      const rl=route&&route.length>1?routeLen(route):d;info.textContent='GPS · '+(rl>=1000?(rl/1000).toFixed(1)+' km':Math.round(rl/10)*10+' m');}
    else info.textContent='';
    // ---- big map
    if(showBig){
      const W=big.width;bx.fillStyle='#0d1118';bx.fillRect(0,0,W,W);
      const sc=bigScale();const centre={x:ext.cx,z:ext.cz};
      drawView(bx,W/2,W/2,W/2,sc,centre,0,{full:true});
      const ppos=pos;const px=W/2+(ppos.x-centre.x)*sc,pz=W/2+(ppos.z-centre.z)*sc;
      arrow(bx,px,pz,Math.atan2(f.z,f.x)+Math.PI/2,13,'#ffd54a');
      bx.fillStyle='#fff';bx.font='bold 18px "Segoe UI",Arial';bx.textAlign='left';bx.fillText('N ↑',16,28);
    }
  }
  const bigToWorld=(e)=>{const r=big.getBoundingClientRect(),W=big.width;const sc=bigScale();return {x:ext.cx+((e.clientX-r.left)/r.width*W-W/2)/sc,z:ext.cz+((e.clientY-r.top)/r.height*W-W/2)/sc};};
  big.addEventListener('click',e=>{const w=bigToWorld(e);setWay(w.x,w.z);});
  big.addEventListener('contextmenu',e=>{e.preventDefault();clearWay();});
  const toggleBig=()=>{showBig=!showBig;bigWrap.style.display=showBig?'flex':'none';if(showBig){try{document.exitPointerLock();}catch(e){}update(0);}};
  addEventListener('keydown',e=>{if(e.code==='KeyM'&&!e.repeat)toggleBig();if(e.code==='Escape'&&showBig){showBig=false;bigWrap.style.display='none';}});
  return {update,setWay,clearWay,isBig:()=>showBig,hasWay:()=>!!way};
}
