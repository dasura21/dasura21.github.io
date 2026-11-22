import { cp, mkdir, rm, writeFile, readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Explicit public artifact: no development sources, old projects, or résumé PDFs.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'pages-dist');
const entries=['index.html','portfolio.html','CNAME','profile.jpg','og.png','FullDroneAssemblySura.glb','2047','analytics','assets','vendor',
  'projects/case-study.css','projects/drone','projects/dasurago','projects/research',
  'media/about','media/drone','media/dasurago-screen-recording.mp4','media/dasurago-demo-poster.png','media/game-music','media/2047-music'];
await access(path.join(root,'2047/index.html'));
await rm(output,{recursive:true,force:true});await mkdir(output,{recursive:true});
for(const entry of entries){
  const destination=path.join(output,entry);await mkdir(path.dirname(destination),{recursive:true});
  await cp(path.join(root,entry),destination,{recursive:true});
}
await writeFile(path.join(output,'.nojekyll'),'');
// Catch missing relative HTML links, scripts, stylesheets and media before upload.
for(const page of ['index.html','portfolio.html','2047/index.html','2047/character.html','2047/music-credits.html','analytics/index.html','analytics/privacy.html','projects/drone/index.html','projects/dasurago/index.html','projects/research/index.html']){
  const html=await readFile(path.join(output,page),'utf8');
  for(const match of html.matchAll(/(?:src|href|poster)="([^"#]+)"/g)){
    const value=match[1].split('#')[0].split('?')[0];
    if(!value||/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value))continue;
    const target=value.startsWith('/')?path.join(output,value):path.resolve(output,path.dirname(page),value);
    if(target!==output&&!target.startsWith(output+path.sep))throw new Error(`Asset escapes publication: ${page}: ${value}`);
    await access(target);
  }
}
console.log('Public Pages artifact ready: portfolio, three case studies, analytics setup, and /2047/.');
