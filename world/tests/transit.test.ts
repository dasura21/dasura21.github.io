import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {loadModel} from './load-model.ts';
import {sampleRail,railLength,RAIL_LINES,CAR_SPACING,TUNNEL_RADIUS,TUNNEL_RADIAL_SEGMENTS,TUNNEL_SEGMENT_LENGTH} from '../src/transit.ts';

test('all three rail loops join continuously with matching heading and constant travel distance',()=>{
  for(const line of RAIL_LINES){
    const route=line;
    const total=railLength(route),straight=line.halfStraight*2,boundaries=[0,straight,straight+Math.PI*line.radius,straight*2+Math.PI*line.radius,total];
    for(const distance of boundaries){
      const before=sampleRail(route,distance-.001),after=sampleRail(route,distance+.001);
      assert.ok(before.position.distanceTo(after.position)<.0021);
      assert.ok(before.tangent.dot(after.tangent)>.9999);
    }
    for(let d=-25;d<total+25;d+=.5){
      const a=sampleRail(route,d),b=sampleRail(route,d+.1);
      assert.ok(Math.abs(a.position.distanceTo(b.position)-.1)<.00001);
      assert.ok(Math.abs(a.tangent.length()-1)<1e-10);
      assert.equal(a.position.y,line.height);
    }
    const p=new THREE.Vector3(),t=new THREE.Vector3();sampleRail(route,0,p,t);
    assert.ok(Math.abs(p.z-(line.centerZ+line.halfStraight*Math.sin(line.rotation)+line.radius*Math.cos(line.rotation)))<1e-9);
  }
});

import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createTransit} from '../src/transit.ts';
import type {WorldAssets} from '../src/assets.ts';

test('exported Blender cars render as a bounded instanced fleet across repeated complete loops',async()=>{
  const bytes=await readFile(new URL('../public/models/train.glb',import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const scene=new THREE.Scene();
  const system=createTransit(scene,{train:gltf.scene} as WorldAssets);
  const initial:THREE.Object3D[]=[];scene.traverse(object=>initial.push(object));
  const fleet=initial.filter(object=>object.name.includes(' fleet ')) as THREE.InstancedMesh[];
  assert.ok(fleet.length<=14&&fleet.length>0,'train batching exceeds the fleet draw budget');
  system.update(0,0,new THREE.Vector3());
  const firstMatrix=new THREE.Matrix4(),otherMatrix=new THREE.Matrix4();
  for(const mesh of fleet){
    const carsPerLine=mesh.count/RAIL_LINES.length;
    assert.ok(carsPerLine===1||carsPerLine===2,'fleet does not contain all three complete train sets');
    mesh.getMatrixAt(0,firstMatrix);
    for(let line=1;line<RAIL_LINES.length;line++){
      mesh.getMatrixAt(line*carsPerLine,otherMatrix);
      assert.ok(Math.abs(otherMatrix.elements[13]-firstMatrix.elements[13]-(RAIL_LINES[line].height-RAIL_LINES[0].height))<1e-5,'secondary train instance was not placed on its route');
    }
  }
  for(let time=0;time<=240;time+=.25){
    system.update(time,.25,new THREE.Vector3());
    for(const mesh of fleet)assert.ok([...mesh.instanceMatrix.array].every(Number.isFinite));
  }
  const after:THREE.Object3D[]=[];scene.traverse(object=>after.push(object));assert.deepEqual(after,initial);
  assert.ok(fleet.some(mesh=>mesh.instanceColor!==null),'line colors were not applied');
});

import {createWorld} from '../src/world.ts';

test('distinct clear-tunnel routes stay outside actual central and repeated building geometry',()=>{
  const oldDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement(){return {width:0,height:0,getContext(){return {fillRect(){},fillText(){}};}};}}});
  try{
    const scene=new THREE.Scene();createWorld(scene);scene.updateMatrixWorld(true);
    const bounds:THREE.Box3[]=[],instance=new THREE.Matrix4(),matrix=new THREE.Matrix4();
    scene.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const materials=Array.isArray(object.material)?object.material:[object.material];if(materials.every(material=>!material.visible))return;
      object.geometry.computeBoundingBox();
      const add=(transform:THREE.Matrix4)=>{
        if(Math.abs(transform.determinant())<1e-9)return;
        const box=object.geometry.boundingBox!.clone().applyMatrix4(transform);
        if(box.max.y>8)bounds.push(box);
      };
      if(object instanceof THREE.InstancedMesh)for(let i=0;i<object.count;i++){object.getMatrixAt(i,instance);add(matrix.multiplyMatrices(object.matrixWorld,instance));}
      else add(object.matrixWorld);
    });
    const point=new THREE.Vector3(),tangent=new THREE.Vector3();
    for(const line of RAIL_LINES)for(let distance=0;distance<railLength(line);distance+=1){
      sampleRail(line,distance,point,tangent);point.y+=1.45;
      // The extra half metre bounds the untested half-step between samples.
      for(const box of bounds)assert.ok(box.distanceToPoint(point)>TUNNEL_RADIUS+.5,`${line.name} tunnel clips a building near ${point.toArray()}`);
    }
    assert.equal(new Set(RAIL_LINES.map(line=>`${line.centerX},${line.centerZ},${line.rotation}`)).size,3);
  } finally {if(oldDocument)Object.defineProperty(globalThis,'document',oldDocument);else Reflect.deleteProperty(globalThis,'document');}
});


test('actual lead, middle and reversed tail GLB envelopes fit the polygonal tunnels through every bend',async()=>{
  const bytes=await readFile(new URL('../public/models/train.glb',import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');gltf.scene.updateMatrixWorld(true);
  const position=new THREE.Vector3(),tangent=new THREE.Vector3(),point=new THREE.Vector3(),rotation=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
  for(const [name,reversed] of [['TrainLead',false],['TrainMiddle',false],['TrainLead',true]] as const){
    const prototype=gltf.scene.getObjectByName(name)!,inverse=prototype.matrixWorld.clone().invert(),vertices:THREE.Vector3[]=[];
    prototype.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const local=new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld),points=object.geometry.getAttribute('position');
      for(let i=0;i<points.count;i++)vertices.push(new THREE.Vector3().fromBufferAttribute(points,i).applyMatrix4(local));
    });
    for(const route of RAIL_LINES){
      const c=Math.cos(route.rotation),s=Math.sin(route.rotation);
      // Account for the inscribed 12-sided tube and its curved centerline chords,
      // rather than treating the rendered tunnel as a perfect circular cylinder.
      const chordError=route.radius-Math.sqrt(route.radius**2-(TUNNEL_SEGMENT_LENGTH/2)**2);
      const available=TUNNEL_RADIUS*Math.cos(Math.PI/TUNNEL_RADIAL_SEGMENTS)-chordError;
      let maximum=0;
      for(let distance=0;distance<railLength(route);distance+=1){
        sampleRail(route,distance,position,tangent);rotation.setFromAxisAngle(up,Math.atan2(tangent.x,tangent.z)+(reversed?Math.PI:0));
        for(const vertex of vertices){
          point.copy(vertex).applyQuaternion(rotation).add(position);
          const dx=point.x-route.centerX,dz=point.z-route.centerZ,x=dx*c-dz*s,z=dx*s+dz*c;
          const planar=Math.abs(Math.hypot(x-THREE.MathUtils.clamp(x,-route.halfStraight,route.halfStraight),z)-route.radius);
          maximum=Math.max(maximum,Math.hypot(planar,point.y-route.height-1.45));
        }
      }
      assert.ok(maximum<available,`${route.name} ${name}${reversed?' reversed':''} needs ${maximum.toFixed(3)}m, tunnel provides ${available.toFixed(3)}m`);
    }
  }
});

import {RAIL_PORTALS} from '../src/rail-portals.ts';

test('Pink and Red remain near walking height and return to the central view within ten seconds',()=>{
  for(const line of RAIL_LINES.slice(1)){
    assert.ok(line.height>=18&&line.height<=30,'secondary line disappeared into the distant skyline');
    for(let time=0;time<railLength(line)/line.speed;time+=.25){
      let appears=false;
      for(let wait=0;wait<=10;wait+=.25){
        const {position}=sampleRail(line,(time+wait)*line.speed+line.offset);
        if(Math.abs(position.x)<=40&&position.z>=-66&&position.z<=28){appears=true;break;}
      }
      assert.ok(appears,`${line.name} stays outside the central viewing corridor too long at ${time}s`);
    }
  }
  assert.equal(RAIL_LINES.length,3);
  assert.equal(new Set(RAIL_LINES.map(line=>line.color)).size,3);
  assert.ok(RAIL_PORTALS.some(portal=>portal.z>4)&&RAIL_PORTALS.some(portal=>portal.z<4),'portal buildings must flank the character on both banks');
});

test('train paths pass through the full width of their architectural openings with tube clearance',()=>{
  const point=new THREE.Vector3(),tangent=new THREE.Vector3();
  for(const portal of RAIL_PORTALS){
    const line=RAIL_LINES.find(line=>line.name===portal.line)!;
    const openingAxis=line.height+1.45;
    assert.ok(openingAxis-TUNNEL_RADIUS>portal.openingBottom);
    assert.ok(openingAxis+TUNNEL_RADIUS<portal.openingTop);
    const crossings:number[]=[];
    for(let distance=0;distance<railLength(line);distance+=.25){
      sampleRail(line,distance,point,tangent);
      if(Math.abs(point.z-portal.z)<1e-6&&Math.abs(point.x-portal.x)<portal.width/2){
        crossings.push(point.x);
        assert.ok(Math.abs(tangent.x)>.999,'train turns inside its building passage');
      }
    }
    assert.ok(crossings.length>20,'route does not enter the actual portal');
    assert.ok(Math.min(...crossings)<portal.x-portal.width/2+.3&&Math.max(...crossings)>portal.x+portal.width/2-.3,'train path does not exit both portal faces');
  }
});

test('upper guideway supports stay outside every lower clear tunnel',async()=>{
  const bytes=await readFile(new URL('../public/models/train.glb',import.meta.url));
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const scene=new THREE.Scene();createTransit(scene,{train:gltf.scene} as WorldAssets);scene.updateMatrixWorld(true);
  const matrix=new THREE.Matrix4(),world=new THREE.Matrix4(),point=new THREE.Vector3();
  for(const line of RAIL_LINES){
    const piers=scene.getObjectByName(`${line.name} guideway piers`) as THREE.InstancedMesh;
    piers.geometry.computeBoundingBox();
    for(let i=0;i<piers.count;i++){
      piers.getMatrixAt(i,matrix);world.multiplyMatrices(piers.matrixWorld,matrix);
      const bounds=piers.geometry.boundingBox!.clone().applyMatrix4(world);
      for(const lower of RAIL_LINES.filter(lower=>lower.height<line.height)){
        for(let d=0;d<railLength(lower);d+=.5){
          sampleRail(lower,d,point);point.y+=1.45;
          assert.ok(bounds.distanceToPoint(point)>TUNNEL_RADIUS,`${line.name} support crosses ${lower.name} tunnel`);
        }
      }
    }
  }
});

test('actual Blender skyport surfaces leave a full clear tunnel in near and far detail',async()=>{
  const architecture=await loadModel('architecture');architecture.updateMatrixWorld(true);
  const point=new THREE.Vector3(),closest=new THREE.Vector3(),triangle=new THREE.Triangle();
  for(const [i,portal] of RAIL_PORTALS.entries())for(const detail of ['Near','Far']){
    const name=`Portal${i===0?'Pink':'Red'}${detail}`,prototype=architecture.getObjectByName(name);
    assert.ok(prototype,`architecture GLB is missing ${name}`);
    const inverse=prototype.matrixWorld.clone().invert();
    const scale=new THREE.Matrix4().makeScale(portal.width,portal.height,portal.depth);
    let checked=0;
    prototype.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      const matrix=scale.clone().multiply(inverse).multiply(object.matrixWorld);
      const vertices=object.geometry.getAttribute('position'),indices=object.geometry.index;
      const count=indices?.count??vertices.count;
      for(let j=0;j<count;j+=3){
        for(const [k,target] of [[0,triangle.a],[1,triangle.b],[2,triangle.c]] as const){
          target.fromBufferAttribute(vertices,indices?indices.getX(j+k):j+k).applyMatrix4(matrix);
        }
        // A plane hidden behind another plane is still a wall: test every exported triangle.
        for(let x=-portal.width/2-1;x<=portal.width/2+1;x+=.5){
          point.set(x,portal.railHeight+1.45,0);triangle.closestPointToPoint(point,closest);
          assert.ok(point.distanceTo(closest)>TUNNEL_RADIUS+.05,`${name} exported face clips the tube at x=${x}`);
        }
        checked++;
      }
    });
    assert.ok(checked>20,`${name} has no substantial building geometry`);
  }
});

test('faster trains keep flexible gangways attached through bends and storm LEDs use line colors',async()=>{
  const template=await loadModel('train'),scene=new THREE.Scene();
  const transit=createTransit(scene,{train:template} as WorldAssets);
  const joints=scene.getObjectByName('Flexible carriage gangways') as THREE.Mesh;
  const points=joints.geometry.getAttribute('position');
  const core:THREE.InstancedMesh[]=[],halos:THREE.InstancedMesh[]=[];
  scene.traverse(object=>{
    if(!(object instanceof THREE.InstancedMesh))return;
    const material=object.material as THREE.Material;
    if(material.name==='LineLED')core.push(object);
    if(material.name==='LEDHalo')halos.push(object);
  });
  assert.equal(core.length,2);assert.equal(halos.length,2);
  const resources=core.map(mesh=>[mesh.geometry,mesh.material,mesh.instanceMatrix]);
  transit.setMood(0);
  assert.ok(halos.every(mesh=>!mesh.visible));
  const day=(core[0].material as THREE.MeshBasicMaterial).color.r;
  for(let i=0;i<40;i++)transit.setMood(i%2);
  transit.setMood(1);
  assert.ok(halos.every(mesh=>mesh.visible));
  assert.ok((core[0].material as THREE.MeshBasicMaterial).color.r>day*2);
  assert.deepEqual(core.map(mesh=>[mesh.geometry,mesh.material,mesh.instanceMatrix]),resources);
  for(const mesh of core){
    const perLine=mesh.count/3,actual=new THREE.Color();
    for(let i=0;i<3;i++){
      mesh.getColorAt(i*perLine,actual);const expected=new THREE.Color(RAIL_LINES[i].color);
      for(const channel of ['r','g','b'] as const)assert.ok(Math.abs(actual[channel]-expected[channel])<1e-6);
    }
  }
  const centre=new THREE.Vector3(),expected=new THREE.Vector3(),tangent=new THREE.Vector3();
  for(let time=0;time<40;time+=.25){
    transit.update(time,.25,new THREE.Vector3());
    assert.ok([...points.array].every(Number.isFinite));
    for(let lineIndex=0;lineIndex<3;lineIndex++){
      const line=RAIL_LINES[lineIndex];assert.ok(line.speed>=[18,20,22][lineIndex]);
      for(let joint=0;joint<2;joint++){
        for(const end of [0,8]){
          const row=((lineIndex*2+joint)*9+end)*8;centre.set(0,0,0);
          for(let i=0;i<8;i++)centre.add(new THREE.Vector3().fromBufferAttribute(points,row+i));centre.multiplyScalar(1/8);
          sampleRail(line,time*line.speed+line.offset-(joint+(end===8?1:0))*CAR_SPACING,expected,tangent);
          expected.addScaledVector(tangent,end===0?-4.64:joint===0?4.54:4.64);expected.y+=1.5;
          assert.ok(centre.distanceTo(expected)<.00002,'gangway detached from its car socket');
        }
      }
    }
    for(let i=0;i<points.count;i++){
      const line=RAIL_LINES[Math.floor(i/(9*8*2))];
      const dx=points.getX(i)-line.centerX,dz=points.getZ(i)-line.centerZ;
      const radial=Math.abs(Math.hypot(dx-THREE.MathUtils.clamp(dx,-line.halfStraight,line.halfStraight),dz)-line.radius);
      assert.ok(Math.hypot(radial,points.getY(i)-line.height-1.45)<TUNNEL_RADIUS-.2,'gangway escaped the tunnel on a bend');
    }
  }
});

test('gangway folds retain outward triangle winding through straight-to-bend transitions',async()=>{
  const scene=new THREE.Scene(),transit=createTransit(scene,{train:await loadModel('train')} as WorldAssets);
  const geometry=(scene.getObjectByName('Flexible carriage gangways') as THREE.Mesh).geometry;
  const points=geometry.getAttribute('position'),indices=geometry.index!;
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),normal=new THREE.Vector3();
  const faceCentre=new THREE.Vector3(),axisCentre=new THREE.Vector3(),scratch=new THREE.Vector3(),player=new THREE.Vector3();
  for(let time=0;time<60;time+=.1){
    transit.update(time,.1,player);
    for(let triangle=0;triangle<indices.count;triangle+=3){
      a.fromBufferAttribute(points,indices.getX(triangle));
      b.fromBufferAttribute(points,indices.getX(triangle+1));
      c.fromBufferAttribute(points,indices.getX(triangle+2));
      normal.subVectors(b,a).cross(scratch.subVectors(c,a));
      assert.ok(normal.lengthSq()>1e-8,`collapsed gangway triangle ${triangle/3} at ${time}s`);
      faceCentre.copy(a).add(b).add(c).multiplyScalar(1/3);axisCentre.set(0,0,0);
      // Match each vertex with its eight-sided ring's centre; this remains
      // valid as both socket planes turn and the accordion folds compress.
      for(let corner=0;corner<3;corner++){
        const ringStart=Math.floor(indices.getX(triangle+corner)/8)*8;
        for(let side=0;side<8;side++)axisCentre.add(scratch.fromBufferAttribute(points,ringStart+side));
      }
      axisCentre.multiplyScalar(1/24);
      assert.ok(normal.dot(scratch.subVectors(faceCentre,axisCentre))>0,`inward gangway triangle ${triangle/3} at ${time}s`);
    }
  }
});

test('fast train exposure trails remain within the tunnels and reuse their resources across weather changes',async()=>{
  const scene=new THREE.Scene(),transit=createTransit(scene,{train:await loadModel('train')} as WorldAssets);
  const trails=scene.getObjectByName('Rail-following neon exposure trails') as THREE.Mesh;
  const geometry=trails.geometry,material=trails.material as THREE.MeshBasicMaterial;
  const positions=geometry.getAttribute('position'),colors=geometry.getAttribute('color');
  const objects:THREE.Object3D[]=[];scene.traverse(object=>objects.push(object));
  assert.ok(positions.count<=320&&geometry.index!.count/3<=300,'trail geometry exceeded its small phone budget');
  assert.equal(material.depthWrite,false);assert.equal(material.blending,THREE.AdditiveBlending);
  for(let line=0;line<RAIL_LINES.length;line++){
    assert.ok(RAIL_LINES[line].speed>=[60,68,76][line]);
    const start=line*positions.count/RAIL_LINES.length;
    assert.ok(colors.getW(start)>.99&&colors.getW(start+positions.count/RAIL_LINES.length/2-1)<.01,'trail must fade away from the train');
  }
  transit.setMood(1);const player=new THREE.Vector3();
  for(let time=0;time<30;time+=.05){
    transit.update(time,.05,player);
    for(let vertex=0;vertex<positions.count;vertex++){
      const line=RAIL_LINES[Math.floor(vertex/(positions.count/RAIL_LINES.length))];
      const dx=positions.getX(vertex)-line.centerX,dz=positions.getZ(vertex)-line.centerZ;
      const radial=Math.abs(Math.hypot(dx-THREE.MathUtils.clamp(dx,-line.halfStraight,line.halfStraight),dz)-line.radius);
      assert.ok(Math.hypot(radial,positions.getY(vertex)-line.height-1.45)<TUNNEL_RADIUS-.5,'trail escaped a tunnel bend');
    }
  }
  transit.setReducedMotion(true);assert.equal(trails.visible,false);
  transit.setMood(0);transit.setMood(1);assert.equal(trails.visible,false,'weather change re-enabled reduced-motion trails');
  transit.setReducedMotion(false);assert.equal(trails.visible,true);
  transit.setMood(0);assert.equal(trails.visible,false);
  assert.equal(trails.geometry,geometry);assert.equal(trails.material,material);assert.equal(geometry.getAttribute('position'),positions);
  const after:THREE.Object3D[]=[];scene.traverse(object=>after.push(object));assert.deepEqual(after,objects);
});

test('train panes are visible from either platform side and clear the entry door',async()=>{
  const train=await loadModel('train');
  train.updateMatrixWorld(true);
  for(const name of ['TrainLead','TrainMiddle']){
    const car=train.getObjectByName(name)!;
    for(const side of [-1,1]){
      const sample=(z:number)=>{
        const ray=new THREE.Raycaster(new THREE.Vector3(side*3,1.9,z),new THREE.Vector3(-side,0,0));
        return ray.intersectObject(car)[0];
      };
      for(const z of [-4.03,-3.12,-2.18,.64,1.58]){
        const hit=sample(z);
        assert.ok(hit,`missing carriage at ${z}`);
        assert.equal(((hit.object as THREE.Mesh).material as THREE.Material).name,'Midnight glazing',`pane hidden at ${name} ${side}, ${z}`);
      }
      const panel=sample(-3.59);
      assert.equal(((panel.object as THREE.Mesh).material as THREE.Material).name,'Pearl white ceramic paint','entry overlaps the first passenger window');
    }
  }
});
