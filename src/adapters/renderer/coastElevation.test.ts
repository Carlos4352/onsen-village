import {expect,it} from 'vitest';
import {InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,OrthographicCamera,PerspectiveCamera,
  Ray,Raycaster,Vector2,Vector3} from 'three/webgpu';
import {groundSource,bankSource} from '../../../tests/coastTile';
import {cornerSource} from '../../../tests/duoKit';
import {coastConfig} from '../../content/load';
import {Coast} from '../../domain/coast';
import {baseY,surfaceY} from '../../domain/coastElevation';
import type {Visit} from '../../domain/coastGuests';
import {entrances} from '../../domain/quadFit';
import {gap,mid,normal,offset,standingPoint,sub,unit} from '../../domain/quadGrid';
import {defaultLens} from '../../ports/coastLens';
import {aim} from '../../app/coastField';
import {CoastAssets,modelIds} from './coastAssets';
import {aimAtGround,frameField,frameMap} from './coastCamera';
import {pavedPath,Surface} from './coastMasonry';
import {traveler} from './coastMotion';
import {CoastPicking} from './coastPicking';
import {CoastTerrain} from './coastTerrain';

const config={...coastConfig,coast:{...coastConfig.coast,grid:{...coastConfig.coast.grid,quality:'pole-aware-v1' as const}}};

function hillside(seed=1){
  const game=new Coast(config,seed),{grid}=game;
  const low=grid.cells.find(q=>!q.fan!.boundary&&baseY(game,q.id)>=.5&&
    q.sides.some(t=>t&&!grid.cell(t).fan!.boundary&&baseY(game,t)>baseY(game,q.id)))!;
  const side=low.sides.findIndex(t=>t&&!grid.cell(t).fan!.boundary&&baseY(game,t)>baseY(game,low.id));
  const high=grid.cell(low.sides[side]!);
  return {game,grid,low,high,side};
}

async function terrainKit(){
  const kit=new CoastAssets();
  await kit.load(modelIds.filter(id=>id==='ground'||id==='duo_corner'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():id==='duo_corner'?cornerSource():bankSource(id),new MeshStandardMaterial()));
  return kit;
}

function discover(game:Coast){
  for(const tile of game.grid.survey){
    for(let i=0;i<4;i++)game.act({tool:'dig',tile});
    if(game.snapshot().source)return;
    game.act({tool:'erase',tile});
  }
  throw Error('探泉区未发现泉眼');
}

it('俯视与现场对准台面，点侧壁归高台，挖深后仍可对准同一格',()=>{
  const {game,grid,low,high,side}=hillside();
  const picker=new CoastPicking(grid,game.elevations),ray=new Raycaster();
  const map=new OrthographicCamera(-1,1,1,-1,.06,150),first=new PerspectiveCamera();
  frameMap(map,16/9,grid.width,grid.depth,1,{x:0,z:0});
  for(const q of grid.cells){
    const {x,z}=q.center;
    const p=new Vector3(x,baseY(game,q.id),z).project(map);
    ray.setFromCamera(new Vector2(p.x,p.y),map);
    expect(picker.pick(ray.ray)?.tile).toEqual(q.id);
  }
  for(const [from,to] of [[high,low],[low,high]]){
    const groundY=baseY(game,from.id),y=baseY(game,to.id);
    const pose={position:from.center,groundY,...aim(from.center,to.center,defaultLens.eye+groundY-y)};
    frameField(first,pose);
    expect(first.position.y).toBeCloseTo(groundY+defaultLens.eye);
    expect(gap(aimAtGround(pose,y)!,to.center)).toBeLessThan(1e-7);
    ray.setFromCamera(new Vector2(),first);
    expect(picker.pick(ray.ray)?.tile).toEqual(to.id);
    const p=new Vector3(to.center.x,y,to.center.z).project(map);
    ray.setFromCamera(new Vector2(p.x,p.y),map);
    expect(picker.pick(ray.ray)?.tile).toEqual(to.id);
  }
  const a=low.points[side],b=low.points[(side+1)%low.points.length];
  const n=unit(normal(sub(b,a))),p=offset(mid(a,b),n,.09);
  const wall=new Ray(new Vector3(p.x,baseY(game,low.id)+.115,p.z),new Vector3(-n.x,0,-n.z));
  const hit=picker.pick(wall)!;
  expect(hit.tile).toEqual(high.id);
  expect(high.sides[hit.side]).toEqual(low.id);
  for(let i=0;i<4;i++){
    expect(game.act({tool:'dig',tile:high.id}).ok).toBe(true);
    expect(picker.pick(ray.ray)?.tile).toEqual(high.id);
  }
  expect(surfaceY(game.snapshot(),high.id)).toBeLessThan(baseY(game,low.id));
});

const seeds=process.env.TERRACE_SEEDS?Array.from({length:Number(process.env.TERRACE_SEEDS)},(_,i)=>i):[1];
it.each(seeds)('高地开挖与低地齐平时共享草岩边界，深挖后土面仍以本层为基准 · 种子 %i',async seed=>{
  const {game,high,low}=hillside(seed);
  const kit=await terrainKit(),scene=new CoastTerrain(kit);
  try{
    for(let i=0;i<3;i++){
      if(i)expect(game.act({tool:'dig',tile:high.id}).ok).toBe(true);
      if(i===1){
        const corner=game.snapshot().groundTiles.find(d=>[high.id,low.id].every(t=>d.sectors.some(s=>s.tile===t)))!;
        for(const {tile} of corner.sectors)if(tile!==high.id&&tile!==low.id)
          for(let j=0;j<4;j++)game.act({tool:'dig',tile});
      }
      const view=game.snapshot();
      scene.update(view);
      const deck=scene.root.children.find(o=>o instanceof Mesh) as Mesh;
      const rim=scene.root.getObjectByName('duo_corner') as Mesh;
      for(const q of [high,low]){
        const ray=new Raycaster(new Vector3(q.center.x,5,q.center.z),new Vector3(0,-1,0));
        const top=ray.intersectObjects([deck,rim],false)[0];
        expect(top.point.y).toBeCloseTo(surfaceY(view,q.id)-.04);
      }
      // The indexed Float32 outputs must pair exactly, even after a dig
      // merges two previously separate decks. Only the sea bottom is open.
      const open=new Set<string>();
      const paint=new Map<string,string>(),mismatch=new Set<string>();
      for(const mesh of [deck,rim]){
        const pos=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index!;
        const points=Array.from({length:pos.count},(_,j)=>[pos.getX(j),pos.getY(j),pos.getZ(j)].join('/'));
        const n=mesh.geometry.getAttribute('normal'),rgb=mesh.geometry.getAttribute('color');
        for(let j=0;j<pos.count;j++){
          if(n.getY(j)!==1||gap(high.center,{x:pos.getX(j),z:pos.getZ(j)})>2.1)continue;
          const color=[rgb.getX(j),rgb.getY(j),rgb.getZ(j)].join('/');
          if(paint.has(points[j])&&paint.get(points[j])!==color)mismatch.add(points[j]);
          paint.set(points[j],color);
        }
        for(let j=0;j<idx.count;j+=3)for(let k=0;k<3;k++){
          const a=idx.getX(j+k),b=idx.getX(j+(k+1)%3);
          if(pos.getY(a)===-3.25&&pos.getY(b)===-3.25)continue;
          if(!open.delete(points[b]+'|'+points[a]))open.add(points[a]+'|'+points[b]);
        }
      }
      expect(open.size).toBe(0);
      expect([...mismatch]).toEqual([]);
    }
  }finally{scene.dispose();kit.dispose();}
});

it('低侧接板分两级，灵客双向经过共边时抬到上层',()=>{
  const {game,low,high}=hillside();
  discover(game);
  for(const q of [low,high])expect(game.act({tool:'road',tile:q.id}).ok).toBe(true);
  const view=game.snapshot();
  const lower=baseY(view,low.id),upper=baseY(view,high.id);
  const road=new Surface();
  pavedPath(road,low,view,view.roads.find(t=>t.i===low.id.i)!.mask,27);
  const levels=road.pos.filter((_,i)=>i%3===1);
  expect(Math.min(...levels)).toBeCloseTo(lower-.041,2);
  expect(levels).toContain((lower+upper)/2+.009);
  expect(Math.max(...levels)).toBeCloseTo(upper+.009);
  const guest:Visit={id:'1',number:1,wish:{location:'幽静',size:'小池'},stage:'walking',age:5,
    steps:[low.id,high.id],index:0,elapsed:0};
  const up=(a:number)=>traveler(view,guest,0,a,0);
  const down=(a:number)=>traveler(view,{...guest,stage:'returning',index:1},0,a,0);
  expect(up(1).y-up(0).y).toBeCloseTo(upper-lower);
  expect(up(.5).y).toBeCloseTo(up(1).y);
  for(const a of [0,.15,.3,.5,.7,.85,1])expect(up(a).y).toBeCloseTo(down(1-a).y);
});

it('高台海岸的松树落在岸内，野草贴合本格草皮',async()=>{
  const {game,grid}=hillside();
  discover(game);
  const q=grid.cells.find(q=>q.fan!.boundary&&baseY(game,q.id)>.5)!;
  expect(game.act({tool:'lamp',tile:q.id,decoration:'pine',turn:1}).ok).toBe(true);
  const kit=await terrainKit(),scene=new CoastTerrain(kit);
  try{
    scene.update(game.snapshot());
    const trees:Vector3[]=[],heights=new Set<number>(),pose=new Matrix4();
    scene.root.traverse(o=>{
      if(!(o instanceof InstancedMesh))return;
      const pine=o.geometry===kit.foliage('pine');
      if(!pine&&o.geometry!==kit.tuft)return;
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,pose);
        const root=new Vector3().setFromMatrixPosition(pose);
        if(pine)trees.push(root);
        else{
          const y=baseY(game,grid.at(root));
          expect(root.y).toBeCloseTo(y-.04,5);
          heights.add(y);
        }
      }
    });
    expect(trees).toHaveLength(1);
    expect(trees[0].y).toBeCloseTo(baseY(game,q.id));
    expect(gap(trees[0],standingPoint(q))).toBeLessThan(1e-5);
    expect(heights.size).toBeGreaterThan(3);
  }finally{scene.dispose();kit.dispose();}
});

it.each(['西坡顶 P123','高壁下方'])('%s 砌池后池底、刚体梯口与动态水面共享一个高度基准',async site=>{
  const {game,grid}=hillside();
  discover(game);
  const q=site==='西坡顶 P123'?grid.cell({i:123,j:0}):grid.cells.find(q=>{
    if(q.fan!.boundary||baseY(game,q.id)<.5||!q.sides.some(t=>baseY(game,t)>baseY(game,q.id)))return false;
    const shape=grid.trace([q.id]);
    return shape.ok&&entrances(grid,shape.value).some(e=>baseY(game,e.dry)===baseY(game,q.id));
  })!;
  for(const tool of ['dig','dig','build'] as const)expect(game.act({tool,tile:q.id}).ok).toBe(true);
  const view=game.snapshot(),pool=view.pools[0],y=baseY(game,q.id);
  if(site==='西坡顶 P123')expect(y).toBe(1.5);
  const kit=await terrainKit(),scene=new CoastTerrain(kit);
  try{
    scene.update(view);
    const ladder=kit.parts('bank_ladder')[0].geometry,matrix=new Matrix4();
    const hardware:InstancedMesh[]=[],water:Mesh[]=[],solid:Mesh[]=[];
    scene.root.traverse(o=>{
      if(o instanceof InstancedMesh){if(o.geometry===ladder)hardware.push(o);}
      else if(o instanceof Mesh)(o.material.transparent?water:solid).push(o);
    });
    expect(hardware).toHaveLength(1);
    hardware[0].getMatrixAt(0,matrix);
    expect(new Vector3().setFromMatrixPosition(matrix).y).toBeCloseTo(y);
    for(const axis of new Vector3().setFromMatrixScale(matrix).toArray())expect(axis).toBeCloseTo(1,6);
    const ray=new Raycaster(new Vector3(q.center.x,5,q.center.z),new Vector3(0,-1,0));
    expect(ray.intersectObjects(solid,false)[0].point.y).toBeCloseTo(y-.5);
    expect(water[0].visible).toBe(false);
    const filled={...view,pools:[{...pool,volume:100,surfaceY:y-.17}]};
    scene.update(filled);
    expect(water[0].visible).toBe(true);
    expect(water[0].position.y).toBeCloseTo(y-.17);
    const {dry,water:wet,slot}=pool.door!;
    expect(baseY(view,dry)).toBe(y);
    const position=standingPoint(grid.cell(dry)),camera=new PerspectiveCamera();
    frameField(camera,{position,groundY:y,...aim(position,q.center)});
    ray.setFromCamera(new Vector2(),camera);
    const picker=new CoastPicking(grid,view.elevations);
    expect(picker.pick(ray.ray)?.tile).toEqual(wet);
    // A rise beside the pool must have an actual wall between the top of
    // the fitted bank and the upper lawn. Its entrance stays unobstructed.
    if(site==='高壁下方'){
      const side=q.sides.findIndex(t=>baseY(view,t)>y);
      const a=q.points[side],b=q.points[(side+1)%q.points.length],n=unit(normal(sub(b,a)));
      const start=offset(mid(a,b),n,.12);
      ray.set(new Vector3(start.x,y+.08,start.z),new Vector3(-n.x,0,-n.z));
      expect(ray.intersectObjects(solid,false)[0].distance).toBeCloseTo(.12,5);
    }
    const guest:Visit={id:'1',number:1,wish:{location:'幽静',size:'小池'},stage:'walking',age:5,
      steps:[dry,wet],index:0,elapsed:0,entryIndex:1,landing:slot,poolId:pool.id};
    const enter=traveler(filled,guest,0,1,0);
    const bath=traveler(filled,{...guest,stage:'bathing',index:1},0,0,0);
    expect(enter.y).toBeCloseTo(bath.y);
    expect(bath.y).toBeCloseTo(water[0].position.y-.16,1);
  }finally{scene.dispose();kit.dispose();}
});
