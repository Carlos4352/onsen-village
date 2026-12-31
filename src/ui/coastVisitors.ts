import type {SceneLabel} from './coastLabels';
import type {CoastView} from '../domain/coast';
import type {Receipt,Visit,Wish} from '../domain/coastGuests';

export type ProjectGuest=(id:string)=>{x:number;y:number}|undefined;
const wish=(w:Wish)=>w.location+'的'+w.size;
const summary=(r:Receipt)=>r.satisfaction+' · '+r.amount+' 文';

function words(g:Visit){
  if(g.blocked)return '等刷洗后入浴';
  if(g.receipt)return g.receipt.satisfaction+'  +'+g.receipt.amount+' 文';
  return (g.visitor?g.visitor+' · ':'')+'想泡'+wish(g.wish);
}

/** Text follows the rendered character, including interpolation between tiles.
 * The ledger stays readable even when a visitor is off screen or time is sped up. */
export class CoastVisitors {
  private bubbles=new Map<string,HTMLSpanElement>();
  private lastPaid=-1;
  constructor(private layer:HTMLElement,private latest:HTMLElement,private ledger:HTMLElement){}
  update(v:CoastView){
    const active=new Set<string>();
    for(const g of v.guests){
      if(g.stage==='boarding')continue;
      active.add(g.id);
      let bubble=this.bubbles.get(g.id);
      if(!bubble){
        bubble=document.createElement('span');
        bubble.className='co-wish';
        this.layer.append(bubble);
        this.bubbles.set(g.id,bubble);
      }
      const text=words(g);
      if(bubble.textContent!==text){
        bubble.textContent=text;
        bubble.dataset.number=String(g.number);
        bubble.classList.toggle('paid',!!g.receipt);
      }
    }
    for(const [id,node] of this.bubbles)if(!active.has(id)){node.remove();this.bubbles.delete(id);}
    if(this.lastPaid===v.paid)return;
    this.lastPaid=v.paid;
    this.latest.hidden=!v.receipts.length;
    this.ledger.replaceChildren();
    if(!v.receipts.length)return;
    this.latest.textContent='最近一笔　'+summary(v.receipts[0])+'  ›';
    for(const r of v.receipts){
      const row=document.createElement('div'),guest=document.createElement('span');
      const amount=document.createElement('b'),detail=document.createElement('small');
      guest.textContent=(r.visitor??'第 '+r.number+' 位')+' · 想泡'+wish(r.wish);
      amount.textContent=summary(r);
      detail.textContent='实际入浴　'+r.locations.join(' / ')+' · '+r.size+'　浴资 '+(r.amount-r.tip-(r.bonus??0)-(r.medicineFee??0))+' ＋ 赏钱 '+r.tip+
        (r.effect?' ＋ '+r.effect+' '+r.bonus:'')+(r.medicineFee?' ＋ '+r.tea+' '+r.medicineFee:'')+' 文';
      row.append(guest,amount,detail);
      this.ledger.append(row);
    }
  }
  labels(project:ProjectGuest):SceneLabel[]{
    return Array.from(this.bubbles,([id,node])=>({
      node,anchor:project(id),kind:node.classList.contains('paid')?'payment':'guest',
    }));
  }
}
