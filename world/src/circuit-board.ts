import {Attempt,CircuitBook,seconds,type Route} from './circuit.ts';
import {beatsRafa,targetLap} from './pace.ts';
import {STUNT} from './pier-stunt.ts';
import {EVENTS} from './courses.ts';
import {ENAMELS} from './roadster.ts';
import {DISTRICTS,HOSTS} from './streets.ts';
import {paintHex,portrait} from './host-art.ts';

type Actions={
  travel:(id:number)=>void;
  start:(id:Route,expert:boolean,prior:number)=>void;
  paint:(id:number)=>void;
  abandon:()=>void;
  pause:()=>void;
  resumeCargo:()=>void;
  recover:()=>void;
  blocked:(id:number)=>string;
};
const $=(id:string)=>document.getElementById(id)!;
function button(name:string,fn:()=>void,style=''){
  const b=document.createElement('button');
  b.textContent=name;b.className=style;b.onclick=fn;
  return b;
}
function tag(tag:string,line:string){
  const el=document.createElement(tag);
  el.textContent=line;return el;
}
const show=(id:string,line:string)=>{$(id).textContent=line;};
const tone=(element:HTMLElement,id:number)=>element.style.setProperty('--tint',paintHex(DISTRICTS[id].ink));
const record=(book:CircuitBook,id:number,expert:boolean)=>{
  const time=book.best(id,expert);return time?(expert?'Pro ':'Street ')+seconds(time):'';
};
const verbs=['Race','Play','Fly','Start relay'];

export function createCircuitBoard(book:CircuitBook,actions:Actions){
  const dialog=$('challenge') as HTMLDialogElement,board=$('dispatch') as HTMLDialogElement;
  const hostList=$('hosts'),garage=$('paints');
  const cards=EVENTS.map((event,i)=>{
    const item=button('',()=>{board.close();actions.travel(i);});
    const details=tag('span',''),mark=tag('b','→'),name=tag('small',''),travel=tag('em','Meet '+HOSTS[i]);
    item.className='invitation';tone(item,i);
    const art=portrait(i);
    details.append(name,tag('strong',event.title),tag('span',event.hook),travel);
    item.append(art,details,mark);hostList.append(item);
    return {item,name,mark,travel};
  });
  function tabs(city:boolean){
    for(const [id,on] of [['city-jobs',city],['local-jobs',!city]] as const)$(id).setAttribute('aria-pressed',String(on));
    $('festival-board').hidden=!city;$('river-board').hidden=city;board.scrollTop=0;
  }
  $('city-jobs').onclick=()=>tabs(true);
  $('local-jobs').onclick=()=>tabs(false);
  $('recover').onclick=actions.recover;
  function paints(){
    garage.replaceChildren();
    show('paint-label',ENAMELS[book.paint].name);
    for(const [i,{name,hex}] of ENAMELS.entries()){
      const open=book.unlocked(i);
      const b=button(open?book.paint===i?'✓':'':'',()=>{
        if(!open){show('paint-label',b.title);return;}
        book.repaint(i);actions.paint(i);paints();
      });
      b.style.setProperty('--car-ink',paintHex(hex));
      b.title=open?name:name+' · '+(i===7?'Fly through the wheel with Jun':i===5?'Earn all four stars':i===6?'Beat Rafa on Lake Street':'Win '+EVENTS[i-1].title);
      b.setAttribute('aria-label',b.title);
      b.setAttribute('aria-pressed',String(i===book.paint));
      b.classList.toggle('locked',!open);
      garage.append(b);
    }
  }
  function populate(a?:Attempt,river=false){
    tabs(!river||!!a);
    show('star-count',book.stars+' / 4');
    $('night-show').hidden=book.stars!==4;
    const pause=$('race-actions');
    pause.hidden=!a;pause.replaceChildren();
    if(a){
      pause.append(
        button('Continue · '+seconds(a.remaining),()=>board.close(),'resume'),
        button('Restart leg',()=>{board.close();actions.start(a.route,a.expert,a.prior);}),
        button('End challenge',()=>{board.close();actions.abandon();})
      );
    }
    show('circuit-intro',a?'Travel ends this attempt. Your saved times and any completed relay leg stay here.':
      book.stars===4?'Four stars earned. Polar white paint and the skyline show are yours. Try for a faster time on Pro.':
      'Meet the crew. Win stars and Roadster paint.');
    cards.forEach(({item,name,mark,travel},i)=>{
      const best=[record(book,i,false),record(book,i,true)].filter(Boolean);
      const resume=i===3&&(book.firstLeg(false)||book.firstLeg(true));
      name.textContent='0'+(i+1)+'  /  '+EVENTS[i].tag;
      mark.textContent=book.won(i)?'✶':'↗';
      travel.textContent=(resume?'Resume with ':'Meet ')+HOSTS[i]+(best.length?' · '+best.join(' · '):'');
      item.classList.toggle('completed',book.won(i));
    });
    paints();
  }
  function detail(route:Route,run?:Attempt,recorded=false,fresh=false){
    const bonus=route==='wheel',id=bonus?2:route;
    const host=HOSTS[id],event=EVENTS[id],leg=run?.leg??event.legs[0],blocked=actions.blocked(id);
    const win=run?.state==='won',handoff=run?.state==='transfer';
    const ahead=win&&id===0&&beatsRafa(run!.total,run!.expert);
    function category(){
      if(!run)return bonus?'Bonus · Pier 47':event.tag+'  /  '+(id+1)+' of 4';
      if(handoff)return book.persisted?'Checkpoint saved':'Checkpoint · This session only';
      if(!win)return 'Time’s up';
      if(fresh)return bonus?'Bonus · Paint earned':'✶  Star earned · '+book.stars+' / 4';
      if(recorded)return 'Personal best';
      return bonus?'Stunt complete':'Course complete';
    }
    tone(dialog,id);
    $('host-portrait').replaceChildren(portrait(id));
    show('host-role',event.role);show('host-name',host);
    show('host-location',DISTRICTS[id].name);
    show('event-category',category());
    show('event-name',bonus?'Split the spokes':handoff?'Take the drone':event.title);
    const stuntLine=win?'Right between the spokes! That’s the brightest paint on the pier. Take it for a spin.':
      run?'Hover after blue. On green, hold forward all the way through both hoops. Full speed, no boost.':
      'Climb through blue and hover. On green, hold forward at full speed without boosting. Thread both sides of the wheel for Carousel pink.';
    show('host-line','“'+(bonus?stuntLine:ahead?'You beat my lap. There’s a can of Lagoon pearl in the shop with your name on it.':
      win?event.thanks:handoff?
      'Good driving. The grid is still dark west of here. Fly the inverter through the hoops, then hover over the H. I’ll save your road time.':
      run?leg.kind==='echo'?'Slow down between notes. Watch my first move and follow the lights.':
        leg.kind==='fly'?'Let the drone hover before a tight opening. You can steer and change height at the same time.':
        'You’ll save more time by braking early than by boosting into the turn. Try another lap?':event.ask)+'”');
    const label=$('event-score');label.replaceChildren();
    if(bonus){
      if(run)label.append(tag('strong',seconds(run.total)+' · '+run.misses+' miss'+(run.misses===1?'':'es')));
      label.append(tag('span',book.wheelBest?'Best · '+seconds(book.wheelBest):'Bonus paint · Carousel pink'));
      if(win&&!book.persisted)label.append(tag('span','Progress lasts for this session only.'));
    }else if(run){
      const details=[(run.expert?'Pro':'Street')+' · '+seconds(run.total),(run.prior?'Flight · ':'')+run.misses+' miss'+(run.misses===1?'':'es')];
      if(leg.kind!=='echo')details.push(run.perfect+' clean');
      if(!win&&!handoff)details.push(run.index+' / '+run.count+(leg.kind==='echo'?' rounds':' gates'));
      label.append(tag('strong',details.join('  ·  ')));
      if(win&&fresh)label.append(tag('span','Personal best · '+seconds(run.total)));
      if(win&&id===0){
        const gap=targetLap(run.expert)-run.total;
        label.append(tag('span',ahead?(gap<.05?'Photo finish':'Beat Rafa by '+seconds(gap))+' · Lagoon pearl earned':
          'Rafa finished in '+seconds(targetLap(run.expert))+'. Beat him for Lagoon pearl.'));
      }
      if(win&&!book.persisted)label.append(tag('span','Progress lasts for this session only.'));
      if(win)label.append(tag('span',fresh&&book.stars===4?'All four stars · Polar white and the skyline show unlocked':
        fresh?'Paint unlocked · '+ENAMELS[id+1].name:'Best · '+seconds(book.best(id,run.expert))));
    }else{
      const times=[record(book,id,false),record(book,id,true)].filter(Boolean);
      const bounty=ENAMELS[id+1].name;
      label.append(tag('strong',times.length?'Best · '+times.join(' · '):'✶  Earn '+bounty+' paint'));
    }
    const tip=$('host-tip') as HTMLDetailsElement;
    tip.open=false;tip.hidden=win;
    show('ask-host','Ask '+host+' for a tip');
    show('host-answer',bonus?'Release the stick to hover at 45 m. Line up in the middle. Green predicts the opening at regular speed, so leave boost off.':handoff||run?.prior?EVENTS[2].hint:event.hint);
    const touch=document.body.classList.contains('touch');
    const mode=handoff?'fly':leg.kind;
    show('event-controls',blocked||(win?'':mode==='drive'?
      touch?'Hold Go and steer with the stick. Brake before the turn.':'W accelerates, A and D steer. Space brakes. Shift boosts.':
      mode==='fly'?touch?'Steer with the stick, hold ↑ or ↓ to change altitude. Tap Face gate to line up.':
        'WASD flies. Space climbs, Q descends. E faces the gate.'+(bonus?'':' Shift boosts.'):
      touch?'Walk onto the pads with the stick. Cut diagonally between pads.':'Walk with WASD or arrows. Cut diagonally between pads or pass through the center.'));
    const buttons=$('accepts');
    buttons.replaceChildren();
    const add=(title:string,fn:()=>void,main=false)=>{
      buttons.append(button(title,()=>{dialog.close();fn();},main?'start':''));
    };
    const start=(expert:boolean,prior=0)=>()=>actions.start(id,expert,prior);
    const wheel=()=>detail('wheel');
    if(blocked){
      add('Return to delivery',actions.resumeCargo,true);
    }else if(bonus){
      if(win)add('Use Carousel pink',()=>{book.repaint(7);actions.paint(7);},true);
      add((run?'Retry':'Fly the wheel')+' · '+STUNT.limit+' s',()=>actions.start('wheel',false,0),!win);
      add('Back to Jun',()=>detail(2));
    }else if(handoff){
      add('Launch · '+(run.expert?event.legs[1].expert:event.legs[1].limit)+' s',start(run.expert,run.total),true);
      add(book.persisted?'Save for later':'Continue later this session',()=>{});
    }else if(win){
      const next=[1,2,3].map(d=>(id+d)%4).find(j=>!book.won(j));
      if(next!==undefined)add('Meet '+HOSTS[next]+' →',()=>actions.travel(next),true);
      else add('See my stars →',actions.pause,true);
      if(id===2)add('Bonus · Fly the wheel',wheel);
      const finish=ahead?6:id+1;
      add('Use '+ENAMELS[finish].name,()=>{book.repaint(finish);actions.paint(finish);});
      if(id===0&&!ahead)add('Rematch',start(run.expert));
      if(!run.expert||id!==0||ahead)add(run.expert?'Replay Pro':'Try Pro',start(true));
    }else if(run){
      add(run.prior?'Retry flight':'Try again',start(run.expert,run.prior),true);
      add('View missions',actions.pause);
    }else{
      if(id===3){
        for(const expert of [false,true]){
          const leg1=book.firstLeg(expert);
          if(leg1)add('Resume flight · '+(expert?'Pro':'Street')+' · '+seconds(leg1)+' saved',start(expert,leg1),true);
        }
      }
      const clock=(pro:boolean)=>event.legs.map(x=>pro?x.expert:x.limit).join(' + ')+' s';
      add(verbs[id]+' · '+clock(false),start(false),true);
      add('Pro · '+clock(true),start(true));
      if(id===2)add('Bonus · Fly the wheel',wheel);
      add('All missions',actions.pause);
    }
    dialog.showModal();dialog.scrollTop=0;
  }
  return {populate,detail};
}
