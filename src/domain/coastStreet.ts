import type {Charge} from './coastTech';
import type {IslandGrid} from './quadGrid';
import {ok,err} from './types';

export type StreetOrder =
  | {kind:'roof';tiles:readonly number[]}
  | {kind:'rest';tile:number}
  | {kind:'line';line:'local'|'wind'|'ember'};
export type StreetRoute={pool:string;number:number;path:readonly number[]};
export type StreetSite={
  free:readonly number[];roads:readonly number[];routes:readonly StreetRoute[];
  protected:readonly number[];station:boolean;
};

/** Only real adjacent steps count. A bridge, bare tile or landing breaks the run.
 * Spend one movement tick for the second AND third tile. Keep every counter. */
export function quickSteps(path:readonly number[],covered:ReadonlySet<number>){
  let run=0;
  const result:number[]=[];
  for(let i=0;i<path.length;i++){
    run=covered.has(path[i])?run+1:0;
    if(run===3){result.push(i-1);run=0;}
  }
  return result;
}
export const roofPrice=12;
export function roofPlan(route:StreetRoute,roads:ReadonlySet<number>,covered:ReadonlySet<number>){
  const {path}=route;
  let missing:number[]|undefined,section:number[]=[];
  const skips=quickSteps(path,covered);
  for(let i=2;i<path.length;i++){
    const window=path.slice(i-2,i+1);
    if(!window.every(id=>roads.has(id)))continue;
    const add=window.filter(id=>!covered.has(id));
    if(!add.length||missing&&missing.length<=add.length)continue;
    const after=quickSteps(path,new Set([...covered,...add]));
    if(after.length<=skips.length)continue;
    missing=add;section=window;
  }
  return {pool:route.pool,number:route.number,saved:skips.length,missing:missing??[],section};
}
type Arrival={guests:number;peak:number;missed:number};

export class CoastStreet {
  readonly covered=new Set<number>();
  private stock=0;
  private pavilion?:number;
  private line:'local'|'wind'|'ember'='local';
  private readonly recent:Arrival[]=[];
  private built=false;
  constructor(private grid:IslandGrid){}
  regrid(grid:IslandGrid){this.grid=grid;}
  get rest(){return this.pavilion;}
  get service(){return this.line;}
  get sites(){return this.pavilion===undefined?[]:[this.pavilion];}
  record(guests:number,waiting:number,perTrain:number){
    this.recent.push({guests,peak:waiting,missed:Math.max(0,perTrain-guests)});
    if(this.recent.length>8)this.recent.shift();
  }
  remove(id:number){
    if(this.covered.delete(id))this.stock++;
    if(this.pavilion===id)this.pavilion=undefined;
  }
  /** Bridge endpoints are not ordinary roads. Retire roofs when a road turns
   * into a landing. No ticket can profit from an out-of-date span. */
  reconcile(roads:readonly number[]){
    const allowed=new Set(roads);
    for(const id of this.covered)if(!allowed.has(id))this.remove(id);
  }
  act(order:StreetOrder,site:StreetSite,charge:Charge){
    switch(order.kind){
      case 'roof':{
        const ids=order.tiles;
        if(!Array.isArray(ids)||!ids.length||ids.length>site.roads.length||new Set(ids).size!==ids.length||
          !ids.every(id=>site.roads.includes(id)&&!this.covered.has(id)))
          return err('廊顶只能盖在空的普通道路上，桥和站台除外');
        if(ids.some(id=>site.protected.includes(id)))return err('灵客正在使用这段路，请等回站再改');
        const used=Math.min(this.stock,ids.length),cost=(ids.length-used)*roofPrice;
        if(!charge(cost,'廊顶'))return err('余额不足，未动用廊段库存');
        this.stock-=used;
        for(const id of ids)this.covered.add(id);
        this.built=true;
        return ok('加盖 '+ids.length+' 格连廊 · 库存用去 '+used+'，花费 '+cost+' 文');
      }
      case 'rest':
        if(!this.built)return err('先加盖一段连廊');
        if(!this.restSites(site.free).includes(order.tile))return err('亭子要放在廊边空地');
        this.pavilion=order.tile;
        return ok('已在连廊旁安放歇脚亭 · 不占浴位');
      case 'line':
        if(!site.station)return err('请先扩建站台');
        if(!['local','wind','ember'].includes(order.line))return err('没有这条线路');
        this.line=order.line;
        return ok('下班车起换线，已经到站的客人保留原偏好');
      default:return err('请选择一种商街工程');
    }
  }
  private restSites(free:readonly number[]){
    return !this.covered.size?[]:free.filter(i=>this.grid.adjacent(this.grid.cells[i].id).some(t=>this.covered.has(t.i)));
  }
  snapshot(site:StreetSite){
    const valid=new Set(site.roads);
    const arrival=this.recent.reduce((a,b)=>({guests:a.guests+b.guests,peak:Math.max(a.peak,b.peak),missed:a.missed+b.missed}),
      {guests:0,peak:0,missed:0});
    return {covered:[...this.covered],stock:this.stock,built:this.built,rest:this.pavilion,restSites:this.restSites(site.free),
      service:this.line,routes:site.routes.map(r=>roofPlan(r,valid,this.covered)),trains:this.recent.length,...arrival};
  }
}
