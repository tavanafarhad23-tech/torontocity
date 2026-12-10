// Post-processing chain: scene -> GTAO (ambient occlusion) -> bloom -> tone mapping/sRGB.  Created once, switched by quality level.
import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';

export function initPost({renderer,scene,camera,width,height}){
  const rt=new THREE.WebGLRenderTarget(width,height,{type:THREE.HalfFloatType,samples:4});
  const composer=new EffectComposer(renderer,rt);
  composer.addPass(new RenderPass(scene,camera));
  let gtao=null;
  try{gtao=new GTAOPass(scene,camera,width,height);gtao.blendIntensity=.9;
    if(gtao.updateGtaoMaterial)gtao.updateGtaoMaterial({radius:1.1,distanceExponent:1.6,thickness:1.2,scale:1.1,samples:12,distanceFallOff:1,screenSpaceRadius:false});
    // keep soft transparent things (smoke sprites, light cones, rain) out of the AO depth/normal pass: they otherwise show up as dark hard-edged squares
    gtao.overrideVisibility=function(){const cache=this._visibilityCache;this.scene.traverse(o=>{cache.set(o,o.visible);
      if(o.isPoints||o.isLine||o.isSprite||(o.material&&!Array.isArray(o.material)&&o.material.transparent&&o.material.depthWrite===false))o.visible=false;});};
    composer.addPass(gtao);}catch(e){console.warn('GTAO unavailable',e);gtao=null;}
  const bloom=new UnrealBloomPass(new THREE.Vector2(width,height),.36,.45,1.05);composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const P={composer,gtao,bloom,level:0,
    setSize(w,h){composer.setSize(w,h);},
    setLevel(l){P.level=l;if(gtao)gtao.enabled=l>=2;bloom.enabled=l>=1;
      renderer.toneMapping=l>=1?THREE.ACESFilmicToneMapping:THREE.NoToneMapping;renderer.toneMappingExposure=1.05;},
    render(){if(P.level>0)composer.render();else renderer.render(scene,camera);}
  };
  return P;
}
