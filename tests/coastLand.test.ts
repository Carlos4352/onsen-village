import {describe,it,expect} from 'vitest';
import {Coast,type CoastView} from '../src/domain/coast';
import {maintenanceConfig} from '../src/content/load';
import {baseY,canCross,groundY} from '../src/domain/coastElevation';
import {DualGrid} from '../src/domain/dualGrid';
import {grading,landOffer,type District} from '../src/domain/coastLand';
import {bridgeCrossing} from '../src/domain/islandWorks';
import {key} from '../src/domain/tilemap';
import {crossing} from '../src/domain/quadGrid';
import {bridgePlan} from '../src/domain/tileBridge';
import {DuoSurface,turfDrop} from '../src/adapters/renderer/duoSurface';
import {DuoCorner} from '../src/adapters/renderer/duoCorner';
import {cornerSource} from './duoKit';

const seeds=process.env.LAND_SEEDS?Array.from({length:Number(process.env.LAND_SEEDS)},(_,i)=>i):[1,2,42,314,1507];

function unreachable(v:CoastView){
  const gaps=new Set(v.districts.flatMap(d=>d.channel));
  for(const t of v.bridges?.tiles??[])if(t.walkable)gaps.delete(t.id);
  const seen=new Set([v.station]);
  for(const a of seen)for(const b of v.grid.adjacent(a)){
    if(!gaps.has(b.i)&&canCross(v,a,b)&&bridgeCrossing(v.bridges,a,b))seen.add(b);
  }
  return v.grid.cells.filter(q=>!gaps.has(q.id.i)&&!seen.has(q.id)).map(q=>q.id.i);
}

describe('扩建地块',()=>{
  it('每次接岸后原坡面使用新网格共用的中点，能重建整岛草岩网格',()=>{
    let v=new Coast(maintenanceConfig,1).snapshot();
    const corner=new DuoCorner(cornerSource());
    for(const kind of ['maple','vale'] as const){
      const {grid,plot,ramps,elevations}=landOffer(v,kind)!;
      const cells=new DualGrid(grid,'junctions').resolve(()=>'land');
      const paint=new Map(grid.cells.map(({id})=>[key(id),{
        height:baseY({elevations,ramps},id)-turfDrop,color:0x5db247,tint:1,
      }]));
      const {deck,edge}=new DuoSurface(corner,grid,cells,paint,v.seed,false,ramps).build();
      try{
        expect(deck.index!.count).toBeGreaterThan(0);
        expect(edge.index!.count).toBeGreaterThan(0);
      }finally{deck.dispose();edge.dispose();}
      for(const r of ramps)if(r){
        const q=grid.cell(r.tile);
        expect(r.points).toBe(q.points);
        expect(q.sides.includes(r.low)&&q.sides.includes(r.high)).toBe(true);
      }
      v={...v,grid,ramps,elevations,districts:[...v.districts,plot]};
    }
  });
  it.each([...seeds,4294967295])('地图 %i · 整坡后按两种顺序接岸，保留旧格、坡口、通路和岸线',seed=>{
    const original=new Coast(maintenanceConfig,seed).snapshot();
    const ramps=original.ramps.slice();
    for(const r of grading(original))ramps[r.tile.i]=r;
    const graded={...original,ramps};
    expect(unreachable(graded)).toEqual([]);
    checkDistricts(graded,['vale','maple']);
    checkDistricts(graded,['maple','vale']);
  });
  function checkDistricts(original:CoastView,kinds:District[]){
    let v=original;
    const n=v.grid.cells.length;
    for(const kind of kinds){
      const offer=landOffer(v,kind);
      expect(offer,kind).toBeDefined();
      const {grid,plot,available,ramps,elevations}=offer!;
      expect(available).toBeGreaterThan(16);
      expect(grid.station).toEqual(original.station);
      expect(grid.survey).toEqual(original.survey);
      expect(grid.trace(grid.cells.map(q=>q.id)).ok).toBe(true);
      const fan=new DualGrid(grid,'junctions');
      expect(fan.cells.every(c=>c.sectors.length===4)).toBe(true);
      expect(grid.cells.reduce((a,b)=>a+b.area,0)).toBeCloseTo(grid.primal.cells.reduce((a,b)=>a+b.area,0),6);
      const districts=[...v.districts,plot],channels=new Set(districts.flatMap(d=>d.channel));
      const deck=bridgePlan(grid,districts.flatMap(d=>d.bridge),i=>({kind:channels.has(i)?'gap':'land',y:elevations[i]}));
      expect(deck.complete).toBe(true);
      for(const c of v.grid.cells){
        expect(grid.cells[c.id.i].id).toBe(c.id);
        expect(grid.cells[c.id.i].center).toEqual(c.center);
        if(!grid.cells[c.id.i].sides.some(neighbor=>neighbor&&neighbor.i>=plot.from))
          expect(grid.cells[c.id.i].points).toEqual(c.points);
      }
      for(const c of grid.cells.slice(n)){
        expect(c.area).toBeGreaterThan(.25);
        for(const p of grid.adjacent(c.id))expect(grid.adjacent(p).map(key)).toContain(key(c.id));
      }
      expect(grid.cell(grid.cells[plot.outlet].id).sides).toContain(undefined);
      expect(ramps.slice(plot.from).filter(Boolean)).toHaveLength(kind==='maple'?1:0);
      v={...v,grid,ramps,elevations,bridges:deck,districts};
      expect(unreachable(v)).toEqual([]);
      for(const r of ramps)if(r){
        const q=grid.cell(r.tile);
        for(const end of [r.low,r.high]){
          const p=crossing(q,q.sides.indexOf(end));
          expect(groundY(v,r.tile,p)).toBeCloseTo(elevations[end.i],6);
        }
      }
      expect(landOffer(v,kind)).toBeUndefined();
    }
  }
  it('批量整坡使用原通行面的坡口，避开泉口、沟床和已有通路',()=>{
    const v=new Coast(maintenanceConfig,1).snapshot(),set=grading(v);
    expect(set.length).toBeGreaterThan(0);
    const ramps=v.ramps.slice();
    for(const r of set){
      ramps[r.tile.i]=r;
      for(const n of [r.low,r.high]){
        expect(canCross({...v,ramps},r.tile,n)).toBe(true);
        const q=v.grid.cell(r.tile),p=crossing(q,q.sides.indexOf(n));
        expect(groundY({...v,ramps},r.tile,p)).toBeCloseTo(v.elevations[n.i],6);
      }
    }
    const forbidden=set.map(c=>({...c.tile,mask:0,kind:'single' as const}));
    expect(gradedIds({...v,roads:[...v.roads,...forbidden]})).not.toContain(set[0].tile.i);
    function gradedIds(view:typeof v){return grading(view).map(r=>r.tile.i);}
  });
});
