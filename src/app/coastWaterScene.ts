import {approach,CoastSession} from '../application/coastSession';
import {roadWork,type CoastAction} from '../domain/coast';
import type {CoastConfig} from '../domain/coastGuests';

/** Map 1, facing two separate baths from the well. No player save is opened. */
export function waterScene(config:CoastConfig):CoastSession {
  const app=new CoastSession(config,1);
  const spring={i:69,j:0},stand={i:20,j:3};
  const near={i:26,j:3},extension={i:17,j:2},far={i:32,j:0};
  function place(action:CoastAction) {
    const result=app.perform(action,action.tool==='bucket');
    if(!result.ok)throw Error('双池搬水场景布置失败 · '+result.error);
  }
  for(let i=0;i<4;i++)place({tool:'dig',tile:spring});
  for(const tile of [near,extension,far]){
    for(let i=0;i<2;i++)place({tool:'dig',tile});
    place({tool:'build',tile});
  }
  // Pin the near ladder and the far stone steps facing the player.
  place({tool:'entry',tile:near,side:1});
  place({tool:'entry',tile:far,side:0});
  for(const bath of [near,far]){
    const plan=roadWork(app.view,bath);
    for(const tile of plan?.remaining??[])place({tool:'road',tile});
  }
  const path=approach(app.view,app.position,stand,0);
  if(!path||!path.every(p=>app.move(p.x,p.z)))throw Error('双池搬水场景缺少通往泉边的路');
  place({tool:'bucket',tile:spring});
  app.step(); // The well refills independently of the two empty baths.
  return app;
}
