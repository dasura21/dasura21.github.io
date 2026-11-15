import http from 'node:http';
import {byteRange} from './preview-range.mjs';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { networkInterfaces } from 'node:os';

// Serve the build and existing public portfolio assets, never source or .git.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const allowed=new Set(['index.html','portfolio.html','2047','projects','analytics','assets','vendor','media','profile.jpg','og.png','FullDroneAssemblySura.glb','DavidSuraEngResume2026.pdf','DavidSura2026resume.pdf']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.glb':'model/gltf-binary','.pdf':'application/pdf','.mp4':'video/mp4','.mp3':'audio/mpeg','.woff2':'font/woff2'};
const port=Number(process.env.PORT||4174);
const server=http.createServer(async(req,res)=>{
  try{
    let requested=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(requested==='/')requested='/index.html';
    const parts=requested.split('/').filter(Boolean);
    if(!allowed.has(parts[0])||parts.some(part=>part.startsWith('.')||part.includes('\\'))){res.writeHead(404);res.end('Not found');return;}
    let file=path.resolve(root,'.'+requested);
    if(!file.startsWith(root+path.sep)){res.writeHead(404);res.end();return;}
    if((await stat(file)).isDirectory())file=path.join(file,'index.html');
    const info=await stat(file);
    const range=byteRange(req.headers.range,info.size);
    if(range===null){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return;}
    res.writeHead(range?206:200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':range?range.end-range.start+1:info.size,'Accept-Ranges':'bytes',...(range?{'Content-Range':`bytes ${range.start}-${range.end}/${info.size}`} : {}),'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')res.end();else createReadStream(file,range||undefined).pipe(res);
  }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(port,'0.0.0.0',()=>{
  console.log(`Local: http://localhost:${port}/`);
  for(const entries of Object.values(networkInterfaces()))for(const entry of entries||[])if(entry.family==='IPv4'&&!entry.internal)console.log(`Network: http://${entry.address}:${port}/2047/`);
});
