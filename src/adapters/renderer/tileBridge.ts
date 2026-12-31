import * as T from 'three/webgpu';
import {dot,gap,normal,offset,sub,unit,type GridCell,type IslandGrid} from '../../domain/quadGrid';
import type {BridgePlan,BridgeTile} from '../../domain/tileBridge';
import type {Vec2} from '../../domain/types';
import {Surface} from './coastMasonry';
import {bridgeOutline} from '../../domain/tileBridgeShape';
import {cedarMaterial} from './tileBridgeWood';

const cedar=[0xe1a572,0xe6ae7e,0xdca172,0xeaba87];
const okTint=0x73dfb1,badTint=0xf07360;

/** A single opaque batch. Open edges never receive opposing caps, double
 * posts or handrails. Nothing reaches across the water below the deck. */
class BridgeBatch extends Surface {
  constructor(private readonly grid:IslandGrid){super();}

  private post(p:Vec2,y:number,scale:number){
    const count=8;
    const ring=(h:number,r:number)=>Array.from({length:count},(_,i)=>{
      const a=Math.PI*(2*i+1)/count;
      return {x:p.x+r*scale*Math.cos(a),z:p.z+r*scale*Math.sin(a),h};
    });
    // Leave a 20 mm tenon below the deck. A flush cap would overlap
    // the deck soffit and flicker when looking up from the stream.
    let last=ring(-.155,.047);
    const base=last.map(v=>this.vertex(v,y+v.h,0x704432,v.x-p.x+.08,v.z-p.z+.08));
    for(let i=1;i<count-1;i++)this.indices.push(base[0],base[i],base[i+1]);
    const band=(h:number,r:number,color:number)=>{
      const next=ring(h,r);
      for(const [i,a] of last.entries()){
        const j=(i+1)%count,b=last[j],c=next[j],d=next[i];
        const at=(v:typeof a,t:number)=>this.vertex(v,y+v.h,color,v.h,t);
        this.quad(at(a,.06),at(b,.105),at(c,.105),at(d,.06));
      }
      last=next;
    };
    band(.545,.043,0x91583b);
    band(.575,.048,0x465457);
    band(.61,.048,0x465457);
    band(.63,.041,0xe4ad61);
    const cap=last.map(v=>this.vertex(v,y+v.h,0xe9ba77,v.x-p.x+.08,v.z-p.z+.08));
    for(let i=1;i<count-1;i++)this.indices.push(cap[0],cap[i+1],cap[i]);
  }

  /** A shallow, bevelled crosspiece separates the two plank directions. */
  private threshold(a:Vec2,b:Vec2,y:number,landing:boolean){
    const length=gap(a,b);
    if(length<.25)return;
    const axis=unit(sub(b,a)),side=normal(axis);
    const start=landing ? .022 : .028,end=length-start;
    const half=landing ? .042 : .023,center=landing?half:0;
    const point=(s:number,w:number)=>offset(offset(a,axis,s),side,center+w);
    const row=(w:number,h:number)=>{
      const v=.083+w,paint=landing?0xb77849:0xac7147;
      return [this.vertex(point(start,w),y+h,paint,start,v),this.vertex(point(end,w),y+h,paint,end,v)];
    };
    const rim=[row(-half,-.004),row(-half+.008,.009),row(half-.008,.009),row(half,-.004)];
    for(let i=1;i<rim.length;i++)this.quad(rim[i-1][0],rim[i-1][1],rim[i][1],rim[i][0]);
    for(const s of [start,end]){
      const cap=(w:number,h:number)=>this.vertex(point(s,w),y+h,0x995d39,w+.08,h+.08);
      const ends=[cap(-half,-.004),cap(-half+.008,.009),cap(half-.008,.009),cap(half,-.004)];
      if(s===end)ends.reverse();
      this.quad(ends[0],ends[1],ends[2],ends[3]);
    }
    for(const s of [start+.052,end-.052]){
      const head=this.vertex(point(s,0),y+.012,0x675f4f,.07,.08);
      const stud=Array.from({length:6},(_,i)=>{
        const angle=Math.PI*i/3;
        return this.vertex(point(s+.012*Math.cos(angle),.012*Math.sin(angle)),y+.0085,0x575548,.07+.01*Math.cos(angle),.08+.01*Math.sin(angle));
      });
      for(let i=0;i<stud.length;i++)this.indices.push(head,stud[(i+1)%stud.length],stud[i]);
    }
  }

  /** Rail ends disappear inside the two vertical posts. */
  private rail(a:Vec2,b:Vec2,y:number,width:number,h:number,color:number){
    const dist=gap(a,b);
    if(dist<.075)return;
    const axis=unit(sub(b,a)),side=normal(axis);
    const section=(s:number)=>{
      const center=offset(a,axis,s);
      return [[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>({
        p:offset(center,side,width*u/2),h:y+h*v/2,s,
      }));
    };
    const start=section(.01),end=section(dist-.01);
    for(const [i,p] of start.entries()){
      const j=(i+1)%4;
      const at=(v:typeof p,t:number)=>this.vertex(v.p,v.h,color,v.s,t);
      this.quad(at(p,.05),at(end[i],.05),at(end[j],.12),at(start[j],.12));
    }
  }

  tile(q:GridCell,t:BridgeTile,all:ReadonlyMap<number,BridgeTile>,tint?:number){
    const {center,corners,run}=bridgeOutline(q,t);
    const axis=normal(run),y=t.y,span=t.kind==='span',low=y-.135;
    const color=tint??cedar[t.id%cedar.length];
    const top=(p:Vec2,h:number,paint:number)=>this.vertex(p,h,paint,dot(axis,p),dot(run,p));
    const hub=top(center,y,color),bottom=top(center,low,0x8b573d);
    const upper=corners.map(v=>top(v.p,y,color)),lower=corners.map(v=>top(v.p,low,0x8b573d));
    // Coastal corner cuts can bring two successive posts within 75 mm.
    // Share the smaller section across the gate, regardless of ownership.
    const scale=corners.map(v=>q.fan?.boundary||v.gate!==undefined&&this.grid.cells[v.gate].fan?.boundary ? .7 : .92);
    for(const [i,v] of corners.entries()){
      const j=(i+1)%corners.length;
      this.indices.push(hub,upper[j],upper[i],bottom,lower[i],lower[j]);
      const neighbor=v.gate===undefined?undefined:all.get(v.gate);
      const owner=span&&(!neighbor||neighbor.kind==='end'||t.id<neighbor.id);
      if(owner)this.post(v.p,y,scale[i]);
      const a=v.p,b=corners[j].p,dist=gap(a,b);
      if(v.open&&!v.road){
        if(owner)this.threshold(a,b,y,false);
        continue;
      }
      if(!span&&(v.road&&v.open||t.links.length===1&&!t.roads.length&&v.gate==null&&corners[j].gate==null)){
        this.threshold(a,b,y,true);
      }
      const wall=(p:Vec2,h:number,s:number)=>this.vertex(p,h,tint??(span?0x965838:0x766051),s,.083+(h-(low+y)/2));
      this.quad(wall(a,low,0),wall(b,low,dist),wall(b,y,dist),wall(a,y,0));
      if(span){
        const k=Math.min(scale[i],scale[j]);
        this.rail(a,b,y+.505,.07*k,.068,0xa9603a);
        this.rail(a,b,y+.245,.044*k,.044,0x824326);
      }
    }
  }
}

export class TileBridgeRenderer {
  readonly root=new T.Group();
  private mesh?:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  private material?:T.MeshStandardMaterial;
  private signature='';

  constructor(private readonly grid:IslandGrid){
    this.root.name='庭园木桥';
  }

  update(plan:BridgePlan,preview?:BridgePlan) {
    const display=preview?.ok?preview:plan;
    const invalid=preview?.invalid??[];
    const signature=JSON.stringify([display.tiles,preview?plan.ids:[],invalid,preview?.rejected]);
    if(this.signature===signature)return;
    this.signature=signature;
    if(this.mesh){
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh=undefined;
    }
    if(!display.tiles.length&&!invalid.length)return;
    const pieces=new Map(display.tiles.map(t=>[t.id,t]));
    const saved=new Set(plan.ids);
    const batch=new BridgeBatch(this.grid);
    for(const t of pieces.values()){
      const tint=invalid.includes(t.id)?badTint:!saved.has(t.id)?okTint:undefined;
      batch.tile(this.grid.cells[t.id],t,pieces,tint);
    }
    for(const {id,y} of preview?.rejected??[]){
      if(pieces.has(id))continue;
      batch.tile(this.grid.cells[id],{id,kind:'end',y,links:[],roads:[],walkable:false},pieces,badTint);
    }
    if(!batch.indices.length)return;
    const material=this.material??=cedarMaterial();
    this.mesh=new T.Mesh(batch.geom(),material);
    this.mesh.name='庭园木桥 · 木板与栏杆';
    this.mesh.castShadow=this.mesh.receiveShadow=true;
    this.root.add(this.mesh);
  }

  dispose(){
    this.root.removeFromParent();
    this.root.clear();
    this.mesh?.geometry.dispose();
    this.material?.map?.dispose();
    this.material?.normalMap?.dispose();
    this.material?.roughnessMap?.dispose();
    this.material?.dispose();
    this.mesh=undefined;
    this.material=undefined;
    this.signature='';
  }
}
