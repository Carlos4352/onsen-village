import type {CoastView} from '../domain/coast';

type Activity=CoastView['events'][number];
export function describeEvent(e:Activity){
  switch(e.type){
    case 'arrival':return '到站　'+e.count+' 位灵客';
    case 'departure':return '离岛　'+e.count+' 位灵客';
    case 'payment':return (e.receipt.visitor??'第 '+e.receipt.number+' 位')+' · '+e.receipt.satisfaction+'　+'+e.receipt.amount+' 文';
    case 'sale':return '柜前交货　+'+e.price+' 文';
    case 'post':return e.message;
    case 'waiting':return e.count+' 位等候 · '+e.reason;
  }
}

// The timeline survives camera changes. New items use a separate live region
// so a train announcement never erases the result of a shovel or bucket action.
export class CoastActivity {
  private previous?:string[];
  private waiting?:HTMLElement;
  constructor(private feed:HTMLElement,private history:HTMLElement){}
  update({events,waitReason,waitPoolId,waiting}:Pick<CoastView,'events'|'waitReason'|'waitPoolId'|'waiting'>){
    // Clearing a blockage does not append a new event. Retire the prompt even
    // when the timeline is unchanged, retaining the old entry in the ledger.
    if(!waitReason)this.waiting?.remove();
    const fingerprint=events.map(e=>e.tick+'|'+describeEvent(e)+(e.type==='waiting'?'|'+e.poolId:''));
    if(this.previous?.length===fingerprint.length&&this.previous.every((k,i)=>k===fingerprint[i]))return;
    const before=this.previous;
    this.previous=fingerprint;
    const rows=events.map(e=>{
      const row=document.createElement('div');
      row.textContent=describeEvent(e);
      row.dataset.event=e.type;
      return row;
    });
    this.history.replaceChildren(...rows);
    if(!before)return;
    // Keep simultaneous payments separate, even at 6× speed.
    const firstOld=fingerprint.findIndex(k=>before.includes(k));
    for(let i=(firstOld<0?rows.length:firstOld)-1;i>=0;i--){
      const item=rows[i].cloneNode(true) as HTMLElement;
      const e=events[i];
      if(e.type==='waiting'){
        this.waiting?.remove();
        if(e.reason!==waitReason||e.poolId!==waitPoolId||e.count!==waiting)continue;
        this.waiting=item;
      }
      this.feed.append(item);
      while(this.feed.childElementCount>4)this.feed.firstElementChild!.remove();
      window.setTimeout(()=>item.remove(),5200);
    }
  }
}
