import {expect,it} from 'vitest';
import type {BufferGeometry} from 'three';
import {InstancedMesh,Mesh,MeshStandardMaterial} from 'three/webgpu';
import coast from '../data/coast.json';
import {coastConfig} from '../src/content/load';
import {Coast} from '../src/domain/coast';
import {DualGrid} from '../src/domain/dualGrid';
import {QuadGrid,cross,dot,gap,sub,unit} from '../src/domain/quadGrid';
import {key} from '../src/domain/tilemap';
import type {Tile,Vec2} from '../src/domain/types';
import {DualGroundTemplate,TurfBridges} from '../src/adapters/renderer/coastDual';
import {ExcavationWalls} from '../src/adapters/renderer/coastExcavation';
import {CoastAssets,modelIds} from '../src/adapters/renderer/coastAssets';
import {CoastTerrain} from '../src/adapters/renderer/coastTerrain';
import {bankSource,groundSource} from './coastTile';

it('keeps garden stones and follows the supplied water height when rebuilding a spring into a pool',async()=>{
  const kit=new CoastAssets();
  // Read the delivered terrain meshes directly in Node, without decoding textures in a browser.
  await kit.load(modelIds.filter(id=>id==='ground'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():bankSource(id),new MeshStandardMaterial()));
  const scene=new CoastTerrain(kit),game=new Coast(coastConfig,1);
  try {
    for(const tile of game.grid.survey){
      for(let i=0;i<4;i++)game.act({tool:'dig',tile});
      if(game.snapshot().source)break;
      game.act({tool:'erase',tile});
    }
    const spring=game.snapshot().source!;
    expect(spring).toBeDefined();
    scene.update(game.snapshot());
    expect(scene.outline(spring)).toHaveLength(48);
    expect(game.act({tool:'build',tile:spring}).ok).toBe(true);
    const tile=game.grid.cells.find(q=>!game.decorationError(q.id))!.id;
    expect(game.act({tool:'lamp',tile,decoration:'rockery',turn:1}).ok).toBe(true);
    game.step();
    const view=game.snapshot();
    scene.update(view);
    const stones:InstancedMesh[]=[],water:Mesh[]=[];
    scene.root.traverse(object=>{
      if(object instanceof InstancedMesh&&object.geometry===kit.stone)stones.push(object);
      if(object instanceof Mesh&&object.material.transparent)water.push(object);
    });
    expect(stones).toHaveLength(1);
    expect(water).toHaveLength(1);
    expect(water[0].visible).toBe(true);
    // Hold volume and terrain revision fixed to catch a second water calculation in the renderer.
    scene.update({...view,pools:[{...view.pools[0],surfaceY:-.135}]});
    expect(water[0].position.y).toBe(-.135);
  }finally{scene.dispose();kit.dispose();}
});

function terrain(seed:number){
  const grid=new QuadGrid(seed,coast.grid),dual=new DualGrid(grid);
  const source=groundSource(),kit=new DualGroundTemplate(source);
  source.dispose();
  const build=(levels:Map<string,number>,previous?:BufferGeometry)=>{
    const tiles=dual.resolve(t=>levels.has(key(t))?'dug':'land');
    const paint=new Map(grid.cells.map(({id})=>{
      const y=levels.get(key(id));
      return [key(id),{height:y??-.04,color:y===undefined?0x829e51:0x956041,tint:1}];
    }));
    return kit.build(tiles,paint,previous,seed);
  };
  return {grid,dual,kit,build};
}

function topArea(mesh:BufferGeometry){
  const p=mesh.getAttribute('position'),idx=mesh.index!;
  const at=(i:number)=>({x:p.getX(idx.getX(i)),z:p.getZ(idx.getX(i))});
  let area=0;
  for(let i=0;i<idx.count;i+=3){
    const a=at(i),b=at(i+1),c=at(i+2);
    const face=cross(sub(c,a),sub(b,a));
    if(!(face>1e-10))throw Error('地表翻面或退化 '+i/3);
    area+=face*.5;
  }
  return area;
}

it('matches height, lighting, colour and texture phase on every adjoining lawn sample',()=>{
  const {grid,kit,build}=terrain(1),mesh=build(new Map());
  const pos=mesh.getAttribute('position'),n=mesh.getAttribute('normal'),t=mesh.getAttribute('tangent');
  for(let i=0;i<pos.count;i++){
    if(pos.getY(i)!==Math.fround(-.04)||n.getX(i)!==0||n.getY(i)!==1||n.getZ(i)!==0||
      t.getX(i)!==1||t.getY(i)!==0||t.getZ(i)!==0||t.getW(i)!==-1)throw Error('地表切线框架随格子旋转');
  }
  let samples=0;
  for(const q of grid.cells)q.sides.forEach((s,i)=>{
    if(!s||q.indices[i]>q.indices[(i+1)%4])return;
    const a=kit.edge(mesh,q.id,i),b=kit.edge(mesh,s,grid.cell(s).sides.indexOf(q.id)).reverse();
    if(a.length!==13||b.length!==13)throw Error('共边采样数错误');
    for(const name of ['position','normal','tangent','color','uv1']){
      const data=mesh.getAttribute(name),k=data.itemSize;
      for(let j=0;j<a.length;j++)for(let c=0;c<k;c++){
        const delta=data.array[k*a[j].id+c]-data.array[k*b[j].id+c];
        if(!(Math.abs(delta)<1e-7))throw Error('草地拼缝 '+key(q.id)+' '+name+' '+delta);
      }
    }
    samples+=a.length;
  });
  expect(samples).toBeGreaterThan(6000);
  mesh.dispose();
});

function inspectOpening(ring:Vec2[]){
  let straight=0,turns=0,run=0;
  for(let i=0;i<ring.length;i++){
    const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length];
    const u=unit(sub(a,b)),v=unit(sub(c,b));
    if(!(dot(u,v)<0))throw Error('坑口存在直角或锐角');
    if(Math.abs(cross(u,v))<1e-4){run+=gap(a,b);straight=Math.max(straight,run+gap(b,c));}
    else{run=0;turns++;}
  }
  expect(straight).toBeGreaterThan(.22);
  expect(turns).toBeGreaterThan(5);
}

it('keeps the irregular opening stable while digging deeper and restores the original buffers on refill',()=>{
  const {grid,kit,build}=terrain(1),tile={i:69,j:0};
  const mesh=build(new Map()),original=mesh.clone();
  const rim=(id:Tile)=>[0,1,2,3].flatMap(i=>kit.edge(mesh,id,i).slice(0,-1));
  const step=(depth:number)=>build(new Map([[key(tile),depth]]),mesh);
  expect(step(-.25)).toBe(mesh);
  const opening=rim(tile);
  inspectOpening(opening);
  expect(step(-1)).toBe(mesh);
  expect(rim(tile)).toEqual(opening);
  const walls=new ExcavationWalls();
  for(const [i,s] of grid.cell(tile).sides.entries()){
    const side=grid.cell(s!).sides.indexOf(grid.cell(tile).id);
    const a=kit.edge(mesh,tile,i).reverse(),b=kit.edge(mesh,s!,side);
    expect(Math.max(...a.map((p,j)=>gap(p,b[j])))).toBeLessThan(1e-6);
    walls.add(a,-1,-.04,true);
  }
  const wall=walls.geometry()!,pos=wall.getAttribute('position'),uv=wall.getAttribute('uv1');
  const rows=pos.count/(4*13),normal=wall.getAttribute('normal');
  for(let i=0;i<pos.count;i+=rows){
    expect(pos.getY(i)).toBeCloseTo(-.04,6);
    expect(pos.getY(i+rows-1)).toBe(-1);
    for(let j=i+1;j<i+rows;j++)if(!(pos.getY(j)<pos.getY(j-1)))throw Error('土层相交');
    if(i/rows%13!==12)continue;
    const next=(i+rows)%pos.count,phase=uv.getX(i)-uv.getX(next);
    expect(phase).toBeCloseTo(Math.round(phase),5);
    expect(normal.getX(i)).toBeCloseTo(normal.getX(next),5);
    expect(normal.getZ(i)).toBeCloseTo(normal.getZ(next),5);
  }
  expect(build(new Map(),mesh)).toBe(mesh);
  for(const name of ['position','color','normal','uv1','tangent']){
    const a=mesh.getAttribute(name).array,b=original.getAttribute(name).array;
    expect(a.every((x,i)=>x===b[i]),name).toBe(true);
  }
  wall.dispose();mesh.dispose();original.dispose();
});

it('keeps diagonal tips separate and preserves total area at asymmetric, stepped and open junctions',()=>{
  // The six-way return on map 3 and the long/short crossing on map 31
  // used to fold when both arms were displaced by a fixed percentage.
  for(const [seed,vertex,modes] of [[1,45,'0101'],[1,45,'1110'],[3,53,'112011'],[31,291,'0101'],[54,13,'010000']] as const){
    const {grid,dual,kit,build}=terrain(seed),fan=dual.cells[vertex];
    const depths=new Map<string,number>();
    fan.sectors.forEach((s,i)=>{if(+modes[i])depths.set(key(s.tile),-.25*Number(modes[i]));});
    const mesh=build(depths),bridges=new TurfBridges();
    const level=(t:Tile)=>depths.get(key(t))??-.04;
    for(const q of grid.cells)q.sides.forEach((s,i)=>{
      if(!s||level(s)>level(q.id))return;
      const a=kit.edge(mesh,q.id,i),b=kit.edge(mesh,s,grid.cell(s).sides.indexOf(q.id)).reverse();
      if(level(s)===level(q.id)){
        for(let j=0;j<a.length;j++)if(gap(a[j],b[j])>1e-6)throw Error('同高处出现裂缝');
      }else bridges.join(mesh,a,b);
    });
    const extra=bridges.geometry();
    if(modes==='0101'){
      expect(extra).toBeDefined();
      const tips=fan.sectors.filter(s=>depths.has(key(s.tile))).map(s=>kit.edge(mesh,s.tile,s.corner)[0]);
      expect(gap(tips[0],tips[1])).toBeGreaterThan(.035);
    }
    expect(topArea(mesh)+(extra?topArea(extra):0)).toBeCloseTo(grid.cells.reduce((sum,c)=>sum+c.area,0),4);
    extra?.dispose();mesh.dispose();
  }
});
