import {Group,InstancedMesh,Vector3} from 'three/webgpu';
import {expect,it,vi} from 'vitest';
import {Batch,CoastAssets,clearInstances} from '../coastAssets';
import type {Plant} from './botany';
import {drawDecoration} from './index';

const plants:Plant[]=['tuft','cream','gold','clover','plum','laurel','plumLow','laurelLow','fir','islet',
  'pine','hydrangea','lance','fern','moss','rim','disk','scoop'];

it.each(plants)('builds %s with varied vertex colours, unit normals and no collapsed faces',id=>{
  const kit=new CoastAssets();
  try {
    const g=kit.foliage(id),p=g.getAttribute('position'),n=g.getAttribute('normal'),c=g.getAttribute('color');
    expect(n.count).toBe(p.count);
    expect(c.count).toBe(p.count);
    expect(p.array.every(Number.isFinite)).toBe(true);
    expect(c.array.every(v=>v>=0&&v<=1)).toBe(true);
    expect(c.array.some((v,i)=>v!==c.array[i%c.itemSize])).toBe(true);
    const a=new Vector3(),b=new Vector3(),d=new Vector3();
    for(let i=0;i<n.count;i++){
      if(!(Math.abs(a.fromBufferAttribute(n,i).lengthSq()-1)<1e-5))throw Error('法线异常 '+i);
    }
    const idx=g.index!;
    expect(idx.count).toBeGreaterThan(0);
    expect(idx.count%3).toBe(0);
    for(let i=0;i<idx.count;i+=3){
      a.fromBufferAttribute(p,idx.getX(i));
      b.fromBufferAttribute(p,idx.getX(i+1)).sub(a);
      d.fromBufferAttribute(p,idx.getX(i+2)).sub(a);
      if(!(b.cross(d).lengthSq()>0))throw Error('三角面退化或索引越界 '+i/3);
    }
  }finally{kit.dispose();}
});

// The shipped GLBs and their actual dimensions are checked in coast-assets.test.ts.
it('batches the mossy rocks and washbowl with their own materials and retains shared meshes until release',()=>{
  const kit=new CoastAssets(),root=new Group(),batch=new Batch(kit);
  const shared=plants.map(id=>kit.foliage(id));
  const disposed=shared.map(g=>vi.spyOn(g,'dispose'));
  const material=vi.spyOn(kit.botanical,'dispose');
  for(const x of [0,2]){
    drawDecoration(batch,kit,'rockery',x,0,0);
    drawDecoration(batch,kit,'basin',x,2,0);
  }
  batch.build(root);
  for(const g of [kit.stone,kit.foliage('moss'),kit.foliage('rim'),kit.foliage('disk'),kit.foliage('scoop')]){
    const meshes=root.children.filter((m):m is InstancedMesh=>m instanceof InstancedMesh&&m.geometry===g);
    expect(meshes,g.name).toHaveLength(1);
    expect(meshes[0].count).toBeGreaterThanOrEqual(2);
    expect(meshes[0].material).toBe(g===kit.stone?kit.mineral:kit.botanical);
  }
  expect(kit.botanical.vertexColors).toBe(true);
  clearInstances(root);
  plants.forEach((id,i)=>expect(kit.foliage(id)).toBe(shared[i]));
  for(const spy of [...disposed,material])expect(spy).not.toHaveBeenCalled();
  kit.dispose();
  for(const spy of [...disposed,material])expect(spy).toHaveBeenCalledTimes(1);
});
