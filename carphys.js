// Car dynamics (slip-based, still arcade-friendly) + exhaust / tyre smoke particles.
import * as THREE from 'three';

// surface grip: tyre friction coefficient and extra rolling resistance (m/s2)
export const WET={k:0};
export const SURF={asphalt:{mu:1.0,roll:0},kerb:{mu:.85,roll:.6},grass:{mu:.55,roll:3.2}};

export const ENGINE={sedan:{cyl:4,idle:850,red:6200},hatch:{cyl:4,idle:900,red:6600},suv:{cyl:6,idle:800,red:5800},pickup:{cyl:8,idle:700,red:5000},sports:{cyl:6,idle:900,red:7400}};
const GF=[1,1.5,1.32,1.17,1.04,.94,.86],GT=[0,.26,.44,.61,.76,.89,1.0];   // per-gear torque factor and top-speed share (6 gears)

export function surfaceAt(city,x,z){
  const n=city.nearest(x,z,r=>r.drive||r.type==='footway'||r.type==='path'||r.type==='cycleway'||r.type==='pedestrian');
  if(!n)return 'grass';
  const half=n.road.w/2;
  if(n.d<half+.6)return 'asphalt';
  if(n.d<half+3.2)return 'kerb';
  return 'grass';
}

// one physics step for the car the player drives. c: {x,z,th,vel:{x,z},yaw,steer,thr,brk,v}
export function stepCar(c,inp,dt,surf){
  const P=c.spec.phys,S0=SURF[surf]||SURF.asphalt,S={mu:S0.mu*(1-.33*WET.k),roll:S0.roll};
  if(!c.vel){c.vel={x:0,z:0};c.yaw=0;c.thr=0;c.brk=0;c.pitch=0;c.roll=0;c.pv=0;c.rv=0;c.axF=0;c.ayF=0;c.slip=0;c.locked=0;c.gear=1;c.rpm=900;c.shiftT=0;}
  if(c.nitro===undefined){c.nitro=1;c.spin=0;}
  const fx=-Math.sin(c.th),fz=-Math.cos(c.th),rx=Math.cos(c.th),rz=-Math.sin(c.th);
  let vf=c.vel.x*fx+c.vel.z*fz,vl=c.vel.x*rx+c.vel.z*rz;
  // smoothed pedals (no instant full power / full brake)
  const gasIn=inp.gas?1:0,brkIn=inp.brake?1:0;
  c.thr+=(gasIn-c.thr)*Math.min(1,dt*(gasIn>c.thr?4.5:9));
  c.brk+=(brkIn-c.brk)*Math.min(1,dt*(brkIn>c.brk?7:12));
  const reverse=brkIn&&vf<.6&&!gasIn;          // brake pedal when (almost) stopped = reverse gear
  const wantsBrake=(brkIn&&vf>.6)||(gasIn&&vf<-.6);
  let ax=0;
  // ---- 6-speed automatic: gear from speed, torque falls off inside each gear, short torque cut + jolt on every shift ----
  if(c.gear===undefined){c.gear=1;c.rpm=900;c.shiftT=0;}
  const eng=ENGINE[c.ctype]||ENGINE.sedan,top=gg=>P.vmax*GT[gg];let shift=0;
  if(c.shiftT>0)c.shiftT-=dt;
  if(vf<-.5||(c.gear===0&&vf<.5&&!gasIn)){c.gear=0;}      // reverse; pressing gas while (almost) stopped or rolling back selects drive again
  else{
    if(c.gear===0)c.gear=1;
    if(c.shiftT<=0){
      if(c.gear<6&&vf>top(c.gear)*.93&&gasIn){c.gear++;c.shiftT=.2;shift=1;}
      else if(c.gear>1&&vf<top(c.gear-1)*.6){c.gear--;c.shiftT=.14;shift=-1;}
    }
  }
  const cut=c.shiftT>0?.12:1;
  const dm=Math.max(0,1-.55*(c.dmg||0)),dead=(c.dmg||0)>.97;
  // nitro (Shift): +75 % pull and a higher top speed while the tank lasts; the tank refills slowly, faster while sliding
  const nitroOn=!!(inp.nitro&&c.nitro>.02&&gasIn&&vf>3&&!dead&&c.gear>0);
  c.nitro=nitroOn?Math.max(0,c.nitro-dt*.22):Math.min(1,c.nitro+dt*(c.slip>2.4?.12:.035));
  if(gasIn&&vf>-.6&&c.gear>0){const gtop=top(c.gear)*1.05*(nitroOn?1.3:1);
    ax+=(dead?0:c.thr)*P.acc*GF[c.gear]*dm*Math.max(0,1-Math.pow(Math.max(0,vf)/gtop,2.3))*cut*Math.min(1,.45+S.mu*.55)*(nitroOn?1.75:1);}
  {const ratio=c.gear===0?Math.abs(vf)/7:Math.abs(vf)/top(c.gear);
   let tgt=eng.idle+(eng.red-eng.idle)*Math.min(1,ratio*.95);
   if(c.gear===1&&Math.abs(vf)<3)tgt=Math.max(tgt,eng.idle+c.thr*(eng.red-eng.idle)*.5);       // clutch slip: revs rise with throttle
   if(c.shiftT>0)tgt=c.rpm*.86;
   c.rpm+=(tgt-c.rpm)*Math.min(1,dt*(c.shiftT>0?9:14));c.rpm=Math.max(eng.idle*.9,Math.min(eng.red*1.02,c.rpm));}
  if(reverse)ax-=Math.min(4.6,P.acc*.55)*Math.max(0,1+vf/9)*Math.min(1,c.brk*1.3);
  // braking: ramps in smoothly, limited by tyre grip, ABS-like unless handbrake
  let bforce=0;
  if(wantsBrake){const ramp=brkIn?c.brk:Math.min(1,c.thr);bforce=P.brake*ramp*S.mu;}
  if(inp.hand)bforce+=Math.min(9,Math.abs(vf)*3)*S.mu;
  if(!gasIn&&!brkIn&&!inp.hand)bforce+=(.9+Math.abs(vf)*.07);      // engine braking + rolling resistance
  bforce+=S.roll+(.0009*vf*vf);                                    // surface drag + air drag
  const sgn=Math.sign(vf)||1;const maxB=Math.abs(vf)/dt;
  ax-=sgn*Math.min(bforce,maxB);
  vf+=ax*dt;
  // ---- steering: speed-sensitive, smooth ----
  const want=inp.steer;                                            // -1..1 (left positive)
  const lim=P.steer/(1+Math.abs(vf)*P.steerSpeed*1.15);
  c.steer+=(want*lim-c.steer)*Math.min(1,dt*(want?6:9));
  // ---- yaw: bicycle model, limited by tyre grip (understeer when pushing too hard) ----
  let yawT=vf*Math.tan(c.steer)/P.L;
  if((c.dmg||0)>.35){c.pullSign=c.pullSign||(Math.random()<.5?-1:1);yawT+=c.pullSign*((c.dmg||0)-.35)*.09*Math.min(1,Math.abs(vf)/10);}   // damaged steering pulls to one side
  const g=9.81,gr=(P.grip||1.2)*(1+Math.min(.45,Math.abs(vf)/90)),muF=S.mu*gr*1.05,slideAssist=(gasIn&&Math.abs(vf)>16&&Math.abs(c.steer)>.12)?.88:1,muR=S.mu*gr*(inp.hand?.42:slideAssist);   // grip grows with speed (downforce); full throttle in a hard corner lets the rear step out a little
  const aLatWant=Math.abs(vf*yawT);const aMax=muF*g;
  if(aLatWant>aMax)yawT*=aMax/aLatWant;
  if(inp.hand&&Math.abs(vf)>4)yawT*=1.45;
  c.yaw+=(yawT-c.yaw)*Math.min(1,dt*(9+Math.abs(vf)*.1));
  // ---- rotate: world velocity stays, the car turns under it -> sideways slip appears when the tyres can't follow ----
  const wvx=fx*vf+rx*vl,wvz=fz*vf+rz*vl;
  c.th+=(c.yaw+(c.spin||0))*dt;c.spin=(c.spin||0)*Math.exp(-dt*2.2);   // spin = extra rotation from crash impulses, decays
  const nfx=-Math.sin(c.th),nfz=-Math.cos(c.th),nrx=Math.cos(c.th),nrz=-Math.sin(c.th);
  vf=wvx*nfx+wvz*nfz;vl=wvx*nrx+wvz*nrz;
  // ---- lateral grip: kill sideways velocity, limited by rear grip -> slides when over the limit ----
  const maxDv=muR*g*dt*1.15;
  const lim2=Math.max(maxDv,Math.abs(vl)*Math.min(1,dt*3.5*muR));
  vl+=Math.max(-lim2,Math.min(lim2,-vl));
  c.slip=Math.abs(vl);
  c.vel.x=nfx*vf+nrx*vl;c.vel.z=nfz*vf+nrz*vl;
  c.x+=c.vel.x*dt;c.z+=c.vel.z*dt;
  c.v=vf;
  // ---- body motion: damped springs for pitch (brake dive / accel squat) and roll (cornering) ----
  const ayLat=vf*c.yaw;
  c.axF+=(ax-c.axF)*Math.min(1,dt*9);c.ayF+=(ayLat-c.ayF)*Math.min(1,dt*9);
  if(shift>0)c.pv+=.55*(.4+c.thr*.6);else if(shift<0)c.pv-=.3;
  const pT=-c.axF*.0042,rT=-c.ayF*.0055*(1+P.roll*40);
  c.pv+=((pT-c.pitch)*70-c.pv*9)*dt;c.pitch+=c.pv*dt;
  c.rv+=((rT-c.roll)*60-c.rv*8)*dt;c.roll+=c.rv*dt;
  return {ax,shift,wantsBrake,reverse,nitro:nitroOn,sliding:c.slip>2.2||(inp.hand&&Math.abs(vf)>5)};
}

// ---------------- particles ----------------
export class Smoke{
  constructor(scene,max=140){
    const cv=document.createElement('canvas');cv.width=cv.height=64;const g=cv.getContext('2d');
    const gr=g.createRadialGradient(32,32,2,32,32,31);gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(.5,'rgba(255,255,255,.4)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);
    this.tex=new THREE.CanvasTexture(cv);this.tex.colorSpace=THREE.SRGBColorSpace;
    this.p=[];this.free=[];this.scene=scene;
    for(let i=0;i<max;i++){const m=new THREE.SpriteMaterial({map:this.tex,transparent:true,depthWrite:false,opacity:0,color:0xdddddd,fog:true});const s=new THREE.Sprite(m);s.visible=false;scene.add(s);
      const o={s,m,life:0,max:1,vx:0,vy:0,vz:0,size:.3,grow:1,op:.4};this.p.push(o);this.free.push(o);}
    this.acc=0;
  }
  emit(x,y,z,vx,vy,vz,{size=.2,grow=1.2,life=1.1,op=.35,color=0xcfcfcf}={}){
    const o=this.free.pop();if(!o)return;o.life=life;o.max=life;o.vx=vx;o.vy=vy;o.vz=vz;o.size=size;o.grow=grow;o.op=op;
    o.s.position.set(x,y,z);o.s.scale.setScalar(size);o.m.color.set(color);o.m.opacity=op;o.s.visible=true;
  }
  update(dt){
    for(const o of this.p){if(o.life<=0)continue;o.life-=dt;
      if(o.life<=0){o.s.visible=false;o.m.opacity=0;this.free.push(o);continue;}
      const k=1-o.life/o.max;o.s.position.x+=o.vx*dt;o.s.position.y+=o.vy*dt;o.s.position.z+=o.vz*dt;
      o.vx*=1-dt*1.2;o.vz*=1-dt*1.2;o.vy+=dt*.25;
      o.s.scale.setScalar(o.size+o.grow*k);o.m.opacity=o.op*(1-k)*Math.min(1,k*8);}
  }
}
