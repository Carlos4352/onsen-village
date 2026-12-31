import {expect,it,vi} from 'vitest';
import {BoxGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial} from 'three/webgpu';
import type {Visit} from '../../domain/coastGuests';
import {CoastAssets} from './coastAssets';
import {createMoss,MossBatch} from './coastMoss';

it('合批后逐件保持苔灵比例、朝向、光环和气泡位置，人数变化不残留旧实例',async()=>{
  const kit=new CoastAssets(),batch=new MossBatch(kit);
  const material=new MeshStandardMaterial(),source=new Group();
  const release=vi.spyOn(material,'dispose');
  for(const x of [-.12,.12]){
    const part=new Mesh(new BoxGeometry(.2,.25,.1),material);
    part.position.set(x,.32,.08);part.rotation.z=x;source.add(part);
  }
  await kit.load(['moss'],async()=>source);
  const guests=Array.from({length:100},(_,i):Visit=>({
    id:'visitor-'+i,number:i,stage:'walking',wish:{size:'小池',location:'临海'},
    steps:[],index:0,elapsed:0,age:5,
  }));
  const locate=(g:Visit)=>({position:{x:g.number*.23,z:10-g.number*.19},y:g.number%3*.8,yaw:g.number*.4});
  try{
    batch.update(17,guests.slice(0,4),locate);
    const old=batch.root.children[0] as InstancedMesh;
    const dispose=vi.spyOn(old,'dispose');
    batch.update(17,guests,locate);
    expect(dispose).toHaveBeenCalledOnce();
    expect(batch.root.children).toHaveLength(3);
    for(const g of [guests[0],guests[37],guests[99]]){
      const {position:{x,z},y,yaw}=locate(g);
      const single=createMoss(kit,17,g.id);
      single.position.set(x,y,z);single.rotation.y=yaw;single.updateMatrixWorld();
      expect(batch.head(g.id)).toEqual({x,y:expect.closeTo(y+.81216+.068,5),z});
      for(const [i,part] of single.children.entries()){
        const instance=batch.root.children[i] as InstancedMesh,matrix=new Matrix4();
        expect(instance.count).toBe(100);
        instance.getMatrixAt(g.number,matrix);
        matrix.elements.forEach((v,j)=>expect(v).toBeCloseTo(part.matrixWorld.elements[j],5));
        if(instance.geometry===kit.ring){
          const color=new Color();instance.getColorAt(g.number,color);
          expect(color.getHex()).toEqual(((part as Mesh).material as MeshStandardMaterial).color.getHex());
        }
      }
    }
    batch.update(17,[guests[99]],locate);
    expect(batch.head(guests[0].id)).toBeUndefined();
    expect(batch.root.children.every(m=>m instanceof InstancedMesh&&m.count===1)).toBe(true);
    batch.update(17,[],locate);
    expect(batch.root.visible).toBe(false);
  }finally{
    batch.dispose();expect(release).not.toHaveBeenCalled();kit.dispose();
  }
  expect(release).toHaveBeenCalledOnce();
});
