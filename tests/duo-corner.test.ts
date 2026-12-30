import {expect,it} from 'vitest';
import {Color,Mesh,MeshStandardMaterial,Vector3,type BufferGeometry} from 'three/webgpu';
import {coastConfig} from '../src/content/load';
import {CoastAssets,modelIds} from '../src/adapters/renderer/coastAssets';
import {CoastTerrain} from '../src/adapters/renderer/coastTerrain';
import {CornerBatch,DuoCorner,fitBend,port} from '../src/adapters/renderer/duoCorner';
import {DuoSurface} from '../src/adapters/renderer/duoSurface';
import {coastRing,shoreBacking,shoreRails,tideY} from '../src/adapters/renderer/duoShore';
import {Surface} from '../src/adapters/renderer/coastMasonry';
import {terrainScene} from '../src/app/coastTerrainScene';
import {CoastSession} from '../src/application/coastSession';
import {DualGrid} from '../src/domain/dualGrid';
import {coastGrid} from '../src/domain/dualIsland';
import {polygonArea} from '../src/domain/geometry';
import {key} from '../src/domain/tilemap';
import {bankSource,groundSource} from './coastTile';
import {cornerSource} from './duoKit';

const rules={...coastConfig.coast.grid,quality:'pole-aware-v1' as const};
const config={...coastConfig,coast:{...coastConfig.coast,grid:rules}};
const template=new DuoCorner(cornerSource());
const tint=()=>new Color(0x829e51);

it('同一份 9 点母件可向两侧转弯并接一块直壁，竖直接缝的位置、切线、法线及纹理相同',()=>{
  expect(template.vertices).toHaveLength(45);
  expect(new Set(template.vertices.map(v=>v.joint)).size).toBe(9);
  expect(template.faces).toHaveLength(59*3);
  const east={x:1,z:0},south={x:0,z:1};
  const a=port({x:0,z:0},east),b=port({x:1,z:1},south),c=port({x:2,z:2},east);
  const batch=new CornerBatch(template);
  batch.draw(fitBend(a,{x:1,z:0},b),0,-.8,true,tint,0,false,{x:0,z:1});
  batch.draw(fitBend(b,{x:1,z:2},c),0,-.8,true,tint,1);
  batch.draw([c,port({x:3,z:2},east)],0,-.8,true,tint,2);
  const mesh=batch.geometry(),p=mesh.getAttribute('position'),n=mesh.getAttribute('normal');
  expect([batch.convex,batch.concave,batch.strips]).toEqual([1,1,1]);
  expect(mesh.index!.count/3).toBe(59+54+10);
  for(let row=0;row<7;row++){
    for(const [l,r] of [[row*6+5,45+row*6],[45+row*6+5,89+row*2]]){
      for(const name of ['position','normal','tangent','color','uv1']){
        const attr=mesh.getAttribute(name);
        for(let k=0;k<attr.itemSize;k++)expect(attr.getComponent(l,k)).toBeCloseTo(attr.getComponent(r,k),6);
      }
    }
  }
  expect(n.getY(0)).toBe(1);
  expect(p.getZ(12)).toBeCloseTo(-.065,6);
  expect(p.getY(42)).toBe(p.getY(43));
  for(const [i,base,amount] of [[42,32,.032],[43,33,.015]]){
    expect(Math.hypot(p.getX(i)-p.getX(base),p.getZ(i)-p.getZ(base))).toBeCloseTo(amount,6);
    expect(n.getY(i)).toBe(0);
  }
  for(let i=30;i<36;i++){
    expect(p.getX(i)).toBe(p.getX(i+6));
    expect(p.getZ(i)).toBe(p.getZ(i+6));
    expect(n.getY(i)).toBe(0);
  }
  mesh.dispose();
});

/** Check the actual Float32 upload, with no tolerance when matching
 * positions. The only open edges of dry terrain are below the sea. */
function audit(meshes:BufferGeometry[],closed=true){
  const edges=new Map<string,{count:number;balance:number}>();
  let projectedArea=0;
  for(const mesh of meshes){
    const p=mesh.getAttribute('position'),n=mesh.getAttribute('normal'),t=mesh.getAttribute('tangent');
    const points=Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i));
    const normals=points.map((_,i)=>new Vector3().fromBufferAttribute(n,i));
    const ids=points.map(({x,y,z})=>x+'/'+y+'/'+z);
    normals.forEach((v,i)=>{
      const tangent=new Vector3().fromBufferAttribute(t,i);
      if(!(Math.abs(v.length()-1)<1e-5&&Math.abs(v.dot(tangent))<1e-5))throw Error('切线基异常 '+i);
    });
    const f=mesh.index!.array,face=new Vector3(),ac=new Vector3();
    for(let i=0;i<f.length;i+=3){
      const [a,b,c]=[points[f[i]],points[f[i+1]],points[f[i+2]]];
      face.subVectors(b,a).cross(ac.subVectors(c,a));
      projectedArea+=face.y/2;
      for(let j=0;j<3;j++){
        const x=f[i+j],y=f[i+(j+1)%3];
        if(!(face.lengthSq()>1e-18&&face.dot(normals[x])>0))throw Error('翻面或退化 '+i/3+' '+ids[x]);
        if(!closed||(points[x].y===-3.25&&points[y].y===-3.25))continue;
        const forward=ids[x]<ids[y];
        const edge=forward?ids[x]+'|'+ids[y]:ids[y]+'|'+ids[x];
        const item=edges.get(edge)??{count:0,balance:0};
        item.count++;item.balance+=forward?1:-1;edges.set(edge,item);
      }
    }
  }
  for(const [edge,r] of edges)if(r.count!==2||r.balance!==0)throw Error('接缝未成对 '+edge);
  return projectedArea;
}

it('种子 1 固定复验点共用一个批次，三、四、五件各只挖一个地块并可放装饰、重放',async()=>{
  const app=terrainScene(config),kit=new CoastAssets();
  await kit.load(modelIds.filter(id=>id==='ground'||id==='duo_corner'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():id==='duo_corner'?cornerSource():bankSource(id),new MeshStandardMaterial()));
  const scene=new CoastTerrain(kit);
  try{
    const view=app.view;
    scene.update(view);
    const meshes:Mesh[]=[];
    scene.root.traverse(o=>{if(o instanceof Mesh&&o.name==='duo_corner')meshes.push(o);});
    expect(meshes).toHaveLength(1);
    expect(meshes[0].userData).toMatchObject({triangles:8587});
    const normal=meshes[0].geometry;
    scene.setCornerPreview(true);scene.update(view);
    const marked=(scene.root.getObjectByName('duo_corner') as Mesh).geometry;
    for(const attr of ['position','normal','tangent','uv','uv1'])
      expect(marked.getAttribute(attr).array).toEqual(normal.getAttribute(attr).array);
    expect(marked.index!.array).toEqual(normal.index!.array);
    for(const [i,count] of [[11,3],[24,4],[12,5]]){
      const tile={i,j:0};
      expect(view.grid.cell(tile).fan!.sectors).toHaveLength(count);
      expect(scene.outline(tile)).toHaveLength(count*5);
      const p=marked.getAttribute('position'),color=marked.getAttribute('color');
      const center=view.grid.center(tile),swatches=new Set<string>();
      for(let v=0;v<p.count;v++)if(p.getX(v)===Math.fround(center.x)&&p.getZ(v)===Math.fround(center.z))
        swatches.add(new Color().fromBufferAttribute(color,v).getHexString());
      expect(swatches.size).toBe(count);
      expect(app.perform({tool:'lamp',tile,decoration:'lamp',turn:0}).ok).toBe(true);
      expect(app.perform({tool:'dig',tile}).ok).toBe(false);
      expect(app.perform({tool:'erase',tile}).ok).toBe(true);
      expect(app.perform({tool:'dig',tile}).ok).toBe(true);
      expect(app.view.holes.filter(t=>t.i===i).map(t=>t.height)).toEqual([-.25]);
    }
    scene.setCornerPreview(false);
    expect(app.view.holes.length-view.holes.length).toBe(3);
    expect(()=>CoastSession.restore(config,app.save())).toThrow('地块编号');
    const replay=CoastSession.restore(config,app.save(),true);
    expect(replay.view.ramps).toEqual([]);
    expect(replay.view.elevations).toEqual([]);
    expect(replay.view.holes).toEqual(app.view.holes);
    scene.update(replay.view);
    expect(scene.root.getObjectByName('duo_corner')).toBeDefined();
    expect(app.perform({tool:'build',tile:view.source!}).ok).toBe(true);
    scene.update(app.view);
    expect(app.view.pools).toHaveLength(1);
  }finally{scene.dispose();kit.dispose();}
});

it('海面与海岸同线，低于潮线才补断面，每段两面',()=>{
  const grid=coastGrid(1,rules),q=grid.cells[291],face=new Surface();
  const rail=shoreRails(q);
  shoreBacking(face,q,tideY);
  expect(face.indices).toHaveLength(0);
  shoreBacking(face,q,-1);
  expect(face.indices.length/3).toBe(2*(rail.length-1));
  for(const [i,{at}] of rail.entries()){
    expect(face.pos.slice(i*6,i*6+6)).toEqual([at.x,tideY,at.z,at.x,-1,at.z]);
  }
});

it('多种子检查平地、对角坑、三级和四级断面、池岸及海岸短边',()=>{
  const seeds=process.env.DUO_SEEDS?Array.from({length:Number(process.env.DUO_SEEDS)},(_,i)=>i):[1,4,11,21,36,228,326,332,458];
  for(const seed of seeds){
    const grid=coastGrid(seed,rules),dual=new DualGrid(grid,'junctions');
    const loop=grid.trace(grid.cells.map(q=>q.id));
    if(!loop.ok)throw Error('海岛外环不连续');
    const area=polygonArea(coastRing(grid,loop.value.outer.vertices));
    let rand=seed+1;
    const rnd=()=>{rand=(Math.imul(1664525,rand)+1013904223)>>>0;return rand/4294967296;};
    for(const density of [0,.2,.5,.8,.9]){
      const heights=new Map<number,number>(),pools=new Set<number>();
      for(const {id} of grid.cells){
        if(rnd()<density)heights.set(id.i,density<.6?-1:-.25*(1+Math.floor(rnd()*12)));
        if(density>.85&&rnd()<.18)pools.add(id.i);
      }
      const states=dual.resolve(t=>pools.has(t.i)?'pool':heights.has(t.i)?'dug':'land');
      const paint=new Map(grid.cells.filter(q=>!pools.has(q.id.i)).map(({id})=>
        [key(id),{height:heights.get(id.i)??-.04,color:0x829e51,tint:1}]));
      const surface=new DuoSurface(template,grid,states,paint,seed);
      const {deck,edge,stats}=surface.build();
      try{
        if(seed===1&&density===0)expect(stats.triangles).toBe(5589);
        const actual=audit([deck,edge],pools.size===0);
        if(!pools.size)expect(actual).toBeCloseTo(area,4);
      }catch(cause){throw Error('种子 '+seed+' · 密度 '+density,{cause});}
      finally{deck.dispose();edge.dispose();}
    }
  }
},process.env.DUO_SEEDS?1_800_000:30_000);
