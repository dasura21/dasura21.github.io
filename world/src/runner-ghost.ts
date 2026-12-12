import * as THREE from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {createAvatar} from './avatar.ts';
import {START, type RelayClock} from './relay.ts';

/** Only allocate a skeleton when we actually have a run to chase. Use
 * separate bone matrices but share immutable geometry with the live player.
 * A narrow scanline silhouette leaves the course visible through the ghost. */
export function createPacer(scene:THREE.Scene,player:THREE.Group,clock:RelayClock){
  let runner:ReturnType<typeof createAvatar>|undefined;
  const ice=new THREE.MeshBasicMaterial({transparent:true,color:0x55f6ff,toneMapped:false,depthWrite:false});
  ice.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'diffuseColor.a *= mix(.37,1.,step(2.,mod(gl_FragCoord.y,4.)));\n#include <opaque_fragment>');
  };
  const point=new THREE.Vector3(),last=new THREE.Vector3();
  function create(){
    const rig=clone(player) as THREE.Group;
    let posed=false;
    rig.traverse(node=>{
      if(node instanceof THREE.Mesh)node.material=ice;
      if(node instanceof THREE.SkinnedMesh&&!posed){node.skeleton.pose();posed=true;}
    });
    const avatar=createAvatar(rig);
    rig.name='Pip · personal best';
    rig.traverse(node=>{
      if(node instanceof THREE.Mesh){
        node.castShadow=node.receiveShadow=false;
        // Skip the many tiny accessories and all of the rain-shell layer.
        if(!node.visible||node.geometry.attributes.position.count<240)node.visible=false;
      }
    });
    scene.add(rig);
    return avatar;
  }
  let previous=-1;
  return (racing:boolean)=>{
    if(!racing||!clock.replay(clock.elapsed,point)){
      if(runner)runner.root.visible=false;
      previous=-1;return;
    }
    runner??=create();
    const {root}=runner;
    if(previous<0||clock.elapsed<previous){
      last.copy(START);root.position.copy(last);root.rotation.y=START.yaw+Math.PI;
      runner.reset();previous=0;
    }
    const dt=clock.elapsed-previous;
    const distance=Math.hypot(point.x-last.x,point.z-last.z);
    if(dt>0&&distance>.0001){
      const angle=Math.atan2(point.x-last.x,point.z-last.z)-root.rotation.y;
      root.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-dt*20));
    }
    root.position.copy(point);
    ice.opacity=.48*THREE.MathUtils.smoothstep(player.position.distanceTo(point),.54,2.25);
    root.visible=ice.opacity>.01;
    if(dt>0)runner.animate(clock.elapsed,distance/dt,distance);
    previous=clock.elapsed;last.copy(point);
  };
}
