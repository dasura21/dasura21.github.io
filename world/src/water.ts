import * as THREE from 'three';
import {RIVER_LAYER,WATERLINE} from './river-layer.ts';
import { createRiverTaxis } from './river-taxis.ts';
import { Reflector } from 'three/addons/objects/Reflector.js';

// The mirror cannot contribute meaningful coverage when looking across
// several blocks at road level. Restore it smoothly on approach or ascent.
export function riverCoverage({y,z}:THREE.Vector3){
  const distance=Math.max(1,Math.abs(z+30)-20);
  return Math.max(1-THREE.MathUtils.smoothstep(distance,47,76),THREE.MathUtils.smoothstep((y-WATERLINE)/distance,.055,.113));
}

// Planar reflection follows Three's Reflector/Water examples; flow is evaluated
// in world space so recycled city sections never restart the surface pattern.
const shader={
  name:'Chicago flowing river',
  uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    color:{value:new THREE.Color()},tDiffuse:{value:null},textureMatrix:{value:new THREE.Matrix4()},
    time:{value:0},storm:{value:0},mirror:{value:1}, wakes:{value:[new THREE.Vector4(),new THREE.Vector4()]},
  },
  vertexShader:`
    #include <common>
    #include <fog_pars_vertex>
    uniform mat4 textureMatrix;
    varying vec4 reflectionUV;
    varying vec3 riverWorld;
    void main(){
      reflectionUV=textureMatrix*vec4(position,1.0);
      riverWorld=(modelMatrix*vec4(position,1.0)).xyz;
      vec4 mvPosition=modelViewMatrix*vec4(position,1.0);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader:`
    #include <common>
    #include <fog_pars_fragment>
    uniform sampler2D tDiffuse;
    uniform float mirror;
    uniform float time;
    uniform float storm;
    varying vec4 reflectionUV;
    varying vec3 riverWorld;
    uniform vec4 wakes[2];
    float random2d(vec2 p){
      vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
      p3+=dot(p3,p3.yzx+19.19);
      return fract((p3.x+p3.y)*p3.z);
    }
    float seaNoise(vec2 p){
      vec2 f=fract(p),i=floor(p);
      f=f*f*(3.-2.*f);
      return mix(mix(random2d(i),random2d(i+vec2(1,0)),f.x),
                 mix(random2d(i+vec2(0,1)),random2d(i+vec2(1,1)),f.x),f.y);
    }
    // Position, tangent and propagation of a short V wake in boat space.
    float wake(vec4 boat,vec2 world,inout vec2 slope){
      vec2 q=world-boat.xy;
      float behind=dot(q,-boat.zw);
      vec2 lat=vec2(-boat.w,boat.z);
      float side=dot(q,lat);
      float along=behind+3.4;
      float falloff=smoothstep(.0,2.6,along)*(1.-smoothstep(4.,19.,along));
      float offset=abs(side)-.84-along*.255;
      float crest=exp(-abs(offset)*2.1)*falloff;
      float churn=smoothstep(3.6,4.8,behind)*(1.-smoothstep(4.7,15.,behind))*exp(-abs(side)*.72);
      float turbulence=seaNoise(vec2(side*6.,along*3.-time*5.));
      slope+=lat*sign(side)*crest*(.25+.18*sin(offset*9.-time*3.2));
      return (crest*.95+churn*.67)*(.3+1.12*turbulence);
    }
    vec2 gradient(vec2 p){
      // Intersecting long swells and short capillary ripples drift westward.
      vec2 g=vec2(0.0);
      g+=vec2(.82,.31)*cos(dot(p,vec2(.82,.31))+time*.75)*.055;
      g+=vec2(-.35,1.38)*cos(dot(p,vec2(-.35,1.38))-time*1.1)*.032;
      g+=vec2(2.3,.79)*cos(dot(p,vec2(2.3,.79))+time*1.5)*.019;
      g+=vec2(-1.1,3.7)*cos(dot(p,vec2(-1.1,3.7))-time*1.8)*.012;
      float detail=1.0-smoothstep(.09,.34,max(fwidth(p.x),fwidth(p.y)));
      g+=vec2(6.8,2.6)*cos(dot(p,vec2(6.8,2.6))+time*2.5)*.003*detail;
      vec2 chop=vec2(seaNoise(p*vec2(3.,5.)+time*.6),seaNoise(p.yx*vec2(3.,7.)+time*.43));
      g+=(chop-.5)*.104*detail;
      return g*mix(1.14,1.88,storm);
    }
    void main(){
      vec2 p=riverWorld.xz+vec2(time*.38,0.0);
      // Long crests curl into bands of faster/slower current across the channel.
      // Bounded distortion keeps speed gradients stable on long play sessions.
      float crossflow=sin(riverWorld.z*.28+.7*sin(p.x*.095));
      p+=vec2(1.35*crossflow,.42*sin(p.x*.11+riverWorld.z*.07));
      vec2 slope=gradient(p)*(.88+.12*crossflow);
      // Rain rings live in world coordinates. Fade them out before their
      // wavelength falls below a screen pixel.
      if(storm>.02){
        vec2 cell=riverWorld.xz*1.7;
        vec2 id=floor(cell);
        float sequence=dot(id,vec2(41.7,113.1));
        float phase=fract(time*1.1+fract(sin(sequence)*4375.3));
        vec2 centre=.33+.34*fract(sin(vec2(sequence+71.2,sequence-37.9))*4375.3);
        vec2 delta=fract(cell)-centre;
        float r=length(delta);
        float wave=r-phase*.32;
        float rings=cos(wave*88.0)*exp(-abs(wave)*26.0)*(1.0-phase);
        float lod=1.0-smoothstep(.012,.09,max(fwidth(cell.x),fwidth(cell.y)));
        slope+=delta/max(r,.025)*rings*.13*storm*lod*(1.0-smoothstep(.27,.33,r));
      }
      float spray=wake(wakes[0],riverWorld.xz,slope);
      spray+=wake(wakes[1],riverWorld.xz,slope);
      vec3 n=normalize(vec3(-slope.x,1.0,-slope.y));
      vec3 eye=normalize(cameraPosition-riverWorld);
      float distanceToEye=length(cameraPosition-riverWorld);
      float fresnel=.035+.965*pow(1.0-max(dot(n,eye),0.0),5.0);
      vec3 reflected=mix(vec3(.52,.69,.78),vec3(.07,.105,.26),storm);
      if(mirror>0.0){
        vec2 uv=reflectionUV.xy/reflectionUV.w;
        vec2 distortion=slope*min(.109,2.25/max(distanceToEye,1.0));
        reflected=mix(reflected,texture2D(tDiffuse,clamp(uv+distortion,vec2(.002),vec2(.998))).rgb,mirror);
      }
      float shore=20.0-abs(riverWorld.z+30.0);
      vec3 shallow=mix(vec3(.038,.205,.202),vec3(.01,.066,.093),storm);
      vec3 deep=mix(vec3(.008,.085,.119),vec3(.003,.021,.055),storm);
      vec3 body=mix(shallow,deep,smoothstep(0.0,6.0,shore));
      vec3 sun=normalize(vec3(1.,.22,-.46));
      float glint=pow(max(dot(reflect(-sun,n),eye),0.0),mix(260.0,96.0,storm));
      float eddy=.5+.5*sin(p.x*.69+2.1*sin(p.x*.17+shore*2.2));
      float bankFoam=(1.0-smoothstep(.10,.76,shore))*smoothstep(.45,.94,eddy);
      body*=.98+.035*crossflow;
      body*=.68+.33*smoothstep(-.035,.112,slope.x+.56*slope.y);
      vec3 surface=mix(body,reflected*vec3(.68,.85,.96),clamp(.22+fresnel*.57,0.0,.85));
      surface+=mix(vec3(1.,.72,.4),vec3(.13,.66,1.),storm)*glint*mix(7.,.72,storm);
      // Broken columns of light below the rails; use the perturbed view ray
      // instead of sliding a screen-space pattern on top of the reflection.
      float pulse=seaNoise(riverWorld.xz*vec2(2.1,6.)+time*.62);
      float column=pow(1.-abs(sin(riverWorld.x*.27+.4+7.*slope.y)),3.);
      vec3 lamp=mix(vec3(.06,.55,.83),vec3(.82,.072,.22),smoothstep(-32.,-22.,riverWorld.z));
      surface+=lamp*storm*(.055+.24*fresnel)*column*pulse;
      surface=mix(surface,mix(vec3(.81,.95,1.),vec3(.22,.54,.73),storm),clamp(spray,0.,.95));
      surface=mix(surface,vec3(.4,.52,.46),bankFoam*.18);
      gl_FragColor=vec4(surface,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
};

export function createRiver(scene:THREE.Scene){
  const taxis=createRiverTaxis(scene);
  const geometry=new THREE.PlaneGeometry(1584,40);
  const river=new Reflector(geometry,{shader,textureWidth:512,textureHeight:512,multisample:0,clipBias:.003});
  const waterMaterial=river.material as THREE.ShaderMaterial;
  waterMaterial.uniforms.wakes.value=taxis.wakes;
  river.name='Flowing Chicago River — shared planar reflection';
  river.rotation.x=-Math.PI/2;river.position.set(0,WATERLINE,-30);waterMaterial.fog=true;
  scene.add(river);
  const capture=river.onBeforeRender.bind(river);
  const view=new THREE.Frustum(),combined=new THREE.Matrix4(),bounds=new THREE.Box3();
  let time=0,lastCapture=-Infinity,low=false,dirty=true,reduced=false;
  river.onBeforeRender=(renderer,world,camera,geometry,material,group)=>{
    const coverage=riverCoverage(camera.position);
    waterMaterial.uniforms.mirror.value=coverage;
    if(!coverage){dirty=true;return;}
    // Reuse each projection together with its texture even when riding at
    // 76 m/s. A cut, resize, or photo adjustment invalidates it explicitly.
    if(dirty||time-lastCapture+1e-7>=(low?1/15:1/30)){
      // Three's bounding sphere extends nearly 800 m on either side of
      // a 40 m river. Avoid rendering an invisible city behind the visitor.
      combined.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      view.setFromProjectionMatrix(combined);
      bounds.min.set(river.position.x-792,WATERLINE-.02,-50);
      bounds.max.set(river.position.x+792,WATERLINE+.02,-10);
      if(!view.intersectsBox(bounds)){dirty=true;return;}
      const mirror=river.getReflectionCamera(camera);
      mirror.layers.mask=low?1<<RIVER_LAYER:camera.layers.mask;
      capture(renderer,world,camera,geometry,material,group);
      lastCapture=time;dirty=false;
    }
  };
  return {
    mesh:river,
    invalidate(){dirty=true;},
    setLowQuality(value:boolean){
      if(low===value)return;low=value;
      river.getRenderTarget().setSize(low?256:512,low?256:512);dirty=true;
    },
    setReducedMotion(value:boolean){reduced=value;},
    update(elapsed:number,storm:number,player:THREE.Vector3){
      time=elapsed;
      taxis.update(elapsed,storm,reduced,player.x);
      const x=Math.round(player.x/132)*132;
      if(river.position.x!==x){river.position.x=x;dirty=true;}
      waterMaterial.uniforms.time.value=reduced?0:time;
      waterMaterial.uniforms.storm.value=storm;
    },
    dispose(){taxis.dispose();scene.remove(river);geometry.dispose();river.dispose();},
  };
}
