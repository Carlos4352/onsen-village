import type {Ray} from 'three/webgpu';
import {baseY} from '../../domain/coastElevation';
import {pointInPolygon} from '../../domain/geometry';
import {cross,offset,sub,type GridCell,type IslandGrid} from '../../domain/quadGrid';
import type {Tile,Vec2} from '../../domain/types';

type Wall={tile:Tile;side:number;a:Vec2;edge:Vec2;lo:number;hi:number};

/** Keep a pit or pool selectable across repeated actions. Its pick surface
 * stays at the natural rim even as the floor and water move below it. */
export class CoastPicking {
  private readonly decks:[number,GridCell[]][];
  private readonly walls:Wall[]=[];
  constructor(private grid:IslandGrid,readonly elevations:readonly number[]=[]){
    const cells=new Map<number,GridCell[]>();
    for(const q of grid.cells){
      const hi=baseY(this,q.id);
      if(!cells.has(hi))cells.set(hi,[]);
      cells.get(hi)!.push(q);
      q.sides.forEach((peer,side)=>{
        const lo=baseY(this,peer);
        if(hi<=lo)return;
        const a=q.points[side],edge=sub(q.points[(side+1)%q.points.length],a);
        this.walls.push({tile:q.id,side,a,edge,lo,hi});
      });
    }
    this.decks=[...cells].sort(([a],[b])=>b-a);
  }
  pick({origin,direction}:Ray){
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
    // A near riser can hide a lower tile behind it. Test only the facing
    // side of each raised edge, assigning the hit to its upper parcel.
    for(const {tile,side,a,edge,lo,hi} of this.walls){
      const det=cross(direction,edge);
      if(det>=-1e-9)continue;
      const start=sub(a,origin),t=cross(start,edge)/det;
      if(t<0||t>=distance)continue;
      const y=origin.y+direction.y*t;
      if(y<lo||y>hi)continue;
      const u=cross(start,direction)/det;
      if(u<0||u>1)continue;
      hit={tile,side};distance=t;
    }
    return hit;
  }
}
