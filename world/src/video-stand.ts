import * as THREE from 'three';
export const VIDEO_STAND={x:43,z:-3.8};
/** One decoder and one texture, shared by the stand and accessible dialog. */
export function createVideoStand(scene:THREE.Scene,video?:HTMLVideoElement){
  const root=new THREE.Group();root.name='Jackson — DasuraGo video stand';root.position.set(VIDEO_STAND.x,0,VIDEO_STAND.z);scene.add(root);
  const metal=new THREE.MeshStandardMaterial({color:0x17232c,metalness:.7,roughness:.3});
  const light=new THREE.MeshBasicMaterial({color:0x79f8ff,toneMapped:false});
  function box(w:number,h:number,d:number,y:number,material:THREE.Material){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.y=y;mesh.castShadow=true;root.add(mesh);return mesh;}
  box(2.2,.15,1.0,.075,metal);box(.6,1.1,.45,.65,metal);box(4.9,2.9,.3,2,metal);
  const strip=box(4.72,.035,.33,3.4,light);strip.name='Video stand LED frame';
  const screenMaterial=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(4.6,4.6*9/16),screenMaterial);screen.position.set(0,2,.158);root.add(screen);
  let poster:THREE.Texture|undefined,texture:THREE.VideoTexture|undefined;
  if(video){
    poster=new THREE.TextureLoader().load(new URL('../media/dasurago-demo-poster.png',document.baseURI).href);poster.colorSpace=THREE.SRGBColorSpace;
    texture=new THREE.VideoTexture(video);texture.colorSpace=THREE.SRGBColorSpace;texture.generateMipmaps=false;screenMaterial.map=poster;
  }
  return {update(){if(video&&video.readyState>=2&&texture&&screenMaterial.map!==texture){screenMaterial.map=texture;screenMaterial.needsUpdate=true;}},dispose(){scene.remove(root);root.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});metal.dispose();light.dispose();screenMaterial.dispose();poster?.dispose();texture?.dispose();}};
}

export function createVideoPlayback(video:HTMLVideoElement,onChange:(message:string)=>void){
  let wanted=false,allowed=false,pending=false,internalPauses=0,generation=0,eligibility=0;
  const pause=()=>{if(!video.paused){internalPauses++;video.pause();}};
  const reconcile=()=>{
    if(!wanted||!allowed){pause();return;}
    if(pending||!video.paused)return;
    pending=true;const attempt=generation,attemptEligibility=eligibility;
    void video.play().then(()=>{if(!wanted||!allowed)pause();else onChange('Pause video');}).catch(()=>{
      // A distance/modal pause may abort an in-flight play request. Preserve
      // that intent; only a genuine playback failure requires another click.
      if(attempt===generation&&attemptEligibility===eligibility&&allowed&&wanted){wanted=false;onChange('Play video');}
    }).finally(()=>{pending=false;reconcile();});
  };
  video.addEventListener('play',()=>{if(!pending)wanted=true;if(!allowed||!wanted)pause();else onChange('Pause video');});
  video.addEventListener('pause',()=>{if(internalPauses){internalPauses--;return;}wanted=false;generation++;onChange('Play video');});
  const prepare=()=>{if(!video.src)video.src=new URL('../media/dasurago-screen-recording.mp4',document.baseURI).href;};
  return {
    prepare,
    toggle(){wanted=!wanted;generation++;prepare();onChange(wanted?'Pause video':'Play video');reconcile();},
    setAllowed(value:boolean){if(allowed!==value)eligibility++;allowed=value;reconcile();},
    get wanted(){return wanted;},
  };
}
