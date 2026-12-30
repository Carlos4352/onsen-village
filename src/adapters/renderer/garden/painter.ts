import type {BufferGeometry} from 'three/webgpu';
import type {Batch,CoastAssets,ModelId} from '../coastAssets';

type Point=readonly [number,number,number];

/** Local metres, +Y up, +Z front. Batch poses apply YXZ rotations. */
export class GardenPainter {
  private readonly cos:number;
  private readonly sin:number;
  constructor(private readonly batch:Batch, readonly kit:CoastAssets,
    private readonly cx:number,private readonly cz:number,private readonly yaw:number,private readonly groundY=0) {
    this.cos=Math.cos(yaw);
    this.sin=Math.sin(yaw);
  }

  draw(shape:BufferGeometry,color:number,x:number,y:number,z:number,
    w=1,h=1,depth=1,ry=0,rz=0,rx=0) {
    this.batch.draw(shape,color,this.cx+x*this.cos+z*this.sin,this.groundY+y,this.cz+z*this.cos-x*this.sin,
      w,h,depth,this.yaw+ry,rz,rx);
  }
  box(color:number,x:number,y:number,z:number,w=1,h=1,depth=1,ry=0,rz=0,rx=0) {
    this.draw(this.kit.cube,color,x,y,z,w,h,depth,ry,rz,rx);
  }
  beam(color:number,[x,y,z]:Point,[u,v,w]:Point,diameter:number) {
    const dx=u-x,dy=v-y,dz=w-z;
    const length=Math.hypot(dx,dy,dz);
    if(!length)return;
    this.draw(this.kit.bar,color,(x+u)/2,(y+v)/2,(z+w)/2,diameter,length,diameter,
      Math.atan2(-dz,dx),-Math.atan2(Math.hypot(dx,dz),dy));
  }
  model(id:ModelId,baseY:number,scale:number,ry=0) {
    this.batch.model(id,this.cx,this.groundY+baseY,this.cz,this.yaw+ry,scale,scale,scale);
  }
}
