import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';

/** Decode the exporter's RGB/RGBA PNGs so normal-map validation examines real pixels. */
function pngPixels(png:Buffer){
  assert.equal(png.subarray(1,4).toString(),'PNG');
  let width=0,height=0,channels=0;
  const data:Buffer[]=[];
  for(let offset=8;offset<png.length;){
    const length=png.readUInt32BE(offset),type=png.subarray(offset+4,offset+8).toString();
    const chunk=png.subarray(offset+8,offset+8+length);offset+=length+12;
    if(type==='IHDR'){
      width=chunk.readUInt32BE(0);height=chunk.readUInt32BE(4);
      assert.equal(chunk[8],8,'normal map must have 8-bit channels');
      assert.ok(chunk[9]===2||chunk[9]===6,'normal map must be RGB or RGBA');
      assert.equal(chunk[12],0,'normal map must not be interlaced');
      channels=chunk[9]===2?3:4;
    }
    if(type==='IDAT')data.push(chunk);
  }
  const raw=inflateSync(Buffer.concat(data)),stride=width*channels,pixels=Buffer.alloc(height*stride);
  for(let y=0;y<height;y++){
    const filter=raw[y*(stride+1)];assert.ok(filter<=4);
    for(let x=0;x<stride;x++){
      const index=y*stride+x,left=x>=channels?pixels[index-channels]:0,up=y?pixels[index-stride]:0,corner=y&&x>=channels?pixels[index-stride-channels]:0;
      let predictor=0;
      if(filter===1)predictor=left;
      if(filter===2)predictor=up;
      if(filter===3)predictor=Math.floor((left+up)/2);
      if(filter===4){
        const p=left+up-corner,distances=[Math.abs(p-left),Math.abs(p-up),Math.abs(p-corner)];
        predictor=[left,up,corner][distances.indexOf(Math.min(...distances))];
      }
      pixels[index]=(raw[y*(stride+1)+1+x]+predictor)&255;
    }
  }
  return {pixels,channels};
}

test('exported character normal maps contain tangent-space normals, not black or grayscale roughness',async()=>{
  const bytes=await readFile(new URL('../public/models/character.glb',import.meta.url));
  const length=bytes.readUInt32LE(12),document=JSON.parse(bytes.subarray(20,20+length).toString()),binary=bytes.subarray(28+length);
  for(const name of ['Charcoal woven trousers','Sandy blonde hair','Skin warm natural','Fleece warm cream','Rain shell graphite']){
    const material=document.materials.find((material:{name:string})=>material.name===name);
    assert.ok(material?.normalTexture,`${name} has no exported tangent normal`);
    const image=document.images[document.textures[material.normalTexture.index].source],view=document.bufferViews[image.bufferView];
    const {pixels,channels}=pngPixels(binary.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength));
    let red=0,green=0;
    for(let i=0;i<pixels.length;i+=channels){
      red+=pixels[i];green+=pixels[i+1];
      assert.ok(pixels[i+2]>=240,`${name} normal must point outward; pixel ${i/channels} is ${pixels.subarray(i,i+3)}`);
    }
    const count=pixels.length/channels;
    assert.ok(red/count>110&&red/count<145&&green/count>110&&green/count<145,`${name} tangent normal has a directional bias`);
  }
});

test('motion studio permits model blobs, Rapier WebAssembly and only the consent-gated external script host',async()=>{
  const html=await readFile(new URL('../character.html',import.meta.url),'utf8');
  const policy=html.match(/Content-Security-Policy" content="([^"]+)/)![1];
  for(const directive of ['img-src','connect-src']){
    const sources=policy.split(';').map(part=>part.trim()).find(part=>part.startsWith(directive+' '))!;
    assert.ok(sources?.split(' ').includes('blob:'),`${directive} blocks embedded model textures`);
  }
  const scripts=policy.split(';').map(part=>part.trim()).find(part=>part.startsWith('script-src '))!;
  assert.deepEqual(scripts.split(/\s+/).slice(1),["'self'",'https://www.googletagmanager.com',"'wasm-unsafe-eval'"]);
});


test('hair atlas retains dense clipped coverage instead of isolated transparent strands',async()=>{
  const bytes=await readFile(new URL('../public/models/character.glb',import.meta.url));
  const length=bytes.readUInt32LE(12),document=JSON.parse(bytes.subarray(20,20+length).toString()),binary=bytes.subarray(28+length);
  const material=document.materials.find((m:{name:string})=>m.name==='Textured sandy hair clumps');
  assert.equal(material.alphaMode,'MASK');
  const image=document.images[document.textures[material.pbrMetallicRoughness.baseColorTexture.index].source],view=document.bufferViews[image.bufferView];
  const {pixels,channels}=pngPixels(binary.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength));
  assert.equal(channels,4,'strand atlas must retain alpha');
  let covered=0,clear=0;let red=0,green=0,blue=0;
  for(let i=0;i<pixels.length;i+=4){red+=pixels[i];green+=pixels[i+1];blue+=pixels[i+2];}
  const pixelsCount=pixels.length/4;
  assert.ok(red/pixelsCount>135&&green/pixelsCount>110&&blue/pixelsCount>65,'hair must remain natural sandy blonde, not dark brown');
  for(let i=3;i<pixels.length;i+=4){if(pixels[i]/255>=material.alphaCutoff)covered++;if(pixels[i]===0)clear++;}
  const count=pixels.length/4;
  assert.ok(covered/count>.30,`hair coverage became sparse: ${(covered/count*100).toFixed(1)}%`);
  assert.ok(clear/count>.10,'strand edges became a solid rectangular card');
});
