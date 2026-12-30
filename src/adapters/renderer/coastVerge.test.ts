import {InstancedMesh,Mesh,MeshStandardMaterial} from 'three/webgpu';
import {expect,it} from 'vitest';
import {bankSource,groundSource} from '../../../tests/coastTile';
import {coastConfig} from '../../content/load';
import {Coast,type CoastAction} from '../../domain/coast';
import type {Tile} from '../../domain/types';
import {CoastAssets} from './coastAssets';
import {CoastTerrain} from './coastTerrain';

function lawn(scene:CoastTerrain){
  return scene.root.children.find((o):o is Mesh=>o instanceof Mesh)!.geometry;
}

it('keeps the A01 joint seamless and restores the original lawn after paving and planting',async()=>{
  const kit=new CoastAssets();
  await kit.load(['ground','bank_straight'],async id=>
    new Mesh(id==='ground'?groundSource():bankSource(id),new MeshStandardMaterial()));
  const scene=new CoastTerrain(kit),fresh=new CoastTerrain(kit),game=new Coast(coastConfig,1);
  try {
    for(let i=0;i<4;i++)expect(game.act({tool:'dig',tile:{i:69,j:0}}).ok).toBe(true);
    scene.update(game.snapshot());
    const mesh=lawn(scene),colors=()=>mesh.getAttribute('color').array.slice(),before=colors();
    const fixed=['position','uv','uv1','normal','tangent'].map(name=>
      [name,mesh.getAttribute(name).array.slice()] as const);
    const {grid}=game,station=grid.station,road=grid.adjacent(station)[0];
    // The outline stores each corner once. Include the next side's first point.
    function edge(tile:Tile,other:Tile){
      const ring=scene.outline(tile),side=grid.cell(tile).sides.indexOf(other);
      expect(ring).toHaveLength(4*12);
      expect(side).toBeGreaterThanOrEqual(0);
      return Array.from({length:13},(_,i)=>{
        const point=ring[(side*12+i)%ring.length];
        if(!('id' in point)||typeof point.id!=='number')throw Error('旧版草皮缺少采样顶点编号');
        return point.id;
      });
    }
    const a=edge(station,road),b=edge(road,station).reverse();
    function edit(action:CoastAction){
      expect(game.act(action).ok).toBe(true);
      scene.update(game.snapshot());
      expect(lawn(scene)).toBe(mesh);
      for(const [name,values] of fixed){
        const data=mesh.getAttribute(name).array;
        expect(values.every((v,i)=>v===data[i]),name).toBe(true);
      }
      for(const name of ['position','normal','tangent','color','uv1']){
        const {array,itemSize}=mesh.getAttribute(name);
        for(let c=0;c<itemSize;c++){
          expect(a.every((j,i)=>Math.abs(array[j*itemSize+c]-array[b[i]*itemSize+c])<1e-7),name).toBe(true);
        }
      }
      return colors();
    }
    const paved=edit({tool:'road',tile:road});
    expect(a.some(i=>[0,1,2].some(c=>paved[i*3+c]!==before[i*3+c]))).toBe(true);
    const plot=grid.adjacent(road).find(t=>!game.decorationError(t))!;
    const planted=edit({tool:'lamp',tile:plot,decoration:'hydrangea'});
    expect(planted.some((v,i)=>v!==paved[i])).toBe(true);

    // A full load of this seed must reproduce both the pigment and the clover patches.
    fresh.update(game.snapshot());
    const rebuilt=lawn(fresh).getAttribute('color').array;
    expect(planted.every((v,i)=>v===rebuilt[i])).toBe(true);
    function clover(terrain:CoastTerrain){
      const patches:number[]=[];
      terrain.root.traverse(o=>{
        if(o instanceof InstancedMesh&&o.geometry===kit.foliage('clover'))patches.push(...o.instanceMatrix.array);
      });
      return patches;
    }
    const patches=clover(scene);
    expect(patches.length).toBeGreaterThan(0);
    expect(patches).toEqual(clover(fresh));
    expect(edit({tool:'erase',tile:plot}).every((v,i)=>v===paved[i])).toBe(true);
    expect(edit({tool:'erase',tile:road}).every((v,i)=>v===before[i])).toBe(true);
  }finally{fresh.dispose();scene.dispose();kit.dispose();}
});
