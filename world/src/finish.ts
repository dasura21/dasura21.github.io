import type {MeshStandardMaterial} from 'three';

// Window reflections project the view ray onto the two actual street walls
// and a distant cross-wall. Translation changes the reflected building and
// the window grid, without a cube camera or screen-space history buffer.
export function streetFinish(material:MeshStandardMaterial,wet:{value:number},glass:boolean){
  const previous=material.onBeforeCompile;
  const cache=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>cache+(glass?'·city-glass':'·clearcoat');
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    shader.uniforms.roadWet=wet;
    shader.fragmentShader='uniform float roadWet;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 eyeRay=-normalize(vViewPosition);
        vec3 worldDir=inverseTransformDirection(reflect(eyeRay,normal),viewMatrix);
        vec3 glassPos=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
        float wall=worldDir.z>0.?32.:-73.;
        float path=min(86.,abs(wall-glassPos.z)/max(.01,abs(worldDir.z)));
        vec3 hit=glassPos+path*worldDir;
        float scaleX=smoothstep(64.,85.,path);
        vec2 tiles=vec2(mix(hit.x,hit.z+glassPos.x*.11,scaleX),hit.y)*vec2(.37,.33);
        vec2 id=floor(tiles);
        float tower=fract(sin(floor(tiles.x/9.1)*73.21)*234.27);
        float sky=smoothstep(9.+tower*13.,9.5+tower*13.,tiles.y);
        vec2 pane=abs(fract(tiles)-.5);
        vec2 deriv=fwidth(tiles);
        float aliasFade=1.-smoothstep(.28,.78,max(deriv.x,deriv.y));
        float lights=(1.-smoothstep(.35,.44,pane.x))*(1.-smoothstep(.28,.42,pane.y))*aliasFade;
        float lamp=fract(sin(dot(id,vec2(34.7,78.3)))*248.93);
        float heightBand=smoothstep(.08,.86,worldDir.y);
        vec3 skyGlass=mix(vec3(.452,.456,.426),vec3(.071,.151,.255),heightBand);
        float sun=pow(max(dot(worldDir,normalize(vec3(.76,.45,-.31))),0.),48.);
        vec3 sunGlass=mix(vec3(.026,.042,.06),skyGlass+vec3(.64,.52,.365)*sun,sky);
        sunGlass+=vec3(.16,.154,.126)*(.4+.6*lamp)*lights*(1.-sky);
        vec3 nightGlass=mix(vec3(.009,.016,.041),vec3(.075,.114,.204),sky);
        nightGlass+=mix(vec3(.78,.33,.114),vec3(.18,.43,.76),step(.6,tower))*
          lights*step(.63,lamp)*(1.-sky)*.5;
        float signLine=(1.-smoothstep(.06,.215,abs(tiles.y-1.41)))*aliasFade;
        nightGlass+=signLine*mix(vec3(.25,.87,1.),vec3(1.,.15,.42),step(.48,tower));
        float glaze=pow(clamp(1.-abs(dot(eyeRay,normal)),0.,1.),3.);
        vec3 image=mix(sunGlass,nightGlass,roadWet)*smoothstep(-.16,.09,worldDir.y);
        totalEmissiveRadiance+=image*${glass?'(.66+.41*glaze)':'(.074+.275*glaze+.042*roadWet)'};
      `);
  };
}
