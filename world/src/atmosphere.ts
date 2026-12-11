import {reflectInRiver} from './river-layer.ts';
import * as THREE from 'three';

export function createAtmosphere(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  renderer.toneMappingExposure=1.08;
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { flash:{value:0}, storm: { value: 0 }, time: { value: 0 } },
    vertexShader: `varying vec3 vDirection; void main(){ vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec3 vDirection; uniform float flash; uniform float storm; uniform float time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,v=0.;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+13.7;a*=.5;}return v;}
      // Angular skyline closes both ends of the infinite river without a
      // wall across its navigable channel. Setbacks and aerials stay tiny.
      vec3 lakefront(vec3 sky,vec3 d,float layer){
        float a=atan(d.z,d.x)*.159154943;
        float arc=(a+.5)*mix(184.,259.,layer)+layer*21.;
        float tower=floor(arc);
        float u=abs(fract(arc)-.5);
        float v=d.y+cameraPosition.y/mix(670.,484.,layer);
        float r=hash(vec2(tower,layer));
        float h=mix(.046,.023,layer)+r*r*.213;
        h-=(step(.237,u)*.025+step(.378,u)*.047)*step(.73,r);
        h+=.048*step(.941,r)*(1.-smoothstep(.025,.045,abs(u-.145)));
        float edge=(1.-smoothstep(h-.002,h+.002,v))*(1.-smoothstep(.432,.465,u));
        vec3 haze=mix(vec3(.76,.538,.361),vec3(.024,.037,.119),storm);
        vec3 solid=mix(haze,sky,.23+.47*layer+.08*r);
        float night=step(.773,hash(floor(vec2(arc*11.,v*196.))));
        solid+=vec3(.033,.027,.016)*storm*night*smoothstep(.02,.067,v);
        return mix(sky,solid,edge*(.86-.2*layer));
      }
      void main(){
        vec3 d=normalize(vDirection);float h=max(0.,d.y);
        vec3 day=mix(vec3(1.75,1.04,.58),vec3(.085,.30,.64),smoothstep(.005,.59,pow(h,.78)));
        vec3 night=mix(vec3(.165,.16,.39),vec3(.004,.011,.045),smoothstep(.0,.47,h));
        night+=vec3(.004,.16,.24)*pow(max(0.,d.x*.5+.5),3.)*pow(1.-h,4.);
        night+=vec3(.13,.015,.075)*pow(max(0.,-d.x*.5+.5),3.)*pow(1.-h,4.);
        vec3 color=mix(day,night,storm);
        vec2 uv=d.xz/(max(.13,d.y)+.28)*1.8+vec2(time*.002,0.);
        float cloud=smoothstep(mix(.435,.27,storm),.775,fbm(uv));
        cloud*=smoothstep(-.01,.16,d.y);
        color=mix(color,mix(vec3(1.9,1.53,1.1),vec3(.035,.047,.098),storm),cloud*.88);
        float sun=max(0.,dot(d,normalize(vec3(1.,.22,-.46))));
        color+=vec3(1.,.57,.23)*(pow(sun,6600.)*64.+pow(sun,500.)*7.+pow(sun,16.)*.76)*(1.-storm);
        if(d.y<.34&&abs(d.x)>.74){
          vec3 city=lakefront(color,d,1.);
          city=lakefront(city,d,0.);
          color=mix(color,city,smoothstep(.74,.93,abs(d.x)));
        }
        // The cloud bank picks up a narrow sunlit edge. Thunder flashes
        // illuminate the clouds and the distant haze along with the ground.
        color+=vec3(1.,.414,.136)*cloud*(1.-cloud)*(1.26+pow(sun,15.)*2.)*(1.-storm);
        color+=vec3(.264,.432,.84)*flash*(.1+cloud);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(470, 32, 16), skyMaterial);
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  // GPU-only environment captures must be rebuilt after context loss.
  function bakeLighting(){
    const probeScene=new THREE.Scene(),probeSky=skyMaterial.clone();
    probeSky.uniforms.storm.value=0;
    probeScene.add(new THREE.Mesh(sky.geometry,probeSky));
    const probeGeometry=new THREE.BoxGeometry(1,1,1),probeMaterial=new THREE.MeshBasicMaterial({color:0x46545c});
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6,height=32+(i%4)*11;
      const building=new THREE.Mesh(probeGeometry,probeMaterial);
      building.position.set(Math.cos(angle)*95,height/2-15,Math.sin(angle)*95);
      building.scale.set(17,height,20);probeScene.add(building);
    }
    const groundMaterial=new THREE.MeshBasicMaterial({color:0x67665b});
    const ground=new THREE.Mesh(probeGeometry,groundMaterial);ground.position.y=-16;ground.scale.set(600,1,600);probeScene.add(ground);
    const pmrem=new THREE.PMREMGenerator(renderer),dayProbe=pmrem.fromScene(probeScene,.03,.1,600,{size:256});
    // A second static probe carries the storm city's colored signs into glazing,
    // wet roads and vehicles. Neither probe renders another camera during play.
    probeSky.uniforms.storm.value=1;probeMaterial.color.set(0x142038);groundMaterial.color.set(0x0b1226);
    const signMaterials=[0x08bfe8,0xee246f,0xf09d36].map(color=>new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(2.5)}));
    for(let i=0;i<18;i++){
      const angle=i*Math.PI/9,sign=new THREE.Mesh(probeGeometry,signMaterials[i%3]);
      sign.position.set(Math.cos(angle)*76,3+(i%4)*8,Math.sin(angle)*76);sign.rotation.y=-angle;
      sign.scale.set(i%3===0?2:15,i%3===0?29:1.3,1);probeScene.add(sign);
    }
    const stormProbe=pmrem.fromScene(probeScene,.035,.1,600,{size:256});
    probeGeometry.dispose();probeMaterial.dispose();groundMaterial.dispose();probeSky.dispose();signMaterials.forEach(material=>material.dispose());pmrem.dispose();
    return {dayProbe,stormProbe};
  }
  let probes=bakeLighting();
  scene.environment=probes.dayProbe.texture;
  scene.environmentIntensity=.65;
  const hemi = new THREE.HemisphereLight(0xc9e7ef, 0x80735b, 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4bd, 3.2);
  sun.position.set(-58, 100, 40); sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera, { left:-32, right:32, top:32, bottom:-32, near:1, far:180 });
  sun.shadow.bias = -.0002; sun.shadow.normalBias=.025; sun.shadow.radius=2; scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x81beca,.35); fill.position.set(35,20,30); scene.add(fill, fill.target);
  [sky,hemi,sun,fill].forEach(reflectInRiver);
  scene.fog = new THREE.FogExp2(0xc1d1cf,.0032);

  const maxRain=1500, coords=new Float32Array(maxRain*6), seeds=new Float32Array(maxRain*3);
  let seed=2047;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<maxRain;i++){seeds[i*3]=random()*58-29;seeds[i*3+1]=random()*22;seeds[i*3+2]=random()*58-29;}
  const geometry=new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.BufferAttribute(coords,3).setUsage(THREE.DynamicDrawUsage));
  const rainMaterial=new THREE.LineBasicMaterial({color:0xa8c2da,transparent:true,opacity:0,depthWrite:false});
  const rain=new THREE.LineSegments(geometry,rainMaterial);rain.frustumCulled=false;scene.add(rain);
  const dayFog=new THREE.Color(0xf5cda3),stormFog=new THREE.Color(0x223366);
  const daySky=new THREE.Color(0xb0d6ff),stormSky=new THREE.Color(0x649bea);
  const daySun=new THREE.Color(0xffc077),stormSun=new THREE.Color(0x55dcff);
  const dayFill=new THREE.Color(0xb1cfff),stormFill=new THREE.Color(0xff418a);
  let blend=0,target=0,reduced=false,low=false;
  return {
    restore(){
      probes.dayProbe.dispose();probes.stormProbe.dispose();
      probes=bakeLighting();
      scene.environment=blend<.5?probes.dayProbe.texture:probes.stormProbe.texture;
    },
    setStorm(value:boolean){target=value?1:0;},
    setReducedMotion(value:boolean){reduced=value;},
    setLowQuality(value:boolean){
      low=value;sun.shadow.mapSize.set(value?1024:2048,value?1024:2048);
      const extent=value?24:32;
      Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent});sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.map?.dispose();sun.shadow.map=null;
    },
    get blend(){return blend;},
    update(dt:number,time:number,position:THREE.Vector3,lightning=0){
      blend=THREE.MathUtils.damp(blend,target,reduced?14:2.5,dt);
      if(Math.abs(blend-target)<.001)blend=target;
      // Keep the finite shadow cascade around the player as city chunks recycle.
      sun.position.set(position.x+94,position.y+43,position.z-44);sun.target.position.copy(position);
      fill.position.set(position.x-40,position.y+29,position.z+20);fill.target.position.copy(position);
      sky.position.copy(position);skyMaterial.uniforms.storm.value=blend;skyMaterial.uniforms.time.value=reduced?0:time;
      const flash=reduced?0:lightning*blend;
      skyMaterial.uniforms.flash.value=flash;
      hemi.color.copy(daySky).lerp(stormSky,blend);hemi.intensity=THREE.MathUtils.lerp(1.08,.98,blend)+flash*.92;
      sun.color.copy(daySun).lerp(stormSun,blend);sun.intensity=THREE.MathUtils.lerp(4.6,1.85,blend)+flash*2;
      fill.color.copy(dayFill).lerp(stormFill,blend);
      fill.intensity=THREE.MathUtils.lerp(.68,1.04,blend);
      const fog=scene.fog as THREE.FogExp2;fog.color.copy(dayFog).lerp(stormFog,blend);fog.density=THREE.MathUtils.lerp(.0048,.0064,blend);
      scene.environment=blend<.5?probes.dayProbe.texture:probes.stormProbe.texture;
      // Fade the probe contribution around the swap so weather changes do not flash.
      scene.environmentIntensity=THREE.MathUtils.lerp(.55,.82,blend)*(1-.6*Math.sin(blend*Math.PI));
      const count=low?550:maxRain;geometry.setDrawRange(0,count*2);
      rain.visible=blend>.02&&!reduced;rainMaterial.opacity=blend*.39;
      if(rain.visible){for(let i=0;i<count;i++){
        const b=i*6,s=i*3;const y=((seeds[s+1]-time*15)%22+22)%22;
        const x=position.x+seeds[s]+y*.16,z=position.z+seeds[s+2];
        const base=Math.max(0,position.y-10);
        coords[b]=x;coords[b+1]=base+y;coords[b+2]=z;
        coords[b+3]=x-.12;coords[b+4]=base+y-.7;coords[b+5]=z;
      }geometry.attributes.position.needsUpdate=true;}
    },
  };
}
