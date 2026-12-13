import test from 'node:test';
import assert from 'node:assert/strict';
import {createCityTraffic,loopLane} from '../src/city-traffic.ts';
import {roadClearance} from '../src/streets.ts';

const away={x:0,z:0};
test('Thirty local cars stay in their own lanes over complete circuits, slowing before bends',()=>{
  const fleet=createCityTraffic();
  assert.equal(fleet.cars.length,30);
  for(let frame=0;frame<15*222;frame++){
    fleet.update(1/15,away);
    for(let i=0;i<fleet.cars.length;i++){
      const a=fleet.cars[i];
      if(a.bend===0)assert.ok(a.velocity<6.6);
      for(const d of [-1,1])assert.ok(roadClearance(a.x+d*1.86*Math.cos(a.angle),a.z+d*1.86*Math.sin(a.angle))>1.17);
      for(let j=0;j<i;j++){
        const b=fleet.cars[j];
        if(Math.abs(a.x-b.x)>6||Math.abs(a.z-b.z)>6)continue;
        assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>5.5,'overlap '+i+' at '+a.x+','+a.z);
      }
    }
  }
  for(const v of fleet.cars)assert.ok(v.odometer>v.lane.length);
});

test('A sweep around the same block stays tangent in either direction and wraps without a jump',()=>{
  for(const clockwise of [true,false]){
    const lane=loopLane(31,163,82,188,clockwise);
    const p={x:0,z:0,angle:0,bend:0},q={...p};
    for(let i=0;i<1001;i++){
      lane.sample(lane.length*i/1000,p);lane.sample(lane.length*i/1000+.001,q);
      assert.ok(Math.abs((q.x-p.x)*1000-Math.cos(p.angle))<.0002);
      assert.ok(Math.abs((q.z-p.z)*1000-Math.sin(p.angle))<.0002);
    }
  }
});

test('Yield to a parked car or walker anywhere along the loop, then clear the queue',()=>{
  const pilot=createCityTraffic().cars[0];
  for(const point of [62,241,245,249,252,257,316]){
    const p={x:0,z:0,angle:0,bend:0};
    pilot.lane.sample(point,p);
    for(const driving of [true,false]){
      const fleet=createCityTraffic(),v=fleet.cars[0];
      v.station=point-29;
      v.lane.sample(v.station,v);
      const start=v.odometer;
      for(let tick=0;tick<300;tick++)fleet.update(1/30,driving?away:p,driving?p:undefined);
      assert.ok(v.odometer-start<26.2&&v.velocity<.02,point+' '+v.odometer+' '+v.velocity);
      for(let tick=0;tick<180;tick++)fleet.update(1/30,away);
      assert.ok(v.odometer>31&&v.velocity>4);
    }
  }
});

test('Low and high frame rates update all car positions, speed and signal phase together',()=>{
  const a=createCityTraffic(),b=createCityTraffic();
  for(let j=0;j<15*25;j++)a.update(1/15,away);
  for(let j=0;j<60*25;j++)b.update(1/60,away);
  for(let i=0;i<a.cars.length;i++){
    const x=a.cars[i],y=b.cars[i];
    for(const key of ['x','z','angle','velocity','odometer','bend'] as const)assert.equal(x[key],y[key]);
  }
});
