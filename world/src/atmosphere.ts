import * as THREE from 'three';

export function createAtmosphere(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  renderer.toneMappingExposure=.98;
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { storm: { value: 0 }, time: { value: 0 } },
    vertexShader: `varying vec3 vDirection; void main(){ vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      varying vec3 vDirection; uniform float storm; uniform float time;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float fbm(vec2 p){float a=.5,v=0.;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+13.7;a*=.5;}return v;}
      void main(){
        vec3 d=normalize(vDirection);float h=max(0.,d.y);
        vec3 day=mix(vec3(.88,.83,.68),vec3(.23,.49,.64),pow(h,.48));
        vec3 night=mix(vec3(.14,.075,.22),vec3(.016,.032,.068),pow(h,.55));
        night+=vec3(.015,.11,.15)*pow(max(0.,d.x*.5+.5),3.)*pow(1.-h,4.);
        night+=vec3(.13,.015,.075)*pow(max(0.,-d.x*.5+.5),3.)*pow(1.-h,4.);
        vec3 color=mix(day,night,storm);
        vec2 uv=d.xz/(max(.13,d.y)+.28)*1.8+vec2(time*.002,0.);
        float cloud=smoothstep(mix(.54,.29,storm),.82,fbm(uv));
        cloud*=smoothstep(-.01,.16,d.y);
        color=mix(color,mix(vec3(1.,.96,.86),vec3(.12,.14,.23),storm),cloud*.78);
        float sun=max(0.,dot(d,normalize(vec3(-.45,.8,.25))));
        color+=vec3(1.,.75,.36)*(pow(sun,500.)*3.+pow(sun,16.)*.15)*(1.-storm);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(470, 32, 16), skyMaterial);
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  // Capture an outdoor light probe once. It gives glazing/metal a sky and city
  // silhouette without another camera render during play or a downloaded HDRI.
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
  scene.environment=dayProbe.texture;scene.environmentIntensity=.65;
  probeGeometry.dispose();probeMaterial.dispose();groundMaterial.dispose();probeSky.dispose();signMaterials.forEach(material=>material.dispose());pmrem.dispose();
  const hemi = new THREE.HemisphereLight(0xc9e7ef, 0x80735b, 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4bd, 3.2);
  sun.position.set(-58, 100, 40); sun.castShadow = true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera, { left:-32, right:32, top:32, bottom:-32, near:1, far:180 });
  sun.shadow.bias = -.0002; sun.shadow.normalBias=.025; sun.shadow.radius=2; scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight(0x81beca,.35); fill.position.set(35,20,30); scene.add(fill, fill.target);
  scene.fog = new THREE.FogExp2(0xc1d1cf,.0032);

  const maxRain=1500, coords=new Float32Array(maxRain*6), seeds=new Float32Array(maxRain*3);
  let seed=2047;
  const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<maxRain;i++){seeds[i*3]=random()*58-29;seeds[i*3+1]=random()*22;seeds[i*3+2]=random()*58-29;}
  const geometry=new THREE.BufferGeometry(); geometry.setAttribute('position',new THREE.BufferAttribute(coords,3).setUsage(THREE.DynamicDrawUsage));
  const rainMaterial=new THREE.LineBasicMaterial({color:0xa8c2da,transparent:true,opacity:0,depthWrite:false});
  const rain=new THREE.LineSegments(geometry,rainMaterial);rain.frustumCulled=false;scene.add(rain);
  const dayFog=new THREE.Color(0xc1d1cf),stormFog=new THREE.Color(0x151b31);
  const daySky=new THREE.Color(0xc9e7ef),stormSky=new THREE.Color(0x65b7d4);
  const daySun=new THREE.Color(0xffe4bd),stormSun=new THREE.Color(0x91a6d0);
  const dayFill=new THREE.Color(0x81beca),stormFill=new THREE.Color(0xec478b);
  let blend=0,target=0,reduced=false,low=false;
  return {
    setStorm(value:boolean){target=value?1:0;},
    setReducedMotion(value:boolean){reduced=value;},
    setLowQuality(value:boolean){
      low=value;sun.shadow.mapSize.set(value?1024:2048,value?1024:2048);
      const extent=value?24:32;
      Object.assign(sun.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent});sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.map?.dispose();sun.shadow.map=null;
    },
    get blend(){return blend;},
    update(dt:number,time:number,position:THREE.Vector3){
      blend=THREE.MathUtils.damp(blend,target,reduced?14:2.5,dt);
      if(Math.abs(blend-target)<.001)blend=target;
      // Keep the finite shadow cascade around the player as city chunks recycle.
      sun.position.set(position.x-58,100,position.z+40);sun.target.position.set(position.x,0,position.z);
      fill.position.set(position.x+35,20,position.z+30);fill.target.position.set(position.x,0,position.z);
      sky.position.copy(position);skyMaterial.uniforms.storm.value=blend;skyMaterial.uniforms.time.value=reduced?0:time;
      hemi.color.copy(daySky).lerp(stormSky,blend);hemi.intensity=THREE.MathUtils.lerp(1.15,.46,blend);
      sun.color.copy(daySun).lerp(stormSun,blend);sun.intensity=THREE.MathUtils.lerp(3.2,.12,blend);
      fill.color.copy(dayFill).lerp(stormFill,blend);
      fill.intensity=THREE.MathUtils.lerp(.35,.52,blend);
      const fog=scene.fog as THREE.FogExp2;fog.color.copy(dayFog).lerp(stormFog,blend);fog.density=THREE.MathUtils.lerp(.0032,.0095,blend);
      scene.environment=blend<.5?dayProbe.texture:stormProbe.texture;
      // Fade the probe contribution around the swap so weather changes do not flash.
      scene.environmentIntensity=THREE.MathUtils.lerp(.65,.60,blend)*(1-.6*Math.sin(blend*Math.PI));
      const count=low?550:maxRain;geometry.setDrawRange(0,count*2);
      rain.visible=blend>.02&&!reduced;rainMaterial.opacity=blend*.30;
      if(rain.visible){for(let i=0;i<count;i++){
        const b=i*6,s=i*3;const y=((seeds[s+1]-time*15)%22+22)%22;
        const x=position.x+seeds[s]+y*.16,z=position.z+seeds[s+2];
        coords[b]=x;coords[b+1]=y;coords[b+2]=z;
        coords[b+3]=x-.12;coords[b+4]=y-.7;coords[b+5]=z;
      }geometry.attributes.position.needsUpdate=true;}
    },
  };
}
