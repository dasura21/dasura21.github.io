import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createEngagementClock,pageInfo,safeReferrer,validMeasurementId,productionHost} from '../../assets/analytics-core.js';
import {installAnalytics} from '../../assets/analytics.js';

class Target {
  handlers=new Map();children=[];attributes=new Map();hidden=false;cookie='';referrer='https://mail.google.com/mail/u/0/?private=secret';
  addEventListener(name,handler){const list=this.handlers.get(name)||[];list.push(handler);this.handlers.set(name,list);}
  fire(name,event={}){for(const handler of this.handlers.get(name)||[])handler(event);}
  append(...children){this.children.push(...children);}
  setAttribute(name,value){this.attributes.set(name,value);}
  getAttribute(name){return this.attributes.get(name);}
  focus(){}hasFocus(){return true;}getElementById(){return null;}
  createElement(tagName){const element=new Target();element.tagName=tagName;return element;}
}
function browser(href='https://davidsura.com/2047/?private=secret#token'){
  const win=new Target(),doc=new Target(),storage=new Map(),timers=[];let time=0;
  win.location=new URL(href);win.navigator={};win.performance={now:()=>time};
  win.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  win.setInterval=handler=>timers.push(handler);doc.head=new Target();doc.body=new Target();
  const advance=milliseconds=>{for(let i=0;i<milliseconds;i+=1000){time+=Math.min(1000,milliseconds-i);for(const callback of timers)callback();}};
  const config={measurementId:'G-TEST123456',propertyId:''};
  const events=()=>Array.from(win.dataLayer||[],args=>Array.from(args)).filter(args=>args[0]==='event');
  return {win,doc,config,storage,timers,advance,events};
}

test('analytics accepts only GA4 IDs, production hosts and known canonical pages',()=>{
  assert.ok(validMeasurementId('G-TEST123456'));assert.equal(validMeasurementId('GTM-NL3DB85G'),false);
  for(const id of ['',null,'G-1234<script>','G-foo','https://evil.example'])assert.equal(validMeasurementId(id),false);
  assert.ok(productionHost('davidsura.com'));assert.equal(productionHost('davidsura.com.evil.example'),false);
  const page=pageInfo('https://davidsura.com/projects/research/index.html?email=secret#private');
  assert.equal(page.project,'research');assert.equal(page.url,'https://davidsura.com/projects/research/index.html');
  assert.equal(pageInfo('https://davidsura.com/analytics/'),null);
  assert.equal(safeReferrer('https://example.com/private?email=secret#token'),'https://example.com/');
  assert.equal(safeReferrer('javascript:alert(1)'),'');
});

test('attention clock excludes hidden, unfocused, unconsented and idle time',()=>{
  let time=0;const events=[];
  const clock=createEngagementClock({now:()=>time,emit:(name,data)=>events.push({name,...data}),context:{project_id:'drone',surface:'case_study'}});
  const advance=seconds=>{for(let i=0;i<seconds;i++){time+=1000;clock.tick();}};
  advance(20);clock.flush();assert.equal(events.length,0);
  clock.enable(true);advance(10);clock.visible(false);advance(40);clock.visible(true);
  advance(5);clock.focused(false);advance(40);clock.focused(true);advance(70);clock.flush();
  assert.equal(events.reduce((sum,event)=>sum+event.active_seconds,0),75);
  clock.enable(false);advance(20);clock.flush();assert.equal(events.reduce((sum,event)=>sum+event.active_seconds,0),75);
});

test('project timing changes context without double counting; suspended frames are bounded',()=>{
  let time=0;const events=[];
  const clock=createEngagementClock({now:()=>time,emit:(name,data)=>events.push(data),context:{project_id:'',surface:'page'}});
  clock.enable(true);time=4000;clock.context({project_id:'research',surface:'station'});
  time=7000;clock.context({project_id:'',surface:'page'});time=10000;clock.flush();
  assert.equal(events.reduce((sum,event)=>sum+event.active_seconds,0),10);
  assert.equal(events.filter(event=>event.project_id==='research').reduce((sum,event)=>sum+event.active_seconds,0),3);
  time=500000;clock.tick();clock.flush();assert.ok(events.at(-1).active_seconds<=5);
});

test('unconfigured, preview, owner, DNT, GPC and owner-excluded visits never install tracking',()=>{
  for(const mode of ['empty','preview','owner','dnt','gpc','excluded']){
    const b=browser(mode==='preview'?'http://127.0.0.1:4184/2047/':mode==='owner'?'https://davidsura.com/analytics/':undefined);
    if(mode==='empty')b.config.measurementId='';if(mode==='dnt')b.win.navigator.doNotTrack='1';
    if(mode==='gpc')b.win.navigator.globalPrivacyControl=true;if(mode==='excluded')b.storage.set('dasura-analytics-exclude','1');
    assert.equal(installAnalytics(b),null,mode);assert.equal(b.doc.head.children.length,0);assert.equal(b.doc.body.children.length,0);assert.equal(b.timers.length,0);
  }
});

test('no Google script or event is sent before opt-in, and missing/failed tags cannot accumulate heartbeats',()=>{
  const b=browser(),analytics=installAnalytics(b);b.advance(30000);
  assert.equal(b.doc.head.children.length,0);assert.equal(b.events().length,0);
  analytics.decide('denied');assert.equal(b.doc.head.children.length,0);
  analytics.decide('granted');assert.equal(b.doc.head.children.length,1);
  assert.match(b.doc.head.children[0].src,/^https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-TEST123456$/);
  b.advance(300000);assert.equal(b.events().length,0);assert.equal(b.win.dataLayer.length,4);
  b.doc.head.children[0].onerror();b.advance(300000);assert.equal(b.events().length,0);
});

test('opt-in emits one sanitized page view and scoped station events; revocation blocks late loads',()=>{
  const b=browser(),analytics=installAnalytics(b);analytics.decide('granted');b.doc.head.children[0].onload();
  assert.equal(b.events().filter(e=>e[1]==='page_view').length,1);
  b.advance(10000);b.win.fire('portfolio:station',{detail:{id:'research'}});b.advance(5000);
  b.win.fire('portfolio:station',{detail:{id:null}});
  const attention=b.events().filter(e=>e[1]==='portfolio_engagement');
  assert.equal(attention.find(e=>e[2].project_id==='research')[2].active_seconds,5);
  assert.equal(b.events().filter(e=>e[1]==='station_open').length,1);
  b.win.fire('portfolio:station',{detail:{id:'untrusted-raw-data'}});assert.equal(b.events().filter(e=>e[1]==='station_open').length,1);
  assert.ok(!JSON.stringify(b.win.dataLayer).includes('secret'));
  analytics.decide('denied');const before=b.events().length;b.advance(30000);
  b.win.fire('portfolio:station',{detail:{id:'drone'}});assert.equal(b.events().length,before);assert.equal(b.win['ga-disable-G-TEST123456'],true);
  analytics.decide('granted');assert.equal(b.doc.head.children.length,1);assert.equal(b.events().filter(e=>e[1]==='page_view').length,1);
  assert.ok(Array.from(b.win.dataLayer).some(args=>args[0]==='consent'&&args[1]==='update'&&args[2].analytics_storage==='granted'));
  const late=browser(),pending=installAnalytics(late);pending.decide('granted');pending.decide('denied');late.doc.head.children[0].onload();assert.equal(late.events().length,0);
});

test('public dashboard contains no invented metrics; shipped pages have tracking once and the redirect has none',()=>{
  const root=new URL('../../',import.meta.url);
  for(const page of ['portfolio.html','world/index.html','world/character.html','projects/drone/index.html','projects/dasurago/index.html','projects/research/index.html']){
    const html=readFileSync(new URL(page,root),'utf8');
    assert.equal((html.match(/src="[^\"]*analytics\.js"/g)||[]).length,1,page);
    assert.ok(html.includes('https://www.googletagmanager.com'),page);
  }
  const entry=readFileSync(new URL('index.html',root),'utf8');assert.ok(!entry.includes('analytics.js'),'redirect would duplicate page views');
  const dashboard=readFileSync(new URL('analytics/index.html',root),'utf8');
  assert.ok(dashboard.includes('It does not fetch or display your private metrics'));assert.ok(dashboard.includes('Actual reports require your Google sign-in'));
});
