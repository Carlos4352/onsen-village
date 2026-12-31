import {CoastLetters,type LetterOrder} from './coastLetters';
import {CoastMarket,type MarketOrder,type MarketSite} from './coastMarket';
import {CoastStreet,type StreetOrder,type StreetRoute,type StreetSite} from './coastStreet';
import {canCross,rampAt,type Ramp} from './coastElevation';
import {type IslandGrid} from './quadGrid';
import type {Tile} from './types';
import type {Charge} from './coastTech';
import type {WaterKind} from './supplyMix';

type Parcel={grid:IslandGrid;elevations:readonly number[];ramps:readonly (Ramp|undefined)[]};
type Pool={id:string;number:number;canHang:boolean};
export type VillageOrder={kind:'market';action:MarketOrder}|{kind:'street';action:StreetOrder}|{kind:'mail';action:LetterOrder};

/** Index building sites only on terrain changes. No market step can invent a
 * road, take a bath's landing, price a roof twice or reserve an unreachable till. */
export class CoastVillage {
  readonly market:CoastMarket;
  readonly street:CoastStreet;
  readonly letters:CoastLetters;
  private cached?:ReturnType<CoastVillage['sites']>;
  private readonly buildings=new Set<number>();
  constructor(private readonly terrain:Parcel){
    const grid=terrain.grid;
    this.street=new CoastStreet(grid);
    this.market=new CoastMarket(grid,grid.seed);
    this.letters=new CoastLetters(this.market,this.street);
  }
  get placed(){return [...this.street.sites,...this.buildings];}
  regrid(grid:IslandGrid){this.street.regrid(grid);this.market.regrid(grid);this.cached=undefined;}
  occupied(id:number){return this.street.rest===id||this.buildings.has(id);}
  blocks(id:number){return this.street.rest===id||this.market.blocks(id);}
  private sites(paths:readonly Tile[],bridgeIds:readonly number[],obstacles:readonly number[],sources:readonly number[]){
    const {grid}=this.terrain;
    const excluded=new Set([grid.station.i,...bridgeIds]);
    const roads=paths.map(t=>t.i).filter(i=>!excluded.has(i));
    const solid=new Set([...obstacles,...excluded,...roads,...sources]);
    for(const id of sources)for(const n of grid.adjacent(grid.cells[id].id))solid.add(n.i);
    const free:number[]=[],fronts=new Map<number,number[]>();
    for(const {id:t} of grid.cells){
      if(solid.has(t.i)&&!this.buildings.has(t.i)||rampAt(this.terrain,t))continue;
      const neighbors=grid.adjacent(t).filter(b=>canCross(this.terrain,t,b)&&!rampAt(this.terrain,b));
      if(!neighbors.length)continue;
      const links=neighbors.filter(b=>roads.includes(b.i)).map(b=>b.i);
      if(!this.buildings.has(t.i))free.push(t.i);
      fronts.set(t.i,links);
    }
    return {roads,free,fronts};
  }
  refresh(paths:readonly Tile[],bridges:readonly number[],obstacles:readonly number[],sources:readonly number[],routes:readonly StreetRoute[]){
    this.cached=this.sites(paths,bridges,obstacles,sources);
    this.street.reconcile(this.cached.roads);
    this.letters.observe(routes);
  }
  traffic(routes:readonly StreetRoute[]){
    const roads=this.cached?.roads??[];
    return [...new Set(routes.flatMap(r=>r.path.filter(i=>roads.includes(i))))];
  }
  site(routes:readonly StreetRoute[],pools:readonly Pool[],station:boolean,blocked:(i:number)=>boolean):MarketSite&StreetSite{
    const ground=this.cached??{roads:[],free:[],fronts:new Map<number,number[]>()};
    return {...ground,routes,pools,station,traffic:this.traffic(routes),protected:ground.roads.filter(blocked)};
  }
  order(order:VillageOrder,site:MarketSite&StreetSite,charge:Charge,springs:readonly WaterKind[]){
    switch(order.kind){
      case 'market':{
        const result=this.market.act(order.action,site,charge);
        if(result.ok){
          this.buildings.clear();
          for(const place of this.market.snapshot().places)this.buildings.add(place.id);
        }
        return result;
      }
      case 'street':return this.street.act(order.action,site,charge);
      case 'mail':return this.letters.act(order.action,springs);
    }
  }
}
