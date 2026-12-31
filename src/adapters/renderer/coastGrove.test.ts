import {expect,it} from 'vitest';
import {InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three/webgpu';
import {bankSource,groundSource} from '../../../tests/coastTile';
import {cornerSource} from '../../../tests/duoKit';
import {supplyScene} from '../../app/coastSupplyScene';
import type {MarketOrder} from '../../domain/coastMarket';
import {pointInPolygon} from '../../domain/geometry';
import {CoastAssets,modelIds} from './coastAssets';
import {groveSites} from './coastGrove';
import {CoastTerrain} from './coastTerrain';

it('田畦占地清空草花并避让相邻野树，挪走后原地恢复',async()=>{
  const app=supplyScene(),kit=new CoastAssets();
  const order=(action:MarketOrder)=>{
    const result=app.perform({tool:'project',order:{kind:'market',action}});
    if(!result.ok)throw Error(result.error);
  };
  order({kind:'buy',arg:'garden'});
  const first=app.view.market!.places[0].id;
  const lot=18,grid=app.view.grid,original=groveSites(app.view);
  expect(original).toContainEqual(expect.objectContaining({tile:lot,model:'g03'}));
  await kit.load(modelIds.filter(id=>id==='ground'||id==='duo_corner'||id.startsWith('bank_')),async id=>
    new Mesh(id==='ground'?groundSource():id==='duo_corner'?cornerSource():bankSource(id),new MeshStandardMaterial()));
  const terrain=new CoastTerrain(kit);
  const flowers=()=>{
    terrain.update(app.view);
    const positions:Vector3[]=[],matrix=new Matrix4();
    terrain.root.traverse(o=>{
      if(!(o instanceof InstancedMesh)||o.material!==kit.botanical)return;
      for(let i=0;i<o.count;i++){
        o.getMatrixAt(i,matrix);
        const point=new Vector3().setFromMatrixPosition(matrix);
        if(pointInPolygon(point,grid.cells[lot].points))positions.push(point);
      }
    });
    return positions;
  };
  try{
    const before=flowers();
    expect(before.length).toBeGreaterThan(0);
    order({kind:'shift',id:0,front:lot});
    expect(app.view.buildings).toContainEqual(grid.cells[lot].id);
    expect(flowers()).toEqual([]);
    const cleared=[lot,...grid.adjacent(grid.cells[lot].id).map(t=>t.i)];
    expect(groveSites(app.view)).toEqual(original.filter(p=>!cleared.includes(p.tile)));
    order({kind:'shift',id:0,front:first});
    expect(flowers()).toEqual(before);
    expect(groveSites(app.view)).toEqual(original);
  }finally{terrain.dispose();kit.dispose();}
});
