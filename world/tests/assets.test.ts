import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {unpackModel,readAsset} from '../src/assets.ts';

test('each production model survives gzip and already-expanded delivery byte for byte',async()=>{
  const dir=new URL('../public/models/',import.meta.url);
  let transfer=0;
  for(const name of await readdir(dir)){
    if(!name.endsWith('.glb'))continue;
    const data=await readFile(new URL(name,dir));
    const zipped=gzipSync(data,{level:9});
    transfer+=zipped.length;
    const bytes=await unpackModel(Uint8Array.from(zipped).buffer);
    assert.equal(data.compare(new Uint8Array(bytes)),0,name);
    assert.equal(await unpackModel(bytes),bytes);
  }
  assert.ok(transfer<4_700_000,'model budget exceeded '+transfer);
});

test('invalid and truncated transfers reject so the uncompressed fallback can run',async()=>{
  for(const arr of [[],[31,139,1],new Array(50).fill(1),[103,108,84,70,2,0,0,0,55,0,0,0]]){
    await assert.rejects(unpackModel(Uint8Array.from(arr).buffer));
  }
});

test('a stalled model body is aborted, freeing the fallback loader',async()=>{
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async(_,options)=>new Response(new ReadableStream({
      start(controller){options?.signal?.addEventListener('abort',()=>controller.error(Error('stalled')));}
    }));
    await assert.rejects(readAsset(new URL('https://example.com/city.glb'),15),/stalled/);
  }finally{globalThis.fetch=original;}
});
