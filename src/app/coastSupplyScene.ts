import {approach,type CoastSession} from '../application/coastSession';
import type {CoastAction} from '../domain/coast';
import type {CareOp} from '../domain/coastMaintenance';
import {gap,offset,sub} from '../domain/quadGrid';
import type {Vec2} from '../domain/types';
import {maintenanceScene} from './coastMaintenanceScene';

/** A short, repeatable hand-off after the shopkeeper's first two services.
 * Every receipt, stroke, trip and deposit uses the same session as live play. */
export function supplyScene(){
  const app=maintenanceScene();
  function act(action:CoastAction){
    const result=app.perform(action);
    if(!result.ok)throw Error(result.error);
  }
  const pool=()=>app.view.pools[0];
  const care=(op:CareOp,patch?:number)=>act({tool:'brush',tile:pool().door!.water,care:op,patch});
  for(let cycle=0;cycle<3;cycle++){
    care('drain');
    for(let t=0;t<25&&pool().volume;t++)app.step();
    care('enter');
    const m=pool().maintenance!;
    for(const p of m.patches){
      walk(app,app.washApproach(p.stand));
      for(let j=0;j<p.layers;j++)care('scrub',p.id);
    }
    walk(app,app.washApproach(m.foot!));care('exit');care('seal');
    if(cycle===2)break;
    for(let j=0;j<3;j++){
      const spring=app.view.source!;
      walk(app,approach(app.view,app.position,spring,1.7));
      act({tool:'bucket',tile:spring});
      walk(app,approach(app.view,app.position,pool().door!.dry,0));
      act({tool:'bucket',tile:pool().door!.water});
      app.step();
    }
    care('open');
    for(let t=0;t<250&&(pool().maintenance!.plate!=='red'||pool().busy);t++)app.step();
  }
  act({tool:'project',order:{kind:'commission'}});
  for(let t=0;t<9;t++)app.step();
  if(!app.view.tech.reopened||pool().volume||app.view.paid!==12)throw Error('水务试玩未完成复业');
  return app;
}
function walk(app:CoastSession,path:Vec2[]|undefined){
  if(!path)throw Error('水务试玩路线已断');
  for(const point of path){
    const start=app.position,n=Math.ceil(gap(start,point)/.08);
    for(let i=1;i<=n;i++){
      const next=offset(start,sub(point,start),i/n);
      if(!app.move(next.x,next.z))throw Error('水务试玩行走受阻');
    }
  }
}
