/** CPU geometry contact sheets, not browser/material screenshots. No source photos.
 * node --experimental-strip-types art/review_motion.ts <bundled node_modules>
 * Writes only ignored art/previews/ files; no runtime assets are changed. */
import * as THREE from 'three';
import {createRequire} from 'node:module';
import path from 'node:path';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createAvatar} from '../src/avatar.ts';
import {loadCharacter} from '../tests/load-character.ts';
import {sampleJump} from '../src/jump.ts';
const sharp=createRequire(path.join(path.resolve(process.argv[2]),'motion-review.cjs'))('sharp');
const out=fileURLToPath(new URL('./previews/',import.meta.url));await mkdir(out,{recursive:true});
const width=192,height=410,scale=126,point=new THREE.Vector3();
function frame(root:THREE.Group,label:string,column:number,row:number){
  root.updateMatrixWorld(true);const triangles:Array<{depth:number;path:string;color:string}>=[];
  root.traverseVisible(node=>{
    if(!(node instanceof THREE.SkinnedMesh)||node.name.includes('Textured_sandy_hair'))return;
    node.skeleton.update();const g=node.geometry,vertices=[];
    for(let i=0;i<g.attributes.position.count;i++){
      node.getVertexPosition(i,point).applyMatrix4(node.matrixWorld);vertices.push([point.x-root.position.x,point.y,point.z-root.position.z]);
    }
    const material=node.material as THREE.MeshStandardMaterial;
    const base=material.color.clone();if(node.name.includes('Skin_warm'))base.set('#d3ad8e');
    for(let i=0;i<(g.index?.count??vertices.length);i+=3){
      const v=[0,1,2].map(j=>vertices[g.index?g.index.getX(i+j):i+j]);
      const ab=new THREE.Vector3().fromArray(v[1]).sub(new THREE.Vector3().fromArray(v[0]));
      const ac=new THREE.Vector3().fromArray(v[2]).sub(new THREE.Vector3().fromArray(v[0]));
      const normal=ab.cross(ac).normalize();if(normal.x<=0&&material.side!==THREE.DoubleSide)continue;
      const light=.50+.5*Math.max(0,normal.dot(new THREE.Vector3(1,2,1).normalize()));
      const color=base.clone().multiplyScalar(light).getHexString();
      const coords=v.map(p=>`${(column*width+width/2+p[2]*scale).toFixed(2)},${(row*height+height-38-p[1]*scale).toFixed(2)}`).join(' ');
      triangles.push({depth:v.reduce((sum,p)=>sum+p[0],0)/3,path:coords,color});
    }
  });
  return `<text x="${column*width+12}" y="${row*height+24}" font-size="12" fill="#b6cbd0">${label}</text><path d="M ${column*width+8} ${row*height+height-38} h ${width-16}" stroke="#627f80"/>`
    +triangles.sort((a,b)=>a.depth-b.depth).map(t=>`<polygon points="${t.path}" fill="#${t.color}"/>`).join('');
}
async function sequence(speed:number,stopping:boolean,row:number){
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;let t=0,svg='';
  for(let i=0;i<480;i++){avatar.root.position.z+=speed/240;avatar.animate(t+=1/240,speed,speed/240);}
  const times=stopping?[0,.12,.24,.36,.48,.60,.80,1.10]:[0,.125,.25,.375,.5,.625,.75,.875].map(p=>p*(speed>2?2.75:1.55)/speed);
  let elapsed=0;
  for(let col=0;col<times.length;col++){
    while(elapsed+1e-6<times[col]){
      const dt=Math.min(1/240,times[col]-elapsed),v=stopping?0:speed;
      avatar.root.position.z+=v*dt;avatar.animate(t+=dt,v,v*dt);elapsed+=dt;
    }
    svg+=frame(avatar.root,`${stopping?'Stop':speed>2?'Run':'Walk'} ${times[col].toFixed(2)}s →`,col,row);
  }
  avatar.dispose();return svg;
}
const wrap=(body:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width*8}" height="${height*2}"><rect width="100%" height="100%" fill="#16272f"/><g font-family="Arial,sans-serif">${body}</g></svg>`;
await sharp(Buffer.from(wrap(await sequence(1.7,false,0)+await sequence(1.7,true,1)))).png().toFile(path.join(out,'walk-stop-review.png'));
const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;let body='',time=0;
const samples=[0,.075,.2,.35,.5,.65,.85,1.35];
for(let col=0;col<samples.length;col++){
  while(time+1e-6<samples[col]){
    time=Math.min(samples[col],time+1/240);const jump=sampleJump(time);avatar.root.position.y=jump.height;
    avatar.animate(time,0,0,{acceleration:0,turnRate:0,...jump,heightAboveGround:jump.height});
  }
  if(col===0)avatar.animate(0,0,0);
  body+=frame(avatar.root,`Jump ${samples[col].toFixed(2)}s`,col,1);
}
avatar.dispose();await sharp(Buffer.from(wrap(await sequence(4.6,false,0)+body))).png().toFile(path.join(out,'run-jump-review.png'));
console.log(out);
