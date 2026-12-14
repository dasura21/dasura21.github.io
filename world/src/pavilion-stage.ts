import {CircleGeometry,Color,Mesh,ShaderMaterial,Vector2,type Object3D} from 'three';
import {ECHO,PADS,PAD_RADIUS,STAGE_RADIUS} from './courses.ts';
import type {Point} from './missions.ts';
import type {Attempt} from './circuit.ts';

// One pressed record, with grooves, brass tracks and a moving meter on the
// outside edge. The arrow centers and strike radius are the scoring geometry.
// All four colors are readable with the sound muted. Each has a direction.
export function createPavilionStage(parent:Object3D){
  const center=ECHO.start;
  const uniforms={
    pad:{value:-1},beat:{value:0},phase:{value:0},inPlay:{value:0},
    ink:{value:PADS.map(p=>new Color(p.ink))},
    keys:{value:PADS.map(p=>new Vector2(p.dx,p.dz))},
    feet:{value:new Vector2()},radius:{value:PAD_RADIUS},edge:{value:STAGE_RADIUS},
  };
  const material=new ShaderMaterial({
    uniforms,
    vertexShader:`
      varying vec2 xy;
      void main(){
        xy=position.xy*vec2(1.,-1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 xy;
      uniform float pad,beat,phase,radius,edge,inPlay;
      uniform vec3 ink[4];
      uniform vec2 keys[4],feet;
      float aa;
      float fill(float d){return 1.-smoothstep(-aa,aa,d);}
      float stripe(float p,float r,float w){return fill(abs(p-r)-w);}
      float arrow(vec2 p){
        float shaft=max(abs(p.x)-.096,abs(p.y+.03)-.66);
        vec2 q=vec2(abs(p.x),p.y-.78);
        vec2 v=vec2(.60,-.59);
        return min(shaft,length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.))-.101);
      }
      void main(){
        vec2 p=xy;
        float r=length(p);
        aa=clamp(.62*fwidth(r),.005,.12);
        float a=atan(p.y,p.x+.0001);
        float spec=pow(abs(cos(a+.64)),14.);
        float groove=.5+.5*cos(r*82.)*(1.-smoothstep(.016,.041,aa));
        vec3 gold=vec3(.68,.427,.21)*(.46+.52*spec);
        vec3 uv=vec3(.42,.22,.88);
        vec3 col=vec3(.009,.016,.035)+vec3(.017,.019,.036)*(groove*.59+spec*.97);
        float lines=stripe(r,1.22,.022)+stripe(r,1.32,.012)+stripe(r,4.59,.014)+stripe(r,edge,.036);
        col+=gold*lines;
        // Six-point star pressed into the center label.
        float angle=abs(mod(a,1.04719755)-.5235988);
        float tooth=cos(angle)+1.68*sin(angle);
        float star=fill(r*tooth-1.02);
        col+=vec3(.086,.047,.117)*star+gold*stripe(r*tooth,1.02,.012);
        float n=(a+3.14159265)*20.37183;
        float unit=floor(n)+.5;
        float meter=.35+.28*sin(unit*.48+phase)+.21*cos(unit*1.43-phase);
        float bars=stripe(fract(n),.5,.34)*fill(abs(r-4.78)-(.047+meter*(.091+.089*beat)));
        col+=mix(gold,uv,step(.5,mod(unit,2.))*.43)*bars*(.69+beat*.62);
        col+=uv*(.56*stripe(r,5.17,.015)+.23*stripe(r,5.29,.021));
        col*=.67+.33*fill(r-5.30);
        for(int i=0;i<4;i++){
          vec2 offset=p-keys[i];
          float dist=length(offset);
          vec2 axis=normalize(keys[i]);
          vec2 local=vec2(dot(offset,vec2(-axis.y,axis.x)),dot(offset,axis));
          vec3 tint=ink[i];
          float power=float(abs(float(i)-pad)<.5)*beat;
          float d=abs(dist-radius);
          col+=tint*((.058+.64*power)*exp(-d*4.2)+.64*stripe(dist,radius+.142,.016));
          float face=fill(dist-radius);
          vec3 lamp=mix(vec3(.012,.023,.045)+tint*(.049+.054*dist),tint*1.42,power);
          float rim=stripe(dist,radius-.045,.044)+.46*stripe(dist,1.18,.016);
          lamp+=rim*(tint*.86+.12*spec+power);
          vec3 glyph=mix(1.25*tint,vec3(.006,.013,.022),smoothstep(.26,.58,power));
          col=mix(col,mix(lamp,glyph,fill(arrow(local))),face);
        }
        vec2 shadow=p-feet;
        col*=1.-.74*exp(-dot(shadow,shadow)*4.4);
        col+=inPlay*stripe(length(shadow),.535,.034)*vec3(.68,.85,.94);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const platter=new Mesh(new CircleGeometry(5.39,112),material);
  platter.rotation.x=-Math.PI/2;
  platter.position.set(center.x,.045,center.z);
  platter.name='Echo Pavilion · record';platter.visible=false;
  parent.add(platter);
  return (p:Point,t:number,a:Attempt|undefined,reduced:boolean)=>{
    const local=uniforms.feet.value.set(p.x-center.x,p.z-center.z);
    platter.visible=local.lengthSq()+p.y*p.y<88*88;
    if(!platter.visible)return;
    const echo=a?.leg.kind==='echo'&&a.playing?a:undefined;
    uniforms.phase.value=reduced?0:t*2;
    uniforms.inPlay.value=Number(!!echo);
    uniforms.pad.value=echo?.activePad??-1;
    uniforms.beat.value=echo?.flash?(reduced?1:Math.min(1,echo.flash*5)):0;
  };
}
