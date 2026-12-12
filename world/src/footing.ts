import {MathUtils,type Vector3} from 'three';
import type {CollisionBox} from './contracts.ts';

// Render surfaces include a limestone or wood cap and are slightly higher
// than the simplified Rapier support. Never feed pose corrections to Rapier.
export function pavingHeight(x:number,z:number){
  const fromBridge=Math.abs(x-31-132*Math.round((x-31)/132));
  const gap=Math.max(fromBridge-5.8,Math.abs(z+30)-20.8);
  return .035-.045*MathUtils.smoothstep(gap,-.34,.29);
}

export class Footing {
  private stairs:CollisionBox[]=[];
  readonly ground:typeof pavingHeight;
  constructor(ground=pavingHeight){this.ground=ground;}
  setColliders(boxes:CollisionBox[]){
    this.stairs=boxes.filter(b=>b.tread);
  }
  surface(x:number,z:number,y:number){
    let h=this.ground(x,z);
    for(const b of this.stairs){
      const top=b.center[1]+b.half[1];
      if(top>y+.04||Math.abs(x-b.center[0])>b.half[0]||Math.abs(z-b.center[2])>b.half[2])continue;
      h=Math.max(h,top+.03);
    }
    return h;
  }
  // A tall tread between the player and the camera can collapse the boom
  // to first person on a drop. Ease over it as its edge nears the sightline.
  overlook(root:Vector3,eye:Vector3){
    const dx=eye.x-root.x,dz=eye.z-root.z;
    const reach=Math.hypot(dx,dz)||1;
    let lift=0;
    for(const {center:[x,y,z],half:[w,h,d]} of this.stairs){
      const rise=y+h-root.y;
      if(rise<=.45||Math.abs(x-root.x)>w+reach+1.5||Math.abs(z-root.z)>d+reach+1.5)continue;
      // Separation along the two tread axes and the boom's normal.
      const gap=Math.max(
        Math.abs(x-root.x-dx/2)-w-Math.abs(dx/2),
        Math.abs(z-root.z-dz/2)-d-Math.abs(dz/2),
        (Math.abs((x-root.x)*dz-(z-root.z)*dx)-Math.abs(dz)*w-Math.abs(dx)*d)/reach
      );
      lift=Math.max(lift,(rise-.45)*(1-MathUtils.smoothstep(gap,.28,1.44)));
    }
    return lift;
  }
  // Keep the shoe pivot one toe length outside the next riser. Shorten
  // the reaching foot along its path; avoid lifting a whole leg up the wall.
  adjust(p:Vector3,root:Vector3,lift:number,rising:boolean){
    let rise=0;
    for(const {center:[x,y,z],half:[w,h,d]} of this.stairs){
      if(root.y>=y+h+(rising?.24:.08)||Math.abs(p.x-x)>w+.235||Math.abs(p.z-z)>d+.235)continue;
      const dx=root.x-x,dz=root.z-z;
      if(Math.abs(dx)<=w&&Math.abs(dz)<=d)continue;
      const alongX=Math.abs(dx)-w>Math.abs(dz)-d;
      const key=alongX?'x':'z',sign=Math.sign(alongX?dx:dz);
      const gap=sign*(p[key]-(alongX?x:z))-(alongX?w:d);
      if(gap>=.235)continue;
      const stop=.185+.05*Math.exp((gap-.235)/.05);
      // As a foot clears the lip, transfer from horizontal standoff to
      // vertical support. The rounded capsule can catch the edge while
      // the ankle is still below the visible wood cap.
      const clearance=root.y+lift-y-h;
      const over=rising?MathUtils.smoothstep(clearance,.012,.24):MathUtils.smoothstep(clearance,-.14,.08);
      p[key]+=sign*(stop-gap)*(1-over);
      if(!rising&&clearance>-.14){
        const approach=1-MathUtils.smoothstep(gap,.155,.235);
        rise=Math.max(rise,(y+h+.035-root.y)*MathUtils.smoothstep(clearance,-.14,-.07)*approach);
      }
    }
    return rise;
  }
}
