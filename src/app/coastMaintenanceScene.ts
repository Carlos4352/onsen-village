import {approach,CoastSession} from '../application/coastSession';
import {maintenanceConfig} from '../content/load';
import {proposeRoad,type CoastAction} from '../domain/coast';
import {gap,offset,sub} from '../domain/quadGrid';
import type {Tile} from '../domain/types';

/** Map 1, intermediate terrace. Derive the red sign from four real visits.
 * No scenario-only commands, prefilled tanks or edited dirt counters. */
export function maintenanceScene(){
  const s=new CoastSession(maintenanceConfig,1);
  const {grid}=s.view,spring=grid.cells[268].id,hill=grid.cells[66].id;
  function act(a:CoastAction){
    const result=s.perform(a);
    if(!result.ok)throw Error(result.error);
  }
  function walk(t:Tile,range:number){
    const path=approach(s.view,s.position,t,range);
    if(!path)throw Error('清池试玩路线不通');
    for(const next of path){
      const start=s.position,n=Math.ceil(gap(start,next)/.10);
      for(let i=1;i<=n;i++){
        const p=offset(start,sub(next,start),i/n);
        if(!s.move(p.x,p.z))throw Error('清池试玩无法走上台地');
      }
    }
  }
  for(let i=0;i<4;i++)act({tool:'dig',tile:spring});
  for(let i=0;i<2;i++)act({tool:'dig',tile:hill});
  act({tool:'build',tile:hill});
  const pool=()=>s.view.pools[0];
  for(const tile of proposeRoad(s.view,pool()).slice(1))act({tool:'road',tile});
  s.setView('first');
  for(let i=0;i<3;i++){
    walk(spring,1.7);act({tool:'bucket',tile:spring});
    walk(pool().door!.dry,0);act({tool:'bucket',tile:hill});s.step();
  }
  act({tool:'brush',tile:hill,care:'open'});
  while(s.view.tick<250&&(pool().maintenance?.plate!=='red'||pool().busy))s.step();
  if(s.view.paid!==4||pool().busy||pool().maintenance?.next!=='drain')throw Error('清池试玩未能正常谢客');
  return s;
}
