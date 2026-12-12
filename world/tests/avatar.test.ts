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
    const shoulder=avatar.root.getObjectByName('Shoulder_R')!,armBefore=shoulder.rotation.x;
    avatar.root.position.z+=.2;avatar.animate(2.2,1.7,.2);assert.ok(Math.abs(shoulder.rotation.x-armBefore)>.05,'travel must advance the stride');
    for(const speed of [1.7,4.6])for(let i=0;i<240;i++){
      avatar.animate(2.3+i/120+(speed>2?2:0),speed,speed/120);avatar.root.updateMatrixWorld(true);soles.skeleton.update();
      for(const knee of knees)assert.ok(knee.rotation.x>=0&&knee.rotation.x<2.5);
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
      avatar.root.position.z+=1.55/100;avatar.animate(2+i*1.55/170,1.7,1.55/100);
      avatar.root.updateMatrixWorld(true);soles.skeleton.update();
      const phase=i/100,pitch=hip.rotation.x+knee.rotation.x+ankle.rotation.x;
      if(phase<.1)toeUp ||= pitch<-.01;
      if(phase>.46&&phase<.53)heelUp ||= pitch>.02;
      let minimum=Infinity,contactZ=0;
      for(let v=0;v<soles.geometry.attributes.position.count;v++){
        if(soles.geometry.attributes.position.getX(v)>0)continue;
        soles.getVertexPosition(v,point).applyMatrix4(soles.matrixWorld);
        if(point.y<minimum){minimum=point.y;contactZ=point.z;}
      }
      if(phase>.14&&phase<.34){
        assert.ok(minimum>.003&&minimum<.009,`support foot lost contact: ${minimum}`);
        plantedZ??=contactZ;assert.ok(Math.abs(contactZ-plantedZ)<.002,'planted foot slides as the body moves');
      }
      if(phase>.6&&phase<.9)swingClearance=Math.max(swingClearance,minimum);
      assert.ok(Math.abs(armR.rotation.x+armL.rotation.x)<1e-6,'arms must oppose, without a backward bias');
    }
    assert.ok(toeUp&&heelUp,'ankles must roll from heel strike to toe-off');
    assert.ok(swingClearance>.04&&swingClearance<.065,'walk should clear the pavement without high marching steps');
  }finally{avatar.dispose();}
});

test('exported fleece has a contrasting raised Patagonia chest patch and wordmark',async()=>{
  const avatar=createAvatar(await loadCharacter());
  try{
    avatar.root.rotation.y=0;avatar.root.updateMatrixWorld(true);
    const cloth=avatar.root.getObjectByName('Outfit_Fleece__Fleece_warm_cream') as THREE.SkinnedMesh;
    const detail=avatar.root.getObjectByName('Outfit_Fleece__Deep_detail') as THREE.SkinnedMesh;
    const pos=detail.geometry.getAttribute('position');
    cloth.skeleton.update();cloth.computeBoundingBox();cloth.computeBoundingSphere();
    const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,0,-1),0,.062);
    let points=0;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      assert.ok(!(x>-.18&&x<-.07&&y>1.29&&y<1.36&&z<-.045),'the back shoulder must be free of branding');
      if(x<.045||x>.133||y<1.319||y>1.36||z<.065)continue;
      ray.ray.origin.set(x,y,z);
      const hit=ray.intersectObject(cloth,false)[0];
      assert.ok(hit&&hit.distance>.0004&&hit.distance<.004,'patch floats '+hit?.distance+' m from fleece');
      points++;
    }
    assert.ok(points>=18,'the single chest label follows the shape of the fleece');
    const lettering=cloth.geometry.getAttribute('position');
    let count=0;
    for(let i=0;i<lettering.count;i++){
      const x=lettering.getX(i),y=lettering.getY(i),z=lettering.getZ(i);
      if(x<.049||x>.128||y<1.320||y>1.344||z<.068)continue;
      ray.ray.origin.set(x,y,z);
      const back=ray.intersectObject(detail,false)[0];
      if(back&&back.distance>.00035&&back.distance<.003)count++;
    }
    assert.ok(count>100,'embroidered letters must sit just over the chest label');
  }finally{avatar.dispose();}
});


test('the swept blonde top has volume, and animated hands articulate independently of forearms',async()=>{
  const a=createAvatar(await loadCharacter());
  try{
    const locks=a.root.getObjectByName('Outfit_Fleece__Textured_sandy_hair_clumps') as THREE.Mesh;
    const pos=locks.geometry.getAttribute('position');
    let high=0;
    for(let i=0;i<pos.count;i++)if(pos.getY(i)>1.843)high++;
    assert.ok(high>55,'hair has less than 23 mm silhouette across the crown');
    const skin=a.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    const index=skin.geometry.getAttribute('skinIndex'),weight=skin.geometry.getAttribute('skinWeight');
    for(const side of ['L','R']){
      const name='Wrist_'+side;
      const slot=skin.skeleton.bones.findIndex(b=>b.name===name);
      let influence=0;
      for(let i=0;i<index.count;i++)if(index.getX(i)===slot&&weight.getX(i)>.8)influence++;
      assert.ok(influence>60,name+' does not articulate the hand');
      const wrist=a.root.getObjectByName(name)!;
      a.animate(0,0,0);const before=wrist.quaternion.clone();
      for(let i=1;i<=40;i++)a.animate(i/60,4.6,4.6/60);
      assert.ok(wrist.quaternion.angleTo(before)>.02,'the wrist never relaxed or flexed');
    }
  }finally{a.dispose();}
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
        inCollarFrame().forEach((p,i)=>assert.ok(p.distanceTo(resting[i])<1e-5,'neck separates from collar during gait'));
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
      if(i>=45){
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
    assert.ok(Math.abs(spine.rotation.x)<.01,'a stopped torso kept a braking lean');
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
    // The nape straddles U=0. A seam triangle crossing the entire
    // cylindrical chart paints a vertical strip of face on the neck.
    const indices=skin.geometry.index!;
    let nape=0;
    for(let i=0;i<indices.count;i+=3){
      const tri=[indices.getX(i),indices.getX(i+1),indices.getX(i+2)];
      if(!tri.every(j=>p.getY(j)>1.54&&p.getY(j)<1.72&&p.getZ(j)<-.03))continue;
      const u=tri.map(j=>uv.getX(j));
      assert.ok(Math.max(...u)-Math.min(...u)<.25,'nape UV crosses the face');
      nape++;
    }
    assert.ok(nape>40);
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

test('changing direction leads with the gaze and relaxes back into the settled pose', async () => {
  const avatar = createAvatar(await loadCharacter());
  const head = avatar.root.getObjectByName('Head')!;
  try {
    avatar.animate(0, 0);
    avatar.animate(1 / 60, 0, 0, { acceleration: 0, turnRate: 0, lookAhead: .72 });
    const first = head.rotation.y;
    assert.ok(first > .01 && first < .12, 'a new direction should ease the head into the turn');
    for (let i = 2; i <= 30; i++) {
      avatar.animate(i / 60, 0, 0, { acceleration: 0, turnRate: 0, lookAhead: .72 });
    }
    assert.ok(head.rotation.y > .3 && head.rotation.y < .41);
    for (let i = 31; i <= 75; i++) avatar.animate(i / 60, 0, 0);
    assert.ok(Math.abs(head.rotation.y) < .001, 'the gaze stayed twisted after release');
  } finally { avatar.dispose(); }
});

test('the skinned eyelids cover the iris, greetings change the smile and sprinting flexes the fingers',async()=>{
  const avatar=createAvatar(await loadCharacter());
  try{
    avatar.root.rotation.set(0,0,0);
    const skin=avatar.root.getObjectByName('Common__Skin_warm_natural') as THREE.SkinnedMesh;
    const iris=avatar.root.getObjectByName('Common__Grey_blue_iris') as THREE.SkinnedMesh;
    const expression=(name:string)=>skin.morphTargetInfluences![skin.morphTargetDictionary![name]];
    const pose=(t:number)=>{
      avatar.animate(t,0,0);
      avatar.root.updateMatrixWorld(true);
      const head=avatar.root.getObjectByName('Head')!;
      const ray=new THREE.Raycaster(head.localToWorld(new THREE.Vector3(.0325,1.692-1.57,.235)),
        new THREE.Vector3(0,0,-1).transformDirection(head.matrixWorld));
      return ray.intersectObjects([skin,iris],false)[0]?.object;
    };
    assert.equal(pose(2),iris,'neutral gaze hides eye');
    assert.equal(pose(2.112),skin,'closed lid cuts through the eye');
    assert.equal(pose(2.35),iris,'the eye did not reopen');
    const smile=expression('Smile'),grip=expression('Grip');
    avatar.gesture();
    for(let i=1;i<=25;i++)avatar.animate(2.35+i/60,0,0);
    assert.ok(expression('Smile')>smile+.5);
    for(let i=1;i<=120;i++)avatar.animate(2.8+i/60,4.6,4.6/60);
    assert.ok(expression('Grip')>grip+.5&&expression('Smile')<smile+.05);
    for(const amount of skin.morphTargetInfluences!)assert.ok(amount>=0&&amount<=1);
  }finally{avatar.dispose();}
});
