import {expect,it} from 'vitest';
import {maintenanceConfig} from '../content/load';
import {Coast} from './coast';
import {brushReach,planBathAccess,washPath,washStanding,washWalk} from './coastWashFloor';
import {entrances} from './quadFit';
import {gap,offset,sub} from './quadGrid';

it('凹岸与内岛 · 八片污迹都能从梯脚走到再返回，隔墙、超距和穿岛抄近路被拦截',()=>{
  const {grid}=new Coast(maintenanceConfig,1);
  // The unexcavated spring at 268 is a dry island in this contour.
  const ring=[45,266,34,311,184,183,267,242,100,89,91,99,181,46,54,312,44,241,33,96,24,87,244];
  const trace=grid.trace(ring.map(i=>grid.cells[i].id));
  if(!trace.ok)throw Error(trace.error);
  const shape=trace.value;
  expect(shape.islands).toHaveLength(1);
  const door=entrances(grid,shape).find(d=>d.id==='257>642')!;
  const access=planBathAccess(shape,door,maintenanceConfig.maintenance)!;
  const {foot,floor,nodes,spots}=access;
  expect(spots).toHaveLength(8);
  expect(washStanding(floor,grid.cells[268].center)).toBe(false);
  expect(washStanding(floor,door.slot)).toBe(false);
  let detour=false,blocked=false,far=false;
  for(const s of spots){
    if(!washWalk(floor,foot,s.stand))detour=true;
    if(brushReach(floor,foot,s.point,s.y,0)?.includes('太远'))far=true;
    if(nodes.some(n=>brushReach(floor,n,s.point,s.y,0)?.includes('池壁')))blocked=true;
    let start=foot;
    for(const end of [s.stand,foot]){
      const path=washPath(access,start,end);
      expect(path?.at(-1)).toEqual(end);
      for(const dest of path!){
        const steps=Math.ceil(gap(start,dest)/.06),origin=start;
        for(let i=1;i<=steps;i++){
          const next=offset(origin,sub(dest,origin),i/steps);
          expect(washWalk(floor,start,next)).toBe(true);
          start=next;
        }
      }
    }
    expect(brushReach(floor,s.stand,s.point,s.y,0)).toBeUndefined();
    if(s.wall){
      const span=gap(s.wall[4],s.wall[12]);
      expect(span).toBeGreaterThan(maintenanceConfig.maintenance.minStrokeM);
      for(const p of [s.wall[4],s.wall[12]])expect(brushReach(floor,s.stand,p,s.y,0)).toBeUndefined();
    }
  }
  expect({detour,blocked,far}).toEqual({detour:true,blocked:true,far:true});
  expect(planBathAccess(shape,door,maintenanceConfig.maintenance)?.spots).toEqual(spots);
});
