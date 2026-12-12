import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const entry=readFileSync(new URL('../../assets/entry.js',import.meta.url),'utf8');
function navigate(href:string){
  const url=new URL(href);let destination='';
  runInNewContext(entry,{URL,location:{href,hash:url.hash,search:url.search,replace:(value:string)=>{destination=value;}}});
  return destination;
}
test('website root and index open 2047 while preserving query options',()=>{
  assert.equal(navigate('https://davidsura.com/'),'https://davidsura.com/2047/');
  assert.equal(navigate('https://davidsura.com/index.html?touch=1'),'https://davidsura.com/2047/?touch=1');
  assert.equal(navigate('https://example.com/repo/'),'https://example.com/repo/2047/');
});
test('a homepage share previews the game while the portfolio keeps its own cover',()=>{
  const cover=(file:string)=>readFileSync(new URL(file,import.meta.url),'utf8')
    .match(/property="og:image" content="([^"]+)"/)?.[1];
  const image=cover('../index.html');
  assert.ok(image);
  assert.equal(cover('../../index.html'),image);
  assert.notEqual(cover('../../portfolio.html'),image);
  const url=new URL(image);
  assert.equal(url.origin,'https://davidsura.com');
  assert.ok(url.pathname.startsWith('/2047/art/'));
  assert.ok(readFileSync(new URL('../public/'+url.pathname.slice('/2047/'.length),import.meta.url)).length>0);
});
test('existing bookmarked portfolio sections keep their destination without a redirect loop',()=>{
  assert.equal(navigate('https://davidsura.com/index.html#projects'),'https://davidsura.com/portfolio.html#projects');
  assert.equal(navigate('https://davidsura.com/#about'),'https://davidsura.com/portfolio.html#about');
});
