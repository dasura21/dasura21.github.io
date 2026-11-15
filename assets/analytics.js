import {analyticsConfig} from './analytics-config.js';
import {PROJECTS,STATIONS,validMeasurementId,productionHost,pageInfo,safeReferrer,createEngagementClock} from './analytics-core.js';

const choiceKey='dasura-analytics-choice-v1',excludeKey='dasura-analytics-exclude';
export function installAnalytics({win=window,doc=document,config=analyticsConfig}={}){
  const page=pageInfo(win.location.href),id=config.measurementId;
  // No Google requests, consent prompt, listeners or timers on previews/unconfigured sites.
  if(!page||!validMeasurementId(id)||!productionHost(win.location.hostname)||win.navigator.doNotTrack==='1'||win.navigator.globalPrivacyControl===true)return null;
  const read=(key)=>{try{return win.localStorage.getItem(key);}catch{return null;}};
  const write=(key,value)=>{try{win.localStorage.setItem(key,value);}catch{/* Choice still works for this page. */}};
  const query=new URLSearchParams(win.location.search);
  if(query.get('analytics')==='off')write(excludeKey,'1');
  if(query.get('analytics')==='on')write(excludeKey,'0');
  if(read(excludeKey)==='1')return null;
  let consent=false,loaded=false,loading=false,initialized=false,pageSent=false,section='',station=null;
  let choice=null;try{const stored=JSON.parse(read(choiceKey)||'null'),age=Date.now()-stored?.at;if(stored&&Number.isFinite(age)&&age>=0&&age<180*86400000&&['granted','denied'].includes(stored.choice))choice=stored.choice;}catch{}
  const base={page_type:page.type,surface:page.project?'case_study':'page',project_id:page.project};
  let context={...base};
  const tag=(...args)=>win.gtag(...args);
  const send=(name,params={})=>{if(consent&&loaded)tag('event',name,{send_to:id,...params});};
  const clock=createEngagementClock({now:()=>win.performance.now(),emit:send,context});
  clock.visible(!doc.hidden);clock.focused(doc.hasFocus());
  const projectView=()=>{if(context.project_id)send('project_view',{...context,project_name:PROJECTS[context.project_id]});};
  const start=()=>{
    if(!consent||!loaded)return;
    if(!pageSent){send('page_view',{page_title:page.title,page_location:page.url,page_referrer:safeReferrer(doc.referrer),page_type:page.type});pageSent=true;}
    clock.enable(true);projectView();
  };
  const load=()=>{
    if(loaded){start();return;}if(loading)return;loading=true;
    win.dataLayer=win.dataLayer||[];
    win.gtag=win.gtag||function(){win.dataLayer.push(arguments);};
    if(!initialized){
      tag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      tag('consent','update',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
      tag('js',new Date());
      tag('config',id,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,
        ads_data_redaction:true,cookie_expires:90*86400,cookie_update:false,
        page_location:page.url,page_title:page.title,page_referrer:safeReferrer(doc.referrer)});
      initialized=true;
    }
    const script=doc.createElement('script');script.async=true;script.src='https://www.googletagmanager.com/gtag/js?id='+id;
    script.onload=()=>{loaded=true;loading=false;start();};
    script.onerror=()=>{loading=false;clock.enable(false);};
    doc.head.append(script);
  };
  const clearCookies=()=>{
    for(const cookie of doc.cookie.split(';')){
      const name=cookie.trim().split('=')[0];if(name!=='_ga'&&name!=='_ga_'+id.slice(2))continue;
      for(const domain of ['',`; domain=${win.location.hostname}`,`; domain=.${win.location.hostname}`, '; domain=.davidsura.com'])
        doc.cookie=`${name}=; Max-Age=0; path=/; SameSite=Lax${domain}`;
    }
  };
  const decide=(value)=>{
    consent=value==='granted';win['ga-disable-'+id]=!consent;clock.enable(false);
    write(choiceKey,JSON.stringify({choice:value,at:Date.now()}));
    if(consent){if(initialized)tag('consent','update',{analytics_storage:'granted'});load();}
    else{if(initialized)tag('consent','update',{analytics_storage:'denied'});clearCookies();}
    panel.hidden=true;settings.focus({preventScroll:true});
  };
  const settings=doc.createElement('button');settings.type='button';settings.className='ds-analytics-settings';settings.textContent='Privacy';settings.setAttribute('aria-label','Analytics privacy preferences');
  const panel=doc.createElement('section');panel.className='ds-analytics-consent';panel.hidden=true;panel.setAttribute('role','region');panel.setAttribute('aria-label','Optional analytics');
  const copy=doc.createElement('p');copy.textContent='Help David understand which projects people explore? Optional Google Analytics uses cookies to measure visits and active time. Advertising features are off.';
  const actions=doc.createElement('div'),allow=doc.createElement('button'),decline=doc.createElement('button'),details=doc.createElement('a');
  allow.type=decline.type='button';allow.textContent='Allow analytics';decline.textContent='Decline';details.textContent='Privacy details';details.href='/analytics/privacy.html';
  allow.addEventListener('click',()=>decide('granted'));decline.addEventListener('click',()=>decide('denied'));
  actions.append(allow,decline,details);panel.append(copy,actions);doc.body.append(settings,panel);
  settings.addEventListener('click',()=>{panel.hidden=!panel.hidden;if(!panel.hidden)decline.focus();});
  panel.addEventListener('keydown',event=>{if(event.key==='Escape'){panel.hidden=true;settings.focus();event.stopPropagation();}});
  if(choice==='granted'){consent=true;win['ga-disable-'+id]=false;load();}else if(choice===null)panel.hidden=false;

  const switchContext=(next)=>{
    if(clock.context(next)){context={...next};projectView();}
  };
  const sectionContext=()=>section?{page_type:page.type,surface:'section',project_id:section}:base;
  win.addEventListener('portfolio:station',event=>{
    const next=event.detail?.id;
    if(next!==null&&!Object.hasOwn(STATIONS,next))return;
    if(next===station)return;station=next;
    if(next!==null){send('station_open',{station_id:next,project_id:STATIONS[next]});switchContext({page_type:page.type,surface:'station',project_id:STATIONS[next]});}
    else switchContext(sectionContext());
  });
  win.addEventListener('portfolio:interaction',event=>{if(event.detail?.action==='world_enter')send('world_enter');});
  for(const name of ['pointerdown','pointermove','keydown','scroll','touchstart'])doc.addEventListener(name,()=>clock.interact(),{passive:true});
  doc.addEventListener('visibilitychange',()=>clock.visible(!doc.hidden));
  win.addEventListener('focus',()=>clock.focused(true));win.addEventListener('blur',()=>clock.focused(false));
  win.addEventListener('pagehide',()=>clock.visible(false));win.addEventListener('pageshow',()=>{clock.visible(!doc.hidden);clock.focused(doc.hasFocus());});
  // Associate visible featured sections with project attention, even without a page click.
  if(page.type==='portfolio'&&win.IntersectionObserver){
    const ids={drone:'drone',dasurago:'dasurago',sled:'sled','web-business':'web_business',research:'research'};
    const seen=new Map();
    const observer=new win.IntersectionObserver(entries=>{
      for(const entry of entries)seen.set(entry.target.id,entry.isIntersecting?entry.intersectionRect.width*entry.intersectionRect.height:0);
      const best=[...seen].sort((a,b)=>b[1]-a[1])[0];section=best&&best[1]>5000?ids[best[0]]:'';
      if(station===null)switchContext(sectionContext());
    },{threshold:[0,.1,.25,.5,.75,1]});
    for(const id of Object.keys(ids)){const element=doc.getElementById(id);if(element)observer.observe(element);}
  }
  doc.addEventListener('click',event=>{
    const anchor=event.target.closest?.('a');if(!anchor)return;
    const href=anchor.getAttribute('href')||'';
    if(/^mailto:/i.test(href))send('contact_click',{contact_type:'email'});
    else if(/\.pdf(?:[?#]|$)/i.test(href))send('resume_click');
    else{try{const target=new URL(href,win.location.href);if(target.origin!==win.location.origin)return;const info=pageInfo(target.href);if(info?.project)send('project_link_click',{project_id:info.project});}catch{}}
  });
  doc.addEventListener('play',event=>{if(event.target?.id==='trucking-video')send('project_video_start',{project_id:'dasurago',surface:'station'});},true);
  win.setInterval(()=>clock.tick(),1000);
  return {clock,decide};
}
if(typeof window!=='undefined'&&!window.__dasuraAnalyticsInstalled){window.__dasuraAnalyticsInstalled=true;installAnalytics();}
