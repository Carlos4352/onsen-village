import {expect,it} from 'vitest';
import {Mesh,OrthographicCamera,Ray,Raycaster,Vector2,Vector3} from 'three/webgpu';
import {coastConfig} from '../src/content/load';
import {Coast} from '../src/domain/coast';
import {stepHeight} from '../src/domain/squareRelief';
import {frameTerraceMap,terraceDelta,terraceLines,terraceZoomShift,
  TerraceOverlay,TerracePicker} from '../src/adapters/renderer/terraceView';

const view=new Coast(coastConfig,1).snapshot();
const grid=view.grid,r=view.relief!,tile={i:8,j:4};
const camera=()=>new OrthographicCamera(-1,1,1,-1,.06,150);

it('fits the square island and keeps the cursor on the same surface at eight bearings',()=>{
  const c=camera(),picker=new TerracePicker(grid),ray=new Raycaster();
  picker.sync(r);
  for(const aspect of [16/9,4/3,.66])for(let angle=0;angle<8;angle++){
    const pan={x:0,z:0};
    frameTerraceMap(c,aspect,grid,1,pan,angle);
    let x=0,y=0;
    for(const q of grid.cells)for(const face of r.faces(q.id))for(const p of face){
      const pos=new Vector3(p.x,p.y,p.z).project(c);
      x=Math.max(x,Math.abs(pos.x));y=Math.max(y,Math.abs(pos.y));
    }
    expect(x).toBeLessThan(1);
    expect(y).toBeLessThan(1);
    const p=grid.center(tile),u=new Vector3(p.x,0,p.z).project(c);
    ray.setFromCamera(new Vector2(u.x,u.y),c);
    expect(picker.hit(ray.ray)?.tile).toEqual(tile);
    const shift=terraceZoomShift(angle,u.x*aspect/2,-u.y/2,c.top-c.bottom,3.6);
    frameTerraceMap(c,aspect,grid,3.6,shift,angle);
    const after=new Vector3(p.x,0,p.z).project(c);
    expect(after.x).toBeCloseTo(u.x,10);
    expect(after.y).toBeCloseTo(u.y,10);
    ray.setFromCamera(new Vector2(u.x,u.y),c);
    expect(picker.hit(ray.ray)?.tile).toEqual(tile);
  }
});

it('maps right-drag to screen space after rotation, independent of terrain height',()=>{
  const c=camera(),p=new Vector3(10,stepHeight,12);
  for(let angle=0;angle<8;angle++){
    frameTerraceMap(c,1.5,grid,2,{x:0,z:0},angle);
    const before=p.clone().project(c),shift=terraceDelta(angle,1.2,-1.7);
    frameTerraceMap(c,1.5,grid,2,{x:-shift.x,z:-shift.z},angle);
    const next=p.clone().project(c);
    expect((next.x-before.x)*c.right).toBeCloseTo(1.2,12);
    expect((before.y-next.y)*c.top).toBeCloseTo(-1.7,12);
  }
});

it('picks both diagonal halves, their exposed wall and the restored floor',()=>{
  const picker=new TerracePicker(grid),p=grid.center(tile);
  for(let turn=0;turn<4;turn++){
    const relief=r.preview(tile,'cut',turn)!;
    picker.sync(relief);
    for(const [i,face] of relief.faces(tile).entries()){
      const center=face.reduce<Vector3>((v,u)=>v.add(new Vector3(u.x,0,u.z)),new Vector3()).multiplyScalar(1/3);
      center.y=8;
      const hit=picker.hit(new Ray(center,new Vector3(0,-1,0)))!;
      expect(hit.tile).toEqual(tile);
      expect(hit.point.y).toBeCloseTo(i===0?stepHeight:0,10);
      if(i===1){
        center.y=stepHeight/2;
        const wall=picker.hit(new Ray(center,new Vector3(p.x,center.y,p.z).sub(center).normalize()))!;
        expect(wall.tile).toEqual(tile);
        expect(wall.point.distanceTo(new Vector3(p.x,center.y,p.z))).toBeLessThan(1e-8);
      }
    }
    picker.sync(r);
    expect(picker.hit(new Ray(new Vector3(p.x,8,p.z),new Vector3(0,-1,0)))?.point.y).toBeCloseTo(0);
  }
});

it('previews two real faces, changes the outline for a ramp and releases the overlay',()=>{
  const hover=new TerraceOverlay();
  try{
    for(const turn of [0,1,2,3]){
      hover.draw(view,tile,0xffdb7a,false,{op:'cut',turn});
      const triangles=hover.root.children.filter(o=>o.visible&&o instanceof Mesh) as Mesh[];
      expect(triangles).toHaveLength(2);
      expect(triangles.map(o=>o.geometry.drawRange.count)).toEqual([3,3]);
      const cap=triangles[0].geometry.getAttribute('position'),low=triangles[1].geometry.getAttribute('position');
      expect(cap.getY(0)-low.getY(0)).toBeCloseTo(stepHeight);
      const a=grid.cell(tile).points[turn];
      expect([cap.getX(0),cap.getZ(0)]).toEqual([a.x,a.z]);
      hover.draw(view,tile,0xffdb7a,false,{op:'ramp',turn});
      expect(hover.root.children.filter(o=>o.visible&&o instanceof Mesh)).toHaveLength(1);
      expect(triangles[0].geometry.drawRange.count).toBe(6);
    }
    hover.draw(view,undefined,0xffdb7a,false);
    expect(hover.root.visible).toBe(false);
  }finally{hover.dispose();}
  for(const dual of [false,true]){
    const lines=terraceLines(view,dual);
    expect(lines.getAttribute('position').count%2).toBe(0);
    expect(lines.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    lines.dispose();
  }
});
