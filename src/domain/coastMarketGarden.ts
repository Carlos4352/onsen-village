import {crops,type Bed} from './workshop';
import type {IslandGrid} from './quadGrid';
import type {MarketKitchen} from './coastMarketCraft';
import type {MarketSite} from './coastMarket';

import {err,ok} from './types';

export const varieties=[...crops,'铃月柚','暖月柚','姜铃叶'];
export const harvests=[0,1,2,0,0,1];
const crosses=[[0,1],[0,2],[1,2]];
type Plot=Bed&{id:number};
type Facing={id:number;front:number};

/** A dual grid face can share more than one segment with the same neighbour. */
export class MarketLand {
  readonly beds:Plot[]=[];
  readonly discovered=new Set<number>();
  readonly bred=new Set<number>();
  private neighbours:number[][]=[];
  harvested=false;
  changed=false;
  auto=false;
  deliver=false;
  trains=0;

  constructor(grid:IslandGrid){
    this.regrid(grid);
  }
  regrid(grid:IslandGrid){
    const lookup=new Map(grid.cells.map((cell,id)=>[cell,id]));
    this.neighbours=grid.cells.map(cell=>grid.adjacent(cell.id).map(tile=>lookup.get(grid.cell(tile))!));
  }
  empty(site:MarketSite,blocks:(id:number)=>boolean){
    return new Set(site.free.filter(i=>Number.isSafeInteger(i)&&this.neighbours[i]&&!site.roads.includes(i)&&!blocks(i)));
  }
  // Prefer shared sides between the first two plots; later relocations can form new pairs.
  plots(free:Set<number>,amount:number,requested?:number){
    if(requested!==undefined&&!free.has(requested))return [];
    const n=requested??[...free].find(i=>this.neighbours[i].some(id=>free.has(id)))??free.values().next().value;
    if(n===undefined)return [];
    if(amount===1)return [n];
    const next=this.neighbours[n].find(id=>free.has(id))??[...free].find(i=>i!==n);
    return next!==undefined?[n,next]:[];
  }
  newPlot(id:number,crop:number){this.beds.push({id,age:0,crop,next:null,keep:false});}
  shift(i:number,free:Set<number>,target?:number){
    const b=this.beds[i];
    if(!b)return err('还没有这畦地');
    const ids=[...free].sort((a,b)=>a-b);
    const dest=target??ids.find(id=>id>b.id)??ids[0];
    if(dest===undefined||!free.has(dest))return err('请选择一格可用的平地');
    b.id=dest;this.observe();
    return ok('已移至 '+dest+' 格，保留这一茬的进度');
  }
  fronts(site:MarketSite,free:Set<number>,trails:readonly number[],current?:Facing){
    if(current)free.add(current.id);
    const legal=new Set(site.roads);
    const fronts=[...new Set([...(site.traffic??[]),...trails,...site.roads])];
    const pairs=fronts.flatMap(front=>legal.has(front)?(this.neighbours[front]??[])
      .filter(id=>free.has(id)&&(!site.fronts||site.fronts.get(id)?.includes(front))).map(id=>({front,id})):[]);
    if(current){
      const start=pairs.findIndex(p=>p.id===current.id&&p.front===current.front);
      if(start!==-1)return [...pairs.slice(start+1),...pairs.slice(0,start)];
    }
    return pairs;
  }

  private observe(){
    for(const a of this.beds)for(const b of this.beds){
      if(a.age<3||b.age<3||!this.neighbours[a.id].includes(b.id))continue;
      const cross=crosses.findIndex(([x,y])=>x===harvests[a.crop]&&y===harvests[b.crop]);
      if(cross>=0)this.discovered.add(cross+3);
    }
  }
  tweak(kind:string,index:number,crop:number,rotation:boolean){
    const b=this.beds[index];
    if(!b)return err('还没有这畦地');
    if(kind==='keep'){
      b.keep=!b.keep;
      return ok(b.keep?'已留景，整园采收会跳过它':'已摘下留景牌');
    }
    if(kind==='rotate'){
      if(!rotation||b.next===null)return err('先置办轮种木牌，再定下茬');
      b.rotate=!b.rotate;
      return ok(b.rotate?'收完交替种两味':'停止轮种');
    }
    if(!Number.isInteger(crop)||!varieties[crop]||(crop>2&&!this.bred.has(crop)))return err('尚未选育出这种苗');
    if(kind==='plant'){
      if(b.age)return err('已经发芽，请改下茬');
      b.crop=crop;b.next=null;b.rotate=false;
      return ok('已种'+varieties[crop]);
    }
    b.next=b.crop===crop?null:crop;
    if(b.next===null)b.rotate=false;
    else this.changed=true;
    return ok(b.next===null?'下茬仍种原品种':'下茬改种'+varieties[crop]);
  }
  harvest(k:MarketKitchen){
    let units=0;
    for(const b of this.beds){
      if(b.age!==3||b.keep)continue;
      k.receive(harvests[b.crop],this.deliver);
      const old=b.crop;
      b.crop=b.next??old;b.age=0;b.next=b.rotate?old:null;
      units+=3;
    }
    if(!units)return err('未熟或有留景牌，这次没有采收');
    this.harvested=true;
    return ok('已收 '+units+' 份，下一茬已播种');
  }
  arrival(k:MarketKitchen){
    this.trains++;
    for(const b of this.beds)b.age=Math.min(3,b.age+1);
    this.observe();
    if(this.auto)this.harvest(k);
  }
  snapshot(){
    return {beds:this.beds.map(b=>({...b})),harvested:this.harvested,changed:this.changed,
      discovered:[...this.discovered],bred:[...this.bred],auto:this.auto,deliver:this.deliver,trains:this.trains};
  }
}
