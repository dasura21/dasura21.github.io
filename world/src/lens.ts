import * as THREE from 'three';

// The main image is always sampled at native render resolution. Only emitted
// light spills into the two downsampled bloom buffers. No temporal accumulation.
const vertexShader=`
  varying vec2 vUV;
  void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const filter=`
  varying vec2 vUV;
  uniform sampler2D source;
  uniform vec2 delta;
  uniform float night;
  vec3 highlight(vec3 radiance){
    float peak=max(max(radiance.r,radiance.g),radiance.b);
    return min(vec3(7.),radiance)*smoothstep(mix(.96,.72,night),mix(2.1,1.22,night),peak);
  }
  void main(){
    // A wide bilinear footprint collects bright, thin rail lights.
    vec3 result=vec3(0.);
    for(int j=-1;j<=1;j++){
      for(int i=-1;i<=1;i++){
        vec2 offset=vec2(float(i),float(j));
        vec3 tap=texture2D(source,vUV+delta*offset).rgb;
        #ifdef EXTRACT
          tap=highlight(tap);
        #endif
        result+=tap*(i==0?2.:1.)*(j==0?2.:1.);
      }
    }
    gl_FragColor=vec4(result*.0625,1.);
  }`;
const grade=`
  varying vec2 vUV;
  uniform sampler2D image;
  uniform sampler2D flare;
  uniform sampler2D haze;
  uniform sampler2D zBuffer;
  uniform vec2 screen;
  uniform vec2 planes;
  uniform float night;
  float viewZ(vec2 uv){
    float depth=texture2D(zBuffer,uv).r;
    return planes.x*planes.y/max(.0001,planes.y-depth*(planes.y-planes.x));
  }
  // Small contact shadows measured in view space. Opposing taps suppress
  // flat ground gradients, and the distance cutoff prevents silhouette halos.
  float contact(){
    float z=viewZ(vUV);
    if(z>62.)return 1.;
    float occlusion=0.;
    float radius=clamp(screen.y*.108/max(1.,z),2.,17.);
    vec2 axis=vec2(1.,0.);
    for(int i=0;i<4;i++){
      vec2 delta=axis*radius/screen;
      float za=z-viewZ(vUV+delta),zb=z-viewZ(vUV-delta);
      float local=(1.-smoothstep(.25,1.2,max(abs(za),abs(zb))));
      occlusion+=smoothstep(.018,.26,za+zb)*local;
      axis=mat2(.707,-.707,.707,.707)*axis;
      radius*=.88;
    }
    return 1.-.098*occlusion;
  }
  void main(){
    vec3 light=texture2D(image,vUV).rgb*contact();
    vec3 bloom=texture2D(flare,vUV).rgb*.32+texture2D(haze,vUV).rgb*.75;
    light+=bloom*mix(.32,.67,night);
    gl_FragColor=vec4(light,1.);
    #include <tonemapping_fragment>
    // Split-tone grade: blue ambient corners and warm, clear highlights.
    vec3 col=gl_FragColor.rgb;
    float lum=dot(col,vec3(.2126,.7152,.0722));
    col=mix(vec3(lum),col,mix(1.11,1.18,night));
    col+=vec3(.003,.008,.014)*(1.-smoothstep(.01,.35,lum));
    col*=mix(vec3(1.015,1.,.973),vec3(.985,1.014,1.024),night);
    gl_FragColor.rgb=max(col,vec3(0.));
    #include <colorspace_fragment>
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    gl_FragColor.rgb+=(grain-.5)*.012;
  }`;

export function createLens(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.PerspectiveCamera){
  const night={value:0};
  const available=renderer.extensions.has('EXT_color_buffer_float')&&renderer.extensions.has('OES_texture_float_linear');
  const resolution=new THREE.Vector2(),invSmall=new THREE.Vector2(),invLarge=new THREE.Vector2();
  const post=new THREE.Scene(),flat=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const full=new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType,
    samples:Math.min(2,renderer.capabilities.maxSamples),
    depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType)
  });
  const small=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false});
  const large=small.clone();
  const make=(fs:string,uniforms:Record<string,THREE.IUniform>,defines:Record<string,number>={})=>
    new THREE.ShaderMaterial({uniforms:{...uniforms,night},defines,vertexShader,fragmentShader:fs,depthTest:false,depthWrite:false});
  const a=make(filter,{source:{value:full.texture},delta:{value:invSmall}},{EXTRACT:1});
  const b=make(filter,{source:{value:small.texture},delta:{value:invLarge}});
  const finish=make(grade,{image:{value:full.texture},zBuffer:{value:full.depthTexture},flare:{value:small.texture},
    haze:{value:large.texture},screen:{value:resolution},planes:{value:new THREE.Vector2(camera.near,camera.far)}});
  const plane=new THREE.Mesh(new THREE.PlaneGeometry(2,2),a);plane.frustumCulled=false;post.add(plane);
  let active=false;
  function setSize(low:boolean){
    renderer.getDrawingBufferSize(resolution);
    // On phones and very large displays keep the light cards and the shared
    // reflection, skipping allocation of a multisampled floating-point target.
    active=available&&!low&&resolution.x*resolution.y<=4100000;
    const w=active?resolution.x:1,h=active?resolution.y:1;
    full.setSize(w,h);
    small.setSize(Math.ceil(w*.31),Math.ceil(h*.31));
    large.setSize(Math.ceil(w*.072),Math.ceil(h*.072));
    invSmall.set(1.44/w,1.44/h);invLarge.set(7.12/w,7.12/h);
  }
  function render(storm:number){
    night.value=storm;
    renderer.info.reset();
    if(!active){renderer.render(scene,camera);return;}
    renderer.setRenderTarget(full);
    renderer.render(scene,camera);
    plane.material=a;renderer.setRenderTarget(small);renderer.render(post,flat);
    plane.material=b;renderer.setRenderTarget(large);renderer.render(post,flat);
    plane.material=finish;renderer.setRenderTarget(null);renderer.render(post,flat);
  }
  renderer.info.autoReset=false;
  return {setSize,render,get active(){return active;}};
}
