import {defaultLens} from '../ports/coastLens';
import {roadWork,type CoastTool,type CoastView} from '../domain/coast';
import {gap,sub} from '../domain/quadGrid';
import {same} from '../domain/tilemap';
import type {Tile,Vec2} from '../domain/types';
import type {CoastMode} from '../application/coastSession';

export type {CoastMode};
export type GardenMode='idle'|'catalog'|'place'|'select'|'move';
export type Waypoint={label:string;point:Vec2;poolId?:string;y?:number;landing?:Tile;stand?:Vec2};
export const previewTitles={camera:'池畔试镜',water:'双池搬水',first:'初次开张',terrain:'地形验收',heights:'台地漫游'} as const;
export type Preview=keyof typeof previewTitles;
type Pool=CoastView['pools'][number];
type Sight={hover?:Tile;delivery?:string;leavingSpring?:boolean;spot?:number;exit?:boolean};
export function poolName(v:CoastView,p:Pool){
  if(p.source)return '泉眼池';
  return v.pools.some(q=>!q.source&&q.id!==p.id)?p.number+' 号提水池':'提水池';
}
export function startMode(params:URLSearchParams):CoastMode {
  const name=params.get('view');
  if(name==='map'||params.get('dual')==='1'||params.get('grid')==='1')return 'map';
  return 'first';
}
export function aim(from:Vec2,to:Vec2,eye=defaultLens.eye){
  const d=sub(to,from);
  return {yaw:Math.atan2(d.x,-d.z),pitch:Math.min(.81,-Math.min(1.47,Math.atan2(eye,gap(from,to))))};
}

// Direction comes from visible clues. Walking and acting each require a separate input.
export function waypoint(v:CoastView,tool:CoastTool,at:Vec2,focus?:Tile,
  road=tool==='road'?roadWork(v,focus):undefined,{hover,delivery,leavingSpring,spot,exit}:Sight={}):Waypoint|undefined {
  const point=(tile:Tile,label:string)=>({point:v.grid.center(tile),label});
  const nearest=(cells:readonly Tile[])=>cells.slice().sort((a,b)=>gap(at,v.grid.center(a))-gap(at,v.grid.center(b)))[0];
  if(!v.source) {
    // In the survey campaign the player must find the first hot stone.
    // R/E only service already exposed edges and the player's own markers.
    if(v.field)return;
    const found=v.holes.find(p=>p.rumbling);
    if(found)return point(found,'轰鸣处');
    const untried=v.survey.filter(t=>!v.holes.some(h=>same(h,t)));
    const hot=v.holes.filter(h=>h.hot);
    const nearby=untried.find(t=>v.grid.adjacent(t).some(q=>hot.some(h=>same(h,q))));
    return nearby?point(nearby,'热土邻格'):point(untried[0]??v.survey[0],'探泉区');
  }
  if(tool==='dig'&&v.supply?.candidate)return point(v.grid.cells[v.supply.candidate.id].id,'泉脉露头 · 亲手开泉');
  if(tool==='bucket'){
    const aimed=hover&&v.pools.find(p=>p.shape.cells.some(t=>same(t,hover)));
    if(!v.bucket){
      if(v.field&&v.waterway){
        const options=v.waterway.sources.flatMap(s=>{
          const tile=v.grid.cells[s.id].id;
          const pool=v.pools.find(p=>p.shape.cells.some(t=>same(t,tile)));
          const water=pool?.volume??v.waterway!.cells.find(c=>c.id===s.id)?.liters??0;
          return water>0?[tile]:[];
        });
        const here=hover&&options.find(t=>same(t,hover));
        if(here||options.length)return point(here??nearest(options),'取水');
      }
      const local=v.pools.find(p=>p.source);
      return point(hover&&aimed?.source?hover:local?nearest(local.shape.cells):v.source,'取水');
    }
    // Drawing water leaves the player looking at the source. For deliveries
    // keep the next trip visible until they look away and aim at it again.
    const thirsty=v.pools.filter(p=>p.volume<p.capacity&&!p.maintenance?.fillError);
    const remote=thirsty.filter(p=>!p.source);
    const target=thirsty.find(p=>p===aimed&&!(leavingSpring&&p.source))??remote.find(p=>p.id===delivery)??
      remote.find(p=>p.volume<p.minimum)??remote[0]??thirsty[0];
    if(!target)return;
    if(v.maintenance&&target.door)return {...point(target.door.water,'倒水 · '+poolName(v,target)),
      poolId:target.id,landing:target.door.dry};
    const cell=hover&&target===aimed?hover:nearest(target.shape.cells);
    return {...point(cell,'倒水 · '+poolName(v,target)),poolId:target.id};
  }
  if(tool==='road'){
    if(!road)return v.pools.length?undefined:point(v.station,'站台');
    if(road.clear)return point(road.clear,road.blockedByPool?'池格挡路':road.pool.door?'清理路障':'清理梯前');
    return road.remaining.length?point(road.remaining[0],'待铺路'):undefined;
  }
  if(tool==='brush'){
    if(v.maintenance){
      const at=(tile?:Tile)=>v.pools.find(p=>tile&&p.shape.cells.some(t=>same(t,tile)));
      const p=v.pools.find(q=>q.maintenance?.inside)??at(hover)??at(focus)??
        v.pools.find(q=>q.maintenance?.plate==='red')??v.pools.find(q=>q.maintenance?.plate==='closed')??v.pools[0];
      const m=p?.maintenance,d=p?.door;
      if(!m||!d)return;
      if(m.inside){
        const patch=m.patches.find(s=>s.id===spot&&s.layers)||m.patches.find(s=>s.layers);
        return patch&&!exit?{point:patch.point,y:patch.y,label:patch.label,stand:patch.stand,poolId:p.id}:
          {point:d.slot,y:p.baseY,label:'上岸梯口',stand:m.foot,poolId:p.id};
      }
      return {...point(d.water,p.number+' 号池梯口'),y:p.baseY-.15,landing:d.dry,poolId:p.id};
    }
    const blocked=new Set(v.guests.filter(g=>g.blocked).map(g=>g.poolId));
    const empty=v.pools.filter(p=>!p.bathing);
    const dirty=empty.find(p=>blocked.has(p.id))??empty.find(p=>p.status==='dirty'||p.waste)??empty.find(p=>p.dirty);
    if(dirty)return point(nearest(dirty.shape.cells),'待刷洗');
  }
  if(tool==='build'){
    const t=hover&&v.holes.find(h=>same(h,hover))||focus&&v.holes.find(h=>same(h,focus));
    if(t)return point(t,'施工处');
  }
  if(!v.pools.length&&tool==='build')return point(v.source,'泉眼');
  if(tool==='lamp')return {point:v.center,label:'建造中心'};
  return undefined;
}
