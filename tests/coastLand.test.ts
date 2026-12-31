import {describe,it,expect} from 'vitest';
import {Coast} from '../src/domain/coast';
import {maintenanceConfig} from '../src/content/load';
import {canCross,groundY} from '../src/domain/coastElevation';
import {DualGrid} from '../src/domain/dualGrid';
import {grading,landOffer,type DistrictRecord} from '../src/domain/coastLand';
import {key} from '../src/domain/tilemap';
import {crossing} from '../src/domain/quadGrid';
import {bridgePlan} from '../src/domain/tileBridge';

describe('扩建地块',()=>{
  it.each([1,2,42,314,1507,4294967295])('地图 %i · 两岸追加编号、桥头、坡口、岸线和格面积',seed=>{
    const original=new Coast(maintenanceConfig,seed).snapshot();
    let v:typeof original&{districts?:readonly DistrictRecord[]}=original;
    const n=v.grid.cells.length;
    for(const kind of ['vale','maple'] as const){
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
      const deck=bridgePlan(grid,plot.bridge,i=>({kind:plot.channel.includes(i)?'gap':'land',y:elevations[i]}));
      expect(deck.complete).toBe(true);
      for(const c of v.grid.cells){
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
      v={...v,grid,ramps,elevations,bridges:deck,districts:[...v.districts??[],plot]};
      expect(landOffer(v,kind)).toBeUndefined();
    }
  });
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
