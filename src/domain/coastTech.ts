/** Permanent milestones come from accepted orders and paid visits. A failed
 * action never increments a counter, and the book itself never charges money. */
import type {Economy} from './economy';
import {err,ok} from './types';
import type {CareOp} from './coastMaintenance';

export const islandTools=[
  {id:'wide',name:'宽铲',price:60,description:'普通池基一铲挖至半米，追泉仍用小铲。',requires:'paid'},
  {id:'grade',name:'批量整坡',price:0,description:'每次连接最多三处空闲高低台地，避开建筑和已有通路。',requires:'wide'},
  {id:'bucket',name:'大水桶',price:90,description:'单桶装 500 升。原有桶水和井储不变。',requires:'poured'},
  {id:'cart',name:'运水车',price:0,description:'两桶分装，换桶不混水，随时切换。',requires:'bucket'},
  {id:'double',name:'双面刷',price:96,description:'一笔刷净当前一片，不能隔岸或隔水刷。',requires:'reopened'},
  {id:'long',name:'伸柄刷',price:0,description:'刷洗距离从 1.5 米增至 2.2 米，仍要避开池壁。',requires:'reopened'},
  {id:'valve',name:'分水阀',price:0,description:'同一眼泉能铺往多池，共用一台泵，轮流开阀。',requires:'piped'},
  {id:'station',name:'扩建站台',price:360,description:'候位增至六席，每班可选两位或三位。',requires:'paid'},
] as const;
export type ToolId=typeof islandTools[number]['id'];
export type Charge=(cost:number,reason:string)=>boolean;
export function cashier(economy:Economy):Charge {
  return (cost,reason)=>cost===0||Number.isSafeInteger(cost)&&cost>0&&economy.transact(-cost,reason).ok;
}
type Cycle='washed'|'out'|'sealed'|'refilled';
export class CoastTech {
  poured=false;
  reopened=false;
  piped=false;
  mixed=false;
  private readonly owned=new Set<ToolId>();
  private readonly cycle=new Map<string,Cycle>();
  has(id:ToolId){return this.owned.has(id);}
  deliver(id:string){
    this.poured=true;
    if(this.cycle.get(id)==='sealed')this.cycle.set(id,'refilled');
  }
  maintain(id:string,op:CareOp,clean:boolean){
    if(op==='drain')this.cycle.delete(id);
    if(op==='scrub'&&clean)this.cycle.set(id,'washed');
    if(op==='exit'&&this.cycle.get(id)==='washed')this.cycle.set(id,'out');
    if(op==='seal'&&this.cycle.get(id)==='out')this.cycle.set(id,'sealed');
    if(op==='open'&&this.cycle.get(id)==='refilled'){this.reopened=true;this.cycle.delete(id);}
  }
  remove(id:string){this.cycle.delete(id);}
  tools(paid:number){
    const needs={wide:'先换宽铲',paid:'收到第一笔浴资',poured:'亲手往池里倒一次水',reopened:'亲手清池并翻牌复业',bucket:'先换大水桶',piped:'先铺好第一条管道'};
    return islandTools.map(t=>{
      const ready={wide:this.has('wide'),paid:!!paid,poured:this.poured,reopened:this.reopened,bucket:this.has('bucket'),piped:this.piped};
      const reason=!paid?needs.paid:!ready[t.requires]?needs[t.requires]:undefined;
      return {...t,owned:this.has(t.id),condition:needs[t.requires],reason};
    });
  }
  buy(id:ToolId,paid:number,charge:Charge){
    const item=this.tools(paid).find(t=>t.id===id);
    if(!item)return err('没有这项工具');
    if(item.owned)return err('这项升级已经启用');
    if(item.reason)return err(item.reason);
    if(!charge(item.price,item.name))return err('钱不够，未购买'+item.name);
    this.owned.add(id);
    return ok(item.name+'已启用 · '+item.description);
  }
  snapshot(paid:number){
    const pipeLock=!paid?'先收到首笔浴资':!this.poured?'先亲手送一桶水':!this.reopened?'先亲手排空、入池刷净、出池补水并翻牌复业':undefined;
    return {paid:paid>0,poured:this.poured,reopened:this.reopened,piped:this.piped,mixed:this.mixed,
      pipeLock,tools:this.tools(paid),cycles:[...this.cycle].map(([pool,stage])=>({pool,stage}))};
  }
}
