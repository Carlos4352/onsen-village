import {CoastSession} from '../application/coastSession';
import type {CoastConfig} from '../domain/coastGuests';

export const terrainSites=[
  {id:11,name:'三角'},{id:24,name:'四角'},{id:12,name:'五角'},
  {id:291,name:'海岸'},{id:64,name:'连挖'},
] as const;

/** Recreate a playable fixture using ordinary commands on island 1.
 * Excavating the diagonals too exposes all corners of each test parcel. */
export function terrainScene(config:CoastConfig){
  const app=new CoastSession(config,1,true);
  const {grid,groundTiles}=app.view;
  const dig=(id:number,spades:number)=>{
    for(let n=0;n<spades;n++){
      const result=app.perform({tool:'dig',tile:grid.cells[id].id});
      if(!result.ok)throw Error('地形验收布置失败 · P'+id+' · '+result.error);
    }
  };
  dig(268,4); // Unlock the ordinary decoration tool via the survey.
  const keep=new Set<number>(terrainSites.slice(0,4).map(t=>t.id));
  const ring=new Set<number>();
  for(const {sectors} of groundTiles){
    if(!sectors.some(s=>keep.has(s.tile.i)))continue;
    for(const {tile} of sectors)if(!keep.has(tile.i))ring.add(tile.i);
  }
  for(const i of ring)dig(i,4);
  dig(64,4);dig(107,4);dig(108,2);dig(270,4);
  return app;
}
