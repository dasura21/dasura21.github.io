import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Scene,InstancedMesh,Mesh,ShaderMaterial} from 'three';
import {Attempt,CircuitBook} from '../src/circuit.ts';
import {ECHO,EVENTS,FULTON,GRID,PIER,RELIGHT,PADS,opening,laneWidth,turnCorner,airContact} from '../src/courses.ts';
import {createCircuitScene} from '../src/circuit-world.ts';
import {DISTRICTS,HOST_POINTS,roadClearance} from '../src/streets.ts';

test('Neither slalom can be completed simply by centering the car and holding W',()=>{
  for(const leg of [FULTON,GRID]){
    const runs=leg===FULTON?[[1,2],[8,9]]:[[1,2],[6,7]];
    for(const [i,j] of runs){
      const a=leg.gates[i],b=leg.gates[j],axis=a.axis==='x'?'z':'x';
      for(const pro of [false,true])assert.ok(Math.abs(a.point[axis]-b.point[axis])>laneWidth(a,pro)+laneWidth(b,pro),
        'paired flags at '+a.point[axis]+' and '+b.point[axis]+' accept a straight line');
    }
  }
});

test('The route pin leads to each street corner instead of pointing through a building',()=>{
  for(const [id,road] of [[0,FULTON],[3,GRID]] as const){
    const a=new Attempt(id);
    for(const [j,g] of road.gates.entries()){
      if(!g.turn)continue;
      const next=road.gates[j+1],corner=turnCorner(g,next);
      a.previous.copy(g.point);a.index=j+1;
      assert.deepEqual(a.goal,corner);
      const p=new Vector3().copy(a.goal!);
      for(let i=1;i<=24;i++){
        const q=p.clone().lerp(g.point,i/24);
        assert.ok(roadClearance(q.x,q.z)>2);
      }
      a.previous.copy(corner);assert.deepEqual(a.goal,next.point);
    }
  }
});

test('Missing, reversing or parking at speed does not win a driving gate',()=>{
  const a=new Attempt(0),g=FULTON.gates[0];
  assert.equal(a.advance(a.previous,2,0),undefined);assert.equal(a.time,0);
  a.previous.set(g.point.x+2,0,g.point.z);
  assert.equal(a.advance(g.point,1/30,-6),undefined);
  assert.equal(a.index,0);
  a.previous.set(g.point.x-1,0,g.point.z+6);
  const miss=a.advance({...g.point,z:g.point.z+6},1/30,20);
  assert.equal(miss?.kind,'penalty');assert.equal(a.misses,1);assert.equal(a.penalties,3);
  assert.deepEqual(a.previous.toArray(),[-334,0,84]);
  assert.equal(a.advance(g.point,.9,10)?.kind,'pass');
  assert.equal(a.rewind()?.kind,'penalty');assert.equal(a.index,1);
  assert.equal(a.advance(g.point,.1,12,7)?.kind,'penalty');
  a.index=a.count-1;
  const box=FULTON.gates.at(-1)!.point;
  for(let i=0;i<41;i++)a.advance(box,1/30,4);
  assert.equal(a.hold,0);
  for(let i=0;i<30;i++)a.advance(box,1/30,0);
  assert.equal(a.state,'won');
  assert.equal(a.rewind(),undefined);
});

test('A stationary or reversing drone cannot leave a sleeve through its roof or wall',()=>{
  for(const backwards of [false,true]){
    const a=new Attempt(2),p=PIER.gates[0].point;
    assert.equal(a.advance(p,.5,14),undefined);
    const s=a.advance({...p,x:p.x+Number(backwards),y:p.y+6},.35,10);
    assert.equal(s?.kind,'penalty');
    assert.equal(a.index,0);assert.equal(a.misses,1);
    assert.deepEqual(a.previous.toArray(),[401,18,-256]);
  }
});

test('Face gate continues west through the second half of every tunnel',()=>{
  for(const [id,leg] of [[2,PIER],[3,RELIGHT]] as const)for(const [index,g] of leg.gates.entries()){
    if(g.type!=='sleeve')continue;
    const a=new Attempt(id,false,id===3?32:0);
    a.index=index;a.previous.copy(g.point);a.previous.x-=3;
    assert.ok(a.goal!.x<=g.point.x-5);
  }
});

test('Iris, lift and rotor use their actual moving aperture throughout a crossing',()=>{
  const iris=PIER.gates.find(g=>g.type==='iris')!;
  assert.equal(airContact(iris,0,iris.point,false),'');
  assert.equal(airContact(iris,Math.PI/1.58,iris.point,false),'Iris closed');
  for(const [index,gate] of PIER.gates.entries())for(const pro of [false,true]){
    if(gate.type==='dock')continue;
    const a=new Attempt(2,pro);
    a.index=index;a.clock=1.1;
    const t=a.clock+.025;
    const aim=opening(gate,t,pro).aim;
    if(gate.type==='rotor')assert.equal(airContact(gate,t,gate.point,pro),'Rotor contact');
    a.previous.copy(aim);a.previous.x+=6;
    const s=a.advance({...aim,x:aim.x-6},.05,16);
    if(airContact(gate,t,aim,pro))assert.equal(s?.kind,'penalty');
    else assert.deepEqual(s,{kind:'pass',perfect:true},gate.type);
  }
});

test('A finish requires a slow stable hover above the surface of the pad',()=>{
  const a=new Attempt(2),q=PIER.gates.at(-1)!.point;a.index=a.count-1;
  for(let j=0;j<50;j++)a.advance({...q,y:q.y-1.35},1/30,.1);
  assert.equal(a.state,'active');
  for(let j=0;j<50;j++)a.advance(q,1/30,3);
  assert.equal(a.hold,0);
  for(let j=0;j<34;j++)a.advance(q,1/30,.01);
  assert.equal(a.state,'won');
});

const step=(i:number)=>({x:ECHO.start.x+PADS[i].dx,y:0,z:ECHO.start.z+PADS[i].dz});
function watch(a:Attempt){
  const hear:number[]=[];
  for(let i=0;i<220&&a.listen;i++){
    const s=a.advance(ECHO.start,1/30);
    if(s?.kind==='note')hear.push(s.pad);
  }
  assert.deepEqual(hear,a.melody);
}
test('Lyra plays and acknowledges every note including the last step in all three phrases',()=>{
  for(const pro of [false,true]){
    const a=new Attempt(1,pro,0,()=>.4);
    for(let round=0;round<3;round++){
      assert.equal(a.index,round);
      watch(a);
      const melody=[...a.melody];
      assert.equal(melody.length,3+round+Number(pro));
      for(const [j,pad] of melody.entries()){
        const s=a.advance(step(pad),.033);
        assert.equal(s?.kind,j===melody.length-1?round===2?'won':'round':'note');
        assert.ok(s&&'pad' in s&&s.pad===pad,'a played note went silent');
        if(j<melody.length-1)assert.equal(a.advance(step(pad),.033),undefined);
      }
    }
    assert.equal(a.state,'won');
  }
});

test('Replay and wrong notes restart the same phrase, silence jumping, stop on timeout',()=>{
  const a=new Attempt(1,false,0,()=>0);
  assert.equal(a.rewind(),undefined);
  watch(a);assert.equal(a.advance(step(1),.1,1,0,false),undefined);
  assert.equal(a.advance(step(1),.1)?.kind,'penalty');assert.equal(a.misses,1);
  watch(a);assert.equal(a.rewind()?.kind,'penalty');
  assert.equal(a.advance(ECHO.start,a.remaining)?.kind,'lost');
  assert.equal(a.advance(ECHO.start,.1),undefined);assert.equal(a.rewind(),undefined);
});

test('Book separates both difficulties, reloads the relay and unlocks exactly the earned colors',()=>{
  let value='';
  const save={getItem:()=>value,setItem:(_:string,data:string)=>{value=data;}};
  const book=new CircuitBook(save);
  book.repaint(1);assert.equal(book.paint,0);
  const relay=new Attempt(3);relay.state='transfer';relay.clock=45;book.store(relay);
  const next=new CircuitBook(save);assert.equal(next.firstLeg(false),45);assert.equal(next.stars,0);
  const flight=new Attempt(3,false,next.firstLeg(false));
  flight.clock=52;flight.state='lost';next.store(flight);assert.equal(next.firstLeg(false),45);
  flight.state='won';assert.ok(next.store(flight));assert.equal(next.best(3),97);
  assert.equal(new CircuitBook(save).firstLeg(false),0);
  assert.equal(next.unlocked(5),false);assert.ok(next.unlocked(4));
  for(let i=0;i<3;i++){
    const a=new Attempt(i,true);a.state='won';a.clock=36;next.store(a);
    a.clock=40;assert.ok(!next.store(a));assert.equal(next.best(i,true),36);assert.equal(next.best(i),0);
  }
  next.repaint(5);
  assert.equal(new CircuitBook(save).paint,5);assert.equal(new CircuitBook(save).stars,4);
  value='{"paint":4,"times":[["34",0],[-1],[],[0.01,500]],"transfer":[0,122]}';
  const recovered=new CircuitBook(save);
  assert.equal(recovered.stars+recovered.paint+recovered.firstLeg(true),0);
  value='{';
  assert.equal(new CircuitBook(save).stars,0);
});

test('Every course and host fits its instance budget when rendered in either difficulty',()=>{
  const draw=createCircuitScene(new Scene()),book=new CircuitBook();
  for(const p of HOST_POINTS)draw(p,1,book);
  for(const id of EVENTS.keys())for(const pro of [false,true])for(const prior of id===3?[0,33]:[0]){
    const a=new Attempt(id,pro,prior);
    for(let i=0;i<a.count;i++){
      a.index=i;
      for(const clock of [0,.7,2.13,6]){
        a.clock=clock;draw(a.leg.start,1,book,a);
      }
    }
    a.state='lost';draw(a.leg.start,1,book,a);
  }
});

test('A rewind pauses the time cost until a fresh input, including on touch',()=>{
  for(const id of [0,2]){
    const a=new Attempt(id);
    a.advance(a.previous,.4,5);a.rewind();
    assert.equal(a.state,'armed');
    for(let j=0;j<18;j++)a.advance(a.previous,1/20);
    assert.equal(a.time,3.4);
    a.advance(a.previous,.05,1);
    assert.equal(a.state,'active');
  }
});

test('The music game never lets the walker disappear outside the fixed camera',()=>{
  const a=new Attempt(1);
  watch(a);
  const s=a.advance({...ECHO.start,x:ECHO.start.x+6.3},.05,4.6);
  assert.equal(s?.kind,'penalty');
  assert.ok(a.listen);
  assert.deepEqual(s?.kind==='penalty'?s.reset:null,ECHO.start);
});

test('Denied storage limits progress to this session and is reported to the result screen',()=>{
  const book=new CircuitBook({getItem(){return null;},setItem(){throw new Error('quota');}});
  const a=new Attempt(3);a.clock=31.43;a.state='transfer';
  book.store(a);assert.equal(book.firstLeg(false),a.clock);
  assert.equal(book.persisted,false);
});

test('Rotors use the safe moving aim for the instrument and the text prompt',()=>{
  for(const pro of [true,false])for(const [id,leg] of [[2,PIER],[3,RELIGHT]] as const){
    const a=new Attempt(id,pro,id===3?35:0);
    a.state='active';
    for(const [i,gate] of leg.gates.entries()){
      if(gate.type!=='rotor')continue;
      a.index=i;
      for(const phase of [Math.PI,Math.PI*2]){
        a.clock=phase/(.96*(pro?1.24:1));
        const aim=a.goal!;
        assert.equal(airContact(gate,a.clock,aim,pro),'');
        assert.equal(a.hint({...aim,x:aim.x+1}),'Avoid the red bar');
        assert.match(a.hint(gate.point),new RegExp(Math.round(aim.y)+' m'));
      }
    }
  }
});

test('The dock aim centers the safe height range, and a low or high hover always tells the pilot how to correct',()=>{
  for(const id of [2,3]){
    const a=new Attempt(id,false,id===3?35:0);
    if(a.leg.kind!=='fly')throw Error();
    a.index=a.count-1;a.state='active';
    const g=a.leg.gates.at(-1)!.point;
    const lower=id===3?-.095:-.37;
    const low={...g,y:g.y+lower-.07},high={...g,y:g.y+1.67};
    a.advance(low,.1);
    assert.match(a.hint(low),/Climb/);
    assert.equal(a.hold,0);
    a.advance(high,.1);
    assert.match(a.hint(high),/Dive/);
    assert.equal(a.hold,0);
    const target=a.goal!;
    assert.ok(Math.abs(target.y-(g.y+(lower+1.63)*.5))<.1);
    for(const offset of [lower,0,.8,1.62]){
      const p={...g,y:g.y+offset};
      assert.equal(a.liftCue(p),'On level');
      a.advance(p,.1);
      assert.ok(a.hold>0);
    }
    assert.match(a.liftCue(low),/↑/);assert.match(a.liftCue(high),/↓/);
  }
});

test('The Echo bandstand responds to the current note and returns to idle after leaving the challenge',()=>{
  const scene=new Scene(),draw=createCircuitScene(scene),book=new CircuitBook(),a=new Attempt(1,false,0,()=>.01);
  const p=ECHO.start;
  draw(p,0,book,a);
  const stage=scene.getObjectByName('Echo Pavilion · record');
  assert.ok(stage instanceof Mesh&&stage.visible&&stage.material instanceof ShaderMaterial);
  const u=stage.material.uniforms;
  const hosts=scene.getObjectByName('Four Star Circuit · marshals · light');
  assert.ok(hosts instanceof InstancedMesh&&hosts.count>0,'Lyra left the stage');
  assert.equal(u.beat.value,0);
  const note=a.advance(p,.94);
  draw(p,.94,book,a);
  assert.equal(note?.kind,'note');
  assert.ok(u.beat.value>.5);
  assert.equal(a.phraseStep,1);
  assert.equal(u.pad.value,note?.pad);
  for(let j=0;j<360&&a.listen;j++)a.advance(p,1/60);
  draw(p,4,book,a);
  assert.equal(a.phraseStep,0);
  assert.equal(u.beat.value,0);
  a.advance(step(a.melody[0]),.02);
  draw(p,5,book,a);
  assert.equal(a.phraseStep,1);
  assert.ok(u.beat.value>.5);
  a.rewind();draw(p,5,book,a);
  assert.equal(a.phraseStep,0);
  assert.equal(u.beat.value,0);
  draw(p,6,book);
  assert.equal(u.pad.value,-1);
  draw(FULTON.start,7,book);
  assert.ok(!stage.visible);
});
