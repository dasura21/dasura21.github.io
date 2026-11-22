import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Planar reflection follows Three's Reflector/Water examples; flow is evaluated
// in world space so recycled city sections never restart the surface pattern.
const shader={
  name:'Chicago flowing river',
  uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    color:{value:new THREE.Color()},tDiffuse:{value:null},textureMatrix:{value:new THREE.Matrix4()},
    time:{value:0},storm:{value:0},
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
    uniform float time;
    uniform float storm;
    varying vec4 reflectionUV;
    varying vec3 riverWorld;
    vec2 gradient(vec2 p){
      // Intersecting long swells and short capillary ripples drift westward.
      vec2 g=vec2(0.0);
      g+=vec2(.82,.31)*cos(dot(p,vec2(.82,.31))+time*.75)*.055;
      g+=vec2(-.35,1.38)*cos(dot(p,vec2(-.35,1.38))-time*1.1)*.032;
      g+=vec2(2.3,.79)*cos(dot(p,vec2(2.3,.79))+time*1.5)*.019;
      g+=vec2(-1.1,3.7)*cos(dot(p,vec2(-1.1,3.7))-time*1.8)*.012;
      float detail=1.0-smoothstep(.09,.34,max(fwidth(p.x),fwidth(p.y)));
      g+=vec2(6.8,2.6)*cos(dot(p,vec2(6.8,2.6))+time*2.5)*.003*detail;
      return g*mix(1.0,2.2,storm);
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
      vec3 n=normalize(vec3(-slope.x,1.0,-slope.y));
      vec3 eye=normalize(cameraPosition-riverWorld);
      float distanceToEye=length(cameraPosition-riverWorld);
      float fresnel=.035+.965*pow(1.0-max(dot(n,eye),0.0),5.0);
      vec2 uv=reflectionUV.xy/reflectionUV.w;
      vec2 distortion=slope*min(.045,.6/max(distanceToEye,1.0));
      vec3 reflected=texture2D(tDiffuse,clamp(uv+distortion,vec2(.002),vec2(.998))).rgb;
      float shore=20.0-abs(riverWorld.z+30.0);
      vec3 shallow=mix(vec3(.095,.23,.18),vec3(.025,.075,.08),storm);
      vec3 deep=mix(vec3(.028,.105,.09),vec3(.009,.032,.045),storm);
      vec3 body=mix(shallow,deep,smoothstep(0.0,6.0,shore));
      vec3 sun=normalize(vec3(-.58,1.0,.4));
      float glint=pow(max(dot(reflect(-sun,n),eye),0.0),mix(160.0,70.0,storm));
      float eddy=.5+.5*sin(p.x*.69+2.1*sin(p.x*.17+shore*2.2));
      float bankFoam=(1.0-smoothstep(.10,.76,shore))*smoothstep(.45,.94,eddy);
      body*=.98+.035*crossflow;
      vec3 surface=mix(body,reflected,clamp(.30+fresnel*.65,0.0,.95));
      surface+=vec3(1.0,.85,.60)*glint*mix(1.3,.08,storm);
      surface=mix(surface,vec3(.4,.52,.46),bankFoam*.18);
      gl_FragColor=vec4(surface,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
};

export function createRiver(scene:THREE.Scene){
  const geometry=new THREE.PlaneGeometry(1584,40);
  const river=new Reflector(geometry,{shader,textureWidth:512,textureHeight:512,multisample:0,clipBias:.003});
  const waterMaterial=river.material as THREE.ShaderMaterial;
  river.name='Flowing Chicago River — shared planar reflection';
  river.rotation.x=-Math.PI/2;river.position.set(0,-.55,-30);waterMaterial.fog=true;
  scene.add(river);
  const capture=river.onBeforeRender.bind(river);
  const lastPosition=new THREE.Vector3(Infinity,Infinity,Infinity),lastRotation=new THREE.Quaternion();
  let time=0,lastCapture=-Infinity,low=false,dirty=true,reduced=false;
  river.onBeforeRender=(renderer,world,camera,geometry,material,group)=>{
    const moved=camera.position.distanceToSquared(lastPosition)>.25||Math.abs(camera.quaternion.dot(lastRotation))<.995;
    if(dirty||moved||time-lastCapture>=(low?1/15:1/30)){
      capture(renderer,world,camera,geometry,material,group);
      lastCapture=time;lastPosition.copy(camera.position);lastRotation.copy(camera.quaternion);dirty=false;
    }
  };
  return {
    mesh:river,
    setLowQuality(value:boolean){
      if(low===value)return;low=value;
      river.getRenderTarget().setSize(low?256:512,low?256:512);dirty=true;
    },
    setReducedMotion(value:boolean){reduced=value;},
    update(elapsed:number,storm:number,player:THREE.Vector3){
      time=elapsed;
      const x=Math.round(player.x/132)*132;
      if(river.position.x!==x){river.position.x=x;dirty=true;}
      waterMaterial.uniforms.time.value=reduced?0:time;
      waterMaterial.uniforms.storm.value=storm;
    },
    dispose(){scene.remove(river);geometry.dispose();river.dispose();},
  };
}
