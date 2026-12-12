import type {RiverPassport} from './passport.ts';
import {drawRiverPrint} from './river-print.ts';
import {saveJPEG} from './postcards.ts';

type WalkOptions={
  open:()=>void;
  toggle:()=>void;
  night:()=>boolean;
  next:()=>string|undefined;
  warning:()=>string;
};

export function bindPassportPanel(dialog:HTMLDialogElement,book:RiverPassport,actions:WalkOptions){
  const canvas=dialog.querySelector<HTMLCanvasElement>('#print')!;
  const walk=dialog.querySelector<HTMLButtonElement>('#walk-route')!;
  const save=dialog.querySelector<HTMLButtonElement>('#save-print')!;
  const mood=dialog.querySelector<HTMLButtonElement>('#switch-print')!;
  const list=dialog.querySelector('#seals')!;
  const hint=dialog.querySelector('#stamp-hint')!;
  let night=false;
  function draw(){
    drawRiverPrint(canvas,book,night);
    mood.textContent=night?'Golden hour':'After dark';
    save.textContent='Save print ↓';
  }
  function show(){
    const n=book.count+' / '+book.stops.length;
    dialog.querySelector('#passport-count')!.textContent='On foot · '+n+' stamps';
    list.replaceChildren();
    for(const stop of book.stops){
      const item=document.createElement('li'),mark=document.createElement('span');
      const earned=book.has(stop.id);
      item.classList.toggle('earned',earned);
      mark.textContent=earned?'✓':'○';mark.setAttribute('aria-hidden','true');
      item.setAttribute('aria-label',stop.name+(earned?' stamped':' still to visit'));
      item.append(mark,stop.name);list.append(item);
    }
    const next=actions.next(),warning=actions.warning();
    save.hidden=!book.complete;walk.hidden=book.complete;
    walk.textContent=book.target?'Pause walk':'Start walk →';
    if(book.complete)hint.textContent='All four stamps collected. Choose a sky and save your Chicago print.';
    else hint.textContent='Open the exhibits at their stands to collect all four stamps and unlock this print. '+
      (book.target?'Next stop · '+book.target.name+'.':next?'Start at '+next+'.':'')+(warning?' '+warning:'');
    night=actions.night();draw();
    actions.open();dialog.scrollTop=0;
  }
  walk.addEventListener('click',()=>{dialog.close();actions.toggle();});
  mood.addEventListener('click',()=>{night=!night;draw();});
  save.addEventListener('click',async()=>{
    if(!book.complete)return;
    save.disabled=mood.disabled=true;
    try{
      await saveJPEG(canvas,'chicago-2047-'+(night?'after-dark':'golden-hour'));
      save.textContent='Save again ↓';
    }catch{save.textContent='Try saving again ↓';}
    finally{save.disabled=mood.disabled=false;}
  });
  dialog.addEventListener('close',()=>{
    if(!dialog.open)canvas.width=canvas.height=1;
  });
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-passport]'))button.addEventListener('click',show);
}
