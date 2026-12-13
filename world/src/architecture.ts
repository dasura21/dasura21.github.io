import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';

export type BuildingKind = 'Limestone'|'Brick'|'Glass'|'PortalPink'|'PortalRed';
export interface BuildingSpec { x:number; z:number; w:number; d:number; h:number; kind:BuildingKind }
const CAPACITY=210;


/** Shared with prop placement and the stepped flight envelope. */
export const terraceHeight=(kind:BuildingKind,h:number)=>
  kind==='Glass'?h*68/72:kind==='Brick'?h*33/36:h*42/48;

/** Blender prototypes share atlas textures and material batches across the whole district. */
export function createArchitecture(scene:THREE.Scene,template:THREE.Group){
  template.updateMatrixWorld(true);
  const root=new THREE.Group();root.name='Blender Chicago architecture — pooled near/far facades';scene.add(root);
  const dusk={value:0};
  // World-space reflected skyline, with per-room mullions and reflected
  // sunset. One shared program across the whole instanced glazing atlas.
  const glazing=(material:THREE.MeshStandardMaterial)=>{
    material.envMapIntensity=1.25;material.roughness=.61;
    material.onBeforeCompile=shader=>{
      shader.uniforms.dusk=dusk;
      const shared=`
        varying vec3 facadeP;
        varying vec3 facadeN;
        varying vec2 facadeID;
        varying vec2 paneUV;
        flat varying vec2 pane;
      `;
      shader.vertexShader=shared+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        facadeP=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
        facadeN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal);
        facadeID=instanceMatrix[3].xz;
        // The CAD glazing mesh exports indexed quads with four private
        // corners per light. Both triangles of a window share a stable key.
        vec2 atlas=vec2(uv.x,1.-uv.y)*4.;
        pane=vec2(floor(atlas.x)+4.*floor(atlas.y),floor(float(gl_VertexID)*.25));
        paneUV=(fract(atlas)-.025)/.95;`);
      shader.fragmentShader=shared+`
        uniform float dusk;
        float roomHash(vec2 v){
          vec3 p=fract(vec3(v.xyx)*vec3(.1891,.11969,.16787));
          p+=dot(p,p.yzx+18.12);
          return fract((p.x+p.y)*p.z);
        }
      `+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        float tile=pane.x;
        // Keep luminous strip tiles intact. Atlas 8..10 contains entire
        // elevations, 11/12 are storefronts, 4..6 are individual panes.
        if(tile<12.5){
          bool farWall=tile>7.5&&tile<10.5;
          bool shop=tile>10.5;
          vec2 grid=tile>9.5?vec2(8.,18.):vec2(6.,tile<8.5?12.:9.);
          vec2 cell=farWall?grid*(.025+.95*paneUV):paneUV;
          vec2 xy=farWall?fract(cell):paneUV;
          vec2 id=vec2(pane.y,0.)+floor(facadeID)*vec2(3.,5.)+(farWall?floor(cell):vec2(0.));
          float seed=roomHash(floor(facadeID));
          float room=roomHash(id);
          vec2 edge=min(xy,1.-xy);
          float mask=farWall?smoothstep(.05,.1,edge.x)*smoothstep(.08,.15,edge.y):1.;
          vec3 ray=normalize(facadeP-cameraPosition);
          vec3 n=normalize(facadeN);
          float cosV=abs(dot(n,ray));
          float fresnel=pow(1.-cosV,3.);
          vec3 reflection=reflect(ray,n);
          // Continuous reflected skyline. A slight pane-to-pane variation
          // suggests the bow of a large sheet of glass within its frame.
          float line=atan(reflection.x,reflection.z)*9.+seed+(room-.5)*.024;
          float block=roomHash(vec2(floor(line),1.));
          float skyline=reflection.y+facadeP.y*.0022-.72*block;
          float sky=smoothstep(-.009,.008,skyline);
          vec2 mirrorGrid=vec2(line*8.,(reflection.y+.007*facadeP.y)*28.);
          vec2 ridges=abs(fract(mirrorGrid)-.5);
          float mirrorPane=(1.-smoothstep(.31,.44,ridges.x))*(1.-smoothstep(.275,.407,ridges.y));
          float mirrorLimit=1.-smoothstep(.19,1.,max(fwidth(mirrorGrid.x),fwidth(mirrorGrid.y)));
          float otherWindows=roomHash(floor(mirrorGrid));
          float skylineDetail=mirrorLimit*mirrorPane*(1.-sky);
          float polarizer=.43+.64*roomHash(floor(facadeID)+2.);
          float streak=.75+.25*sin(7.*reflection.y+2.1*line+.63*sin(11.*reflection.y+line));

          float sun=pow(max(0.,dot(reflection,normalize(vec3(1.,.22,-.46)))),42.);
          vec3 reflected=mix(vec3(.58,.74,.91),vec3(.046,.138,.34),dusk);
          vec3 glassTint=mix(vec3(.66,.92,1.),vec3(.94,.89,.79),seed*seed);
          reflected*=glassTint*mix(.061,.34*streak,sky)*(.44+.7*fresnel)*polarizer;
          reflected+=skylineDetail*(vec3(.088,.123,.157)*(.54+.62*otherWindows)*(1.-dusk)
                     +vec3(.46,.241,.119)*step(.78,otherWindows)*dusk);
          reflected*=.86+.26*room;

          reflected+=vec3(1.,.54,.21)*sun*(1.-dusk)*1.18;
          float flares=smoothstep(.952,.989,fract(line*2.));
          reflected+=mix(vec3(.36,.077,.14),vec3(.01,.151,.28),block)*flares*(1.-sky)*dusk;
          vec3 lamp=mix(vec3(1.,.558,.23),vec3(.47,.82,1.),smoothstep(.69,.73,roomHash(id+13.)));
          float activeRoom=step(.714,room);
          vec3 emission=totalEmissiveRadiance;
          if(!farWall&&!shop){
            // Parallax against a shallow rear wall, side reveals, blinds,
            // desks and one narrow luminaire. No room meshes or extra passes.
            vec2 sight=vec2(dot(ray,vec3(n.z,0.,-n.x)),ray.y);
            vec2 rear=xy+sight*.39/max(.47,cosV);
            vec2 reveal=min(rear,1.-rear);
            float ceiling=smoothstep(.87,.91,rear.y);
            float sideWall=1.-smoothstep(-.03,.012,reveal.x);
            float desk=step(.24,rear.y)*step(rear.y,.365)*step(abs(rear.x-.48),.303);
            float tube=(1.-smoothstep(.009,.031,abs(rear.y-.84)))*step(abs(rear.x-.5),.238);
            float blinds=.21+roomHash(id+5.)*.99;
            float shade=1.-smoothstep(blinds-.015,blinds+.015,xy.y);
            float detail=1.-smoothstep(.03,.11,max(fwidth(xy.x),fwidth(xy.y)));
            float recess=.58+.19*ceiling-.32*sideWall-.155*desk+.85*tube;
            float slat=.93+.07*cos(xy.y*95.);
            float interior=mix(.445,mix(.195*slat,recess,shade),detail);
            float frame=smoothstep(.001,.028,min(edge.x,edge.y));
            activeRoom=max(activeRoom,step(5.5,tile));
            vec3 interiorLight=lamp*activeRoom*interior*frame*(.125+(.65+room*.63)*dusk);
            emission=interiorLight*(1.-fresnel*.76);
            diffuseColor.rgb=glassTint*mix(vec3(.047,.075,.093),vec3(.086,.113,.12),room)
                            *mix(.74,1.,frame)*mix(.78,1.07,sideWall);
          }else if(farWall){
            emission=(emission*.55+lamp*activeRoom*.32*dusk)*mask;
          }else{
            emission*=.83;
          }
          totalEmissiveRadiance=emission+reflected*mask*(shop?.34:.94)*(.78+seed*.33);
          diffuseColor.rgb*=mix(vec3(.87,.98,1.),vec3(.59,.81,1.),seed);
        }
      `);
    };
  };
  const materials=new Map<THREE.Material,THREE.Material>();
  const batches:Array<{mesh:THREE.InstancedMesh;kind:BuildingKind;far:boolean;local:THREE.Matrix4}>=[];
  for(const kind of ['Limestone','Brick','Glass','PortalPink','PortalRed'] as const){
    for(const far of [false,true]){
      const prototype=template.getObjectByName(kind+(far?'Far':'Near'));
      if(!prototype)continue;
      const inverse=prototype.matrixWorld.clone().invert();
      prototype.traverse(object=>{
        if(!(object instanceof THREE.Mesh))return;
        const original=object.material as THREE.MeshStandardMaterial;
        if(!materials.has(original)){
          const material=original.clone();
          if(original.name.includes('glazing'))glazing(material);
          for(const texture of [material.map,material.normalMap,material.roughnessMap,material.metalnessMap,material.emissiveMap])if(texture)texture.anisotropy=4;
          materials.set(original,material);
        }
        const mesh=new THREE.InstancedMesh(object.geometry,materials.get(original)!,CAPACITY);
        mesh.name=`${kind} ${far?'far':'near'} ${original.name}`;mesh.count=0;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.castShadow=!far;mesh.receiveShadow=true;root.add(mesh);
        batches.push({mesh,kind,far,local:new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld)});
      });
    }
  }
  reflectInRiver(root);
  const transform=new THREE.Object3D(),matrix=new THREE.Matrix4();
  let buildings:BuildingSpec[]=[],cellX=Infinity,cellZ=Infinity,dirty=true,nearDistance=180;
  const counts=new Map<typeof batches[number],number>();
  function update(player:THREE.Vector3){
    const nextX=Math.floor(player.x/20),nextZ=Math.floor(player.z/20);
    if(!dirty&&nextX===cellX&&nextZ===cellZ)return;
    cellX=nextX;cellZ=nextZ;dirty=false;
    for(const batch of batches)counts.set(batch,0);
    for(const building of buildings){
      const distance=Math.hypot(building.x-player.x,building.z-player.z);
      if(distance>Math.max(430,nearDistance*3))continue;
      const far=distance<nearDistance&&building.z<65&&building.z>-130?false:distance>nearDistance*.76;
      transform.position.set(building.x,0,building.z);transform.scale.set(building.w,building.h,building.d);transform.updateMatrix();
      for(const batch of batches){
        if(batch.kind!==building.kind||batch.far!==far)continue;
        const index=counts.get(batch)!;
        if(index>=CAPACITY)throw new Error('Architecture pool capacity exceeded');
        matrix.multiplyMatrices(transform.matrix,batch.local);batch.mesh.setMatrixAt(index,matrix);counts.set(batch,index+1);
      }
    }
    for(const batch of batches){batch.mesh.count=counts.get(batch)!;batch.mesh.instanceMatrix.needsUpdate=true;batch.mesh.computeBoundingBox();batch.mesh.computeBoundingSphere();}
  }
  return {root,
    setLowQuality(value:boolean){nearDistance=value?88:180;dirty=true;},
    setBuildings(value:BuildingSpec[]){buildings=value;dirty=true;},update,
    setMood(storm:number){
      const blend=THREE.MathUtils.clamp(storm,0,1);dusk.value=blend;
      for(const material of materials.values())if(material instanceof THREE.MeshStandardMaterial&&material.emissiveMap){
        material.emissiveIntensity=.16+blend*5.25;
        material.envMapIntensity=1.25+blend*.85;
        material.roughness=.61-blend*.21;
      }
    },
    dispose(){scene.remove(root);batches.forEach(({mesh})=>mesh.dispose());materials.forEach(material=>material.dispose());},
  };
}
