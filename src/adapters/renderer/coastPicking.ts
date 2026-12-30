import {Vector3,type Ray} from 'three/webgpu';
import {baseY,groundY,rampAt,type Ramp} from '../../domain/coastElevation';
import {pointInPolygon} from '../../domain/geometry';
import {cross,offset,sub,type GridCell,type IslandGrid} from '../../domain/quadGrid';
import type {Tile,Vec2} from '../../domain/types';

type Wall={tile:Tile;side:number;a:Vec2;edge:Vec2;lo:number;hi:number;lowEnd:number;highEnd:number};

/** Keep a pit or pool selectable across repeated actions. Its pick surface
 * stays at the natural rim even as the floor and water move below it. */
export class CoastPicking {
  private readonly decks:[number,GridCell[]][];
  private readonly walls:Wall[]=[];
  private readonly slopes:{tile:Tile;center:Vector3;ring:Vector3[]}[]=[];
  private readonly contact=new Vector3();
  constructor(private grid:IslandGrid,readonly elevations:readonly number[]=[],readonly ramps:readonly (Ramp|undefined)[]=[]){
    const cells=new Map<number,GridCell[]>();
    for(const q of grid.cells){
      const h=baseY(this,q.id),r=rampAt(this,q.id);
      if(r){
        this.slopes.push({tile:q.id,center:new Vector3(q.center.x,h,q.center.z),
          ring:r.points.map((p,i)=>new Vector3(p.x,r.heights[i],p.z))});
      }else{
        if(!cells.has(h))cells.set(h,[]);
        cells.get(h)!.push(q);
      }
      q.sides.forEach((peer,side)=>{
        const a=q.points[side],b=q.points[(side+1)%q.points.length];
        const lo=groundY(this,peer,a),hi=groundY(this,q.id,a);
        const lowEnd=groundY(this,peer,b),highEnd=groundY(this,q.id,b);
        if(hi<=lo+1e-7&&highEnd<=lowEnd+1e-7)return;
        this.walls.push({tile:q.id,side,a,edge:sub(b,a),lo,hi,lowEnd,highEnd});
      });
    }
    this.decks=[...cells].sort(([a],[b])=>b-a);
  }
  pick(ray:Ray){
    const {origin,direction}=ray;
    let distance=Infinity,hit:{tile:Tile;side:number}|undefined;
    if(direction.y<0)for(const [height,cells] of this.decks){
      const t=(height-origin.y)/direction.y;
      if(t<0)continue;
      const p=offset(origin,direction,t);
      const tile=cells.find(q=>pointInPolygon(p,q.points))?.id;
      if(!tile)continue;
      hit={tile,side:this.grid.sideAt(tile,p)};
      distance=t;
      break;
    }
    // A ramp can also face the camera when the eye ray is horizontal.
    for(const {tile,center,ring} of this.slopes)for(let i=0;i<ring.length;i++){
      const p=ray.intersectTriangle(center,ring[(i+1)%ring.length],ring[i],true,this.contact);
      if(!p)continue;
      const t=origin.distanceTo(p);
      if(t>=distance)continue;
      hit={tile,side:this.grid.sideAt(tile,p)};distance=t;
    }
    // The side of a ramp has a tapering top or bottom. Interpolate both
    // along the edge rather than blocking a full rectangle at its foot.
    for(const {tile,side,a,edge,lo,hi,lowEnd,highEnd} of this.walls){
      const det=cross(direction,edge);
      if(det>=-1e-9)continue;
      const start=sub(a,origin),t=cross(start,edge)/det;
      if(t<0||t>=distance)continue;
      const u=cross(start,direction)/det;
      if(u<0||u>1)continue;
      const y=origin.y+direction.y*t;
      if(y<lo+u*(lowEnd-lo)||y>hi+u*(highEnd-hi))continue;
      hit={tile,side};distance=t;
    }
    // Preserve the actual contact when the camera height changes. The
    // centre of an incline can be 40 cm above or below the aimed point.
    if(hit){
      const at=offset(origin,direction,distance);
      return {...hit,point:{...at,y:origin.y+direction.y*distance}};
    }
  }
}
