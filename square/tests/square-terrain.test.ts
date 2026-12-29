import {expect,it} from 'vitest';
import {InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three/webgpu';
import {coastConfig} from '../src/content/load';
import {Coast} from '../src/domain/coast';
import {cross,sub} from '../src/domain/quadGrid';
import {squareSide} from '../src/domain/squareIsland';
import {stepHeight} from '../src/domain/squareRelief';
import {key} from '../src/domain/tilemap';
import {CoastAssets,modelIds} from '../src/adapters/renderer/coastAssets';
import {DualGroundTemplate} from '../src/adapters/renderer/coastDual';
import {Surface,pavedPath} from '../src/adapters/renderer/coastMasonry';
import {CoastTerrain} from '../src/adapters/renderer/coastTerrain';
import {buildCliffs,liftPaving,standingY} from '../src/adapters/renderer/squareTerrain';
import {bankSource,groundSource} from '../../tests/coastTile';

const island=()=>new Coast(coastConfig,1);

it('cuts the original turf into two horizontal faces in all four directions without losing projected area',()=>{
  const view=island().snapshot(),source=groundSource(),kit=new DualGroundTemplate(source);
  source.dispose();
  const turns=[0,1,2,3].map(turn=>({i:6+turn,j:4}));
  const relief=turns.reduce((r,t,turn)=>r.preview(t,'cut',turn)!,view.relief!);
  const paint=new Map(view.grid.cells.map(q=>[key(q.id),{height:-.04,color:0x829e51,tint:1}]));
  const mesh=kit.build(view.dualTiles,paint,undefined,view.seed,relief);
  try{
    const p=mesh.getAttribute('position'),n=mesh.getAttribute('normal'),t=mesh.getAttribute('tangent');
    const uv=mesh.getAttribute('uv1'),idx=mesh.index!;
    const at=(k:number)=>new Vector3().fromBufferAttribute(p,idx.getX(k));
    const areas=turns.map(()=>[0,0]);
    let total=0;
    for(let i=0;i<idx.count;i+=3){
      const a=at(i),b=at(i+1),c=at(i+2);
      const area=cross(sub(c,a),sub(b,a))/2;
      if(!(area>1e-9))throw Error('草地翻面或退化 '+i);
      total+=area;
      const center={x:(a.x+b.x+c.x)/3,z:(a.z+b.z+c.z)/3};
      const cell=view.grid.at(center)!;
      const h=relief.height(cell,center)-.04;
      if(Math.abs((a.y+b.y+c.y)/3-h)>1e-6)throw Error('草地跨越高差 '+key(cell));
      if(cell.j!==4||cell.i<6||cell.i>9)continue;
      if(a.y!==b.y||a.y!==c.y)throw Error('斜切变成斜坡 '+key(cell));
      areas[cell.i-6][Number(h>0)]+=area;
    }
    expect(total).toBeCloseTo(view.grid.cells.length*squareSide**2,4);
    for(const area of areas.flat())expect(area).toBeCloseTo(squareSide**2/2,5);
    const color=mesh.getAttribute('color'),joins=new Map<string,Vector3>();
    for(let i=0;i<p.count;i++){
      const d=n.getX(i)*t.getX(i)+n.getY(i)*t.getY(i)+n.getZ(i)*t.getZ(i);
      if(Math.abs(d)>1e-6||n.getY(i)<.8)throw Error('坡面切线错误');
      if(Math.abs(uv.getX(i)-p.getX(i)/1.35)>2e-6||Math.abs(uv.getY(i)-p.getZ(i)/1.35)>2e-6)
        throw Error('草地纹理相位错位');
      // Compare both copies of a diagonal's endpoint to the matching
      // neighbouring terrace, including the corner at the lower elevation.
      if(p.getX(i)%squareSide||p.getZ(i)%squareSide)continue;
      const id=[p.getX(i),p.getY(i),p.getZ(i)].join('/'),other=joins.get(id);
      const pigment=new Vector3().fromBufferAttribute(color,i);
      if(other&&other.distanceTo(pigment)>1e-6)throw Error('同高草皮端点颜色不连续 '+id);
      joins.set(id,pigment);
    }
    expect(kit.build(view.dualTiles,paint,mesh,view.seed,relief)).toBe(mesh);
    const next=kit.build(view.dualTiles,paint,mesh,view.seed,view.relief);
    expect(next).not.toBe(mesh);next.dispose();
  }finally{mesh.dispose();}
});

it('closes diagonal faces and crossing inclines at their exact exposed endpoints with no zero-area faces',()=>{
  const view=island().snapshot();
  const relief=view.relief!.preview({i:8,j:4},'ramp',0)!
    .preview({i:9,j:4},'ramp',2)!.preview({i:6,j:4},'cut',0)!;
  const mesh=buildCliffs(view,relief);
  try{
    for(const a of Object.values(mesh.attributes))expect(a.array.every(Number.isFinite)).toBe(true);
    const p=mesh.getAttribute('position'),idx=mesh.index!;
    const points=Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i));
    for(let i=0;i<idx.count;i+=3){
      const a=points[idx.getX(i)],b=points[idx.getX(i+1)],c=points[idx.getX(i+2)];
      if(!(b.clone().sub(a).cross(c.clone().sub(a)).length()>1e-8))throw Error('断面退化 '+i);
    }
    const ends=(x:number,z:number,y:number)=>points.filter(p=>p.distanceTo(new Vector3(x,y,z))<1e-6).length;
    expect(ends(13.5,6.75,.36)).toBe(2);
    for(const y of [-.04,.76]){
      const seam=points.filter(p=>Math.abs(p.x+p.z-16.5)<1e-6&&p.x>9&&p.x<10.5&&Math.abs(p.y-y)<1e-6);
      expect(seam.length).toBeGreaterThan(10);
    }
  }finally{mesh.dispose();}
});

it('keeps the worn surface and thickness of each road slab while projecting it onto the moving player’s slope',()=>{
  const view=island().snapshot(),relief=view.relief!,tile={i:2,j:6};
  const q=view.grid.cell(tile),road=new Surface();
  pavedPath(road,q,view,5,141);
  const before=road.pos.slice();
  liftPaving(road,0,tile,relief);
  expect(before.length).toBeGreaterThan(100);
  for(let i=0;i<before.length;i+=3){
    const z=before[i+2];
    const y=stepHeight*(z/squareSide-tile.j);
    if(Math.abs(road.pos[i+1]-before[i+1]-y)>1e-6)throw Error('坡石高度不连续');
  }
  expect(standingY(view,q.center)).toBeCloseTo(.4);
  expect(standingY(view,{x:q.center.x,z:q.center.z+.375})).toBeCloseTo(.6);
  expect(standingY(view,{x:-1,z:-1})).toBe(0);
});

it('offsets a raised dig, fitted ladder and changing water level once, all relative to the same terrace',async()=>{
  const kit=new CoastAssets();
  await kit.load(modelIds.filter(id=>id==='ground'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():bankSource(id),new MeshStandardMaterial()));
  const scene=new CoastTerrain(kit),game=island();
  try{
    for(const tile of game.grid.survey){
      for(let i=0;i<4;i++)game.act({tool:'dig',tile});
      if(game.snapshot().source)break;
      game.act({tool:'erase',tile});
    }
    const tile={i:2,j:9},p=game.grid.center(tile);
    expect(game.act({tool:'dig',tile}).ok).toBe(true);
    const hole=game.snapshot();
    expect(standingY(hole,p)).toBeCloseTo(.55);
    expect(standingY({...hole,relief:undefined},p)).toBe(0);
    scene.update(hole);
    expect(scene.outline(tile)).toHaveLength(48);
    expect(game.act({tool:'dig',tile}).ok).toBe(true);
    expect(game.act({tool:'build',tile}).ok).toBe(true);
    const view=game.snapshot(),pool=view.pools[0];
    scene.update(view);
    const water:Mesh[]=[],heights:number[]=[];
    scene.root.traverse(o=>{
      if(o instanceof Mesh&&o.material.transparent)water.push(o);
      if(o instanceof InstancedMesh&&o.geometry===kit.parts('bank_ladder')[0].geometry){
        const matrix=new Matrix4();
        for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);heights.push(matrix.elements[13]);}
      }
    });
    expect(heights).toHaveLength(1);
    expect(heights[0]).toBeCloseTo(.8);
    expect(water).toHaveLength(1);
    expect(water[0].visible).toBe(false);
    scene.update({...view,pools:[{...pool,surfaceY:-.135,volume:30}]});
    expect(water[0].visible).toBe(true);
    expect(water[0].position.y).toBeCloseTo(.8-.135);
  }finally{scene.dispose();kit.dispose();}
});

function measuredArea(mesh:Mesh){
  const idx=mesh.geometry.index!,p=mesh.geometry.getAttribute('position');
  let area=0;
  for(let i=0;i<idx.count;i+=3){
    const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
    const twice=(p.getX(c)-p.getX(a))*(p.getZ(b)-p.getZ(a))-
      (p.getZ(c)-p.getZ(a))*(p.getX(b)-p.getX(a));
    if(!(twice>1e-9))throw Error('三角面退化或翻面 '+mesh.name+' '+i/3);
    area+=twice/2;
  }
  return area;
}

it('keeps water, bottom and turf complementary through each pool bevel, its undo and a neighbouring dig',async()=>{
  const kit=new CoastAssets();
  await kit.load(modelIds.filter(id=>id==='ground'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():bankSource(id),new MeshStandardMaterial()));
  const scene=new CoastTerrain(kit),game=island();
  try{
    for(const tile of game.grid.survey){
      for(let i=0;i<4;i++)game.act({tool:'dig',tile});
      if(game.snapshot().source)break;
      game.act({tool:'erase',tile});
    }
    const tiles=[{i:2,j:8,turn:2},{i:3,j:8,turn:3},{i:3,j:9,turn:0},{i:2,j:9,turn:1}];
    for(const tile of tiles)for(let i=0;i<2;i++)expect(game.act({tool:'dig',tile}).ok).toBe(true);
    for(const tile of tiles)expect(game.act({tool:'build',tile}).ok).toBe(true);
    const inspect=(expected:number)=>{
      const view=game.snapshot();
      scene.update(view);
      const turf=scene.root.getObjectByName('台地草皮') as Mesh,floor=scene.root.getObjectByName('池底') as Mesh;
      const water:Mesh[]=[];
      scene.root.traverse(o=>{if(o instanceof Mesh&&o.material.transparent)water.push(o);});
      expect(water).toHaveLength(1);
      expect(measuredArea(water[0])).toBeCloseTo(expected,5);
      expect(measuredArea(floor)).toBeCloseTo(expected,5);
      expect(view.pools[0].shape.areaM2).toBeCloseTo(expected,5);
      expect(measuredArea(turf)+expected).toBeCloseTo(view.grid.cells.length*squareSide**2,4);
      return turf.geometry;
    };
    let previous=inspect(9);
    for(const tile of tiles){
      expect(game.act({tool:'terrain',tile,op:'cut',turn:tile.turn}).ok).toBe(true);
      const cut=inspect(7.875);
      expect(cut).not.toBe(previous);
      expect(game.act({tool:'terrain',tile,op:'level',turn:0}).ok).toBe(true);
      previous=inspect(9);
      expect(previous).not.toBe(cut);
    }
    const tile=tiles[0],next={i:2,j:7};
    expect(game.act({tool:'terrain',tile,op:'cut',turn:tile.turn}).ok).toBe(true);
    expect(game.act({tool:'dig',tile:next}).ok).toBe(true);
    const turf=inspect(7.875);
    const edge=scene.outline(tile).slice(0,12);
    const reverse=scene.outline(next).slice(24,37).reverse();
    for(let i=0;i<edge.length;i++)expect(edge[i]).toMatchObject({x:reverse[i].x,z:reverse[i].z});
    expect(game.act({tool:'erase',tile:next}).ok).toBe(true);
    expect(inspect(7.875)).toBe(turf);
    expect(game.act({tool:'terrain',tile:next,op:'lower',turn:0}).ok).toBe(true);
    inspect(7.875);
    const walls=(scene.root.getObjectByName('台地断面') as Mesh).geometry.getAttribute('position');
    const foot=[];
    for(let i=0;i<walls.count;i++){
      if(walls.getX(i)>3&&walls.getX(i)<4.5&&walls.getZ(i)===12)foot.push(walls.getY(i));
    }
    expect(Math.max(...foot)).toBeCloseTo(.76,6);
    expect(Math.min(...foot)).toBeCloseTo(-.04,6);
  }finally{scene.dispose();kit.dispose();}
});
