import * as THREE from 'three';

const perGroup=90, count=4*perGroup;
const glyphs=[
  [[-6,5],[-6,7],[-4,9],[4,9],[6,7],[6,3],[-6,-6],[-6,-9],[6,-9]],
  [[-6,6],[-3,9],[3,9],[6,6],[6,-6],[3,-9],[-3,-9],[-6,-6],[-6,6]],
  [[4,-9],[4,9],[2,9],[-6,-2],[-6,-3],[7,-3]],
  [[-6,6],[-6,9],[6,9],[6,7],[-3,-9]]
];

// Equal arc-length spacing keeps the strokes even at the corners.
function outline(vertices:number[][]){
  const line=new THREE.CurvePath<THREE.Vector2>();
  for(let j=1;j<vertices.length;j++){
    line.add(new THREE.LineCurve(new THREE.Vector2(...vertices[j-1]),new THREE.Vector2(...vertices[j])));
  }
  return Array.from({length:perGroup},(_,i)=>line.getPoint(i/perGroup));
}
const stars=outline(Array.from({length:13},(_,i)=>{
  const a=i*Math.PI/6,r=i%2?3.84:9.5;
  return [r*Math.sin(a),r*Math.cos(a)];
}));
const digits=glyphs.map(outline);
const colours=[0x65f6ff,0xffae46,0xf364ff,0xff6455].map(c=>new THREE.Color(c));

/** A single dynamic point cloud. A guided view arranges two rows in
 * portrait so the four numbers remain legible at phone width. */
export function createSkylineShow(scene:THREE.Scene){
  const geometry=new THREE.BufferGeometry();
  const positions=new THREE.BufferAttribute(new Float32Array(count*3),3).setUsage(THREE.DynamicDrawUsage);
  const rgb=new THREE.BufferAttribute(new Float32Array(count*3),3);
  geometry.setAttribute('position',positions);
  geometry.setAttribute('color',rgb);
  const viewport=new THREE.Vector4();
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,vertexColors:true,
    uniforms:{height:{value:800},diameter:{value:4.4}},
    vertexShader:`
      varying vec3 tint;
      uniform float height,diameter;
      void main(){
        tint=color;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(.5*height*projectionMatrix[1][1]*diameter/max(.5,-eye.z),3.,110.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        vec2 v=gl_PointCoord*2.-1.;
        float rr=dot(v,v);
        if(rr>1.)discard;
        float core=1.-smoothstep(.006,.033,rr);
        float glow=pow(max(0.,1.-sqrt(rr)),3.);
        vec3 light=tint*(1.2+1.85*core)+vec3(.35*core*core);
        gl_FragColor=vec4(light,min(.99,core+glow*.44));
        #include <colorspace_fragment>
      }`
  });
  const show=new THREE.Points(geometry,material);
  show.name='River lights · Chicago’s four six-point stars';
  show.frustumCulled=false;show.visible=false;
  show.onBeforeRender=r=>{material.uniforms.height.value=r.getCurrentViewport(viewport).w;};
  scene.add(show);
  for(let i=0;i<count;i++){
    const c=colours[Math.floor(i/perGroup)];
    rgb.setXYZ(i,c.r,c.g,c.b);
  }
  return (visible:boolean,time:number,camera?:THREE.PerspectiveCamera)=>{
    show.visible=visible;
    if(!visible)return;
    const compact=!!camera&&camera.aspect<.9;
    const half=camera?68*camera.aspect*Math.tan(Math.PI*camera.fov/360):68;
    const scale=Math.min(1,.91*half/(compact?21.5:47));
    material.uniforms.diameter.value=4.6*Math.max(.59,scale);
    const smooth=THREE.MathUtils.smootherstep;
    for(let i=0;i<count;i++){
      const group=Math.floor(i/perGroup),j=i%perGroup;
      const centreX=compact?(group%2-.5)*22:(group-1.5)*24;
      const centreY=compact?(group<2?11:-11):0;
      const t=(time+24-group*.24)%24;
      const star=smooth(t,5,10)-smooth(t,15,19);
      const wave=smooth(t,2.5,6)-smooth(t,6,10)+smooth(t,13.5,17)-smooth(t,17,21.5);
      const phi=j*Math.PI*2/perGroup+time*1.25+group*1.57;
      const number=digits[group][j],badge=stars[j];
      const x=THREE.MathUtils.lerp(number.x,badge.x,star);
      const y=THREE.MathUtils.lerp(number.y,badge.y,star);
      const u=centreX+THREE.MathUtils.lerp(x,9*Math.cos(phi),wave);
      const v=centreY+THREE.MathUtils.lerp(y,6.4*Math.sin(phi*2),wave);
      const depth=3.1*wave*Math.sin(phi);
      positions.setXYZ(i,u*scale,49+(.882*v+.471*depth)*scale,-31+(.882*depth-.471*v)*scale);
    }
    positions.needsUpdate=true;
  };
}

export function frameSkyline(camera:THREE.PerspectiveCamera){
  camera.position.set(0,81,29);
  camera.lookAt(0,49,-31);
}
