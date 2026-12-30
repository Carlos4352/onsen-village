import {expect,it} from 'vitest';
import {InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,OrthographicCamera,PerspectiveCamera,
  Ray,Raycaster,Vector2,Vector3} from 'three/webgpu';
import {groundSource,bankSource} from '../../../tests/coastTile';
import {cornerSource} from '../../../tests/duoKit';
import {coastConfig} from '../../content/load';
import {Coast} from '../../domain/coast';
import {baseY,groundY,rampAt,surfaceY} from '../../domain/coastElevation';
import type {Visit} from '../../domain/coastGuests';
import {entrances} from '../../domain/quadFit';
import {gap,mid,normal,offset,standingPoint,sub,unit} from '../../domain/quadGrid';
import {defaultLens} from '../../ports/coastLens';
import {aim} from '../../app/coastField';
import {CoastAssets,modelIds} from './coastAssets';
import {aimAtGround,frameField,frameMap,mapHome} from './coastCamera';
import {pavedPath,Surface} from './coastMasonry';
import {traveler} from './coastMotion';
import {CoastPicking} from './coastPicking';
import {CoastTerrain} from './coastTerrain';
import {groveSites} from './coastGrove';

const config={...coastConfig,coast:{...coastConfig.coast,grid:{...coastConfig.coast.grid,quality:'pole-aware-v1' as const}}};

function hillside(seed=1){
  const game=new Coast(config,seed),{grid}=game;
  const low=grid.cells.find(q=>!q.fan!.boundary&&baseY(game,q.id)===.8&&
    q.sides.some(t=>t&&!grid.cell(t).fan!.boundary&&baseY(game,t)===1.6))!;
  const side=low.sides.findIndex(t=>t&&!grid.cell(t).fan!.boundary&&baseY(game,t)===1.6);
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
  const picker=new CoastPicking(grid,game.elevations,game.ramps),ray=new Raycaster();
  const map=new OrthographicCamera(-1,1,1,-1,.06,150),first=new PerspectiveCamera();
  frameMap(map,16/9,grid.width,grid.depth,1,{x:0,z:0},true);
  for(const q of grid.cells){
    const {x,z}=standingPoint(q);
    expect(picker.pick(new Ray(new Vector3(x,5,z),new Vector3(0,-1,0)))?.tile).toEqual(q.id);
    const pick=(at:typeof q.center)=>{
      const p=new Vector3(at.x,groundY(game,q.id,at),at.z).project(map);
      ray.setFromCamera(new Vector2(p.x,p.y),map);
      return picker.pick(ray.ray)?.tile;
    };
    const firstHit=pick(q.center);
    if(firstHit!==q.id){
      // A high rim may cover the centre in oblique views. The visible
      // part of the original parcel must still be targetable.
      expect(baseY(game,firstHit)).toBeGreaterThan(baseY(game,q.id));
      expect(q.points.some(p=>pick(offset(q.center,sub(p,q.center),.72))===q.id)).toBe(true);
    }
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
it('站台在画面下方，回到店主时对准斜坡上的实际落脚点',()=>{
  const {game,grid}=hillside();
  const map=new OrthographicCamera(-1,1,1,-1,.06,150);
  const picker=new CoastPicking(grid,game.elevations,game.ramps),ray=new Raycaster();
  frameMap(map,16/9,grid.width,grid.depth,1.12,{x:0,z:0},true);
  const station=grid.center(grid.station),pier=new Vector3(station.x,0,station.z).project(map);
  expect(pier.y).toBeLessThan(-.4);
  expect(pier.y).toBeGreaterThan(-.57);
  for(const r of game.ramps)if(r)for(const p of r.points){
    const at=mid(p,r.center),y=groundY(game,r.tile,at);
    const pan=mapHome(grid.width,grid.depth,at,y,true);
    frameMap(map,16/9,grid.width,grid.depth,2.4,pan,true);
    const screen=new Vector3(at.x,y,at.z).project(map);
    expect(Math.hypot(screen.x,screen.y)).toBeLessThan(1e-6);
    ray.setFromCamera(new Vector2(),map);
    const hit=picker.pick(ray.ray)!;
    expect(hit.tile).toEqual(r.tile);
    expect(gap(hit.point,at)).toBeLessThan(1e-6);
    expect(hit.point.y).toBeCloseTo(y,6);
  }
});

it('高台松竹和花丛避开坡口，施工清走近旁植被时不改变远处布局',()=>{
  const {game,grid}=hillside();
  discover(game);
  const v=game.snapshot(),plants=groveSites(v);
  expect(new Set(plants.map(p=>p.model))).toEqual(new Set(['g01','g02','g03']));
  for(const p of plants){
    const t=grid.at(p)!;
    expect(t.i).toBe(p.tile);
    expect(rampAt(v,t)).toBeUndefined();
    expect(v.ramps.some(r=>r&&(r.low===t||r.high===t))).toBe(false);
    expect(Math.abs(p.y-baseY(v,t))).toBeLessThan(.04);
    if(p.model==='g02')continue;
    // G01/G03 dimensions include the roots and the tip of the crown.
    const [height,radius]=p.model==='g01'?[1.817,.398]:[1.729,.205];
    expect(p.y+height*p.scale).toBeLessThan(baseY(v,t)+defaultLens.eye);
    for(let i=0;i<24;i++){
      const angle=i*Math.PI/12;
      const root=offset(p,{x:Math.cos(angle),z:Math.sin(angle)},radius*p.scale);
      const ground=grid.at(root);
      expect(groundY(v,ground,root)).toBeCloseTo(baseY(v,t));
    }
  }
  const tile=grid.cells[plants[0].tile].id;
  expect(game.act({tool:'dig',tile}).ok).toBe(true);
  const touched=[tile,...grid.adjacent(tile)].map(t=>t.i);
  expect(groveSites(game.snapshot())).toEqual(plants.filter(p=>!touched.includes(p.tile)));
  expect(game.act({tool:'erase',tile}).ok).toBe(true);
  expect(groveSites(game.snapshot())).toEqual(plants);
});

it.each(seeds)('高地开挖到仅剩五厘米高差再挖穿时，草岩边界仍封闭 · 种子 %i',async seed=>{
  const {game,high,low}=hillside(seed);
  const kit=await terrainKit(),scene=new CoastTerrain(kit);
  try{
    for(let i=0;i<3;i++){
      for(let n=0;n<[0,3,1][i];n++)expect(game.act({tool:'dig',tile:high.id}).ok).toBe(true);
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
      // Pair the Float32 boundaries even after a dig reverses the higher
      // and lower sides of a cliff. Only the sea bottom is open.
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

it('坡脚和坡顶无台阶跳变，灵客沿石路上坡和下坡时经过同一高度',()=>{
  const {game,grid}=hillside();
  discover(game);
  for(const r of game.ramps)if(r){
    const steps=[r.low,r.tile,r.high];
    for(const tile of steps)if(!game.snapshot().roads.some(t=>t.i===tile.i))
      expect(game.act({tool:'road',tile}).ok).toBe(true);
    const view=game.snapshot(),road=new Surface(),q=grid.cell(r.tile);
    pavedPath(road,q,view,view.roads.find(t=>t.i===r.tile.i)!.mask,27);
    const levels=road.pos.filter((_,i)=>i%3===1);
    expect(Math.min(...levels)).toBeCloseTo(r.bottom-.041,1);
    expect(Math.max(...levels)).toBeCloseTo(r.bottom+.8+.009,1);
    const guest:Visit={id:'1',number:1,wish:{location:'幽静',size:'小池'},stage:'walking',age:5,steps,index:0,elapsed:0};
    const start=traveler(view,guest,0,0,0).y;
    for(const index of [0,1])for(const a of [0,.15,.3,.5,.7,.85,1]){
      const up=traveler(view,{...guest,index},0,a,0);
      const down=traveler(view,{...guest,stage:'returning',index:index+1},0,1-a,0);
      expect(up.y).toBeCloseTo(down.y,6);
      expect(up.y-start).toBeCloseTo(Math.min(.8,Math.max(0,(index+a-.5)*.8)),6);
    }
  }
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
          const y=groundY(game,grid.at(root),root);
          expect(root.y).toBeCloseTo(y-.04,5);
          heights.add(y);
        }
      }
    });
    expect(trees).toHaveLength(1);
    expect(trees[0].y).toBeCloseTo(baseY(game,q.id));
    expect(gap(trees[0],standingPoint(q))).toBeLessThan(1e-5);
    for(const h of [0,.8,1.6])expect(heights.has(h)).toBe(true);
  }finally{scene.dispose();kit.dispose();}
});

it.each(['西坡顶 P123','高壁下方'])('%s 砌池后池底、刚体梯口与动态水面共享一个高度基准',async site=>{
  const {game,grid}=hillside();
  discover(game);
  const q=site==='西坡顶 P123'?grid.cell({i:123,j:0}):grid.cells.find(q=>{
    if(q.fan!.boundary||baseY(game,q.id)!==.8||!q.sides.some(t=>baseY(game,t)===1.6))return false;
    const shape=grid.trace([q.id]);
    return shape.ok&&entrances(grid,shape.value).some(e=>baseY(game,e.dry)===baseY(game,q.id));
  })!;
  for(const tool of ['dig','dig','build'] as const)expect(game.act({tool,tile:q.id}).ok).toBe(true);
  const view=game.snapshot(),pool=view.pools[0],y=baseY(game,q.id);
  if(site==='西坡顶 P123')expect(y).toBe(1.6);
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
    const picker=new CoastPicking(grid,view.elevations,view.ramps);
    expect(picker.pick(ray.ray)?.tile).toEqual(wet);
    // A rise beside the pool must have an actual wall between the top of
    // the fitted bank and the upper lawn. Its entrance stays unobstructed.
    if(site==='高壁下方'){
      const side=q.sides.findIndex(t=>baseY(view,t)===1.6);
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
