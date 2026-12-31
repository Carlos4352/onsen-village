// A render-only workload. Two legal coast meshes give exactly 8,000 dual
// parcels without raising the playable island's radius or guest limits.
import {OrthographicCamera,type Scene,type WebGPURenderer} from 'three/webgpu';
import {CoastRenderer} from '../../src/adapters/renderer/coastRenderer';
import {CoastTerrain} from '../../src/adapters/renderer/coastTerrain';
import type {CoastAssets} from '../../src/adapters/renderer/coastAssets';
import {terraceConfig} from '../../src/content/load';
import {Coast,proposeRoad,type CoastAction,type CoastView} from '../../src/domain/coast';
import {canCross} from '../../src/domain/coastElevation';
import {decorations,type DecorationId} from '../../src/domain/decorations';
import {standingPoint} from '../../src/domain/quadGrid';
import {defaultLens} from '../../src/ports/coastLens';

const {coast}=terraceConfig;
const island=(seed:number,radius:number)=>new Coast({...terraceConfig,
  coast:{...coast,grid:{...coast.grid,radius}}},seed);

function workload(){
  const sim=island(21,24),tile=sim.grid.cells[4093].id;
  function act(a:CoastAction){
    const r=sim.act(a);
    if(!r.ok)throw Error(r.error);
  }
  for(let i=0;i<4;i++)act({tool:'dig',tile});
  act({tool:'build',tile});
  const pool=sim.snapshot();
  for(const tile of proposeRoad(pool,pool.pools[0]).slice(1))act({tool:'road',tile});
  for(let i=0;i<50;i++)sim.step();
  const main=sim.snapshot(),extra=island(65,7).snapshot();
  if(main.pools[0].status!=='ready')throw Error('压测池未就绪');
  const busy=new Set([tile,...main.roads,main.station].map(t=>t.i));
  const guests:CoastView['guests']=[],lamps:CoastView['lamps']=[];
  const ids=Object.keys(decorations) as DecorationId[];
  // Use stable, separated routes and place real garden models across the map.
  const places=main.grid.cells.filter(q=>!main.ramps[q.id.i]&&!busy.has(q.id.i));
  places.sort((a,b)=>(a.id.i*7919%104729)-(b.id.i*7919%104729));
  for(const {id} of places){
    if(busy.has(id.i))continue;
    if(guests.length<100){
      const to=main.grid.adjacent(id).find(t=>!busy.has(t.i)&&canCross(main,id,t));
      if(!to)continue;
      const n=guests.length+1;
      guests.push({id:'load-'+n,number:n,wish:{size:'小池',location:'幽静'},stage:'walking',
        age:10,steps:[id,to],index:0,elapsed:0});
      busy.add(id.i);busy.add(to.i);
    }else{
      lamps.push({...id,decoration:ids[lamps.length%ids.length],turn:lamps.length%4});
      if(lamps.length===2000)break;
    }
  }
  return {view:{...main,guests,lamps,waiting:0},extra};
}

const next=()=>new Promise<void>(done=>requestAnimationFrame(()=>done()));
function p95(values:number[]){
  if(!values.length)return null;
  return +values.sort((a,b)=>a-b)[Math.ceil(.95*values.length)-1].toFixed(2);
}

export async function measure(canvas:HTMLCanvasElement,webgl:boolean,low:boolean,capture:()=>Promise<void>){
  const start=performance.now();
  const {view,extra}=workload(),{grid}=view;
  const game=new CoastRenderer(canvas,grid,coast,view);
  // The probe is bundled separately. No debug handles are exposed by the game.
  const {kit,scene}=game as unknown as {kit:CoastAssets;scene:Scene};
  const backend=await game.init(webgl,low);
  const {renderer}=game as unknown as {renderer:WebGPURenderer};
  const api=renderer.backend as unknown as {
    device?:{features:Set<string>;adapterInfo?:{vendor:string;architecture:string}};
    disjoint?:unknown;trackTimestamp:boolean;
  };
  const terrain=new CoastTerrain(kit);
  try{
    terrain.update(extra);
    terrain.root.position.set(grid.width+3,0,(grid.depth-extra.grid.depth)/2);
    game.props.add(terrain.root);
    const width=grid.width+3+extra.grid.width,height=grid.depth,half=width*.53,cy=half*9/16;
    const camera=new OrthographicCamera(-half,half,cy,-cy,.1,300);
    camera.position.set(width/2,68,height/2-68);
    camera.lookAt(width/2,0,height/2);
    // This test camera frames both chunks from farther away.
    if(scene.fog&&'density' in scene.fog)scene.fog.density*=23.4/68;
    const pose={first:false,lens:defaultLens,position:standingPoint(grid.cell(grid.station)),
      yaw:0,pitch:0,zoom:1,pan:{x:0,z:0}};
    // Three's own animation callback normally resets these counters on the
    // next frame, including while waiting for a timestamp readback.
    renderer.info.autoReset=false;
    const render=(now:number)=>{
      renderer.info.reset();
      game.pose(pose);
      game.render(view,null,undefined,pose,now/1000,Math.abs(now/1000%2-1),camera);
    };
    render(performance.now());await next();await next();
    const setupMs=performance.now()-start;
    for(let i=0;i<10;i++){render(performance.now());await next();}
    await capture();
    const cpu:number[]=[],frames:number[]=[],gpu:number[]=[];
    const begin=performance.now();
    do{
      const time=performance.now();
      render(time);
      cpu.push(performance.now()-time);
      await next();
      frames.push(performance.now()-time);
    }while(performance.now()-begin<60_000);
    const durationMs=performance.now()-begin;
    const {drawCalls,triangles}=renderer.info.render;
    // Sample separately. Query readbacks must not throttle the timed frame loop.
    const timer=webgl?!!api.disjoint:!!api.device?.features.has('timestamp-query');
    if(timer){
      api.trackTimestamp=true;
      for(let i=0;i<60;i++){
        render(performance.now());
        const ms=await renderer.resolveTimestampsAsync();
        if(typeof ms==='number'&&ms>0)gpu.push(ms);
        await next();
      }
    }
    const info=api.device?.adapterInfo;
    return {backend,low,width:canvas.width,height:canvas.height,
      cells:grid.cells.length+extra.grid.cells.length,guests:view.guests.length,
      decorations:view.lamps.length,pools:view.pools.length,setupMs:Math.round(setupMs),
      frames:frames.length,durationMs:Math.round(durationMs),fps:+(frames.length*1000/durationMs).toFixed(2),
      frameP95:p95(frames),submitP95:p95(cpu),gpuP95:p95(gpu),gpuSamples:gpu.length,
      calls:drawCalls,triangles,
      adapter:info?[info.vendor,info.architecture].join(' '):undefined};
  }finally{
    game.props.remove(terrain.root);
    terrain.dispose();game.dispose();
  }
}
