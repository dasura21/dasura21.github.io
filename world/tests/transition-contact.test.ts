import assert from 'node:assert/strict';
import test, {type TestContext} from 'node:test';
import * as THREE from 'three';
import {createMotor, createPlayer} from '../src/player.ts';
import {Dispatch,CREW,takeoffGuide} from '../src/missions.ts';
import {createWorld} from '../src/world.ts';
import {loadCharacter} from './load-character.ts';

class InputSurface extends EventTarget {
  style = {};
  closest() { return null; }
}

function testInput(t:TestContext){
  const originals=['window','document','Element'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const);
  const keyboard=new EventTarget(),surface=new InputSurface() as unknown as HTMLCanvasElement;
  Object.assign(globalThis,{window:keyboard,document:new EventTarget(),Element:InputSurface});
  t.after(()=>{
    for(const [k,v] of originals)if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k);
  });
  const key=(code:string,down=true)=>keyboard.dispatchEvent(Object.assign(
    new Event(down?'keydown':'keyup',{cancelable:true}),{code}));
  return {key,surface};
}

// Follow the same material point across adjacent frames. Looking up the
// lowest vertex independently in both frames mistakes rolling for skating.
function measureContacts(root: THREE.Group) {
  const sole = root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
  const pelvis = root.getObjectByName('Pelvis')!;
  const positions = sole.geometry.getAttribute('position');
  const points = Array.from({length: positions.count}, () => new THREE.Vector3());
  const previous = [0, 1].map(() => ({
    index: 0, point: new THREE.Vector3(), height: Infinity, travel: [] as number[],
  }));
  let maxFrame = 0, maxTenthSecond = 0, airborneFrames = 0, maxAirborneFrames = 0;
  let minPelvisHeight = Infinity;
  return {
    sample() {
      root.updateMatrixWorld(true);
      minPelvisHeight = Math.min(minPelvisHeight, pelvis.position.y);
      sole.skeleton.update();
      const lowest = [Infinity, Infinity], indices = [0, 0];
      for (let i = 0; i < points.length; i++) {
        const p = sole.getVertexPosition(i, points[i]).applyMatrix4(sole.matrixWorld);
        const side = positions.getX(i) > 0 ? 1 : 0;
        const height = p.y - root.position.y;
        if (height < lowest[side]) { lowest[side] = height; indices[side] = i; }
      }
      airborneFrames = Math.min(...lowest) > .015 ? airborneFrames + 1 : 0;
      maxAirborneFrames = Math.max(maxAirborneFrames, airborneFrames);
      for (let side = 0; side < 2; side++) {
        const old = previous[side], p = points[old.index];
        const slide = Math.hypot(p.x - old.point.x, p.z - old.point.z);
        if (Math.max(lowest[side], old.height) < .012) maxFrame = Math.max(maxFrame, slide);
        if (Math.max(lowest[side], old.height) < .008) {
          old.travel.push(slide);
          if (old.travel.length > 12) old.travel.shift();
          maxTenthSecond = Math.max(maxTenthSecond, old.travel.reduce((sum, d) => sum + d, 0));
        } else old.travel.length = 0;
        old.index = indices[side];
        old.point.copy(points[old.index]);
        old.height = lowest[side];
      }
    },
    results() { return {maxFrame, maxTenthSecond, maxAirborneFrames, minPelvisHeight}; },
  };
}

test('keyboard turns, reversals, braking and speed changes preserve outsole contact continuity', async t => {
  // Initialize Rapier in its normal Node environment before installing the
  // input event targets required by the browser controller.
  (await createMotor([])).dispose();
  const {key}=testInput(t);
  for (const run of [false, true]) {
    for (const action of ['corner', 'reverse', 'toggle speed', 'stop', 'stop and restart']) {
      for (const phaseOffset of [0, 14, 28, 44]) {
        const root = await loadCharacter();
        const surface = new InputSurface() as unknown as HTMLCanvasElement;
        const player = await createPlayer(new THREE.Scene(), new THREE.PerspectiveCamera(),
          [], [], surface, surface, surface, root);
        const contacts = measureContacts(root);
        const changeAt = 240 + phaseOffset;
        try {
          player.setEnabled(true);
          key('KeyW', true);
          key('ShiftLeft', run);
          for (let frame = 0; frame < changeAt + 156; frame++) {
            if (frame === changeAt) {
              key('KeyW', action === 'toggle speed');
              if (action === 'corner') key('KeyD', true);
              if (action === 'reverse') key('KeyS', true);
              if (action === 'toggle speed') key('ShiftLeft', !run);
            }
            if (action === 'stop and restart' && frame === changeAt + 42) key('KeyW', true);
            player.update(1 / 120, frame / 120);
            if (frame >= changeAt - 1) contacts.sample();
          }
          const {maxFrame, maxTenthSecond, maxAirborneFrames, minPelvisHeight} = contacts.results();
          const context = `${run ? 'run' : 'walk'} ${action}, offset ${phaseOffset}`;
          assert.ok(maxFrame < .030, `${context} moved a near-ground sole ${maxFrame} m in one frame`);
          assert.ok(maxTenthSecond < .030, `${context} slid a grounded sole ${maxTenthSecond} m in 100 ms`);
          assert.ok(minPelvisHeight > .72, `${context} collapsed the pelvis to ${minPelvisHeight} m`);
          if (!run && action !== 'toggle speed') {
            assert.ok(maxAirborneFrames <= 8, `${context} left both feet airborne for ${maxAirborneFrames}/120 s`);
          }
        } finally { player.dispose(); }
      }
    }
  }
});

test('landings release tuck before contact and the skinned shoes clear the next stair', async t => {
  (await createMotor([])).dispose();
  const scene=new THREE.Scene(),world=createWorld(scene);
  const {key,surface}=testInput(t);
  const root=await loadCharacter();
  const player=await createPlayer(scene,new THREE.PerspectiveCamera(58,1.8),world.colliders,[],surface,surface,surface,root);
  try{
    const sole=root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
    const vertices=sole.geometry.getAttribute('position');
    const pt=new THREE.Vector3();
    player.setEnabled(true);player.reset({x:25.5,z:-57,yaw:Math.PI*.5});
    let f=0;
    const previous=[0,0];
    const data=[];
    for(let k=1;k<=4;k++){
      player.jump();key('KeyW',true);key('ShiftLeft',true);
      let worst=0,drop=0,dropFrame=0,worstFrame=0;
      for(let j=0;j<81;j++){
        if(j===59)key('KeyW',false);
        player.update(1/60,f++/60);
        root.updateMatrixWorld(true);sole.skeleton.update();
        const lowest=[Infinity,Infinity];
        for(let i=0;i<vertices.count;i++){
          sole.getVertexPosition(i,pt).applyMatrix4(sole.matrixWorld);
          const tier=pt.x<14.25?0:THREE.MathUtils.clamp(Math.ceil((25.05-pt.x)/2.5),0,4);
          const side=vertices.getX(i)>0?1:0;
          lowest[side]=Math.min(lowest[side],pt.y);
          if(pt.y-tier*.4<worst){worstFrame=j;worst=pt.y-tier*.4;}
        }
        for(let s=0;s<2;s++){
          if(previous[s]-lowest[s]>drop){dropFrame=j;drop=previous[s]-lowest[s];}
          previous[s]=lowest[s];
        }
      }
      data.push({k,worst,worstFrame,drop,dropFrame,x:player.position.x,y:player.position.y});
    }
    assert.ok(data.every(t=>Math.abs(t.y-.4*t.k)<.07&&t.worst>-.012&&t.drop<.104),JSON.stringify(data));
    if(process.env.DASURA_CONTACT_REPORT)console.log(data);
    // The final sprint runs off the last terrace. Test conversation after a
    // stationary arrival rather than measuring residual braking on the edge.
    player.reset({x:25.5,z:-57,yaw:Math.PI*.5});
    const {x,z}=player.position;
    player.gesture({x,z:z+5});
    for(let i=0;i<75;i++)player.update(1/60,f++/60);
    assert.ok(Math.cos(player.facing)>.99,'turn toward a conversation partner');
    assert.ok(Math.hypot(player.position.x-x,player.position.z-z)<.02,'a wave must not displace the character');
    const ankles=['Ankle_R','Ankle_L'].map(name=>root.getObjectByName(name)!);
    for(const hz of [20,60,120])for(const angle of [.33,-1.72,Math.PI]){
      player.reset({x:17,z:-6.86,yaw:-Math.PI*.5-angle});
      for(let i=0;i<15;i++)player.update(1/hz,f++/hz);
      const from=ankles.map(b=>b.getWorldPosition(new THREE.Vector3()));
      const previous=from.map(v=>v.clone());
      const highs=[0,0];
      let sliding=0,last=0;
      player.gesture({x:18.4,z:-6.86});
      for(let i=0;i<1.5*hz;i++){
        player.update(1/hz,f++/hz);
        const speeds=ankles.map((bone,j)=>{
          const p=bone.getWorldPosition(new THREE.Vector3());
          highs[j]=Math.max(highs[j],p.y-from[j].y);
          const speed=Math.hypot(p.x-previous[j].x,p.z-previous[j].z)*hz;
          previous[j].copy(p);
          return speed;
        });
        sliding=Math.max(sliding,Math.min(...speeds));
        last=Math.max(...speeds);
      }
      assert.ok(highs.every(h=>h>.048),'both shoes must step in a turn '+highs);
      assert.ok(sliding<.048,'a supporting foot must stay planted '+sliding);
      assert.ok(last<.02&&Math.sin(player.facing)>.999,'finish and stick the turn');
    }
  }finally{
    player.dispose();
  }
});

test('the loaded rig keeps a planted launch, prepares for touchdown, and clears the wood lip', async t => {
  (await createMotor([])).dispose();
  const scene=new THREE.Scene(),world=createWorld(scene);
  const {key,surface}=testInput(t);
  const root=await loadCharacter();
  const player=await createPlayer(scene,new THREE.PerspectiveCamera(58,1.8),world.colliders,[],surface,surface,surface,root);
  try{
    const sole=root.getObjectByName('Common__Rubber_sole') as THREE.SkinnedMesh;
    const pt=new THREE.Vector3(),local=new THREE.Matrix4();
    const joints=['Wrist_R','Wrist_L','Ankle_R','Ankle_L','Pelvis'].map(n=>root.getObjectByName(n)!);
    const last=joints.map(()=>new THREE.Vector3());
    let t=0;
    const frame=(hz:number)=>{
      player.update(1/hz,t+=1/hz);root.updateMatrixWorld(true);local.copy(root.matrixWorld).invert();
      return joints.map((b,i)=>{
        pt.setFromMatrixPosition(b.matrixWorld).applyMatrix4(local);
        const speed=pt.distanceTo(last[i])*hz;last[i].copy(pt);return speed;
      });
    };
    const lowest=(edge=Infinity)=>{
      sole.skeleton.update();let y=Infinity;
      for(let i=0;i<sole.geometry.attributes.position.count;i++){
        sole.getVertexPosition(i,pt).applyMatrix4(sole.matrixWorld);
        if(pt.x<edge)y=Math.min(y,pt.y);
      }
      return y;
    };
    player.setEnabled(true);
    for(const hz of [60,120]){
      for(const run of [false,true]){
        player.reset({x:5,z:-7.74,yaw:-Math.PI/2});
        for(let i=0;i<.5*hz;i++)frame(hz);
        key('KeyW');if(run)key('ShiftLeft');
        for(let i=0;i<1.8*hz;i++)frame(hz);
        assert.ok(player.grounded);player.jump();
        let airborne=false,landed=-1,contact=-1;
        for(let i=0;i<1.25*hz;i++){
          const [a,b]=frame(hz);
          if(!player.grounded)airborne=true;
          else if(airborne&&landed<0)landed=i;
          if(i>.83*hz&&i<1.06*hz)assert.ok(Math.max(a,b)<5,'wrist snapped on landing');
          if(landed>=0&&contact<0&&lowest()<.0035)contact=i;
        }
        assert.ok(landed>0&&contact>=landed&&contact-landed<=hz/60,`no supporting foot after landing, hz=${hz}, run=${run}, landed=${landed}, contact=${contact}, position=${player.position.toArray()}`);
      }
      player.reset({x:25.76,z:-57,yaw:Math.PI/2});
      for(let i=0;i<.45*hz;i++)frame(hz);
      key('KeyW');key('ShiftLeft');
      for(let i=0;i<1.8*hz;i++)frame(hz);
      for(let n=1;n<=4;n++){
        assert.ok(player.grounded);player.jump();
        let landing=0;
        for(let i=0;i<Math.round(89*hz/60);i++){
          if(i>.5*hz&&player.grounded&&!landing)landing=player.position.y;
          const [,,a,b,hips]=frame(hz);
          if(i/hz>.115&&i/hz<.183)assert.ok(Math.max(a,b)<3.5&&hips<3,'lost takeoff stance');
        }
        assert.ok(Math.abs(landing-.4*n-.015)<.003,`missed terrace ${n} at ${hz} Hz, landed at ${landing}`);
      }
      for(const x of [21.3,21.33,21.39]){
        player.reset({x,z:-57,yaw:Math.PI/2});
        for(let i=0;i<hz*.2;i++)frame(hz);
        key('KeyW');assert.ok(player.grounded);player.jump();
        for(let i=0;i<1.15*hz;i++){
          frame(hz);
          if(i/hz>.75)assert.ok(lowest(20.03)>1.223,'toe sank into the third terrace');
        }
      }
    }
  }finally{
    player.dispose();
  }
});

test('four rapid jump taps register in order and do not hang on a riser or lose a jump to a side scrape', async t => {
  (await createMotor([])).dispose();
  const scene=new THREE.Scene(),world=createWorld(scene),root=await loadCharacter();
  const {key,surface}=testInput(t);
  const player=await createPlayer(scene,new THREE.PerspectiveCamera(),world.colliders,[],surface,surface,surface,root);
  player.setEnabled(true);
  let now=0;
  try{
    for(const hz of [15,20,30,60,90,120])for(const period of [.8,.82,.85,.9]){
      const job=new Dispatch();
      job.select('steps');job.act(CREW[1].point);player.reset(job.checkpoint!);
      for(let j=0;j<hz*.4;j++)player.update(1/hz,now+=1/hz);
      key('KeyW');key('ShiftLeft');
      if(period===.82)for(let j=0;j<.3*hz;j++)player.update(1/hz,now+=1/hz);
      const hops=[0,1,2,3].map(step=>Math.round(step*period*hz));
      const landings:number[]=[],score=job.walk.bind(job);
      for(let i=0;i<hz*4.1;i++){
        if(hops.includes(i)){
          if(period===.9)player.jump(); // same entry point as the touch button
          else{key('Space',false);key('Space');}
        }
        if(i===Math.round((3*period+.8)*hz))key('KeyW',false);
        const wasDown=player.grounded;
        player.update(1/hz,now+=1/hz,score);
        if(!wasDown&&player.grounded)landings.push(player.position.y);
      }
      const info=hz+' Hz, '+period+' s, contacts '+landings;
      assert.ok(job.done('steps')&&landings.length>=4,info);
      landings.slice(0,4).forEach((y,i)=>assert.ok(Math.abs(y-.4*(i+1)-.015)<.003,info));
    }
  }finally{
    player.dispose();
  }
});

test('dropping past the garden ledge keeps the follow camera above the stone and David in frame', async t => {
  (await createMotor([])).dispose();
  const scene=new THREE.Scene(),world=createWorld(scene),root=await loadCharacter();
  const {key,surface}=testInput(t);
  const camera=new THREE.PerspectiveCamera(56,1,.12,600);
  const player=await createPlayer(scene,camera,world.colliders,world.cameraObstacles,surface,surface,surface,root);
  player.setEnabled(true);
  let now=0;
  try{
    for(const aspect of [390/844,16/9])for(const hz of [20,60])for(const sprint of [true,false]){
      camera.aspect=aspect;camera.updateProjectionMatrix();
      player.reset({x:15.6,z:-57,yaw:Math.PI/2,pitch:.136});
      player.update(1/hz,now+=1/hz);
      key('KeyW');key('ShiftLeft',sprint);
      for(let i=0;i<hz*2.5;i++){
        const height=camera.position.y;
        player.update(1/hz,now+=1/hz);
        camera.updateMatrixWorld();
        const head=player.renderPosition.clone();head.y+=1.75;head.project(camera);
        assert.ok(root.visible&&Math.abs(head.y)<.45&&Math.abs(head.x)<.45,'lost the avatar');
        assert.ok(camera.position.x-player.renderPosition.x>3.6,'boom collapsed against the stair');
        assert.ok(Math.abs(camera.position.y-height)*hz<2.6,'camera snapped over the lip');
      }
      assert.ok(player.grounded&&Math.abs(player.position.y-.03)<.002);
    }
    for(const z of [-55.35,-58.65])for(const side of [true,false])for(const sprint of [true,false]){
      const south=z>-57,hz=60;
      player.reset({x:side?15:16.88,z,yaw:side?(south?Math.PI:0):Math.PI/2,pitch:.136});
      player.update(1/hz,now+=1/hz);
      key(side?(south?'KeyD':'KeyA'):'KeyW');key('ShiftLeft',sprint);
      for(let frame=0;frame<8*hz&&player.position.x>5;frame++){
        const orientation=camera.quaternion.clone(),height=camera.position.y;
        player.update(1/hz,now+=1/hz);
        assert.ok(root.visible&&camera.position.distanceTo(player.renderPosition)>3.6,'view collapsed on pedestal');
        assert.ok(camera.quaternion.angleTo(orientation)<.04,'sudden rotation at the sculpture');
        if(player.renderPosition.x<11)assert.ok(Math.abs(camera.position.y-height)*hz<2.6,'sharp dip leaving steps');
      }
      assert.ok(player.position.x<=5,'no clear path beside the garden');
    }
  }finally{
    player.dispose();
  }
});

test('four identical walking jumps score the same contacts at 15–120 Hz',async t=>{
  (await createMotor([])).dispose();
  const scene=new THREE.Scene(),world=createWorld(scene),root=await loadCharacter();
  const {key,surface}=testInput(t);
  const player=await createPlayer(scene,new THREE.PerspectiveCamera(),world.colliders,[],surface,surface,surface,root);
  player.setEnabled(true);
  let now=0,baseline:number[]|undefined;
  try{
    for(const hz of [60,15,20,30,90,120]){
      const job=new Dispatch();
      job.select('steps');job.act(CREW[1].point);player.reset(job.checkpoint!);
      for(let i=0;i<hz*.4;i++)player.update(1/hz,now+=1/hz);
      const contacts:number[]=[];
      function score(point:THREE.Vector3,grounded:boolean,dt:number){
        if(job.walk(point,grounded,dt))contacts.push(Math.round(point.x*10000));
      }
      key('KeyW');
      for(let i=0;i<8*hz;i++){
        if(i%(2*hz)===hz)player.jump();
        player.update(1/hz,now+=1/hz,score);
      }
      key('KeyW',false);
      assert.equal(contacts.length,4);
      assert.ok(job.done('steps'));
      const values=[...contacts,job.bestCenters];
      if(!baseline)baseline=values;
      assert.deepEqual(values,baseline,hz+' Hz must score the same touchdown as 60 Hz');
    }
  }finally{player.dispose();}
});

test('the takeoff cue guides a walking player to all four centers and ignores other heights',async t=>{
  (await createMotor([])).dispose();
  const scene=new THREE.Scene(),world=createWorld(scene),root=await loadCharacter();
  const {key,surface}=testInput(t);
  const player=await createPlayer(scene,new THREE.PerspectiveCamera(),world.colliders,[],surface,surface,surface,root);
  player.setEnabled(true);
  const edge={x:25.97,y:.03,z:-57};
  assert.equal(takeoffGuide(1,edge,1.7)?.ready,false);
  assert.equal(takeoffGuide(1,edge,4.6)?.ready,true);
  assert.equal(takeoffGuide(1,{...edge,z:-56},4.6)?.ready,false);
  assert.equal(takeoffGuide(2,edge,4.6),undefined);
  assert.equal(takeoffGuide(0,edge,1.7),undefined);
  const blocked={...edge,x:25.355};
  for(const fraction of [.2,.25]){
    assert.equal(takeoffGuide(1,blocked,0,1.7*fraction)?.push,true);
    assert.equal(takeoffGuide(1,blocked,0,1.7*fraction)?.ready,false);
  }
  assert.equal(takeoffGuide(1,blocked,0,1.7)?.ready,true);
  assert.equal(takeoffGuide(1,blocked,.6,-.6)?.ready,false);
  let now=0;
  try{
    for(const hz of [15,20,30,60,90,120]){
      const job=new Dispatch();
      job.select('steps');job.act(CREW[1].point);player.reset(job.checkpoint!);
      for(let j=0;j<hz*.4;j++)player.update(1/hz,now+=1/hz);
      key('KeyW');
      let tapped=0;
      const score=job.walk.bind(job);
      for(let i=0;i<8*hz&&job.job;i++){
        const cue=player.grounded&&takeoffGuide(job.step,player.position,player.speed,-player.intent.x);
        if(cue&&cue.ready&&job.step!==tapped){tapped=job.step;player.jump();}
        player.update(1/hz,now+=1/hz,score);
      }
      key('KeyW',false);
      assert.equal(job.bestCenters,4,'walking on cue at '+hz+' Hz, last jump '+tapped);
    }
  }finally{player.dispose();}
});
