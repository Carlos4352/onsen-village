import {CoastSession,approach} from '../application/coastSession';
import type {CoastAction} from '../domain/coast';
import type {CoastConfig} from '../domain/coastGuests';
import type {DecorationId} from '../domain/decorations';

// A reproducible composition for comparing lenses. Use normal game commands
// and guests, including real water and paths. Never open the player's store.
export function cameraScene(config:CoastConfig) {
  const app=new CoastSession(config,1);
  const {grid}=app.view;
  const spring={i:69,j:0},landing={i:20,j:3};
  const place=(action:CoastAction)=>{
    const result=app.perform(action);
    if(!result.ok)throw Error('试镜岛布置失败 · '+result.error);
  };
  for(const tile of [spring,{i:69,j:1},{i:69,j:2}]){
    for(let n=0;n<(tile===spring?4:2);n++)place({tool:'dig',tile});
    place({tool:'build',tile});
  }
  for(const tile of grid.stroke(grid.station,landing).slice(1))place({tool:'road',tile});
  // A close lantern, fence and distant tree line give three depths to compare.
  const garden:[number,number,DecorationId,number?][]=[
    [8,0,'pine'],[3,2,'pine'],[3,1,'bamboo'],[8,3,'bamboo'],[8,2,'hydrangea'],
    [40,2,'hydrangea'],[54,2,'fence',2],[8,1,'fence',2],[54,3,'parasol'],
    [45,0,'banner',2],[45,1,'lantern'],[40,1,'lamp'],[54,1,'rockery'],
    [47,2,'pine'],[45,2,'rockery'],[39,2,'lantern'],[39,3,'bamboo'],[27,3,'bamboo'],
    [3,0,'pine'],[54,0,'bench',2],
  ];
  for(const [i,j,decoration,turn=0] of garden)place({tool:'lamp',tile:{i,j},decoration,turn});
  const path=approach(app.view,app.position,spring,app.reach);
  if(!path||!path.every(p=>app.move(p.x,p.z)))throw Error('试镜岛缺少池边通路');
  while(app.view.pools[0].bathing<2&&app.view.tick<180)app.step();
  // Settle the final step off the ladder before freezing the comparison.
  app.step();
  return app;
}
