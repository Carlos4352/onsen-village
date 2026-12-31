import * as T from 'three/webgpu';
import {cross,dot,gap,offset,sub,unit} from '../../domain/quadGrid';
import type {Vec2} from '../../domain/types';

/** A strip runs with the upper surface on the left in XZ. Neighbouring
 * patches share the same port object. Only a free end may taper to a pin. */
type Grade={top:number;base:number;rim?:Vec2;normal?:T.Vector3};
export type Port={at:Vec2;out:Vec2;pin?:boolean;width?:number;floor?:number;grade?:Grade};
export const right=({x,z}:Vec2)=>({x:z,z:-x});
const turn=({x,z}:Vec2,a:number)=>({x:x*Math.cos(a)-z*Math.sin(a),z:x*Math.sin(a)+z*Math.cos(a)});
export const port=(at:Vec2,towards:Vec2,pin=false):Port=>({at,out:right(unit(towards)),pin});

export function fitBend(a:Port,c:Vec2,b:Port,limit=.32) {
  const u=unit(sub(c,a.at)),v=unit(sub(b.at,c));
  const angle=Math.atan2(cross(u,v),dot(u,v));
  if(Math.abs(angle)<.16)return [a,b];
  const k=Math.tan(Math.abs(angle)/2);
  const reach=Math.min(gap(a.at,c),gap(c,b.at))/k;
  // Leave enough straight run for the port tangent to change direction.
  // Otherwise the outside of the grass lip can fold behind its own seam.
  const available=(p:Port,t:Vec2)=>{
    const length=gap(p.at,c);
    return Math.max(.35*length,length-.025-.115*gap(p.out,right(t)))/k;
  };
  const radius=Math.min(limit,available(a,u),available(b,v),
    (a.pin||b.pin)?.44*reach:Math.max(.685*reach,Math.min(.115,.85*reach)));
  const trim=radius*k,signed=Math.sign(angle)*radius;
  const first=port(offset(c,u,-trim),u),last=port(offset(c,v,trim),v);
  // Constrain the overhang on a very short coastal arc. Endpoints a/b
  // retain their full cross-section and still match the next module.
  const width=Math.min(1,radius/.13);
  first.width=last.width=width;
  const center=offset(first.at,first.out,-signed);
  const arc=(j:number)=>{
    const out=turn(first.out,angle*j/3);
    return {at:offset(center,out,signed),out,width};
  };
  return [a,first,arc(1),arc(2),last,b];
}

type Vertex={joint:number;depth:number;dy:number;radial:number;ny:number;u:number;v:number;rgb:T.Color};
type Tint=(p:Vec2)=>T.Color;

/** Decode the approved, single 9-control rig once. Six vertical profiles,
 * one flat centre and two rock controls. The cap can be clipped/merged
 * with the rest of a plateau without adding a second asset. */
export class DuoCorner {
  readonly vertices:readonly Vertex[];
  readonly faces:readonly number[];
  readonly inset:number;
  constructor(g:T.BufferGeometry){
    const p=g.getAttribute('position'),n=g.getAttribute('normal'),joint=g.getAttribute('skinIndex');
    const color=g.getAttribute('color'),uv=g.getAttribute('uv');
    if(p.count!==45||!joint||!color||!uv||!n||g.index?.count!==177)
      throw Error('草岩角件缺少九点绑定或截面数据');
    this.faces=Array.from(g.index.array);
    this.vertices=Array.from({length:p.count},(_,i)=>{
      const id=joint.getX(i),axis=id===6?0:id>=7?id-5:id;
      const base=30+axis;
      const dir={x:n.getX(base),z:n.getZ(base)};
      const radial=i===44?0:dot(dir,{x:n.getX(i),z:n.getZ(i)});
      const d=dot(dir,{x:p.getX(i)-p.getX(base),z:p.getZ(i)-p.getZ(base)});
      // Quantise the local offsets, never the world position. Both ends
      // of a rotated Float32 rest mesh must produce identical port values.
      return {joint:id,depth:Math.round(d*1e6)/1e6,dy:Math.round((p.getY(44)-p.getY(i))*1e6)/1e6,
        ny:n.getY(i),radial,u:uv.getX(i),v:uv.getY(i),rgb:new T.Color().fromBufferAttribute(color,i)};
    });
    this.inset=this.vertices[0].depth;
  }
}

export class MeshWriter {
  readonly positions:number[]=[];
  protected readonly colors:number[]=[];
  private readonly normals:number[]=[];
  private readonly tangent:number[]=[];
  private readonly uv:number[]=[];
  protected readonly world:number[]=[];
  readonly faces:number[]=[];
  add(p:Vec2,h:number,c:T.Color,nx=0,ny=1,nz=0,u=0,v=0,tx=1,tz=0,w=-1,ty=0){
    const id=this.positions.length/3;
    this.positions.push(p.x,h,p.z);
    this.colors.push(c.r,c.g,c.b);
    this.normals.push(nx,ny,nz);
    this.tangent.push(tx,ty,tz,w);
    this.uv.push(u,v);
    this.world.push(p.x/1.35,p.z/1.35);
    return id;
  }
  /** The deck and the uppermost edge sample the very same world-X tangent. */
  top(p:Vec2,h:number,c:T.Color,n?:T.Vector3,u=0,v=0){
    if(!n)return this.add(p,h,c,0,1,0,u,v);
    const length=Math.hypot(n.x,n.y);
    return this.add(p,h,c,n.x,n.y,n.z,u,v,n.y/length,0,-1,-n.x/length);
  }
  protected readonly channels=[
    [this.positions,3,'position'],[this.colors,3,'color'],[this.normals,3,'normal'],
    [this.tangent,4,'tangent'],[this.uv,2,'uv'],[this.world,2,'uv1'],
  ] as const;
  /** A second finish can share the fitted vertex buffer, tangents and both UV sets. */
  geometry(second?:readonly number[]){
    const g=new T.BufferGeometry();
    for(const [array,size,name] of this.channels)g.setAttribute(name,new T.Float32BufferAttribute(array,size));
    if(second?.length){
      g.setIndex(this.faces.concat(second));
      g.addGroup(0,this.faces.length,0);
      g.addGroup(this.faces.length,second.length,1);
    }else g.setIndex(this.faces);
    return g;
  }
}

export type Rim={upper:Vec2[];lower:Vec2[]};
export const crest=(p:Port,d:number)=>p.pin?p.at:offset(p.at,p.out,d*(p.width??1));

/** Batch exposed strips from one mesh. No per-cell GLB, rig, material or
 * scene node. Buried faces, end caps and bottom faces are never emitted. */
export class CornerBatch extends MeshWriter {
  convex=0;
  concave=0;
  strips=0;
  private readonly runs:{first:number;start:Vec2;end:Vec2;hi:number;last:number;length:number;points:[number,number][]}[]=[];

  // Grass uses world XZ. Stone uses metres along the connected run and Y.
  // Close a circuit with an integer number of repeats at its last port.
  private unwrap(){
    // The two ends of an incline have different heights. Several
    // unrelated rock courses may also start at the same XZ junction.
    const from=new Map<Vec2,Map<number,number>>();
    for(const [i,r] of this.runs.entries()){
      const levels=from.get(r.start)??new Map<number,number>();
      levels.set(r.hi,i);from.set(r.start,levels);
    }
    const following=this.runs.map(r=>from.get(r.end)?.get(r.last));
    const ends=new Set(following);
    const seen=new Set<number>();
    const chain=(first:number)=>{
      const ids:number[]=[];
      let i:number|undefined=first,length=0;
      while(i!==undefined&&!seen.has(i)){
        const r:typeof this.runs[number]=this.runs[i];seen.add(i);ids.push(i);length+=r.length;
        i=following[i];
      }
      const scale=i===first?Math.max(1,Math.round(length/1.3))/length:1/1.3;
      let cursor=0;
      for(const [order,id] of ids.entries()){
        const r=this.runs[id];
        if(this.showPieces){
          // The closing piece must be distinguishable from the first.
          // Colour the actual vertex range, including any fitted cap.
          const palette=[0xf7bb64,0x62d6c4,0xfa8874,0x87b6ff,0xda98ec];
          const k=order%palette.length;
          const c=new T.Color(palette[k===0&&order>0&&order===ids.length-1?2:k]);
          const stop=this.runs[id+1]?.first??this.positions.length/3;
          for(let v=r.first*3;v<stop*3;v+=3){
            this.colors[v]=c.r;this.colors[v+1]=c.g;this.colors[v+2]=c.b;
          }
        }
        for(const [j,u] of r.points){
          this.world[j*2]=(cursor+u)*scale;
          this.world[j*2+1]=-this.positions[j*3+1]/1.3;
        }
        cursor+=r.length;
      }
    };
    this.runs.forEach((_,i)=>{if(!ends.has(i))chain(i);});
    this.runs.forEach((_,i)=>{if(!seen.has(i))chain(i);});
  }
  // Splitting a vertical terminal is necessary only where a third height
  // ends on it. Do not add courses along the rest of a straight wall.
  private readonly ends=new Map<Vec2,number[]>();
  private splitEnds(){
    const spans=new Map<number,number[]>();
    for(const ids of this.ends.values()){
      if(ids.length<4)continue;
      const levels=[...new Set(ids.map(i=>this.positions[i*3+1]))].sort((a,b)=>a-b);
      if(levels.length===2)continue;
      for(const id of ids)spans.set(id,levels);
    }
    if(!spans.size)return;
    const count=this.faces.length;
    for(let k=0;k<count;k+=3){
      for(let j=0;j<3;j++){
        const a=this.faces[k+j],b=this.faces[k+(j+1)%3],c=this.faces[k+(j+2)%3];
        const levels=spans.get(a);
        if(!levels||levels!==spans.get(b))continue;
        const y=this.positions[a*3+1],dy=this.positions[b*3+1]-y;
        const fractions=levels.map(h=>(h-y)/dy).filter(t=>t>0&&t<1).sort((x,y)=>x-y);
        if(!fractions.length)continue;
        let prev=a;
        for(const t of fractions){
          const id=this.positions.length/3;
          for(const [data,size] of this.channels)for(let i=0;i<size;i++)
            data.push(data[a*size+i]*(1-t)+data[b*size+i]*t);
          this.faces.push(prev,id,c);prev=id;
        }
        this.faces[k+j]=prev;
        break;
      }
    }
  }
  override geometry(){this.unwrap();this.splitEnds();return super.geometry();}
  constructor(readonly template:DuoCorner,private readonly showPieces=false){super();}
  draw(rails:Port[],hi:number,floor:number|number[],grass:boolean|((p:Vec2)=>boolean),tint:Tint,salt:number,coast=false,cap?:Vec2):Rim {
    const {vertices,faces,inset}=this.template;
    const lower=rails.map(s=>s.at);
    const full=rails.length===6;
    const beds=Array.isArray(floor)?floor:rails.slice(1).map(()=>floor);
    const lo=Math.max(...beds);
    // Three 25 cm digs in an 80 cm rise leave only 5 cm of wall. Shrink
    // the full cross-section there, with an identical scale at both ports
    // of a join, so the rock course cannot turn inside out.
    const scales=rails.map((s,i)=>{
      const bottom=s.floor??(i===0?beds[0]:i===rails.length-1?beds.at(-1)!:lo);
      return Math.min(1,5*(s.grade?s.grade.top-s.grade.base:hi-bottom));
    });
    const upper=rails.map((s,i)=>s.grade?.rim??crest(s,inset*scales[i]));
    const split=(k:number)=>k>0&&k<beds.length&&beds[k-1]!==beds[k];
    const run=[0],points:[number,number][]=[];
    for(let i=1;i<lower.length;i++)run.push(run[i-1]+gap(lower[i-1],lower[i]));
    const first=this.positions.length/3;
    this.runs.push({first,start:lower[0],end:lower.at(-1)!,hi:rails[0].grade?.top??hi,
      last:rails.at(-1)!.grade?.top??hi,length:run.at(-1)!,points});
    const put=(i:number,station:number,base=beds[Math.min(station,beds.length-1)])=>{
      const src=vertices[i],s=rails[station],normal=s.pin&&i<30?rails[station===0?1:station-1].out:s.out;
      const rock=i>=30,control=i===42||i===43;
      const relief=control&&!split(station)?Math.min(1,(hi-lo)/.75,gap(lower[2],lower[3])/.15):0;
      const scale=scales[station];
      const depth=control?vertices[(salt&1)?85-i:i].depth*relief:src.depth*scale;
      const top=s.grade?.top??hi;
      const h=s.pin&&i<36?top:i>=36?(control?(top-.15*scale+(s.grade?.base??lo))*.5:s.grade?.base??base):top-src.dy*scale;
      const point=src.dy===0?upper[station]:crest(s,depth);
      const color=rock?src.rgb.clone():tint(upper[station]);
      if(control){
        // Blend out the bright facets with their relief on shallow bends.
        color.copy(vertices[30].rgb).lerp(vertices[36].rgb,.5).lerp(src.rgb,.60*relief);
      }
      if(!rock){
        const anchor=vertices[0].rgb;
        color.multiply(new T.Color(src.rgb.r/anchor.r,src.rgb.g/anchor.g,src.rgb.b/anchor.b));
        const turf=typeof grass==='boolean'?grass:grass(upper[station]);
        if(turf&&src.dy>0)color.multiplyScalar(1+.33*Math.sin(src.dy*Math.PI/.15));
        if(!turf&&src.dy>0)color.lerp(new T.Color(0x855f47),src.dy/.15);
      }else if(coast&&i>=36)color.multiplyScalar(.83);
      const {radial,ny:vertical}=src;
      if(rock&&(station===0||station===rails.length-1||split(station))){
        const end=this.ends.get(s.at)??[];
        end.push(this.positions.length/3);this.ends.set(s.at,end);
      }
      if(rock){
        points.push([this.positions.length/3,run[station]]);
        color.multiplyScalar(1.15);
      }
      if(src.dy===0){
        this.top(point,h,color,s.grade?.normal,src.u,src.v);
        return;
      }
      this.add(point,h,color,normal.x*radial,vertical,normal.z*radial,
        src.u,src.v,-normal.z,normal.x,1);
    };
    if(full){
      const a=lower[0],b=lower[1],c=lower[4];
      if(cross(sub(b,a),sub(c,b))>0)this.convex++;else this.concave++;
      for(let i=0;i<44;i++){
        const j=vertices[i].joint;
        put(i,j>=7?j-5:j);
      }
      if(cap)this.add(cap,hi,tint(cap));
      // A third floor can end under an uninterrupted grass lip. Duplicate
      // just the foot of the crossing column, then stitch its plumb seam.
      const incoming=new Map<number,number>();
      for(const k of [2,3])if(split(k)){
        incoming.set(36+k,this.positions.length/3);
        put(36+k,k,beds[k-1]);
      }
      const station=(i:number)=>i>=42?i-40:i%6;
      for(let i=0;i<(cap?faces.length:faces.length-15);i+=3){
        const a=faces[i],b=faces[i+1],d=faces[i+2];
        if(a<24&&((a%6===0&&rails[0].pin)||(a%6===5&&rails[5].pin)))continue;
        // An excavated neighbour can cross the incline at either end.
        // A zero-height terminal leaves only the opposite rock triangle.
        if((a===30||a===35)&&scales[a-30]===0)continue;
        if(incoming.size&&a>=30&&a<44){
          const side=Math.min(station(a),station(b),station(d));
          for(const id of [a,b,d])this.faces.push(station(id)>side?(incoming.get(id)??first+id):first+id);
        }else this.faces.push(first+a,first+b,first+d);
      }
    }else{
      // Only two terminals. Four profile quads plus one unbroken rock quad.
      this.strips++;
      const rock=rails.map(s=>!s.grade||s.grade.top>s.grade.base);
      for(let j=0;j<7;j++){
        put(j*6,0);put(j*6+5,1);
        if(j===4||j===6)continue;
        const k=first+j*2;
        if(j===5?rock[0]:!rails[0].pin)this.faces.push(k,k+1,k+2);
        if(j===5?rock[1]:!rails[1].pin)this.faces.push(k+1,k+3,k+2);
      }
    }
    return {upper,lower};
  }
}
