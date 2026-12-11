import {build} from 'vite';
import {readFile,readdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

// GitHub Pages does not guarantee transport compression of binary GLBs.
// Preserve the original files as a fallback. Content names independently
// invalidate the changed models on a subsequent release.
const dir=new URL('./public/models/',import.meta.url);
const packed=[],versions={};
let rawBytes=0,packedBytes=0;
for(const filename of (await readdir(dir)).filter(f=>f.endsWith('.glb')).sort()){
  const raw=await readFile(new URL(filename,dir)),name=filename.slice(0,-4);
  const hash=createHash('sha256').update(raw).digest('hex').slice(0,12);
  const source=gzipSync(raw,{level:9});
  rawBytes+=raw.length;packedBytes+=source.length;
  packed.push({type:'asset',fileName:'assets/'+name+'.'+hash+'.glb.gz',source});
  versions[name]=hash;
}
await build({
  define:{__WORLD_MODELS__:JSON.stringify(versions)},
  plugins:[{name:'2047-models',generateBundle(){
    for(const file of packed)this.emitFile(file);
  }}]
});
console.log('GLBs · '+rawBytes+' bytes raw · '+packedBytes+' bytes lossless');
