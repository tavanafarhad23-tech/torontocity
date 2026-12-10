// Quality presets, dynamic resolution and the F3 performance overlay.
//  F3 or V = show/hide stats   F4 or G = cycle quality (Auto > Low > Medium > High > Ultra)   (choice is remembered)
export const PRESETS={
  low:  {maxW:1280,load:800, label:'Low',   scale:.62,shadow:0,   lamps:2,beams:0,lod:50, hide:110,trees:110,post:0},
  med:  {maxW:1700,load:1300,label:'Medium',scale:.82,shadow:1024,lamps:4,beams:3,lod:70, hide:150,trees:150,post:1},
  high: {maxW:2560,load:2000,label:'High',  scale:1,  shadow:2048,lamps:8,beams:6,lod:90, hide:210,trees:220,post:2},
  ultra:{maxW:2560,load:2600,label:'Ultra', scale:1,  shadow:4096,lamps:8,beams:6,lod:130,hide:300,trees:320,post:2}
};
const ORDER=['auto','low','med','high','ultra'];

export function initQuality({renderer,getExtra,onApply}){
  let name='auto';try{const s=localStorage.getItem('toronto_quality');if(ORDER.includes(s))name=s;else if(matchMedia('(pointer:coarse)').matches)name='low';}catch(e){}
  try{const m=/[?&]quality=(auto|low|med|high|ultra)/.exec(location.search);if(m){name=m[1];localStorage.setItem('toronto_quality',name);}}catch(e){}
  const q={name,dyn:1,preset:PRESETS.high,fps:60,ms:16,show:/[?&]fps=1/.test(location.search)};
  const el=document.createElement('div');
  el.style.cssText='position:absolute;right:10px;top:46px;font:12px/1.45 Consolas,monospace;color:#9dffb0;background:rgba(0,0,0,.55);padding:6px 9px;border-radius:6px;pointer-events:none;display:'+(q.show?'block':'none')+';white-space:pre;z-index:15';
  document.getElementById('wrap').appendChild(el);
  // GPU class from the WebGL renderer string: phones/iGPUs/Apple/Intel start lower in Auto (a MacBook ran at 15 fps with everything on High)
  const gpuClass=()=>{try{const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info'),s=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'';
    if(matchMedia('(pointer:coarse)').matches||/Mali|Adreno|PowerVR|SwiftShader|llvmpipe/i.test(s))return 0;
    if(/Intel|Apple|Iris|UHD|Vega|Radeon\(TM\) Graphics|Microsoft Basic/i.test(s)&&!/RTX|GTX|Arc A/i.test(s))return 1;return 2;}catch(e){return 1;}};
  const LADDER=['low','med','high'];let step=Math.min(2,gpuClass()),stepped=false;q.gpu=step;
  const apply=()=>{q.preset=q.name==='auto'?PRESETS[LADDER[step]]:PRESETS[q.name];if(q.name!=='auto')q.dyn=1;onApply(q.preset,q);};
  let acc=0,frames=0,cool=3;
  q.scale=()=>q.preset.scale*q.dyn;
  q.tick=(dt)=>{
    acc+=dt;frames++;
    if(acc>=1){q.fps=frames/acc;q.ms=1000*acc/frames;acc=0;frames=0;cool-=1;
      if(q.name==='auto'&&cool<=0){   // dynamic resolution: back off quickly, recover slowly
        if(q.fps<48&&q.dyn>.65){q.dyn=Math.max(.65,q.dyn-.1);cool=2;onApply(q.preset,q);}
        else if(q.fps<34&&step>0){step--;stepped=true;q.dyn=.9;cool=4;apply();}                 // already at the lowest resolution step: drop a whole quality level
        else if(q.fps>58&&q.dyn<1){q.dyn=Math.min(1,q.dyn+.05);cool=4;onApply(q.preset,q);}
        else if(q.fps>58&&q.dyn>=1&&!stepped&&step<Math.min(2,q.gpu+0)&&(q.up=(q.up||0)+1)>=12){q.up=0;step++;apply();}}
      if(q.show){const i=renderer.info,x=getExtra?getExtra():'';
        el.textContent='FPS '+q.fps.toFixed(0)+'  ('+q.ms.toFixed(1)+' ms)\nquality: '+(q.name==='auto'?'Auto > '+q.preset.label:q.preset.label)+'  res '+(q.scale()*100).toFixed(0)+'%\ndraw calls '+i.render.calls+'\ntriangles '+(i.render.triangles/1000).toFixed(0)+'k\n'+x;}}
  };
  addEventListener('keydown',e=>{
    if(e.code==='F3'||e.code==='KeyV'){e.preventDefault();q.show=!q.show;el.style.display=q.show?'block':'none';}
    if(e.code==='F4'||e.code==='KeyG'){e.preventDefault();q.name=ORDER[(ORDER.indexOf(q.name)+1)%ORDER.length];try{localStorage.setItem('toronto_quality',q.name);}catch(err){}apply();}
  });
  q.apply=apply;
  return q;
}
