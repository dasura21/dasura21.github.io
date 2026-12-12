import type {DetailView} from './detail-view.ts';
import * as THREE from 'three';
import {terraceHeight,type BuildingSpec} from './architecture.ts';
import {cluster, randomSource} from './scenery.ts';

/** Service roof silhouettes stay put across changes to the facade LOD. Only
 * regenerate when a district is recycled. No additional render per tower. */
export function createRoofscape(parent:THREE.Object3D,details?:DetailView){
  const kit=cluster(parent,'Roof gardens, collectors and Chicago water tanks',
    {block:2500,rod:1280,light:350,glow:128});
  kit.batches.forEach(mesh=>{mesh.castShadow=false;mesh.receiveShadow=false;});
  const {add,strut}=kit;
  const zinc=0x74838a, rail=0x495b64, bronze=0xa17a52, ink=0x23303e;
  function build(buildings:BuildingSpec[],centre:number){
    kit.clear();
    for(const {x,z,w,d,h,kind} of buildings){
      // Wrigley, Tribune and the elevated guideway buildings have their own crowns.
      if(w<16||kind.startsWith('Portal')||(x===13&&z===-110)||Math.abs(x-centre)>(h>94?318:208))continue;
      const rng=randomSource(x*821+z*1187);
      const choice=rng();
      const side=rng()>.5?-1:1;
      const glass=kind==='Glass',brick=kind==='Brick';
      const top=terraceHeight(kind,h);
      const tint=glass?0x7acbec:brick?0xff8967:0xffd9a0;
      // Thin coping on the main terrace, standing off the coarse facade.
      for(const s of [-1,1]){
        add('block',rail,x,top+.18,z+s*(d/2-.19),w,.36,.28);
        add('block',rail,x+s*(w/2-.19),top+.18,z,.28,.36,d-.64);
        if(glass)add('light',tint,x,top+.175,z+s*(d/2-.04),w-.54,.095,.04);
      }
      if(h>94&&choice<.45){
        // Staggered, offset mechanical floors in place of another mast.
        const direction=choice>.24?-1:1;
        for(let i=0;i<3;i++){
          const width=w*(.46-i*.12),depth=d*(.56-i*.11),cx=x+i*w*.051*direction;
          add('block',choice>.23?0x38505e:0x8d8882,cx,h+1.6+i*4,z,width,4.9,depth);
          for(const s of [-1,1])add('light',choice>.23?0x63add8:0xfbaf66,cx,h+3.47+i*4,z+s*(depth*.5+.01),width,.18,.048);
        }
        continue;
      }
      if(h>94&&choice>.71){
        // Chicago's braced, stepped crowns, with offset masts. Tallest pair
        // have twin spires on the same tower.
        const count=h>144?2:1;
        for(let i=0;i<count;i++){
          const px=x+(count===1?0:(i-.5)*w*.31);
          const height=h*(.117+.069*rng());
          for(const s of [-1,1]){
            strut(zinc,[px+2.35*s,h-.4,z],[px,h+height*.41,z],.31,'block');
          }
          add('block',rail,px,h+.84,z,3.13,2.36,3.18);
          add('rod',zinc,px,h+height*.29,z,.68,height*.59,.68);
          add('rod',0xe0d6c4,px,h+height*.78,z,.28,height*.44,.28);
          for(const t of [.61,.78,.94])add('rod',0x9a352d,px,h+height*t,z,.302,height*.063,.302);
          add('light',0xff533d,px,h+height+.1,z,.38,.35,.38);
          kit.glow(0xff4123,px,h+height+.12,z,5,5,2.7);
        }
        continue;
      }
      if(brick||(!glass&&choice<.35)){
        // Four feet and a boarded timber tank with dark tension bands.
        const px=x+side*w*(brick?.25:.115),r=1.67;
        for(const u of [-1,1])for(const v of [-1,1])
          add('block',rail,px+u*.98,h+1,z+v*.98,.2,2.13,.2);
        add('block',ink,px,h+2,z,r*2,.27,r*2);
        add('rod',choice>.52?bronze:0x955e3c,px,h+3.74,z,r*2,3.3,r*2);
        for(const e of [2.25,2.9,3.6,4.33,5.08])add('rod',ink,px,h+e,z,r*2+.075,.09,r*2+.075);
        add('rod',rail,px,h+5.47,z,r*2+.4,.25,r*2+.4);
        add('rod',zinc,px,h+5.7,z,2.15,.25,2.15);
        add('rod',rail,px,h+5.94,z,1.24,.25,1.24);
        for(const s of [-1,1])add('block',rail,px+s*.29,h+3.1,z-r-.12,.07,5.87,.07);
        for(let j=0;j<10;j++)add('block',zinc,px,h+.52+j*.57,z-r-.15,.61,.053,.065);
        continue;
      }
      // Long narrow setbacks either side of the plant room. Scale to the
      // available roof strip in the near and distant Blender prototypes.
      for(const s of [-1,1]){
        const xx=x+s*w*.392;
        if(s===side&&choice<.58){
          for(let i=-2;i<=2;i++){
            const p=z+i*d*.143;
            add('block',0xb5b2a6,xx,top+.25,p,w*.146,.48,d*.134);
            add('block',i%2?0x688659:0x809357,xx,top+.61,p,w*.127,.41,d*.116);
            for(const k of [-1,1])add('rod',i%2?0x5e8145:0x3b6741,xx+k*w*.03,top+1.05,p,w*.056,.68+rng()*.94,w*.056);
          }
        }else{
          add('block',zinc,xx,top+.4,z,w*.117,.75,d*.71);
          for(let j=-2;j<=2;j++){
            const zz=z+j*d*.136;
            if(s!==side){
              add('block',0x8c9a9c,xx,top+.95,zz,w*.127,.53,d*.124);
              add('rod',ink,xx,top+1.242,zz,2.08,.095,2.08);
              add('rod',rail,xx,top+1.31,zz,1.43,.063,1.43);
              add('block',zinc,xx,top+1.36,zz,.17,.055,1.87,0,j*.53);
            }else{
              add('block',zinc,xx,top+.94,zz,w*.156,.14,d*.112,-.29);
              add('block',0x1c3957,xx,top+1.026,zz-.025,w*.145,.055,d*.106,-.29);
              add('block',0x456886,xx,top+1.064,zz-.036,.058,.016,d*.106,-.29);
            }
          }
        }
      }
    }
    kit.flush();
    kit.batches.forEach(m=>details?.register(m));
  }
  return {build,group:kit.group,dispose:kit.dispose};
}
