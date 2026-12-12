import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {CabRide} from '../src/cab.ts';
import {PLACES} from '../src/atlas.ts';
import {RiverPassport,standAt} from '../src/passport.ts';
import {createWorld} from '../src/world.ts';
import {createGroundGuide} from '../src/wayfinding.ts';
import {createDiscovery,STATION_IDS} from '../src/discovery.ts';
import {createMotor,RIVER_ENTRY} from '../src/player.ts';

function memory(){
  const store=new Map<string,string>();
  return {getItem:(key:string)=>store.get(key)??null,setItem:(key:string,value:string)=>store.set(key,value)};
}

test('the passport requires a stand, accepts any order and survives shortcut resets',()=>{
  const {exhibits}=createWorld(new Scene()),storage=memory();
  const guide=createDiscovery(storage),book=new RiverPassport(exhibits,storage);
  for(const id of STATION_IDS)guide.visit(id);
  assert.equal(guide.completed,4);
  assert.equal(book.count,0);
  assert.deepEqual(book.stops.map(s=>s.id).sort(),STATION_IDS.slice().sort());
  for(const place of PLACES)if(place.exhibit){
    const p={...place,y:.03},id=standAt(exhibits,p)!.id;
    assert.equal(id,place.exhibit);
    assert.ok(!book.stamp(id,{...p,x:120}));
    assert.ok(!book.stamp(id,{...p,z:NaN}));
    assert.ok(book.stamp(id,p));
    assert.ok(!book.stamp(id,p));
    assert.ok(!book.target,'an independent visit never takes over the active mission');
  }
  guide.reset();
  const restored=new RiverPassport(exhibits,storage);
  assert.ok(restored.complete);
  assert.ok(!restored.start({x:1,y:0,z:0}));
});

test('the passport walk reaches all four exhibits in either direction with the real ground guide',async()=>{
  const w=createWorld(new Scene()),guide=createGroundGuide(w.colliders);
  const motor=await createMotor(w.colliders,true,RIVER_ENTRY),p=motor.position;
  try{
    for(const run of [false,true])for(const west of [false,true]){
      motor.reset(west?undefined:{x:61,z:4.1});
      const storage=memory();
      let book=new RiverPassport(w.exhibits,storage);
      book.start(p);
      const route:string[]=[];
      for(let frame=0;frame<6600&&book.target;frame++){
        const id=book.target.id;
        if(standAt(w.exhibits,p)?.id===id){
          assert.ok(book.stamp(id,p));route.push(id);
          if(book.count===2)book=new RiverPassport(w.exhibits,storage);
        }else{
          const t=guide(p,book.target.point),x=t.x-p.x,z=t.z-p.z;
          const v=(run?4.6:1.7)/Math.max(.002,Math.hypot(x,z));
          motor.update(1/60,x*v,z*v);
        }
      }
      assert.ok(book.complete,'blocked at '+p.toArray()+' en route to '+book.target?.name+' at '+(run?'run':'walk'));
      const fromWest=['drone','vision','transit','research'];
      assert.deepEqual(route,west?fromWest:fromWest.reverse());
      assert.ok(!new RiverPassport(w.exhibits,storage).target);
    }
  }finally{motor.dispose();}
});

test('a walk begun inside an eastbound cab starts at the actual drop-off',()=>{
  const world=createWorld(new Scene()),book=new RiverPassport(world.exhibits);
  const car={x:10.8,lane:22,direction:1,speed:6.7,kind:'cybercab',length:4.7} as const;
  const moving={...car,x:10.8};
  const ride=new CabRide([moving]);
  ride.board(moving.x);
  assert.equal(book.first({x:10.8,y:0,z:-7.74})?.name,'Chicago');
  moving.x=58;
  const preview=ride.dropOff(world.colliders)!;
  assert.equal(book.first({...preview,y:0})?.name,'State–Lake');
  assert.ok(ride.active);
  const actual=ride.leave(world.colliders)!;
  assert.deepEqual(actual,preview);
  assert.equal(book.start({...actual,y:0})?.name,'State–Lake');
});

test('private storage, duplicates, unknown IDs and a stale target cannot forge extra stamps or strand the walk',()=>{
  const {exhibits}=createWorld(new Scene());
  const data={getItem:()=>JSON.stringify({earned:['drone','drone','nope'],next:'drone'}),setItem(){throw Error('denied');}};
  const book=new RiverPassport(exhibits,data);
  assert.equal(book.count,1);assert.ok(!book.target);
  const p={x:1.45,y:0,z:-1.3};
  assert.equal(book.start(p)?.id,'vision');book.stop();assert.ok(!book.target);
  assert.ok(book.stamp('vision',p));assert.equal(book.count,2);
  const temp=new RiverPassport(exhibits,{getItem(){throw Error('blocked');},setItem:data.setItem});
  assert.ok(temp.stamp('vision',p));assert.equal(temp.count,1);
});
