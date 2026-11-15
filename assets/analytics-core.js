export const PROJECTS=Object.freeze({drone:'Payload drone',dasurago:'DasuraGo',research:'Undergraduate research',sled:'Spring-powered sled',web_business:'Web development'});
export const STATIONS=Object.freeze({drone:'drone',transit:'dasurago',research:'research',vision:''});
export function validMeasurementId(value){return typeof value==='string'&&/^G-[A-Z0-9]{4,20}$/.test(value);}
export function productionHost(host){return ['davidsura.com','www.davidsura.com','dasura21.github.io'].includes(host);}
export function pageInfo(href){
  const url=new URL(href),path=url.pathname.replace(/index\.html$/,'').replace(/\/$/,'');
  const pages={
    '/2047':['world','Dasura 2047',''],
    '/2047/character.html':['character','David — character study',''],
    '/portfolio.html':['portfolio','David Sura — portfolio',''],
    ...Object.fromEntries(Object.entries(PROJECTS).map(([id,title])=>['/projects/'+id.replace('_','-'),['project',title,id]])),
  };
  const page=pages[path];
  return page?{type:page[0],title:page[1],project:page[2],path:url.pathname,url:url.origin+url.pathname}:null;
}
export function safeReferrer(referrer){try{const url=new URL(referrer);return /^https?:$/.test(url.protocol)?url.origin+'/':'';}catch{return '';}}

/** Attention estimate: only focused, visible time within 60s of an interaction.
 * Each millisecond belongs to ONE context, never both page and station/section.
 * No identifiers, browsing history, positions or key/pointer contents are kept. */
export function createEngagementClock({now,emit,context}){
  let enabled=false,visible=true,focused=true,last=now(),interaction=last,pending=0,current={...context};
  const tick=()=>{
    const time=now();
    if(enabled&&visible&&focused)pending+=Math.min(Math.max(0,time-last),5000,Math.max(0,interaction+60000-last));
    last=time;
  };
  const flush=()=>{
    tick();if(enabled&&pending>=100){emit('portfolio_engagement',{...current,active_seconds:Math.round(pending)/1000});pending=0;}
  };
  return {
    tick(){tick();if(pending>=15000)flush();},flush,
    enable(value){tick();enabled=value;pending=0;last=now();interaction=last;},
    interact(){tick();interaction=now();},
    visible(value){tick();visible=value;if(!value)flush();else interaction=now();},
    focused(value){tick();focused=value;if(!value)flush();else interaction=now();},
    context(value){tick();if(JSON.stringify(current)===JSON.stringify(value))return false;flush();current={...value};return true;},
  };
}
