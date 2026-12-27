import {expect,it,vi} from 'vitest';
import {Group,InstancedMesh,Matrix4,type BufferGeometry} from 'three/webgpu';
import {decorationIds,type DecorationId} from '../../../domain/decorations';
import {Batch,CoastAssets,clearInstances} from '../coastAssets';
import {drawDecoration} from './index';

function build(kit:CoastAssets,id:DecorationId,x=0,z=0,yaw=0) {
  const root=new Group();
  const batch=new Batch(kit);
  drawDecoration(batch,kit,id,x,z,yaw);
  batch.build(root);
  return root;
}

function poses(root:Group){
  const list:Matrix4[]=[];
  for(const mesh of root.children){
    if(!(mesh instanceof InstancedMesh))throw new Error('未批处理的庭院组件');
    for(let i=0;i<mesh.count;i++){
      const pose=new Matrix4();
      mesh.getMatrixAt(i,pose);
      list.push(pose);
    }
  }
  return list;
}

it.each(decorationIds)('draws %s at the preview pose and rotates the complete object around the cell centre',id=>{
  const kit=new CoastAssets();
  // Use a single pivot as the existing GLB. This test does not need network or a DOM.
  const parts=vi.spyOn(kit,'parts').mockReturnValue([
    {geometry:kit.cube,material:kit.shade,relative:new Matrix4()},
  ]);
  const base=build(kit,id),original=poses(base);
  expect(original.length).toBeGreaterThan(0);
  if(id==='lamp')expect(parts).toHaveBeenCalledWith('lamp');
  for(let quarter=0;quarter<4;quarter++){
    const angle=quarter*Math.PI/2;
    const placement=new Matrix4().makeRotationY(angle).setPosition(1.5,0,-3.25);
    const placed=build(kit,id,1.5,-3.25,angle);
    const moved=poses(placed);
    expect(moved).toHaveLength(original.length);
    const valid=moved.every((matrix,index)=>{
      const expected=original[index].clone().premultiply(placement);
      return matrix.determinant()>0&&matrix.elements.every((v,i)=>Math.abs(v-expected.elements[i])<1e-6);
    });
    expect(valid).toBe(true);
    clearInstances(placed);
  }
  clearInstances(base);
  kit.dispose();
});

it('shares the folded paper geometry through rebuilds and frees it with the kit',()=>{
  const kit=new CoastAssets();
  const existing=new Set<BufferGeometry>([kit.cube,kit.stone,kit.rock,kit.ball,kit.bar,kit.cone,kit.ring]);
  function custom(root:Group):BufferGeometry {
    for(const m of root.children)if(m instanceof InstancedMesh&&!existing.has(m.geometry))return m.geometry;
    throw new Error('缺少伞面');
  }
  const first=build(kit,'parasol');
  const paper=custom(first),dispose=vi.spyOn(paper,'dispose');
  clearInstances(first);
  const next=build(kit,'parasol');
  expect(custom(next)).toBe(paper);
  clearInstances(next);
  expect(dispose).not.toHaveBeenCalled();
  kit.dispose();
  expect(dispose).toHaveBeenCalledTimes(1);
});
