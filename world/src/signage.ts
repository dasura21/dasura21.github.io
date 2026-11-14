import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import fontData from './fonts/helvetiker_regular.typeface.json' with {type:'json'};

const font=new FontLoader().parse(fontData);
const housingMaterial=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.48});
const letteringMaterial=new THREE.MeshStandardMaterial({color:0xe5e8de,roughness:.52,metalness:.15,emissive:0xaebbb0,emissiveIntensity:.10});

/** Fabricated sign: rounded metal casing, inset enamel face and raised lettering. */
export function createWayfindingSign(title:string,subtitle:string,width:number,accent:THREE.ColorRepresentation='#83bcae'){
  const root=new THREE.Group();root.name=`Station sign — ${title}`;
  const height=width*.20,depth=Math.min(.18,width*.045),parts:THREE.BufferGeometry[]=[];
  function solid(w:number,h:number,d:number,x:number,y:number,z:number,color:THREE.ColorRepresentation,radius=.015){
    const g=new RoundedBoxGeometry(w,h,d,1,Math.min(radius,w/4,h/4,d/4));
    g.translate(x,y,z);
    const c=new THREE.Color(color),colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3){colors[i]=c.r;colors[i+1]=c.g;colors[i+2]=c.b;}
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));parts.push(g);
  }
  solid(width,height,depth,0,0,0,0x52646a,.04);
  solid(width-.06,height-.06,.018,0,0,depth/2+.005,0x102227,.008);
  solid(width-.1,.035,.022,0,height/2-.055,depth/2+.018,accent,.005);
  for(const x of [-width/2+.07,width/2-.07])for(const y of [-height/2+.07,height/2-.07])solid(.018,.018,.025,x,y,depth/2+.022,0xb0b7b5,.004);
  // Rear brackets make the panel visibly attached rather than floating paper.
  for(const x of [-width*.32,width*.32])solid(.065,height*.72,.16,x,0,-depth/2-.06,0x283a40,.01);
  const casingGeometry=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());
  const casing=new THREE.Mesh(casingGeometry,housingMaterial);casing.castShadow=true;casing.receiveShadow=true;root.add(casing);
  const text=new TextGeometry(title,{font,size:height*.30,depth:Math.min(.035,depth*.2),curveSegments:3,bevelEnabled:false});
  text.computeBoundingBox();const bounds=text.boundingBox!;
  const scale=Math.min(1,(width-.30)/(bounds.max.x-bounds.min.x));
  text.scale(scale,scale,1);text.computeBoundingBox();
  const b=text.boundingBox!;text.translate(-(b.min.x+b.max.x)/2,height*.015-b.min.y,depth/2+.02);
  const letters=new THREE.Mesh(text,letteringMaterial);letters.name='Raised station lettering';letters.castShadow=true;letters.receiveShadow=true;root.add(letters);
  // Small editorial text is the only flat element; the principal name is mesh lettering.
  if(typeof document==='undefined')return root;
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=96;
  const ctx=canvas.getContext('2d')!;ctx.fillStyle='#102227';ctx.fillRect(0,0,1024,96);
  ctx.fillStyle='#b1c0bc';ctx.font='500 34px Arial';ctx.textAlign='center';ctx.fillText(subtitle,512,58,970);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=2;
  const material=new THREE.MeshStandardMaterial({map:texture,roughness:.7,emissive:0x687c75,emissiveMap:texture,emissiveIntensity:.12});
  const caption=new THREE.Mesh(new THREE.PlaneGeometry(width*.88,width*.88*96/1024),material);
  caption.position.set(0,-height*.26,depth/2+.017);root.add(caption);
  return root;
}

const districtNames=['CLARK / LAKE','WASHINGTON','MONROE','JACKSON','LASALLE','CHICAGO','GRAND','STATE / LAKE'];
/** A bounded set of named stops: no new text meshes or textures while walking. */
export function createDistrictWayfinding(scene:THREE.Scene){
  const root=new THREE.Group();root.name='Chicago district wayfinding';scene.add(root);
  const templates=districtNames.map((name,i)=>createWayfindingSign(name,'RIVERWALK / CHICAGO 2047',3,i%2?'#ef96b7':'#7ab4da'));
  const postGeometry=new THREE.CylinderGeometry(.045,.065,2.7,8);
  const slots=Array.from({length:9},()=>{
    const group=new THREE.Group();root.add(group);
    const signs=templates.map(template=>{const sign=template.clone(true);sign.position.y=2.5;sign.rotation.y=Math.PI/2;group.add(sign);return sign;});
    const post=new THREE.Mesh(postGeometry,housingMaterial);post.position.y=1.35;group.add(post);
    return {group,signs};
  });
  return {
    update(centre:number){slots.forEach(({group,signs},slot)=>{
      const tile=centre+slot-4,index=((tile%districtNames.length)+districtNames.length)%districtNames.length;
      group.position.set(tile*132-63,0,8.6);group.visible=tile!==0&&Math.abs(tile-centre)<=1;
      signs.forEach((sign,i)=>sign.visible=i===index);
    });},
    dispose(){
      scene.remove(root);postGeometry.dispose();
      for(const template of templates)template.traverse(object=>{
        if(!(object instanceof THREE.Mesh))return;object.geometry.dispose();
        if(object.material!==housingMaterial&&object.material!==letteringMaterial){
          const material=object.material as THREE.MeshStandardMaterial;material.map?.dispose();material.dispose();
        }
      });
    },
  };
}
