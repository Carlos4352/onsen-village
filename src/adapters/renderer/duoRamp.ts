import {Color,Vector3} from 'three/webgpu';
import type {Ramp} from '../../domain/coastElevation';
import {offset,sub} from '../../domain/quadGrid';
import type {Vec2} from '../../domain/types';
import type {CornerBatch,MeshWriter,TurfLip} from './duoCorner';

/** Keep the very same radial triangles as the walking surface. A sloped
 * parcel contributes two of them to each of its surrounding junctions. */
export class RampDeck {
  private readonly vertices=new Map<Vec2,{height:number;normal:Vector3}>();
  private readonly center:Vec2;

  constructor({center,points,heights}:Ramp,centerY:number,clearance:number){
    this.center=center;
    const middle=new Vector3();
    this.vertices.set(center,{height:centerY,normal:middle});
    const arms=points.map((p,i)=>{
      const height=heights[i]-clearance;
      this.vertices.set(p,{height,normal:new Vector3()});
      return new Vector3(p.x-center.x,height-centerY,p.z-center.z);
    });
    // Area-weighted normals meet across spokes. Keep the broken slope
    // at each mouth readable by leaving the adjoining meadow horizontal.
    points.forEach((p,i)=>{
      const j=(i+1)%arms.length,face=new Vector3().crossVectors(arms[j],arms[i]);
      middle.add(face);
      this.vertices.get(p)!.normal.add(face);
      this.vertices.get(points[j])!.normal.add(face);
    });
    for(const v of this.vertices.values())v.normal.normalize();
  }

  height(p:Vec2){return this.vertices.get(p)!.height;}

  /** The ground next to a slope may have been dug through its flank.
   * Split both decks and the strip at one and the same intersection.
   * a -> b follows the positive XZ winding of the ramp. */
  join(edge:CornerBatch,a:Vec2,b:Vec2,floor:number,lip:TurfLip){
    const ha=this.height(a),hb=this.height(b);
    if(ha===floor&&hb===floor)return;
    if(ha>=floor&&hb>=floor)return edge.flank(a,b,ha,hb,floor,floor,lip);
    if(ha<=floor&&hb<=floor)return edge.flank(b,a,floor,floor,hb,ha,lip);
    const k=(floor-ha)/(hb-ha),p=offset(a,sub(b,a),k);
    const normal=this.vertices.get(a)!.normal.clone().lerp(this.vertices.get(b)!.normal,k).normalize();
    this.vertices.set(p,{height:floor,normal});
    this.join(edge,a,p,floor,lip);
    this.join(edge,p,b,floor,lip);
    return p;
  }

  cap(deck:MeshWriter,rim:Vec2[],tint:(p:Vec2)=>Color){
    const vertex=(p:Vec2)=>{
      const {height,normal:n}=this.vertices.get(p)!,length=Math.hypot(n.x,n.y);
      const color=tint(p);
      // A warm, trodden centre helps distinguish the usable pass even
      // when viewing a sunlit slope from above with the grid hidden.
      if(p===this.center)color.lerp(new Color(0xdaba68),.54);
      return deck.add(p,height,color,n.x,n.y,n.z,0,0,n.y/length,0,-1,-n.x/length);
    };
    const center=vertex(this.center),ids=rim.map(vertex);
    for(let i=1;i<ids.length;i++)deck.faces.push(center,ids[i],ids[i-1]);
  }
}
