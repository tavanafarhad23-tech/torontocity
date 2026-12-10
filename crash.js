// Car-to-car collisions (3 circles per car, impulse + spin), "dynamic" cars that slide after being hit, wall hits.
// Cars are never allowed to overlap: they are pushed apart every frame, and cars that are hit hard start sliding with their own velocity.
export const MASS={sedan:1400,hatch:1100,suv:1900,pickup:2100,sports:1300};
const mass=c=>(MASS[c.ctype]||1400)*(c.type==='parked'?1.35:1);

export function circlesOf(c){
  const L=Math.max(0,c.spec.len/2-.75),r=c.spec.wid/2+.03,fx=-Math.sin(c.th),fz=-Math.cos(c.th);
  return [[c.x-fx*L,c.z-fz*L,r],[c.x,c.z,r],[c.x+fx*L,c.z+fz*L,r]];
}
export function getVel(c){
  if(c.type==='player'&&c.vel)return c.vel;
  if(c.dyn)return {x:c.dyn.vx,z:c.dyn.vz};
  if(c.type==='ai'){const fx=-Math.sin(c.th),fz=-Math.cos(c.th);return {x:fx*c.v,z:fz*c.v};}
  return {x:0,z:0};
}
function toDyn(c){
  if(c.type==='dyn'||c.type==='player')return;
  const v=getVel(c);c.was=c.type;c.type='dyn';c.dyn={vx:v.x,vz:v.z,w:0};c.v=0;
}
function addVel(c,dvx,dvz,dw){
  if(c.type==='player'){c.vel.x+=dvx;c.vel.z+=dvz;c.yaw=(c.yaw||0)+dw;return;}
  toDyn(c);c.dyn.vx+=dvx;c.dyn.vz+=dvz;c.dyn.w+=dw;
}
function shift(c,mx,mz){
  c.x+=mx;c.z+=mz;
  if(c.type==='ai'){c.bl=c.bl||{x:0,z:0};c.bl.x+=mx;c.bl.z+=mz;}
  if(c.g)c.g.position.set(c.x,c.g.position.y,c.z);
}

export function resolveCars(cars,fx){
  const n=cars.length;
  for(let i=0;i<n;i++){const a=cars[i];
    for(let j=i+1;j<n;j++){const b=cars[j];
      if(a.type==='parked'&&b.type==='parked')continue;
      const dx=a.x-b.x,dz=a.z-b.z,reach=(a.spec.len+b.spec.len)/2+.8;
      if(dx>reach||dx<-reach||dz>reach||dz<-reach)continue;
      const ca=circlesOf(a),cb=circlesOf(b);let best=0,nx=0,nz=0,px=0,pz=0;
      for(const p of ca)for(const q of cb){const ex=p[0]-q[0],ez=p[1]-q[1],d=Math.hypot(ex,ez),pen=p[2]+q[2]-d;
        if(pen>best&&d>1e-4){best=pen;nx=ex/d;nz=ez/d;px=(p[0]+q[0])/2;pz=(p[1]+q[1])/2;}}
      if(best<=0)continue;
      const ma=mass(a),mb=mass(b),ia=1/ma,ib=1/mb,sum=ia+ib;
      const corr=Math.min(best,.4);
      shift(a,nx*corr*(ia/sum),nz*corr*(ia/sum));shift(b,-nx*corr*(ib/sum),-nz*corr*(ib/sum));
      const va=getVel(a),vb=getVel(b),rel=(va.x-vb.x)*nx+(va.z-vb.z)*nz;
      if(rel<-.15){
        const vn=-rel;
        if(vn>((a.type!=='player'&&b.type!=='player'&&a.type!=='dyn'&&b.type!=='dyn')?3.8:1.1)){   // traffic scraping parked cars / each other only pushes them apart; real impacts need real speed
          const e=.22,J=-(1+e)*rel/sum;
          const dax=nx*J*ia,daz=nz*J*ia,dbx=-nx*J*ib,dbz=-nz*J*ib;
          const ra={x:px-a.x,z:pz-a.z},rb={x:px-b.x,z:pz-b.z},k=.7/1.9;
          addVel(a,dax,daz,(dax*ra.z-daz*ra.x)*k);addVel(b,dbx,dbz,(dbx*rb.z-dbz*rb.x)*k);
          if(fx.onImpact)fx.onImpact(a,b,{x:px,z:pz},vn,{x:nx,z:nz});
        }else if(a.type!=='player'&&b.type!=='player'){ /* gentle bump between traffic / parked cars: positional push only */ }
      }
    }
  }
}

export function updateDyn(c,dt,city,fx){
  const d=c.dyn;if(!d)return;
  const sp=Math.hypot(d.vx,d.vz);
  if(sp>0){const dec=Math.min(sp,(5.2+.12*sp)*dt);d.vx-=d.vx/sp*dec;d.vz-=d.vz/sp*dec;}
  d.w*=Math.exp(-dt*(2.0+.06*sp));
  c.x+=d.vx*dt;c.z+=d.vz*dt;c.th+=d.w*dt;
  for(const [cx,cz,r] of circlesOf(c)){const h=city.collide(cx,cz,r);
    if(h.hit){c.x+=h.ox;c.z+=h.oz;const l=Math.hypot(h.ox,h.oz)||1,nx=h.ox/l,nz=h.oz/l,vn=d.vx*nx+d.vz*nz;
      if(vn<0){d.vx-=1.35*vn*nx;d.vz-=1.35*vn*nz;d.w*=.6;if(fx.onWall)fx.onWall(c,-vn,{x:cx-nx*r,z:cz-nz*r},{x:nx,z:nz});}}}
  c.y=(c.y||0)+(city.heightAt(c.x,c.z,c.y||0)-(c.y||0))*Math.min(1,dt*10);
  c.g.position.set(c.x,c.y,c.z);c.g.rotation.y=c.th;
  const moving=Math.hypot(d.vx,d.vz)>.3||Math.abs(d.w)>.2;
  c.rest=moving?0:(c.rest||0)+dt;
  if(c.rest>.5){c.rest=0;c.dyn=null;if(fx.settle)fx.settle(c);}
}
