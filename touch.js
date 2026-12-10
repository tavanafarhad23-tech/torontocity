// Touch controls for phones/tablets.  Everything is translated into the same keyboard events the game already listens to,
// so no game logic had to change.  Add ?touch=1 to the URL to test on a desktop.
export const IS_TOUCH=(typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches)||('ontouchstart' in window)||/[?&]touch=1/.test(location.search);

export function initTouch({cam,isDriving}){
  if(!IS_TOUCH)return null;
  document.body.classList.add('touch');
  const css=document.createElement('style');
  css.textContent=`
  body.touch{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;overscroll-behavior:none}
  body.touch #wrap{left:0;top:0;transform:none;width:100vw;height:100vh;height:100dvh;aspect-ratio:auto}
  body.touch #credit{top:auto;bottom:3px;right:6px;font-size:8px;opacity:.4}
  body.touch #street{font-size:13px;top:3%}
  body.touch #prompt{top:11%;font-size:13px;padding:4px 12px}
  body.touch #mini{width:104px;height:104px;right:10px;top:10px;bottom:auto}
  body.touch #miniInfo{width:104px;right:10px;top:118px;bottom:auto;font-size:10px}
  body.touch #gauge{width:128px;height:128px;left:50%;transform:translateX(-50%);bottom:4px}
  body.touch #bigHint{font-size:11px;top:4px}
  #tui{position:fixed;inset:0;z-index:30;pointer-events:none;font:700 13px Arial,sans-serif;color:#fff}
  #tui .layer{position:absolute;touch-action:none}
  #tcam{inset:0;pointer-events:auto}
  #tjoy{left:0;bottom:0;width:42%;height:72%;pointer-events:auto}
  #tui .ring{position:absolute;width:120px;height:120px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(255,255,255,.08);transform:translate(-50%,-50%);pointer-events:none}
  #tui .knob{position:absolute;width:52px;height:52px;border-radius:50%;background:rgba(255,255,255,.45);border:2px solid rgba(255,255,255,.8);transform:translate(-50%,-50%);pointer-events:none}
  #tui .btn{position:absolute;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(15,20,30,.5);border:2px solid rgba(255,255,255,.55);
    color:#fff;pointer-events:auto;touch-action:none;text-shadow:0 1px 3px #000;letter-spacing:.5px}
  #tui .btn.on{background:rgba(255,255,255,.4)}
  #tui .sq{border-radius:14px}
  #tui .walk,#tui .drive{display:none}
  body.walk #tui .walk{display:flex}
  body.drv #tui .drive{display:flex}
  body.drv #tjoy,body.mapopen #tjoy{display:none}
  body.drv #tui .ring,body.drv #tui .knob,body.mapopen #tui .ring,body.mapopen #tui .knob{display:none}
  body.mapopen #tui .walk,body.mapopen #tui .drive{display:none!important}
  body.mapopen #tcam{pointer-events:none}
  #trot{position:fixed;inset:0;z-index:60;background:#000;color:#fff;font:600 18px Arial;display:none;align-items:center;justify-content:center;text-align:center;padding:30px}
  @media (orientation:portrait){body.touch #trot{display:flex}}
  `;
  document.head.appendChild(css);
  for(const [n,c] of [['apple-mobile-web-app-capable','yes'],['mobile-web-app-capable','yes'],['apple-mobile-web-app-status-bar-style','black-translucent']]){
    const m=document.createElement('meta');m.name=n;m.content=c;document.head.appendChild(m);}
  const vp=document.querySelector('meta[name=viewport]');if(vp)vp.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';

  const ui=document.createElement('div');ui.id='tui';document.body.appendChild(ui);
  const rot=document.createElement('div');rot.id='trot';rot.innerHTML='Rotate your phone to landscape<br>(turn off rotation lock)';document.body.appendChild(rot);
  const mk=(cls,id,html)=>{const d=document.createElement('div');d.className=cls;if(id)d.id=id;if(html!=null)d.innerHTML=html;ui.appendChild(d);return d;};

  // ---- keyboard bridge
  const held=new Set();
  const down=c=>{if(held.has(c))return;held.add(c);dispatchEvent(new KeyboardEvent('keydown',{code:c,key:c,bubbles:true}));};
  const up=c=>{if(!held.has(c))return;held.delete(c);dispatchEvent(new KeyboardEvent('keyup',{code:c,key:c,bubbles:true}));};
  const tap=c=>{dispatchEvent(new KeyboardEvent('keydown',{code:c,key:c,bubbles:true}));dispatchEvent(new KeyboardEvent('keyup',{code:c,key:c,bubbles:true}));};
  const releaseAll=()=>{for(const c of [...held])up(c);};

  // ---- buttons
  const btn=(cls,txt,css,{hold,tapKey,fn})=>{
    const b=mk('btn '+cls,null,txt);Object.assign(b.style,css);
    const ids=new Set();
    b.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();try{b.setPointerCapture(e.pointerId);}catch(_){}ids.add(e.pointerId);b.classList.add('on');
      if(hold)down(hold);else if(tapKey)tap(tapKey);if(fn)fn();});
    const end=e=>{if(!ids.delete(e.pointerId))return;if(!ids.size){b.classList.remove('on');if(hold)up(hold);}};
    b.addEventListener('pointerup',end);b.addEventListener('pointercancel',end);b.addEventListener('lostpointercapture',end);
    b.addEventListener('contextmenu',e=>e.preventDefault());
    return b;};
  const S=(n)=>({width:n+'px',height:n+'px'});
  // always visible (top-left)
  btn('','MAP',{...S(44),left:'12px',top:'10px',fontSize:'11px'},{tapKey:'KeyM'});
  btn('','GO',{...S(44),left:'64px',top:'10px',fontSize:'11px'},{fn:()=>{spotI=(spotI+1)%9;tap('Digit'+(spotI+1));}});
  btn('','GFX',{...S(44),left:'116px',top:'10px',fontSize:'11px'},{tapKey:'F4'});
  btn('','RAIN',{...S(44),left:'168px',top:'10px',fontSize:'10px'},{tapKey:'KeyR'});
  btn('','TIME',{...S(44),left:'220px',top:'10px',fontSize:'10px'},{tapKey:'KeyT'});
  btn('','PHONE',{...S(44),left:'272px',top:'10px',fontSize:'9px'},{tapKey:'KeyP'});
  let spotI=-1;
  // walking
  btn('walk','E',{...S(78),right:'26px',bottom:'30px',fontSize:'26px'},{tapKey:'KeyE'});
  btn('walk','RUN',{...S(58),right:'118px',bottom:'24px',fontSize:'13px'},{hold:'ShiftLeft'});
  // driving
  btn('drive sq','◀',{...S(74),left:'22px',bottom:'28px',fontSize:'30px'},{hold:'KeyA'});
  btn('drive sq','▶',{...S(74),left:'110px',bottom:'28px',fontSize:'30px'},{hold:'KeyD'});
  btn('drive sq','GAS',{width:'92px',height:'92px',right:'22px',bottom:'24px',fontSize:'17px',background:'rgba(40,140,70,.55)'},{hold:'KeyW'});
  btn('drive sq','BRAKE',{width:'92px',height:'70px',right:'124px',bottom:'24px',fontSize:'13px',background:'rgba(170,50,40,.55)'},{hold:'KeyS'});
  btn('drive','HB',{...S(50),right:'30px',bottom:'128px',fontSize:'12px'},{hold:'Space'});
  btn('drive','EXIT',{...S(50),right:'90px',bottom:'128px',fontSize:'11px'},{tapKey:'KeyE'});

  // ---- floating joystick (walking)
  const joy=mk('layer','tjoy');
  const ring=document.createElement('div'),knob=document.createElement('div');ring.className='ring';knob.className='knob';ui.appendChild(ring);ui.appendChild(knob);
  const idle=()=>{const r=joy.getBoundingClientRect();ring.style.left=knob.style.left=(80)+'px';ring.style.top=knob.style.top=(innerHeight-90)+'px';};
  let jid=null,jx=0,jy=0;const R=56;
  const setKeys=(dx,dy)=>{const th=.3*R;(dy<-th?down:up)('KeyW');(dy>th?down:up)('KeyS');(dx<-th?down:up)('KeyA');(dx>th?down:up)('KeyD');};
  joy.addEventListener('pointerdown',e=>{if(jid!==null)return;e.preventDefault();try{joy.setPointerCapture(e.pointerId);}catch(_){}jid=e.pointerId;jx=e.clientX;jy=e.clientY;
    ring.style.left=knob.style.left=jx+'px';ring.style.top=knob.style.top=jy+'px';});
  joy.addEventListener('pointermove',e=>{if(e.pointerId!==jid)return;let dx=e.clientX-jx,dy=e.clientY-jy;const l=Math.hypot(dx,dy);if(l>R){dx*=R/l;dy*=R/l;}
    knob.style.left=jx+dx+'px';knob.style.top=jy+dy+'px';setKeys(dx,dy);});
  const jend=e=>{if(e.pointerId!==jid)return;jid=null;setKeys(0,0);idle();};
  joy.addEventListener('pointerup',jend);joy.addEventListener('pointercancel',jend);

  // ---- camera drag / pinch zoom (whole screen below the buttons)
  const tc=mk('layer','tcam');const ptr=new Map();let pinch=0;
  tc.addEventListener('pointerdown',e=>{e.preventDefault();try{tc.setPointerCapture(e.pointerId);}catch(_){}ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(ptr.size===2){const [a,b]=[...ptr.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y);}
    tap('KeyQ_');});   // first touch unlocks audio (the game starts its engine sound on any keydown)
  tc.addEventListener('pointermove',e=>{const p=ptr.get(e.pointerId);if(!p)return;const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(ptr.size>=2){const [a,b]=[...ptr.values()];const d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch>0)cam.zoom=Math.max(.55,Math.min(2.2,cam.zoom*pinch/d));pinch=d;}
    else{cam.yaw-=dx*.0055;cam.pitch=Math.max(-.12,Math.min(1.25,cam.pitch+dy*.0045));cam.idle=0;}});
  const cend=e=>{ptr.delete(e.pointerId);pinch=0;};
  tc.addEventListener('pointerup',cend);tc.addEventListener('pointercancel',cend);
  ui.addEventListener('contextmenu',e=>e.preventDefault());
  // tc must sit under the buttons: move it to the front of the container
  ui.insertBefore(tc,ui.firstChild);

  // ---- mode switching (walking / driving / map open / loading)
  let mode='';
  setInterval(()=>{
    const loading=!!document.getElementById('loading');ui.style.display=loading?'none':'block';
    const bw=document.getElementById('bigWrap');const map=!!bw&&getComputedStyle(bw).display!=='none';
    const d=!!isDriving();const m=(d?'d':'w')+(map?'m':'');
    document.body.classList.toggle('walk',!d);document.body.classList.toggle('drv',d);document.body.classList.toggle('mapopen',map);
    if(m!==mode){mode=m;releaseAll();idle();}
  },120);
  idle();addEventListener('resize',idle);addEventListener('orientationchange',()=>setTimeout(idle,300));
  addEventListener('blur',releaseAll);
  return {tap,down,up};
}
