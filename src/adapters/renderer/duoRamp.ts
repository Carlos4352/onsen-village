import {Color,Vector3} from 'three/webgpu';
import type {Ramp} from '../../domain/coastElevation';
import {cross,gap,offset,sub,unit} from '../../domain/quadGrid';
import type {Vec2} from '../../domain/types';
import {crest,port,type CornerBatch,type MeshWriter,type Port} from './duoCorner';

type Vertex={height:number;normal:Vector3;mouth?:boolean};
type Tint=(p:Vec2)=>Color;
type Neighbour={floor:number;grass:boolean;tint:Tint};
const up=new Vector3(0,1,0);

/** Keep the radial triangles of the walking surface. Insertions on spokes
 * and shared edges always interpolate their two existing endpoints. */
export class RampDeck {
  private readonly vertices=new Map<Vec2,Vertex>();
  private readonly contacts=new Set<Vec2>();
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
    points.forEach((p,i)=>{
      const j=(i+1)%arms.length,face=new Vector3().crossVectors(arms[j],arms[i]);
      const a=this.vertices.get(p)!,b=this.vertices.get(points[j])!;
      middle.add(face);a.normal.add(face);b.normal.add(face);
      if(heights[i]===heights[j])a.mouth=b.mouth=true;
    });
    for(const v of this.vertices.values())v.normal.normalize();
  }

  height(p:Vec2){return this.vertices.get(p)!.height;}

  crossing(a:Vec2,b:Vec2,floor:number){
    const da=this.height(a)-floor,db=this.height(b)-floor;
    if(da*db>=0)return;
    const p=this.between(a,b,da/(da-db),floor);
    this.contacts.add(p);
    return p;
  }

  isContact(p:Vec2){return this.contacts.has(p);}

  private between(a:Vec2,b:Vec2,k:number,y?:number,p=offset(a,sub(b,a),k)){
    const from=this.vertices.get(a)!,to=this.vertices.get(b)!;
    this.vertices.set(p,{height:y??from.height+(to.height-from.height)*k,
      normal:from.normal.clone().lerp(to.normal,k).normalize(),
      mouth:from.mouth&&to.mouth&&from.height===to.height});
    return p;
  }

  /** Set the upper crease back along its spoke. Moving straight across
   * the edge would leave the centre fan and change its picking height. */
  private section(s:Port,base:number){
    const at=s.at,height=this.height(at);
    if(s.grade?.rim){
      this.vertices.set(s.grade.rim,this.vertices.get(at)!);
      return s;
    }
    const inset=Math.min(.08*(s.width??.85),(height-base)*.28);
    const rim=s.pin?at:this.between(at,this.center,Math.min(.2,inset/gap(at,this.center)));
    const {height:top,normal,mouth}=this.vertices.get(rim)!;
    return {...s,grade:{top,base,rim,normal:mouth?up:normal}};
  }

  /** An inside or outside turn crosses one sloped and one level side.
   * Keep the shared sector centre and fill the crescent between its two
   * cut points with the same grade as the turning grass or rock foot. */
  bend(edge:CornerBatch,deck:MeshWriter,c:Vec2,rails:Port[],fromStart:boolean,raised:boolean,
    top:number,base:number,tint:Tint,flat:Tint,turf:boolean,salt:number){
    const [a,b,d,e,f,g]=fromStart?rails:rails.slice().reverse();
    const y=this.height(a.at);
    if((!a.pin&&(raised?y-base:top-y)<.025)||gap(a.at,b.at)<.045||gap(b.at,c)<.05)return;
    this.between(a.at,c,gap(a.at,b.at)/gap(a.at,c),undefined,b.at);
    const section=(s:Port,width:number):Port=>raised?this.section({...s,width},base):
      {...s,width,grade:{top,base:this.height(s.at)}};
    const crease=(s:Port)=>raised?s.grade!.rim!:s.at;
    const first=section(a,.85);
    // A concave bend turns the inset towards C. Narrow just the curved
    // part on short or acute corners, never the two shared end ports.
    for(const factor of [1,.5,.25]){
      const width=raised?Math.min(.85,2.3*gap(c,b.at))*factor:b.width??1;
      const second=section(b,width),start=this.vertices.get(crease(second))!;
      const at=(s:Port)=>raised?crest({...s,width},edge.template.inset):s.at;
      const axis=sub(at(f),c),area=cross(sub(crease(second),c),axis);
      if(Math.abs(area)<1e-5)continue;
      // All three triangles lie on the plane through C and the two
      // cut points, even where the arc passes very close to C.
      const corner=(s:Port):Port=>{
        const p=at(s),k=cross(sub(p,c),axis)/area;
        const height=this.height(c)+(start.height-this.height(c))*k;
        const normal=up.clone().lerp(start.normal,k).normalize();
        this.vertices.set(p,{height,normal});
        return {...s,width,grade:raised?{top:height,base,rim:p,normal}:{top,base:height}};
      };
      const curve=[second,corner(d),corner(e),corner(f)];
      const patch=curve.map(crease);
      if(raised!==fromStart)patch.reverse();
      if(patch.some((p,i)=>i&&cross(sub(patch[i-1],c),sub(p,c))<1e-5))continue;
      const path=[first,...curve,g];
      const paint=(p:Vec2)=>raised&&this.vertices.has(p)?tint(p):flat(p);
      const rims=edge.draw(fromStart?path:path.reverse(),top,base,turf,paint,salt);
      const hub=deck.top(c,this.height(c),tint(c));
      const ids=patch.map(p=>{
        const v=this.vertices.get(p)!;
        return deck.top(p,v.height,tint(p),v.normal);
      });
      for(let i=1;i<ids.length;i++)deck.faces.push(hub,ids[i],ids[i-1]);
      return rims;
    }
  }

  /** The inset at a continuous shoulder crosses one original radial edge.
   * Split at that edge so even the last centimetres lie on the picking fan. */
  private spoke(a:Port,b:Port,base:number){
    const c=b.at,p=b.grade!.rim!,d=sub(a.grade!.rim!,p),arm=sub(this.center,c);
    const det=cross(d,arm),ratio=cross(sub(c,p),arm)/det,t=cross(sub(c,p),d)/det;
    if(!(ratio>0&&ratio<1&&t>0&&t<1))return;
    const rim=this.between(c,this.center,t),vertex=this.vertices.get(rim)!;
    const at=offset(c,sub(a.at,c),ratio),out=unit(offset(b.out,sub(a.out,b.out),ratio));
    return {at,out,width:.85,grade:{top:vertex.height,base,rim,normal:vertex.normal}};
  }

  /** Both strips are returned from the edge midpoint to the junction.
   * A shovel cut can swap the upper and lower owner inside this interval. */
  join(edge:CornerBatch,m:Vec2,c:Vec2,left:boolean,mid:Port,tip:Port|undefined,tint:Tint,flat:Neighbour){
    const {floor}=flat,a=this.height(m)-floor,b=this.height(c)-floor;
    if(a===0&&b===0)return {slope:[m,c],bank:[m,c]};
    const slope:Vec2[]=[],bank:Vec2[]=[];
    const points=[m,c],length=gap(c,m);
    const cut=this.crossing(m,c,floor);
    if(cut)points.splice(1,0,cut);
    else if(!tip&&length>.24&&Math.max(Math.abs(a),Math.abs(b))>.14){
      // Hold the shoulder until the last few centimetres of a free end.
      points.splice(1,0,this.between(m,c,1-Math.min(.42,.14/length)));
    }
    for(let i=0;i+1<points.length;i++){
      const u=points[i],v=points[i+1];
      const raised=this.height(u)+this.height(v)>2*floor;
      const forward=raised===left,run=forward?sub(c,m):sub(m,c);
      const sample=(p:Vec2)=>{
        const d=this.height(p)-floor;
        const rail=p===m?mid:p===c&&tip?tip:port(p,run,p===c||Math.abs(d)<.012);
        const s={...rail,width:rail.width??.85,pin:rail.pin||Math.abs(d)<.012};
        return raised?this.section(s,floor):{...s,grade:s.grade??{top:floor,base:this.height(p)}};
      };
      const stations:Port[]=[sample(u),sample(v)];
      if(raised&&v===c&&tip?.grade?.rim){
        const split=this.spoke(stations[0],stations[1],floor);
        if(split)stations.splice(1,0,split);
      }
      for(let j=1;j<stations.length;j++){
        const path=stations.slice(j-1,j+1);
        const {upper,lower}=edge.draw(forward?path:path.reverse(),floor,floor,raised||flat.grass,raised?tint:flat.tint,0);
        if(!forward){upper.reverse();lower.reverse();}
        const skip=slope.length?1:0;
        slope.push(...(raised?upper:lower).slice(skip));
        bank.push(...(raised?lower:upper).slice(skip));
      }
    }
    return {slope,bank};
  }

  cap(deck:MeshWriter,rim:Vec2[],tint:Tint){
    const center=this.center,v=this.vertices.get(center)!;
    const worn=tint(center).lerp(new Color(0xdaba68),.4);
    const hub=deck.top(center,v.height,worn,v.normal);
    const ids=rim.map(p=>{
      const {height,normal,mouth}=this.vertices.get(p)!,c=tint(p);
      const edge=deck.top(p,height,c,mouth?up:normal);
      if(!mouth)return {edge,inner:edge};
      // Keep the geometric fold. Ease only the shading in the first
      // 12 cm of the slope, leaving the level meadow completely level.
      const k=Math.min(.3,.12/gap(center,p));
      const q=offset(p,sub(center,p),k),y=height+(v.height-height)*k;
      const inner=deck.top(q,y,c.lerp(worn,k),normal.clone().lerp(v.normal,k).normalize());
      return {edge,inner};
    });
    for(let i=1;i<ids.length;i++){
      const a=ids[i-1],b=ids[i];
      deck.faces.push(hub,b.inner,a.inner);
      if(a.inner!==a.edge)deck.faces.push(a.inner,b.inner,a.edge);
      if(b.inner!==b.edge)deck.faces.push(a.edge,b.inner,b.edge);
    }
  }
}
