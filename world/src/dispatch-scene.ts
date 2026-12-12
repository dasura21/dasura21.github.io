import * as THREE from 'three';
import { BRIDGE_NODES, JOBS, PORTS, RELAY, TERRACES, trayExtension, TRAY_REACH, TRAY_OUT, type Dispatch, type Point } from './missions.ts';
import {GATE_HALF_WIDTH,START} from './relay.ts';
import { cluster, TAU } from './scenery.ts';

const dark=0x192d39, steel=0x74919a, enamel=0xd5d8c8, mint=0x4affdf, honey=0xffb54b;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y);
const parcelColors=[0xf8a137,0x56a7ce,0x6bc787];

/** The six air berths sit just outside controlled airspace. Only a locked
 * drone can summon a tray. Counterweights and support arms stay on the bank
 * side, so another level never requires flying through a delivery platform. */
export function createDispatchScene(scene:THREE.Scene,orders:Dispatch){
  const depot=cluster(scene,'Aerial freight berths',{round:24,block:128,rod:60,ring:20,light:120,glow:36});
  for(const [i,p] of PORTS.entries()){
    const {x,y,z}=p.point,side=p.side==='north'?-1:1,baseZ=z+side*(TRAY_REACH+1);
    const {add,glow}=depot;
    const tint=parcelColors[Math.floor(i/2)];
    add('round',dark,x,y-3.46,baseZ,4.38,.79,2.71);
    add('round',enamel,x,y-3.83,baseZ,3.33,.58,2.19);
    add('block',tint,x,y-3.55,baseZ,4.4,.22,2.78);
    add('light',mint,x,y-3.23,baseZ-side*1.37,3.16,.075,.05);
    for(const s of [-1,1]){
      const xx=x+2.18*s;
      add('rod',dark,xx,y-3.45,baseZ,1.52,.4,1.52);
      add('rod',steel,xx,y-3.23,baseZ,1.45,.06,1.45);
      add('ring',tint,xx,y-3.18,baseZ,1.46,1.46,1.46,-Math.PI*.5);
      add('rod',dark,xx,y-3.17,baseZ,.53,.13,.53);
      add('light',mint,xx,y-3.69,baseZ,1.21,.104,1.21);
      glow(mint,xx,y-3.83,baseZ,2.4,.8,.5);
      add('block',steel,x+s*1.55,y-2.61,baseZ+side*.5,.22,1.4,.25);
      add('block',tint,x+s*1.55,y-1.81,baseZ+side*.5,.224,.55,.26);
      add('light',honey,x+s*1.55,y-1.5,baseZ+side*.5,.22,.065,.26);
      glow(honey,x+s*1.55,y-1.44,baseZ+side*.5,1.15,1.1,.8);
    }
    add('block',steel,x,y-1.38,baseZ+side*.5,3.35,.16,.28);
    for(let n=0;n<=p.level;n++){
      add('light',mint,x-.17*p.level+n*.34,y-1.38,baseZ+side*.33,.23,.088,.062);
    }
  }
  depot.flush();
  const permanent=cluster(scene,'Wabash relays and river instruments',{round:10,rod:20,block:128,light:80,shadow:6,ring:14});
  for(const {x,y,z} of BRIDGE_NODES){
    permanent.add('rod',dark,x,y+.09,z,.67,.18,.67);
    permanent.add('round',dark,x,y+.68,z,.44,1.11,.43);
    permanent.add('round',honey,x,y+1.12,z,.52,.48,.48);
    permanent.add('block',dark,x,y+1.29,z,.51,.105,.49);
    permanent.shadow(x,z,1.2,.81,.7,.05);
  }
  // The sculpture's pivot is on its own planted plinth, away from the stairs.
  permanent.add('rod',steel,11,.31,-57,2.3,.64,2.3);
  permanent.add('rod',dark,11,.69,-57,2.01,.18,2.01);
  permanent.add('rod',steel,11,1.45,-57,.38,1.64,.38);
  permanent.add('ring',honey,11,.802,-57,1.78,1.78,.92,Math.PI/2);
  permanent.shadow(11,-57,4.8,3.6);
  permanent.flush();
  const activity=cluster(scene,'Dispatch lights and cargo',{block:90,round:22,rod:20,ball:16,glow:168,light:240,ring:32,shadow:24},true);
  const {add,glow,strut}=activity;
  const cargo=new THREE.Vector3(),pivot=new THREE.Object3D();
  const skyShow=festival(scene);
  let lightProgress=orders.done('bridge')?1:0;
  let open=orders.done('steps')?1:0;
  return (time:number,dt:number,storm:number,eye:Point,aircraft:THREE.Vector3,flying:boolean,reduced:boolean)=>{
    const t=reduced?0:time;
    activity.clear();
    const transfer=orders.carrying?1-orders.fraction:orders.fraction;
    // Both ends always have a tray. Only the one under the aircraft moves.
    for(const port of PORTS){
      const side=port.side==='north'?-1:1,parked=port.point.z+TRAY_REACH*side;
      const extension=orders.busy&&orders.dock===port?trayExtension(transfer):0;
      const x=THREE.MathUtils.lerp(port.point.x,aircraft.x,extension);
      const end=THREE.MathUtils.lerp(parked,aircraft.z,extension);
      const py=port.point.y-3.057;
      for(const dx of [-.34,.34]){
        add('block',steel,x+dx,py-.095,(parked+end)*.5,.105,.13,Math.abs(end-parked)+.68);
      }
      add('round',dark,x,py,end,1.29,.124,1.13);
      add('light',mint,x,py,end-side*.57,1.19,.066,.045);
    }
    // A single visible parcel follows each route, including at rest.
    for(const [i,job] of JOBS.slice(3).entries()){
      orders.parcel(job,aircraft,cargo);
      const {x,y,z}=cargo;
      const moving=orders.job===job&&orders.busy;
      const suspended=orders.carrying===job.id&&!moving;
      if(distance(eye,cargo)>95)continue;
      const sway=suspended?.052*Math.sin(t*2.3):0;
      const boxY=y+.006*(i===1?1:0);
      pivot.position.set(x,boxY,z);pivot.rotation.set(sway*.5,0,sway);pivot.updateMatrix();
      const box=pivot.matrix;
      add('round',parcelColors[i],0,0,0,.89,.56,.78,0,0,0,box);
      for(const s of [-1,1]){
        add('block',dark,.294*s,0,0,.061,.567,.784,0,0,0,box);
        add('block',enamel,0,.055,.393*s,.26,.19,.009,0,0,0,box);
        for(let bar=0;bar<6;bar++)add('block',dark,.032*bar-.09,.053,.40*s,.012,.092,.009,0,0,0,box);
      }
      add('light',mint,0,-.125,.397,.171,.033,.018,0,0,0,box);
      const cable=suspended?1:moving?THREE.MathUtils.smoothstep(transfer,.16,TRAY_OUT):0;
      if(cable>0){
        const h=THREE.MathUtils.lerp(aircraft.y-.21,y+.252,cable);
        for(const s of [-1,1])strut(dark,[aircraft.x+s*.085,aircraft.y-.2,aircraft.z],
          [aircraft.x+s*.274*cable,h,aircraft.z],.03);
        add('rod',steel,aircraft.x,h+.048,aircraft.z,.18,.098,.18);
      }
    }
    const dock=orders.dock;
    if(flying&&dock){
      const {x,y,z}=dock.point;
      const hue=orders.busy?mint:honey;
      for(let n=0;n<2;n++)add('ring',hue,x,y-1.59-n*.37,z,4.27+n*.57,4.27+n*.57,.67,Math.PI/2,0,t*.72);
      for(let j=0;j<12;j++){
        const a=j*TAU/12+t*.32;
        const xx=x+Math.sin(a)*2.06,zz=z+Math.cos(a)*2.06;
        add('light',hue,xx,y-1.53,zz,.67,.074,.105,0,a);
        glow(hue,xx,y-1.47,zz,1.34,.71,.49);
      }
    }

    const job=orders.job?.id;
    const relayOn=orders.done('bridge');
    lightProgress=THREE.MathUtils.damp(lightProgress,relayOn?1:orders.celebration?.32:0,2,dt);
    if(eye.x>-115&&eye.x<180){
      for(const [i,{x,z}] of BRIDGE_NODES.entries()){
        const color=relayOn||orders.progress('bridge')>i+1?mint:honey;
        add('light',color,x,1.301,z,.524,.061,.5);
        add('light',color,x,1.372,z,.242,.035,.247);
        glow(color,x,1.406,z,1.45,1.24,.69);
      }
      // Catenary bulbs, a runway chase, and mirrored strings of warm bulbs.
      for(const x of [25.08,36.94]){
        for(let j=0;j<40;j++){
          const z=-49.5+j,lit=j/42>1-lightProgress;
          const h=2.96+.20*(1-Math.cos(j*Math.PI/5));
          const color=lit?(j%6<3?mint:0xffbe72):0xffc380;
          const intensity=lit?1.8+.7*Math.sin(j*.53+t*2.1):.32+storm*.74;
          add('light',color,x,h,z,.127,.14,.132,0,0,0,undefined,intensity);
          if(j%2===0)glow(color,x,h,z,1.8,1.8,intensity*.76);
        }
        if(lightProgress>.008){
          add('light',mint,x,1.01,-10-20*lightProgress,.427,.052,40*lightProgress);
          add('light',0xffab63,x,2.78,-10-20*lightProgress,.27,.071,40*lightProgress);
        }
      }
      open=THREE.MathUtils.damp(open,orders.done('steps')?1:0,2.65,dt);
      if(distance(eye,{x:11,y:2,z:-57})<96){
        add('ball',0xffbb65,11,2.58,-57,.67,.67,.67);
        for(let i=0;i<11;i++){
          const a=i*TAU/11+t*.18*open;
          const r=.39+open*(.92+.19*Math.cos(t*1.5+2*a));
          const x=11+r*Math.sin(a),z=-57+r*Math.cos(a);
          const y=2.15+open*.76+Math.cos(t*.88+3*a)*open*.28;
          add('ring',i%2?0xd7a65b:0x66dbe0,x,y,z,.82,3.5,2.1,.17+open*.85,a,0);
          const tx=11+Math.sin(a)*r*2.1,tz=-57+Math.cos(a)*r*2.1;
          add('light',mint,tx,y+1.53-open*.84,tz,.108,.129,.119);
          if(open>.25)glow(mint,tx,y+1.53-open*.84,tz,1.2,1.2,open);
        }
        for(const [i,{x,y,z}] of TERRACES.entries()){
          const active=job==='steps'&&orders.step===i+1;
          if(active||orders.done('steps')||orders.progress('steps')>i+1){
            add('light',active?honey:mint,x+1.262,y-.065,z,.047,.073,5.58);
            if(active)add('ring',honey,x,y+.05,z,1.86,1.86,.5,Math.PI*.5);
          }
        }
      }
    }
    if(orders.racing){
      if(orders.step===1){
        for(let i=0;i<13;i++)add('light',i%2?0xfdf9d8:mint,START.x,.021,START.z+(i-6)*.28,.22,.03,.27);
      }
      for(let i=orders.step-1;i<Math.min(RELAY.length,orders.step+2);i++){
        const {x,z}=RELAY[i];
        const primary=i===orders.step-1;
        for(const side of [-1,1]){
          const zz=z+side*GATE_HALF_WIDTH;
          add('light',primary?honey:mint,x,1.21,zz,.088,2.42,.088,0,0,0,undefined,primary?1:.55);
          glow(primary?honey:mint,x,1.2,zz,.82,5.3,.79);
        }
        add('light',primary?honey:mint,x,.026,z,.16,.029,2*GATE_HALF_WIDTH);
        if(i===RELAY.length-1){
          for(let n=0;n<10;n++)add('light',n%2?0xffffff:mint,x,2.48,z+(n-4.5)*.34,.12,.15,.34);
        }
      }
    }
    activity.flush();
    skyShow(orders.festival,t);
  };
}

function festival(scene:THREE.Scene){
  const count=360;
  const positions=new THREE.BufferAttribute(new Float32Array(count*3),3).setUsage(THREE.DynamicDrawUsage);
  const colours=new THREE.BufferAttribute(new Float32Array(count*3),3);
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',positions);geo.setAttribute('color',colours);
  const material=new THREE.PointsMaterial({size:.62,vertexColors:true,depthWrite:false,toneMapped:false});
  const show=new THREE.Points(geo,material);
  show.name='River lights · Chicago’s four six-point stars';show.frustumCulled=false;show.visible=false;scene.add(show);
  const tint=new THREE.Color();
  for(let i=0;i<count;i++){
    tint.set([0x8effff,0xffcc77,0xe892ff,0xff665a][Math.floor(i/90)]);
    colours.setXYZ(i,tint.r,tint.g,tint.b);
  }
  return (won:boolean,time:number)=>{
    show.visible=won;if(!won)return;
    const wave=THREE.MathUtils.smootherstep(Math.sin(time*.28),-.5,.5);
    for(let i=0;i<count;i++){
      const star=Math.floor(i/90);
      const a=TAU*(i%90)/90,phi=time*.43+a*2.5+star*.68;
      const r=5.8/(.68+.78*Math.abs(Math.sin(a*3)));
      const spread=star*25-37.5;
      positions.setXYZ(i,
        spread+THREE.MathUtils.lerp(r*Math.cos(a),10*Math.cos(phi),wave),
        49+THREE.MathUtils.lerp(r*Math.sin(a),Math.sin(phi)*7+3*Math.sin(time*.82+star),wave),
        -31+wave*Math.cos(phi*.5)*6);
    }
    positions.needsUpdate=true;
  };
}
