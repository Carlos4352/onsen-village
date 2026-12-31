import {CoastRenderer} from '../../src/adapters/renderer/coastRenderer';
import {aim} from '../../src/app/coastField';
import {CoastSession} from '../../src/application/coastSession';
import {terraceConfig} from '../../src/content/load';
import {baseY} from '../../src/domain/coastElevation';
import {defaultLens} from '../../src/ports/coastLens';

// Only the guarded visual check imports this module. Use the actual island,
// camera and terrain at a fixed time, with no HUD or interaction overlay.
const app=new CoastSession(terraceConfig,1);
const {grid}=app.view;
const canvas=document.querySelector('canvas')!;
const renderer=new CoastRenderer(canvas,grid,terraceConfig.coast,app.view);

export const init=(gl:boolean)=>renderer.init(gl,false);
export const dispose=()=>renderer.dispose();

export async function frame(from:number,to:number,excavate?:number){
  if(excavate!==undefined){
    const action=app.perform({tool:'dig',tile:grid.cells[excavate].id});
    if(!action.ok)throw Error(JSON.stringify(action));
  }
  const v=app.view,position=grid.cells[from].center,target=grid.cells[to].center;
  const groundY=baseY(v,grid.cells[from].id);
  const pose={first:true,lens:defaultLens,position,groundY,zoom:1,pan:{x:0,z:0},
    ...aim(position,target,defaultLens.eye+groundY-baseY(v,grid.cells[to].id))};
  renderer.pose(pose);
  for(let i=0;i<2;i++){
    renderer.render(v,null,undefined,pose,0,0);
    await new Promise(requestAnimationFrame);
  }
  return renderer.pick(canvas.clientWidth/2,canvas.clientHeight/2)?.tile.i;
}
