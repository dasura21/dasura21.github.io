import * as THREE from 'three';
import {randomSource} from './scenery.ts';

/**
 * Streets behind the Riverwalk, seen at very low and very high altitudes.
 * Centre the keylines between the actual 52 m skyline columns. At night
 * sidewalk lamps share the ground pass, including their pools of light.
 */
export function createCityGround(){
  const material=new THREE.MeshStandardMaterial({color:0x929890,roughness:.95});
  material.name='Aerial street grid';
  const wet={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.streetWet=wet;
    shader.vertexShader='varying vec2 cityXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncityXZ=(modelMatrix*vec4(transformed,1.)).xz;');
    shader.fragmentShader='varying vec2 cityXZ; uniform float streetWet;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      // South Loop starts just beyond the Wacker shopfronts. The North
      // Bank has offset blocks and a pedestrian plaza by the landmark towers.
      float axis=cityXZ.y>0.?cityXZ.y-64.5:-cityXZ.y-212.5;
      vec2 metric=vec2(52.,55.);
      vec2 cell=vec2(cityXZ.x,axis+27.5);
      vec2 p=abs(mod(cell,metric)-metric*.5);
      if(cityXZ.y<0.){
        vec2 q=vec2(cityXZ.x,-cityXZ.y);
        // Streets finish at the pedestrian edges before they reach a
        // building. Narrow service lanes share the sidewalk light spacing.
        float avenue=abs(q.y-159.9);
        float west=length(vec2(q.x+23.5,min(q.y-105.,0.)));
        float east=length(vec2(q.x-30.,q.y-clamp(q.y,104.,180.)));
        float laneX=abs(mod(q.x+66.,132.)-66.);
        float lanes=max(0.,abs(laneX-40.5))*1.95;
        float side=length(vec2(lanes,min(q.y-111.,0.)));
        float secondary=mix(side,999.,step(abs(q.x),201.));
        float arts=min(min(west,east),secondary);
        float crossStreet=length(vec2(max(0.,min(q.x+13.,111.-q.x)),abs(q.y-212.5)));
        if(q.y<212.5){
          p.x=arts;
          p.y=min(avenue,crossStreet);
        }else if(q.y<227.5){
          p.y=crossStreet;
          p.x=length(vec2(p.x,min(q.y-225.,0.)));
        }
      }
      float d=min(p.x,p.y), along=max(p.x,p.y);
      float f=max(.01,max(fwidth(cityXZ.x),fwidth(cityXZ.y)));
      float aa=min(f*.55,1.25);
      float road=1.-smoothstep(3.52-aa,3.59+aa,d);
      float corner=1.-smoothstep(3.55-aa,3.66+aa,along);
      float offset=fract(sin(dot(floor((cityXZ+.6)/16.),vec2(31.4,56.7)))*4991.);
      float edge=1.-smoothstep(.06,.12+aa,abs(d-3.71));
      float detail=1.-smoothstep(.1,.86,f);
      float stripe=1.-smoothstep(.032,.077+aa,abs(mod(d+.27,.54)-.27));
      float crosswalk=(1.-smoothstep(.75-aa,.84+aa,abs(along-5.05)))*mix(.11,stripe,detail);
      float lane=(1.-smoothstep(.026,.064+aa,abs(d-.103)))*detail*smoothstep(6.4,6.65,along);
      vec2 slab=abs(mod(cityXZ+.75,1.5)-.75);
      float seams=(1.-smoothstep(.01,.022+aa,min(slab.x,slab.y)))*detail;
      float plaza=mix(.68,.82,offset)*(1.-seams*.34);
      vec3 ground=mix(vec3(plaza),vec3(.18,.205,.225),road);
      ground+=vec3(.34)*edge*detail*(1.-corner);
      ground+=road*(vec3(1.23,.76,.23)*lane+vec3(1.63,1.59,1.48)*crosswalk);
      diffuseColor.rgb*=ground;
      vec2 bulb=vec2(d-4.26,mod(along+1.4,11.)-5.5);
      float dd=dot(bulb,bulb);
      float pool=1./(1.+dd*.36);
      vec3 colour=mix(vec3(1.,.537,.198),vec3(.145,.604,1.),step(.7,offset));
      totalEmissiveRadiance+=colour*streetWet*(.149*pool+2.2/(1.+dd*129.))*(1.-corner);`);
  };
  return {material,wet};
}

/** Concrete is sampled in metres, including instanced transforms, not stretched box UVs. */
export function createPavement(template?:THREE.Group){
  const carrier=template?.getObjectByName('PavementMaterial') as THREE.Mesh|undefined;
  const material=carrier?(carrier.material as THREE.MeshStandardMaterial).clone():new THREE.MeshStandardMaterial({color:0xa2a59b,roughness:.9});
  material.name='World-space concrete slabs';material.metalness=0;
  for(const texture of [material.map,material.normalMap,material.roughnessMap])if(texture){
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;texture.needsUpdate=true;
  }
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 pavingWorld;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 pavingPosition=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        pavingPosition=instanceMatrix*pavingPosition;
      #endif
      pavingWorld=(modelMatrix*pavingPosition).xyz;
      #ifdef USE_MAP
        vMapUv=pavingWorld.xz*.5;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv=pavingWorld.xz*2.0;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv=pavingWorld.xz*.5;
      #endif`);
    shader.fragmentShader='varying vec3 pavingWorld;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 pavingCell=pavingWorld.xz/vec2(1.2,.6);
      pavingCell.x+=mod(floor(pavingCell.y),2.0)*.5;
      vec2 pavingEdge=min(fract(pavingCell),1.0-fract(pavingCell))*vec2(1.2,.6);
      // Feather and fade thin joints before they become subpixel at grazing angles.
      float footprint=max(fwidth(pavingWorld.x),fwidth(pavingWorld.z));
      float joint=(1.0-smoothstep(.004,.014+footprint*.35,min(pavingEdge.x,pavingEdge.y)))
                  *(1.0-smoothstep(.015,.09,footprint));
      float slabVariation=fract(sin(dot(floor(pavingCell),vec2(127.1,311.7)))*43758.5453);
      diffuseColor.rgb*=mix(.94,1.04,slabVariation)*mix(1.0,.48,joint);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      // Shallow pooled water settles in broad irregular patches between dry slabs.
      float poolField=sin(pavingWorld.x*.57+sin(pavingWorld.z*.91))+
                      .65*sin(pavingWorld.z*1.18+pavingWorld.x*.33);
      float pool=smoothstep(.12,1.23,poolField)*clamp((1.0-roughness)*2.2,0.0,1.0);
      roughnessFactor=mix(roughnessFactor,.105,pool);
      diffuseColor.rgb*=1.0-.18*pool;`);
  };
  material.customProgramCacheKey=()=> 'riverwalk-concrete-world-v2';
  return material;
}

/** Planks are measured in metres. One material covers both directions of
 * decking, the benches and the narrow rails on the planters. */
export function createTimber(){
  const wood=new THREE.MeshStandardMaterial({color:0xb98258,roughness:.83});
  wood.name='Riverwalk · oiled ash';
  wood.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 lumber;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 lumberSize=vec3(1.);
      #ifdef USE_INSTANCING
        lumberSize=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      #endif
      vec3 plank=transformed*lumberSize;
      vec2 axis=lumberSize.z>lumberSize.x?plank.zx:plank.xz;
      lumber=vec2(axis.x,abs(normal.y)>.5?axis.y:plank.y);
      #ifdef USE_INSTANCING
        lumber.x+=instanceMatrix[3].x*1.38;
      #endif`);
    shader.fragmentShader='varying vec2 lumber;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      float row=lumber.y/.164+.5;
      float board=fract(sin(floor(row)*52.4+17.32)*4193.34);
      float local=fract(row)-.5;
      float footprint=max(fwidth(row),.0001);
      float cut=1.-smoothstep(.479-min(.29,footprint)*.5,.49+min(.29,footprint)*.5,abs(local));
      float nearBoard=1.-smoothstep(.18,.71,footprint);
      float ripple=sin(lumber.x*3.14+board*18.)*.31+sin(lumber.x*1.57+board*32.);
      float growth=(local+.038*ripple)*31.+ripple*local;
      float grain=.08*sin(growth)+.055*sin(2.2*growth+ripple)+.046*cos(6.1*growth);
      float edges=.86+.14*smoothstep(.0,.096,.5-abs(local));
      float timber=mix(.95,(.84+.35*board+grain*(1.-smoothstep(.016,.068,footprint)))*edges,nearBoard);
      diffuseColor.rgb*=timber*mix(1.,.19+.81*cut,nearBoard);`);
  };
  return wood;
}

/** The player vehicle illuminates both asphalt batches in the original
 * road pass. One shared pose keeps the beam steady across tile edges. */
export class DrivingLights {
  readonly pose=new THREE.Vector4(0,0,0,0);
  readonly brake={value:0};
  aim(p?:THREE.Vector3,heading=0,braking=false){
    if(p)this.pose.set(p.x,p.z,Math.sin(heading),-Math.cos(heading));
    else this.pose.set(0,0,0,0);
    this.brake.value=p&&braking?1:0;
  }
}

/** Mip-filtered aggregate and rubber wear interrupt the smooth grazing
 * reflection. The marks are continuous across the recycled street tiles. */
export function createAsphalt(grid:boolean,lights:DrivingLights){
  const size=256,bytes=new Uint8Array(size*size),rng=randomSource(2047);
  for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(rng()*256);
  const grain=new THREE.DataTexture(bytes,size,size,THREE.RedFormat);
  grain.generateMipmaps=true;
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  grain.magFilter=THREE.LinearFilter;
  grain.minFilter=THREE.LinearMipmapLinearFilter;
  grain.needsUpdate=true;
  const road=new THREE.MeshStandardMaterial({color:0x454c51,roughness:.9});
  road.name=grid?'City circuit · asphalt':'Wacker Drive · milled asphalt';
  road.customProgramCacheKey=()=>grid?'asphalt-grid':'asphalt-wacker';
  road.addEventListener('dispose',()=>grain.dispose());
  road.onBeforeCompile=shader=>{
    shader.uniforms.chips={value:grain};
    shader.uniforms.beam={value:lights.pose};
    shader.uniforms.brakeLamp=lights.brake;
    shader.vertexShader='varying vec2 street; varying vec2 localLane; varying vec2 laneDir;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 pointOnRoad=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        pointOnRoad=instanceMatrix*pointOnRoad;
      #endif
      street=(modelMatrix*pointOnRoad).xz;
      localLane=street;laneDir=vec2(1.,0.);
      #ifdef USE_INSTANCING
        vec2 centre=(modelMatrix*instanceMatrix[3]).xz;
        laneDir=abs(instanceMatrix[0].x)>abs(instanceMatrix[2].z)?vec2(1.,0.):vec2(0.,1.);
        localLane=vec2(dot(street,laneDir),dot(street-centre,laneDir.yx)+18.5);
      #endif`);
    shader.fragmentShader='uniform vec4 beam; uniform float brakeLamp; uniform sampler2D chips; varying vec2 street; varying vec2 localLane; varying vec2 laneDir;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float wet=clamp((.9-roughness)/.65,0.,1.);
        float grit=texture2D(chips,street*.232).r;
        float grainy=texture2D(chips,street*.036).r;
        float water=texture2D(chips,street*.0014).r;
        vec2 lane=${grid?'localLane':'street'};
        float tire=min(abs(lane.y-15.5),abs(lane.y-22.));
        float wheels=1.-smoothstep(.06,.61,abs(tire-.85));
        float sheen=smoothstep(.28,.87,water*.81+grainy*.19);
        float width=max(fwidth(lane.y),.003);
        float edge=abs(abs(lane.y-18.5)-6.72);
        float stripe=(1.-smoothstep(.045,.082+width*.27,edge))*(1.-smoothstep(.15,.8,width));
        float channel=step(7.88,abs(lane.y-18.5));
        float runoff=step(8.016,abs(lane.y-18.5));
        float section=abs(mod(street.x,13.2)-6.6);
        float drain=${grid?'0.':'step(.08,section)*step(section,.78)*runoff'};
        float bars=smoothstep(.51,.72,cos(street.x*61.))*(1.-smoothstep(.028,.12,fwidth(street.x)));
        diffuseColor.rgb*=.58+grit*.47+grainy*.30+water*.075;
        diffuseColor.rgb*=1.-.18*wheels-.16*wet*sheen+channel*.18;
        diffuseColor.rgb*=1.-drain*(.95-.91*bars);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.48,.45),stripe*(.65+grit*.35));
        roughnessFactor=mix(.83-.067*wheels,.46-.286*sheen-.038*wheels,wet)+(grit-.5)*.126;
      `)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        // A broken near-ground reflection of the long shopping frontage.
        float spread=(grainy-.5)*.106+(water-.5)*.24;
        // Intersect the reflected sightline with the south shopfront. Dampen
        // near the horizon where a screen pixel can cover several stores.
        vec2 sight=street-cameraPosition.xz;
        ${grid?`
        // Project both sides separately so reflections stretch toward the
        // camera and break up at the crown instead of striping the road.
        float across=dot(sight,laneDir.yx);
        float plane=(13.7-sign(across)*(lane.y-18.5))/max(.5,abs(across));
        float az=lane.x+dot(sight,laneDir)*plane+spread*3.4;
        float edgeGlow=smoothstep(1.9,5.9,abs(lane.y-18.5))*smoothstep(.6,3.,abs(across));
        `:`
        float plane=(31.5-street.y)/max(.5,sight.y);
        float az=street.x+sight.x*plane+spread;
        float edgeGlow=smoothstep(.45,3.0,sight.y)*smoothstep(13.,25.,street.y);`}
        float line=abs(mod(az,6.0)-3.);
        float roadGlow=(1.-smoothstep(.035,.7+sheen*.68,line))*(1.-smoothstep(.4,4.,fwidth(az)));
        float glancing=edgeGlow*(1.-smoothstep(3.,15.,cameraPosition.y*plane));
        vec3 electric=mix(vec3(.02,.26,.44),vec3(.56,.049,.21),smoothstep(-.4,.4,sin(az*.272)));
        totalEmissiveRadiance+=electric*roadGlow*wet*glancing*(.045+sheen*.61);

        // Two asymmetric dipped beams. Narrow hot spots widen as they
        // reach the far edge. Brake reflections break up in the aggregate.
        vec2 rel=street-beam.xy;
        if(dot(beam.zw,beam.zw)>.5&&dot(rel,rel)<625.){
          float ahead=dot(rel,beam.zw);
          float lateral=dot(rel,vec2(-beam.w,beam.z));
          float depth=max(ahead-1.86,0.);
          float offset=abs(lateral-depth*.044);
          float lobe=abs(offset-.71-depth*.064)/(.39+.212*depth);
          float cutoff=smoothstep(.21,2.73,depth)*(1.-smoothstep(8.,18.8+2.63*step(0.,lateral),depth));
          float beamProfile=(1.-smoothstep(.12,1.34,lobe))*.63+.42*(1.-smoothstep(.16,1.85,lobe));
          float falloff=cutoff*beamProfile*(.56+grit*.35+grainy*.27)/(.92+.009*depth*depth);
          totalEmissiveRadiance+=vec3(.72,.88,1.)*falloff*mix(.021,.29,wet);
          float rear=-ahead-2.18;
          float splash=smoothstep(-.2,.18,rear)*(1.-smoothstep(.23,1.98+2.15*sheen+brakeLamp,rear));
          float ribbon=abs(abs(lateral+spread*.24)-.66);
          float tail=1.-smoothstep(.04,.53+max(rear,0.)*.079,ribbon);
          totalEmissiveRadiance+=vec3(1.,.031,.018)*tail*splash*wet*(.093+.42*brakeLamp)*(.116+.59*sheen+grit*.36);
        }
      `);
  };
  return road;
}
