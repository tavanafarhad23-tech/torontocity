// Mixamo characters (Remy, Louise, James, Michelle) converted to small GLBs (meshopt, 512 px textures; *_ped = simplified for the crowd) and animated with the
// Mixamo clips directly (same skeleton, no retargeting): idle / walk / jog / run / sprint blended by speed.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clone as skClone} from 'three/addons/utils/SkeletonUtils.js';

import {loadHeroAssets,createHero,randomLook} from './hero.js';
import {loadMocap,animateMocap} from './mocap.js';

// 'hero' = the original hero (white tee, jeans, white sneakers: Hunyuan3D mesh + painted texture, hero.js / mocap.js); the others are the Mixamo characters.
export const CHAR_KINDS=['hero','james','brian','sophie','michelle','remy','louise'];
const CLIPS={idle:'anim/idle.fbx',walk:'anim/walk_std.fbx',jog:'anim/jog.fbx',run:'anim/run.fbx',sprint:'anim/sprint.fbx'};

export async function loadChars(base=''){
  const gl=new GLTFLoader();gl.setMeshoptDecoder(MeshoptDecoder);
  const models={};let heroAssets=null,mocap=null;
  const oldHero=(async()=>{try{[heroAssets,mocap]=await Promise.all([loadHeroAssets(base),loadMocap(base)]);}catch(e){console.warn('original hero failed',e);heroAssets=null;mocap=null;}})();
  await Promise.all([oldHero,...CHAR_KINDS.filter(k=>k!=='hero').flatMap(k=>['hero','ped'].map(async v=>{
    try{const g=await gl.loadAsync(base+'chars/'+k+'_'+v+'.glb');models[k+'_'+v]=g.scene;}catch(e){console.warn('char load failed',k,v,e);}}))]);
  const clips={};
  const fl=new FBXLoader();
  await Promise.all(Object.entries(CLIPS).map(async([n,u])=>{try{const o=await fl.loadAsync(base+u);const c=o.animations.reduce((a,b)=>(b.tracks.length>a.tracks.length?b:a),o.animations[0]);if(c&&c.tracks.length){c.name=n;c.tracks=c.tracks.filter(t=>!/\.scale$/.test(t.name));clips[n]=c;}}catch(e){console.warn('clip failed',n,e);}}));
  if(!clips.idle||!clips.idle.tracks.length){const w=clips.walk;if(w){const tr=w.tracks.map(t=>{const n=t.values.length/(t.getValueSize());const v=t.values.slice(0,t.getValueSize());return new t.constructor(t.name,[0,1],[...v,...v]);});clips.idle=new THREE.AnimationClip('idle',1,tr);console.warn('idle.fbx had no tracks: using a still frame of the walk clip as idle');}}
  return {models,clips,heroAssets,mocap};
}

const NOMINAL={walk:1.35,jog:3.2,run:5.4,sprint:7.4};

// Each exported model carries several copies of the bone hierarchy (one per skinned mesh: Hips, Hips_1 ...). The clips only name 'mixamorigHips', so per model kind we
// build clip variants that drive every copy, and scale the Hips position track to this skeleton's proportions (some Mixamo bodies are 2x the clip's size).
const PREP={};
function prep(assets,kind,variant,model){
  const key=kind+variant;if(PREP[key])return PREP[key];
  const names=[];let hipsY=0;model.traverse(o=>{if(o.isBone){names.push(o.name);if(/^mixamorig\d*Hips$/.test(o.name)&&!hipsY)hipsY=o.position.y;}});
  const byBase=new Map();for(const n of names){const b=n.replace(/_\d+$/,'').replace(/^mixamorig\d+/,'mixamorig');if(!byBase.has(b))byBase.set(b,[]);byBase.get(b).push(n);}
  const f=hipsY>1?hipsY/95.4:1,clips={};
  for(const [cn,c] of Object.entries(assets.clips)){const tr=[];
    for(const t of c.tracks){const dot=t.name.lastIndexOf('.'),node=t.name.slice(0,dot),prop=t.name.slice(dot);
      const list=byBase.get(node)||[node];
      let vals=t.values;if(node==='mixamorigHips'&&prop==='.position'){vals=new Float32Array(t.values.length);for(let i=0;i<vals.length;i++)vals[i]=t.values[i]*f;}
      for(const nn of list)tr.push(new t.constructor(nn+prop,t.times,vals));}
    clips[cn]=new THREE.AnimationClip(cn,c.duration,tr);}
  return PREP[key]={clips,s:hipsY>1?.97/(hipsY*.01):1};
}

export function createChar(assets,{ped=false,kind='remy',scale=1,tint=null}={}){
  if(kind==='hero'){
    if(assets.heroAssets&&assets.mocap){const h=createHero(assets.heroAssets,{ped,scale:.93*scale,...(ped?randomLook(Math.random):{})});h.isOld=true;h.lib=assets.mocap;h.ready=true;h.kind='hero';h.ped=ped;return h;}
    kind='james';   // original hero files missing
  }
  const src=assets.models[kind+(ped?'_ped':'_hero')]||assets.models[kind+'_hero']||assets.models[kind+'_ped'];
  const group=new THREE.Group();
  if(!src)return {group,ready:false};
  const model=skClone(src);const P=prep(assets,kind,ped?'p':'h',model);model.rotation.y=Math.PI;model.scale.setScalar(scale*P.s);group.add(model);   // Mixamo faces +z, the game faces -z
  const mats=new Map();
  model.traverse(o=>{if(!o.isMesh)return;o.castShadow=!ped;o.receiveShadow=false;o.frustumCulled=true;
    if(tint!==null){const m=o.material.clone();m.color.setHex(tint);o.material=m;}
    // glossy / flat look: Standard with no env -> make it Lambert-like so it matches the city lighting
    const m=o.material;if(m&&m.isMeshStandardMaterial){m.roughness=1;m.metalness=0;m.envMapIntensity=.3;m.emissive=new THREE.Color(0x222226);m.emissiveMap=m.map||null;m.emissiveIntensity=.35;}});
  const mixer=new THREE.AnimationMixer(model);const act={};
  for(const [n,c] of Object.entries(P.clips)){const a=mixer.clipAction(c);a.setEffectiveWeight(0);a.play();a.time=Math.random()*c.duration;act[n]=a;}
  return {group,model,mixer,act,ready:true,kind,ped,sp:0};
}

// blend weights from the ground speed (m/s)
export function animateChar(h,dt,speed,turn=0){
  if(!h.ready)return;
  if(h.isOld){animateMocap(h,h.lib,dt,Math.max(0,speed),turn,h.mesh&&h.mesh.parent?h.mesh.parent.scale.x:.93);return;}
  const s=Math.max(0,speed),A=h.act;h.sp+=(s-h.sp)*Math.min(1,dt*6);const v=h.sp;
  const w={idle:0,walk:0,jog:0,run:0,sprint:0};
  if(v<.15)w.idle=1;
  else if(v<1.6){const t=(v-.15)/1.45;w.idle=1-t;w.walk=t;}
  else if(v<3.4){const t=(v-1.6)/1.8;w.walk=1-t;w.jog=t;}
  else if(v<6){const t=(v-3.4)/2.6;w.jog=1-t;w.run=t;}
  else if(v<7.4){const t=(v-6)/1.4;w.run=1-t;w.sprint=t;}
  else w.sprint=1;
  for(const n in A){const a=A[n];a.setEffectiveWeight(w[n]||0);if(n!=='idle'&&NOMINAL[n])a.timeScale=Math.max(.55,Math.min(1.6,v/NOMINAL[n]));else a.timeScale=1;}
  h.mixer.update(dt);
}
