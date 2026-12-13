import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Attempt,CircuitBook} from '../src/circuit.ts';
import {stepOut} from '../src/drive.ts';
import {build,driveCourse,flyCourse} from './course-setup.ts';

const w=build();
test('Stepping out by the river never lands in the water, truss or another obstacle',()=>{
  for(const x of [-365,-233,295,427])for(const side of [-1,1])for(const z of [-10.5,-49.5]){
    const p={x:x+4*side,z,heading:0};
    w.update(0,0,new Vector3(p.x,0,p.z));
    const exit=stepOut(p,w.colliders);
    assert.ok(exit&&Math.abs(exit.x-x)<4.8);
    assert.ok(w.colliders.every(({center:c,half:h})=>c[1]+h[1]<.06||c[1]-h[1]>1.95||Math.abs(c[0]-exit.x)>h[0]+.45||Math.abs(c[2]-exit.z)>h[2]+.45));
  }
});
test('A free flight encounters the observation wheel and moving turbine blades at their visible positions',()=>{
  const v=new Vector3();
  for(const p of [[361,53,-317],[385,29,-317],[97,54,265.8]] as const){
    const point=new Vector3(...p);
    w.update(0,0,point,0,point);
    assert.ok(w.airspace.resolve(point,v),p.toString());
  }
  const open=new Vector3(97,54,265.8);
  w.update(Math.PI/3/.67,0,open,0,open);
  assert.equal(w.airspace.resolve(open,v),false);
});
test('Real courses admit digital steering, manual altitude, and a saved handoff in dry and wet conditions',()=>{
  for(const [fps,pro,rain] of [[20,true,1],[30,false,0],[60,true,0]] as const){
    let data='';
    const store={getItem:()=>data,setItem:(_:string,v:string)=>{data=v;}};
    const book=new CircuitBook(store);
    for(const id of [0,3]){
      const a=new Attempt(id,pro);
      const result=driveCourse(w,a,fps,rain,pro);
      assert.equal(result[0],id===3?'transfer':'won',JSON.stringify(result));
      book.store(a);
    }
    const loaded=new CircuitBook(store);
    for(const id of [2,3]){
      const a=new Attempt(id,pro,id===3?loaded.firstLeg(pro):0);
      const result=flyCourse(w,a,fps,rain);
      assert.equal(result[0],'won',JSON.stringify(result));
      assert.ok(loaded.store(a));assert.ok(a.time<a.limit);
    }
    assert.equal(loaded.stars,3);
    assert.equal(loaded.firstLeg(pro),0);
    assert.ok(loaded.best(3,pro)>60);
  }
});
