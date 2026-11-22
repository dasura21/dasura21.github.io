import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createAvatar } from '../src/avatar.ts';
import { loadCharacter } from './load-character.ts';

function resources(root:THREE.Group) {
  const set=new Set<THREE.BufferGeometry|THREE.Material|THREE.Texture>();
  root.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    set.add(node.geometry);
    for(const material of Array.isArray(node.material)?node.material:[node.material]){
      set.add(material);for(const value of Object.values(material))if(value instanceof THREE.Texture)set.add(value);
    }
  });return set;
}

test('Blender character switches outfits on one shared skeleton without allocations and disposes once',async()=>{
  const avatar=createAvatar(await loadCharacter()), before=resources(avatar.root);
  const objects:THREE.Object3D[]=[];avatar.root.traverse(node=>objects.push(node));
  const visible=()=>{const nodes:THREE.Object3D[]=[];avatar.root.traverseVisible(node=>{if(node instanceof THREE.Mesh)nodes.push(node);});return nodes;};
  avatar.root.position.set(12,0,7);avatar.setStorm(false);const sunny=visible();avatar.setStorm(true);const storm=visible();
  assert.notDeepEqual(storm,sunny);
  for(let i=0;i<100;i++)avatar.setStorm(i%2===0);
  avatar.setStorm(false);assert.deepEqual(visible(),sunny);assert.deepEqual(resources(avatar.root),before);
  const after:THREE.Object3D[]=[];avatar.root.traverse(node=>after.push(node));assert.deepEqual(after,objects);
  assert.deepEqual(avatar.root.position.toArray(),[12,0,7]);
  const skeletons=new Set<THREE.Skeleton>();avatar.root.traverse(node=>{if(node instanceof THREE.SkinnedMesh)skeletons.add(node.skeleton);});
  assert.equal(skeletons.size,1,'outfits must share their skeleton');
  const disposed=new Map([...before].map(resource=>[resource,0]));
  for(const resource of before)resource.addEventListener('dispose',()=>disposed.set(resource,disposed.get(resource)!+1));
  avatar.dispose();avatar.dispose();for(const count of disposed.values())assert.equal(count,1);
});

test('actual Blender outfits fit mobile mesh/primitive budgets with normalized skin weights',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;avatar.root.updateMatrixWorld(true);
  try{
    const bounds=new THREE.Box3().setFromObject(avatar.root);
    assert.ok(bounds.max.y>1.78&&bounds.max.y<1.9);assert.ok(bounds.min.y>=-.001);
    for(const storm of [false,true]){
      avatar.setStorm(storm);let triangles=0,draws=0;
      avatar.root.traverseVisible(node=>{
        if(!(node instanceof THREE.Mesh))return;
        draws++;triangles+=(node.geometry.index?.count??node.geometry.attributes.position.count)/3;
        assert.ok(node instanceof THREE.SkinnedMesh);
        const weights=node.geometry.getAttribute('skinWeight');
        for(let i=0;i<weights.count;i++)assert.ok(Math.abs(weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i)-1)<1e-5,'unweighted vertex');
      });
      assert.ok(draws<=12,`${draws} draw primitives`);assert.ok(triangles<=28000,`${triangles} triangles`);
    }
    const shell=avatar.root.getObjectByName('Outfit_Shell__Rain_shell_graphite')!;
    assert.ok(shell);const hoodBounds=new THREE.Box3().setFromObject(shell);
    assert.ok(hoodBounds.min.y<1.4&&hoodBounds.max.y>1.84,'shell must include the continuous shoulder hood');
  }finally{avatar.dispose();}
});

test('skinned distance-driven walk bends knees correctly and keeps the actual exported shoe soles above pavement',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.position.y=.03;
  const hip=avatar.root.getObjectByName('Hip_R')!,knees=['Knee_R','Knee_L'].map(name=>avatar.root.getObjectByName(name)!);
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const point=new THREE.Vector3();
  try{
    for(let i=0;i<240;i++)avatar.animate(i/120,1.7,0);
    const initial=hip.rotation.x;avatar.animate(2.1,1.7,0);assert.ok(Math.abs(hip.rotation.x-initial)<1e-8);
    avatar.animate(2.2,1.7,.4);assert.ok(Math.abs(hip.rotation.x-initial)>.1);
    for(const speed of [1.7,4.6])for(let i=0;i<240;i++){
      avatar.animate(2.3+i/120+(speed>2?2:0),speed,speed/120);avatar.root.updateMatrixWorld(true);soles.skeleton.update();
      for(const knee of knees)assert.ok(knee.rotation.x>=0&&knee.rotation.x<2);
      let minimum=Infinity;
      for(let v=0;v<soles.geometry.attributes.position.count;v++){
        soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);minimum=Math.min(minimum,point.y);
      }
      assert.ok(minimum>=-.005,`actual skinned sole penetrated pavement: ${minimum}`);
    }
  }finally{avatar.dispose();}
});


test('exported scalp fade reaches COLOR_0 and hair uses a depth-writing cutout',async()=>{
  const avatar=createAvatar(await loadCharacter());
  try {
    const skin=avatar.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    const color=skin.geometry.getAttribute('color');
    assert.ok(color,'skin fade needs a standard glTF COLOR_0 attribute');
    let darkest=1,lightest=0;
    for(let i=0;i<color.count;i++){darkest=Math.min(darkest,color.getX(i));lightest=Math.max(lightest,color.getX(i));}
    assert.ok(darkest<.60&&lightest>.99,'scalp fade was replaced by an all-white export attribute');
    const positions=skin.geometry.getAttribute('position');
    for(let i=0;i<positions.count;i++)if(positions.getY(i)>1.50&&positions.getY(i)<1.54)assert.ok(Math.abs(positions.getX(i))<=.0491,'bare anatomical shoulder escaped the collar');
    const hair=avatar.root.getObjectByName('Outfit_Fleece__Textured_sandy_hair_clumps') as THREE.SkinnedMesh;
    assert.ok(hair);
    const material=hair.material as THREE.MeshStandardMaterial;
    assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);
    assert.ok(material.alphaTest>.4&&material.alphaTest<.5,'hair must be an alpha cutout, not sorted translucency');
    avatar.setStorm(true);assert.equal(hair.visible,false,'longer crown strands must fit beneath the rain hood');
  } finally {avatar.dispose();}
});


test('side-view gait plants the support foot, rolls the ankle and counter-swings the arms', async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const point=new THREE.Vector3(),ankle=avatar.root.getObjectByName('Ankle_R')!;
  const hip=avatar.root.getObjectByName('Hip_R')!,knee=avatar.root.getObjectByName('Knee_R')!;
  const armR=avatar.root.getObjectByName('Shoulder_R')!,armL=avatar.root.getObjectByName('Shoulder_L')!;
  try {
    for(let i=0;i<240;i++)avatar.animate(i/120,1.7,0);
    let plantedZ:number|undefined,heelUp=false,toeUp=false,swingClearance=0;
    for(let i=1;i<=99;i++){
      avatar.root.position.z+=.0148;avatar.animate(2+i*.0148/1.7,1.7,.0148);
      avatar.root.updateMatrixWorld(true);soles.skeleton.update();
      const phase=i/100,pitch=hip.rotation.x+knee.rotation.x+ankle.rotation.x;
      if(phase<.1)toeUp ||= pitch<-.01;
      if(phase>.39&&phase<.49)heelUp ||= pitch>.02;
      let minimum=Infinity,contactZ=0;
      for(let v=0;v<soles.geometry.attributes.position.count;v++){
        if(soles.geometry.attributes.position.getX(v)>0)continue;
        soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);
        if(point.y<minimum){minimum=point.y;contactZ=point.z;}
      }
      if(phase>.12&&phase<.35){
        assert.ok(minimum>.003&&minimum<.009,`support foot lost contact: ${minimum}`);
        plantedZ??=contactZ;assert.ok(Math.abs(contactZ-plantedZ)<.002,'planted foot slides as the body moves');
      }
      if(phase>.6&&phase<.9)swingClearance=Math.max(swingClearance,minimum);
      assert.ok(Math.abs(armR.rotation.x+armL.rotation.x)<1e-6,'arms must oppose, without a backward bias');
    }
    assert.ok(toeUp&&heelUp,'ankles must roll from heel strike to toe-off');
    assert.ok(swingClearance>.09,'swing foot must clear the pavement');
  }finally{avatar.dispose();}
});

test('exported fleece has a contrasting raised Patagonia chest patch and wordmark',async()=>{
  const avatar=createAvatar(await loadCharacter());
  try{
    const count=(name:string,z:number)=>{
      const mesh=avatar.root.getObjectByName(name) as THREE.Mesh,p=mesh.geometry.attributes.position;let n=0;
      for(let i=0;i<p.count;i++)if(p.getX(i)>.045&&p.getX(i)<.133&&p.getY(i)>1.319&&p.getY(i)<1.36&&p.getZ(i)>z)n++;
      return n;
    };
    assert.ok(count('Outfit_Fleece__Deep_detail',.131)>=4,'dark chest patch missing or buried');
    assert.ok(count('Outfit_Fleece__Fleece_warm_cream',.133)>100,'contrasting cream wordmark missing or buried');
  }finally{avatar.dispose();}
});


test('neck enters an open folded collar without the old square nape ledge',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  try {
    const skin=avatar.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    const positions=skin.geometry.attributes.position;
    let buriedNeck=0,aboveRim=0;const neckline:number[]=[];
    for(let i=0;i<positions.count;i++){
      const y=positions.getY(i);
      if(y<=1.485||y>=1.545)continue;
      // Blender -Y forward exports as +Z. Every lower-neck section fits the
      // inner collar ellipse, rather than clipping to a rectangular shoulder.
      neckline.push(i);
      const ellipse=(positions.getX(i)/.047)**2+((positions.getZ(i)+.002)/.042)**2;
      assert.ok(ellipse<1.001,`nape overhang escapes the neckline: ${ellipse}`);
      if(y<1.505)buriedNeck++;
      if(y>1.535)aboveRim++;
    }
    assert.ok(buriedNeck>8&&aboveRim>8,'skin must continue from inside the garment through its rim');
    const spine=avatar.root.getObjectByName('Spine')!,inverse=new THREE.Matrix4();
    const inCollarFrame=()=>{
      avatar.root.updateMatrixWorld(true);skin.skeleton.update();inverse.copy(spine.matrixWorld).invert();
      return neckline.map(i=>skin.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(skin.matrixWorld).applyMatrix4(inverse));
    };
    const resting=inCollarFrame();
    for(const storm of [false,true]){
      avatar.setStorm(storm);avatar.root.updateMatrixWorld(true);
      const trim=avatar.root.getObjectByName(storm?'Outfit_Shell__Shell_taped_seams':'Outfit_Fleece__Patagonia_muted_teal_trim') as THREE.SkinnedMesh;
      trim.skeleton.update();trim.computeBoundingBox();trim.computeBoundingSphere();
      const ray=new THREE.Raycaster(new THREE.Vector3(0,1.57,0),new THREE.Vector3(0,-1,0),0,.08);
      assert.equal(ray.intersectObject(trim,false).length,0,'solid collar cap covers the neck opening');
      for(const speed of [0,1.7,4.6])for(let frame=0;frame<40;frame++){
        avatar.animate((storm?4:0)+speed+frame/60,speed,speed/60);
        inCollarFrame().forEach((p,i)=>assert.ok(p.distanceTo(resting[i])<.0015,'neck separates from collar during gait'));
      }
    }
  }finally{avatar.dispose();}
});


test('storm hood clears both anatomical ears while leaving the face opening uncovered',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;avatar.setStorm(true);
  try{
    avatar.root.updateMatrixWorld(true);
    const skin=avatar.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    const hood=avatar.root.getObjectByName('Outfit_Shell__Rain_shell_graphite') as THREE.SkinnedMesh;
    hood.skeleton.update();hood.computeBoundingBox();hood.computeBoundingSphere();
    const p=skin.geometry.attributes.position;let checked=0;
    for(let i=0;i<p.count;i++){
      if(Math.abs(p.getX(i))<=.078||p.getY(i)<=1.63||p.getY(i)>=1.72)continue;
      const side=Math.sign(p.getX(i));
      const ray=new THREE.Raycaster(new THREE.Vector3(p.getX(i)+side*.001,p.getY(i),p.getZ(i)),new THREE.Vector3(side,0,0),0,.035);
      assert.ok(ray.intersectObject(hood,false).length,'an ear pierces the side of the hood');checked++;
    }
    assert.ok(checked>100,'must inspect the actual exported ear geometry');
    const faceRay=new THREE.Raycaster(new THREE.Vector3(0,1.67,.3),new THREE.Vector3(0,0,-1),0,.24);
    assert.equal(faceRay.intersectObject(hood,false).length,0,'hood closes over the front of the face');
  }finally{avatar.dispose();}
});


test('dense opaque blonde base covers the crown beneath the swept hair cards',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;avatar.root.updateMatrixWorld(true);
  try{
    const base=avatar.root.getObjectByName('Common__Sandy_blonde_hair') as THREE.SkinnedMesh;
    const skin=avatar.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    assert.ok(base);assert.equal((base.material as THREE.MeshStandardMaterial).transparent,false);
    for(const mesh of [base,skin]){mesh.skeleton.update();mesh.computeBoundingBox();mesh.computeBoundingSphere();}
    for(const x of [-.04,-.02,0,.02,.04])for(const z of [-.04,-.02,0,.02,.04]){
      const ray=new THREE.Raycaster(new THREE.Vector3(x,2,z),new THREE.Vector3(0,-1,0),0,.30);
      const scalpHit=ray.intersectObject(skin,false)[0],hairHit=ray.intersectObject(base,false)[0];
      assert.ok(scalpHit&&hairHit,'crown leaves bare skin between the fine strand cards');
      assert.ok(hairHit.distance<scalpHit.distance,'opaque hair base must cover, not sit inside, the scalp');
      assert.ok(scalpHit.distance-hairHit.distance<.004,'short hair base must follow the head instead of forming a helmet');
    }
  }finally{avatar.dispose();}
});

test('world-space stance contact survives changing speed, turning and braking',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;
  const soles=avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const point=new THREE.Vector3();let planted:THREE.Vector3|undefined;
  const contact=()=>{
    avatar.root.updateMatrixWorld(true);soles.skeleton.update();
    let minimum=Infinity;const result=new THREE.Vector3();
    for(let v=0;v<soles.geometry.attributes.position.count;v++){
      if(soles.geometry.attributes.position.getX(v)>0)continue;
      soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);
      if(point.y<minimum){minimum=point.y;result.copy(point);}
    }
    return result;
  };
  try{
    for(let i=0;i<240;i++)avatar.animate(i/120,1.7,0);
    for(let i=1;i<=55;i++){
      if(i>25)avatar.root.rotation.y+=.012;
      avatar.root.position.x+=Math.sin(avatar.root.rotation.y)*.005;
      avatar.root.position.z+=Math.cos(avatar.root.rotation.y)*.005;
      avatar.animate(2+i/120,i>25?2.9:1.7,.005,{acceleration:i>25?1:0,turnRate:i>25?1.44:0});
      if(i>=38){
        const foot=contact();planted??=foot;
        assert.ok(Math.hypot(foot.x-planted.x,foot.z-planted.z)<.002,'turning torso dragged the stance shoe');
        assert.ok(foot.y>.002&&foot.y<.012,'turn correction tipped shoe into pavement');
      }
    }
    const atStop=contact();
    for(let i=1;i<=40;i++)avatar.animate(2+55/120+i/120,0,0,{acceleration:-2,turnRate:0});
    const stopped=contact();
    assert.ok(Math.hypot(stopped.x-atStop.x,stopped.z-atStop.z)<.002,'gait fade slid the planted shoe while stationary');
    const spine=avatar.root.getObjectByName('Spine')!;
    assert.ok(spine.rotation.x<0,'braking did not counter the forward body lean');
  }finally{avatar.dispose();}
});

test('complexion UVs stay continuous around the jaw and close-cut hair excludes the ears',async()=>{
  const avatar=createAvatar(await loadCharacter());
  try{
    const skin=avatar.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    const p=skin.geometry.attributes.position,uv=skin.geometry.attributes.uv;
    let checked=0;
    for(let i=0;i<p.count;i++){
      if(p.getY(i)<1.58||p.getY(i)>1.69||Math.abs(p.getX(i))<.03||p.getZ(i)<.025)continue;
      // One cylindrical UV chart crosses the cheek/jaw boundary. The old front
      // projection switched abruptly at Z=.04, leaving a visible skin-color seam.
      const expected=Math.atan2(p.getX(i),p.getZ(i))/(Math.PI*2)+.5;
      assert.ok(Math.abs(uv.getX(i)-expected)<1e-5,'cheek UV abruptly switches projection');checked++;
    }
    assert.ok(checked>100);
    const scalp=avatar.root.getObjectByName('Common__Sandy_blonde_hair') as THREE.SkinnedMesh;
    const hair=scalp.geometry.attributes.position;
    for(let i=0;i<hair.count;i++){
      assert.ok(!(Math.abs(hair.getX(i))>.0795&&hair.getY(i)<1.728),'clipper fade is painted on an anatomical ear');
    }
  }finally{avatar.dispose();}
});

test('storm shell has visible white embroidery fitted to the actual curved chest',async()=>{
  const avatar=createAvatar(await loadCharacter());avatar.root.rotation.y=0;avatar.setStorm(true);avatar.root.updateMatrixWorld(true);
  try{
    const logo=avatar.root.getObjectByName('Outfit_Shell__Arcteryx_white_embroidery') as THREE.SkinnedMesh;
    const shell=avatar.root.getObjectByName('Outfit_Shell__Rain_shell_graphite') as THREE.SkinnedMesh;
    assert.ok(logo&&logo.visible,'storm logo is missing or hidden');
    const material=logo.material as THREE.MeshStandardMaterial;
    assert.ok(material.color.r>.8&&material.color.g>.8&&material.color.b>.8,'logo must be white, not the dark seam material');
    shell.skeleton.update();shell.computeBoundingBox();shell.computeBoundingSphere();
    const p=logo.geometry.attributes.position;let wordmark=0,emblem=0;
    for(let i=0;i<p.count;i++){
      if(p.getY(i)<1.36)wordmark++;else emblem++;
      if(i%29)continue;
      const ray=new THREE.Raycaster(new THREE.Vector3(p.getX(i),p.getY(i),p.getZ(i)+.02),new THREE.Vector3(0,0,-1),0,.05);
      const hit=ray.intersectObject(shell,false)[0];
      assert.ok(hit,'embroidery has no garment underneath');
      const clearance=hit.distance-.02;
      assert.ok(clearance>.0003&&clearance<.004,'embroidery must sit above cloth without floating away');
    }
    assert.ok(wordmark>100&&emblem>100,'both wordmark and stitched bird must be present');
    avatar.setStorm(false);assert.equal(logo.visible,false,'optimistic fleece keeps its Patagonia branding');
  }finally{avatar.dispose();}
});

test('running has a flight interval and avoids a fast shuffling cadence', async () => {
  const avatar = createAvatar(await loadCharacter());
  const soles = avatar.root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const point = new THREE.Vector3();
  let previousSwing = false, steps = 0, flights = 0;
  try {
    avatar.root.rotation.y = 0;
    for (let i = 0; i < 360; i++) {
      avatar.root.position.z += 4.6 / 120;
      avatar.animate(i / 120, 4.6, 4.6 / 120);
      avatar.root.updateMatrixWorld(true);
      soles.skeleton.update();
      const heights = [Infinity, Infinity];
      for (let j = 0; j < soles.geometry.attributes.position.count; j++) {
        soles.getVertexPosition(j, point).applyMatrix4(soles.matrixWorld);
        const leg = soles.geometry.attributes.position.getX(j) < 0 ? 0 : 1;
        heights[leg] = Math.min(heights[leg], point.y);
      }
      const swing = heights[0] > .04;
      if (i >= 120 && swing && !previousSwing) steps++;
      if (i >= 120 && Math.min(...heights) > .02) flights++;
      previousSwing = swing;
    }
    assert.ok(steps >= 3 && steps <= 4, 'expected 3–4 right-foot swings in two seconds at run speed');
    assert.ok(flights > 15, 'both feet must visibly leave the ground in the running gait');
  } finally { avatar.dispose(); }
});
