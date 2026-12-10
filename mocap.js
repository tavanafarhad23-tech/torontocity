// Motion capture playback: Mixamo clips are retargeted ONCE onto the hero skeleton (direction-based),
// stored as pose tables, and blended by speed at runtime (cheap for any number of characters).
import * as THREE from 'three';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {B,J} from './hero.js';

const SRC={root:['Hips','Spine'],spine:['Spine','Spine2'],chest:['Spine2','Neck'],neck:['Neck','Head'],head:['Head','HeadTop_End']};
for(const [s,n] of[['L','Left'],['R','Right']]){
  Object.assign(SRC,{['upperArm'+s]:[n+'Arm',n+'ForeArm'],['forearm'+s]:[n+'ForeArm',n+'Hand'],['hand'+s]:[n+'Hand',n+'HandMiddle1'],
    ['thigh'+s]:[n+'UpLeg',n+'Leg'],['shin'+s]:[n+'Leg',n+'Foot'],['foot'+s]:[n+'Foot',n+'ToeBase']});
}
const ORDER=B.map(b=>b[0]);
const PARENT={},REST={};
for(const [name,parent,joint,tail] of B){PARENT[name]=parent;REST[name]=new THREE.Vector3(tail[0]-joint[0],tail[1]-joint[1],tail[2]-joint[2]).normalize();}

// small corrections so the Mixamo motion fits this narrower, longer-necked body (x: arm adduction, z: head lift)
const ADJ={upperArmL:[-.20,0],upperArmR:[.20,0],forearmL:[-.10,0],forearmR:[.10,0],neck:[0,-.10],head:[0,-.18]};
function twistTo(qm,d,latTarget){
  const lat=new THREE.Vector3(1,0,0).applyQuaternion(qm);
  const a=lat.clone().sub(d.clone().multiplyScalar(lat.dot(d)));
  const b=latTarget.clone().sub(d.clone().multiplyScalar(latTarget.dot(d)));
  if(a.lengthSq()<1e-8||b.lengthSq()<1e-8)return qm;
  a.normalize();b.normalize();
  const ang=Math.atan2(d.dot(new THREE.Vector3().crossVectors(a,b)),a.dot(b));
  return new THREE.Quaternion().setFromAxisAngle(d,ang).multiply(qm);
}

// source: function name -> world position (Vector3) ; returns {name: local quaternion}
function retargetPose(pos){
  const qMesh={},out={};
  const lat={root:pos('LeftUpLeg').clone().sub(pos('RightUpLeg')),
             spine:pos('LeftArm').clone().sub(pos('RightArm')),chest:pos('LeftArm').clone().sub(pos('RightArm'))};
  for(const name of ORDER){
    const parent=PARENT[name];const pq=parent?qMesh[parent]:new THREE.Quaternion();
    const [a,b]=SRC[name];
    const d=pos(b).clone().sub(pos(a)).normalize();
    const adj=ADJ[name];if(adj){d.x+=adj[0];d.z+=adj[1];d.normalize();}
    const dir0=REST[name].clone().applyQuaternion(pq);
    let qm=new THREE.Quaternion().setFromUnitVectors(dir0,d).multiply(pq);
    if(lat[name])qm=twistTo(qm,d,lat[name]);
    out[name]=pq.clone().invert().multiply(qm);
    qMesh[name]=qm;
  }
  return out;
}

const NF=60;   // samples per cycle
export async function loadMocap(basePath=''){
  const fl=new FBXLoader();
  const files={idle:'anim/idle.fbx',walk:'anim/walk_std.fbx',jog:'anim/jog.fbx',run:'anim/run.fbx',sprint:'anim/sprint.fbx'};
  const fbx={};
  for(const k in files)fbx[k]=await fl.loadAsync(basePath+files[k]);
  const root=fbx.jog;                                     // the source skeleton we pose
  const find=n=>root.getObjectByName('mixamorig'+n)||root.getObjectByName('mixamorig:'+n);
  const bones={};for(const n of new Set(Object.values(SRC).flat().concat(['LeftUpLeg','RightUpLeg','LeftArm','RightArm','Hips'])))bones[n]=find(n);
  for(const n in bones)if(!bones[n])throw new Error('missing source bone '+n);
  const mixer=new THREE.AnimationMixer(root);
  const acts={};
  const clipOf=k=>fbx[k].animations.reduce((a,b)=>b.tracks.length>a.tracks.length?b:a);
  for(const k in fbx){const a=mixer.clipAction(clipOf(k),root);a.play();a.paused=true;a.setEffectiveWeight(0);acts[k]={a,T:clipOf(k).duration};}
  const tmp=new THREE.Vector3(),posCache={};
  const getPos=n=>{if(!posCache[n])posCache[n]=new THREE.Vector3();bones[n].getWorldPosition(posCache[n]);return posCache[n];};
  const sample=(k,t)=>{for(const j in acts)acts[j].a.setEffectiveWeight(j===k?1:0);acts[k].a.time=t;mixer.update(0);root.updateMatrixWorld(true);};
  // reference hips height (idle) -> scale source to my skeleton
  sample('idle',0);const hipsRef=getPos('Hips').clone();const ratio=J.root[1]/hipsRef.y;
  const lib={clips:{},ratio};
  const toe=find('LeftToeBase');
  for(const k in acts){
    const clip=clipOf(k);
    let T=clip.duration;if(!(T>0.05)){T=0;for(const tr of clip.tracks)T=Math.max(T,tr.times[tr.times.length-1]);}
    // left-foot forward/back oscillation relative to hips -> gait cycles in this clip
    const NS=240,zs=[],ys=[];
    for(let i=0;i<NS;i++){sample(k,i/NS*T*.999);const tp=new THREE.Vector3();toe.getWorldPosition(tp);zs.push(tp.z-getPos('Hips').z);ys.push(tp.y);}
    const zmax=Math.max(...zs),zmin=Math.min(...zs),amp=zmax-zmin;
    const peaks=[];
    if(k!=='idle')for(let i=0;i<NS;i++){const p=zs[(i+NS-1)%NS],n=zs[(i+1)%NS];if(zs[i]>=p&&zs[i]>n&&zs[i]>zmin+.6*amp&&(!peaks.length||i-peaks[peaks.length-1]>NS/(T*8)))peaks.push(i);}
    const n=Math.max(1,peaks.length),Tc=T/n,t0=peaks.length?peaks[0]/NS*T:0;
    // ground speed = how fast the planted foot slides backwards under the hips
    const ymin=Math.min(...ys),dtS=T/NS;let sum=0,cnt=0;
    for(let i=0;i<NS;i++){if(ys[i]<ymin+.05*hipsRef.y){const d=(zs[(i+NS-1)%NS]-zs[(i+1)%NS])/(2*dtS);if(d>0){sum+=d;cnt++;}}}
    const stanceSpeed=cnt?sum/cnt*ratio:0;
    const frames=[],offs=[];
    for(let i=0;i<NF;i++){
      sample(k,((t0+i/NF*Tc)%T)*.999);
      frames.push(retargetPose(getPos));
      const h=getPos('Hips');offs.push(new THREE.Vector3((h.x-hipsRef.x)*ratio,(h.y-hipsRef.y)*ratio,0));
    }
    lib.clips[k]={T:Tc,cycles:n,frames,offs,peak:0,range:amp*ratio,speed:k==='idle'?0:stanceSpeed,dbg:clip.tracks.length+' tracks dur='+clip.duration.toFixed(2)+' name='+clip.name};
  }
  return lib;
}

const SPD={walk:1.25,jog:2.9,run:4.4,sprint:6.4};   // ground speed (m/s) each mocap clip matches
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const qa=new THREE.Quaternion(),qb=new THREE.Quaternion(),qc=new THREE.Quaternion();
const poseAt=(clip,phase,name,out)=>{
  const f=((phase%1)+1)%1*NF;const i=Math.floor(f)%NF,j=(i+1)%NF,t=f-Math.floor(f);
  out.copy(clip.frames[i][name]).slerp(clip.frames[j][name],t);return out;
};

// Hero instance state: h.phase (0..1 gait cycle), h.t
export function animateMocap(h,lib,dt,speed,turn=0,scale=.93){
  h.t=(h.t||0)+dt;
  const C=lib.clips;
  const order=['walk','jog','run','sprint'];
  const v={};for(const k of order)v[k]=SPD[k];                   // world m/s each clip represents
  // blend weights by speed
  const w={idle:0,walk:0,jog:0,run:0,sprint:0};
  if(speed<=v.walk){const t=sstep(.04,.7,speed/v.walk);w.walk=t;w.idle=1-t;}
  else if(speed>=v.sprint){w.sprint=1;}
  else{for(let i=0;i<order.length-1;i++){const a=order[i],b=order[i+1];if(speed>=v[a]&&speed<=v[b]){const t=sstep(0,1,(speed-v[a])/(v[b]-v[a]));w[a]=1-t;w[b]=t;break;}}}
  // shared gait phase: advance by distance / blended cycle length
  let cyc=0,ws=0;for(const k of order)if(w[k]>0){cyc+=w[k]*(C[k].T*v[k]);ws+=w[k];}
  cyc=ws>0?cyc/ws:C.walk.T*v.walk;
  h.phase=((h.phase||0)+(speed>.04?speed*dt/Math.max(cyc,.3):0))%1;
  const idlePhase=(h.t/C.idle.T)%1;
  // accumulate pose
  const names=ORDER;
  let total=0;const acc={};const off=new THREE.Vector3();
  const add=(k,phase,wt)=>{
    if(wt<=0)return;total+=wt;
    const clip=C[k];const ph=k==='idle'?phase:phase+clip.peak;       // align left-foot-forward at phase 0
    for(const n of names){
      poseAt(clip,ph,n,qa);
      if(!acc[n])acc[n]=qa.clone();else acc[n].slerp(qa,wt/total);
    }
    // hips offset
    const f=((ph%1)+1)%1*NF;const i=Math.floor(f)%NF,j=(i+1)%NF,t=f-Math.floor(f);
    const o=clip.offs[i].clone().lerp(clip.offs[j],t);
    if(total===wt)off.copy(o);else off.lerp(o,wt/total);
  };
  add('idle',idlePhase,w.idle);
  for(const k of order)add(k,h.phase,w[k]);
  for(const n of names)h.bones[n].quaternion.copy(acc[n]);
  h.bones.root.position.set(off.x,h.rest.rootY+off.y,0);
  // banking into turns (small)
  if(turn){qb.setFromAxisAngle(new THREE.Vector3(0,0,1),clamp(-turn*.03,-.15,.15)*clamp(speed/3,0,1));h.bones.root.quaternion.multiply(qb);}
}
