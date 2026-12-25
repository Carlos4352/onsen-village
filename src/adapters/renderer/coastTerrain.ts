import * as T from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import {bindSquare,mapSquare} from '../../domain/quadCage';
import {gap,mid,normal,offset,sub,unit,type Quad} from '../../domain/quadGrid';
import {fitPoint,type Piece} from '../../domain/quadFit';
import {key,same,tangent,variation} from '../../domain/tilemap';
import type {Vec2} from '../../domain/types';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import {DualGroundTemplate,type GroundPaint} from './coastDual';
import type {DualKind} from '../../domain/dualGrid';

// Template coordinates are independent of paint UVs. All transforms below run on a topology edit.
class Surface {
  readonly pos:number[]=[];
  readonly indices:number[]=[];
  readonly tint:number[]=[];
  vertex(p:Vec2,h:number,color:number,brightness=1){
    const i=this.pos.length/3;
    this.pos.push(p.x,h,p.z);
    const c=new T.Color(color).multiplyScalar(brightness);
    this.tint.push(c.r,c.g,c.b);
    return i;
  }
  quad(a:number,b:number,c:number,d:number){this.indices.push(a,c,b,a,d,c);}
  top(points:readonly Vec2[],y:number,color:number,tip=color){
    const corners=points.map((pt,i)=>this.vertex(pt,y,i===0?tip:color));
    this.quad(corners[0],corners[1],corners[2],corners[3]);
  }
  wall(a:Vec2,b:Vec2,lo:number,hi:number,base:number,tip:number){
    const bottomA=this.vertex(a,lo,base),bottomB=this.vertex(b,lo,base);
    const topA=this.vertex(a,hi,tip),topB=this.vertex(b,hi,tip);
    this.quad(bottomA,bottomB,topB,topA);
  }
  geom(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.tint,3));
    g.setIndex(this.indices);g.computeVertexNormals();
    return g;
  }
}

// The two ends of a bank can belong to different dual pieces. Keep the
// structural section fixed and select its stone crown on each half-edge.
const crowns:Partial<Record<DualKind,{scale:number;moss:number;stone:number}>>={
  tip:{scale:1.16,moss:.49,stone:0x716c60},
  bank:{scale:1,moss:.68,stone:0x686967},
  inlet:{scale:.79,moss:.34,stone:0x505f55},
  split:{scale:.62,moss:.88,stone:0x585a59},
};

class FittedStone extends Surface {
  private readonly uv:number[]=[];
  private material?:T.Material|T.Material[];
  add(kit:CoastAssets,piece:Piece) {
    if(piece.part==='steps'||piece.part==='ladder')return;
    const src=kit.parts(('bank_'+piece.part) as 'bank_straight'|'bank_concave'|'bank_convex')[0];
    this.material??=src.material;
    const g=src.geometry,pos=g.getAttribute('position'),uv=g.getAttribute('uv');
    const local=new T.Vector3(),start=this.pos.length/3;
    for(let n=0;n<pos.count;n++){
      local.fromBufferAttribute(pos,n).applyMatrix4(src.relative);
      const p=fitPoint(piece,local.x,local.z);
      this.pos.push(p.x,local.y,p.z);this.uv.push(uv.getX(n),uv.getY(n));
    }
    for(let i=0;i<(g.index?.count??pos.count);i++)this.indices.push(start+(g.index?g.index.getX(i):i));
  }
  mesh(){
    if(!this.material)return;
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    geom.setIndex(this.indices);geom.computeVertexNormals();
    return new T.Mesh(geom,this.material);
  }
}

// A four-sided center and one non-overlapping trapezoid per active side.
// Two faces meet at the same 60 cm opening even when their centers do not line up.
function pavedPath(road:Surface,q:Quad,view:CoastView,mask:number,salt:number) {
  const hub=q.points.map(p=>offset(q.center,sub(p,q.center),.47));
  const colors=[0xd2b992,0xbda37f,0xb9a58a,0xd6c09d];
  function flag(p:readonly Vec2[],col:number) {
    const border=p.map(a=>road.vertex(a,-.031,0x675744));
    const ring=(inset:number,height:number,tint:number)=>squareRing(inset).map(w=>
      road.vertex(mapSquare(w,p),height,col,tint));
    const bottom=ring(.018,.005,.65),crown=ring(.055,.02,1);
    for(let j=0;j<4;j++){
      const next=(j+1)%4;
      road.quad(border[j],border[next],bottom[next],bottom[j]);
      road.quad(bottom[j],bottom[next],crown[next],crown[j]);
    }
    road.quad(crown[0],crown[1],crown[2],crown[3]);
  }
  const squareRing=(inset:number)=>[bindSquare(inset,inset),bindSquare(1-inset,inset),
    bindSquare(1-inset,1-inset),bindSquare(inset,1-inset)];
  flag(hub,same(q.id,view.station)?0xc66a40:colors[salt%4]);
  for(let i=0;i<4;i++){
    if(!(mask&1<<i))continue;
    const j=(i+1)%4,dir=unit(sub(q.points[j],q.points[i]));
    const end=roadEnd(view,q,i),begin=mid(hub[i],hub[j]);
    if(gap(begin,end)<.048)continue;
    const a=offset(end,dir,-.3),b=offset(end,dir,.3);
    const p=[a,b,hub[j],hub[i]];
    if(gap(begin,end)<.23){flag(p,colors[(salt+i+1)%4]);continue;}
    const split1=offset(a,dir,i%2?.235:.365);
    const split2=mapSquare(bindSquare(i%2?.44:.56,1),p);
    flag([a,split1,split2,hub[i]],colors[(salt+i+1)%4]);
    flag([split1,b,hub[j],split2],colors[(salt+i+2)%4]);
  }
}

export function roadEnd(view:CoastView,q:Quad,side:number) {
  const dry=q.id,across=q.sides[side];
  const door=view.pools.find(p=>p.door&&across&&same(p.door.water,across)&&same(p.door.dry,dry))?.door;
  return door?offset(door.slot,normal(tangent(door)),-.29):mid(q.points[side],q.points[(side+1)%4]);
}

export class CoastTerrain {
  readonly root=new T.Group();
  private readonly fixed=new T.Group();
  private readonly surfaces=new T.Group();
  private readonly waters=new Map<string,T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>>();
  private readonly ground=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,flatShading:true,roughness:1});
  private grass:T.MeshStandardMaterial;
  private readonly template:DualGroundTemplate;
  private revision=-1;
  constructor(private kit:CoastAssets){
    const paint=kit.parts('ground')[0].material as T.MeshStandardMaterial;
    this.template=new DualGroundTemplate(kit.parts('ground')[0].geometry);
    this.grass=new T.MeshStandardMaterial({map:paint.map,vertexColors:true,roughness:.95});
    this.root.add(this.fixed,this.surfaces);
  }
  update(view:CoastView){
    if(this.revision!==view.revision){this.rebuild(view);this.revision=view.revision;}
    for(const p of view.pools){
      const water=this.waters.get(p.id)!;
      water.visible=p.volume>0;
      water.position.y=-.5+p.volume/(1000*p.shape.areaM2);
      water.material.color.set(p.waste?0x6b8541:0x43babc).lerp(new T.Color(0x46863c),1-p.quality/100);
    }
  }
  private rebuild(view:CoastView){
    this.clear();
    const kit=this.kit,batch=new Batch(kit),terrain=new Surface(),paving=new Surface(),banks=new FittedStone();
    const paint=new Map<string,GroundPaint>();
    const holes=new Map(view.holes.map(t=>[key(t),t.height]));
    const water=new Map(view.pools.map(p=>[p.id,new Surface()]));
    const filled=new Map(view.pools.flatMap(p=>p.shape.cells.map(t=>[key(t),water.get(p.id)!] as const)));
    const survey=new Set(view.source?[]:view.survey.map(key));
    const paths=new Map(view.roads.map(t=>[key(t),t]));
    const height=(id:string)=>filled.has(id)?-.5:holes.get(id)??-.04;
    for(const q of view.grid.cells) {
      const k=key(q.id),y=height(k),salt=variation(view.seed,k);
      const digging=holes.has(k),pool=filled.has(k),road=paths.get(k);
      const color=pool?0x35575a:digging?0x956041:
        survey.has(k)?0xc3a151:[0x7f994e,0x829f57,0x879f51,0x82974d][salt%4];
      if(!pool)paint.set(k,{height:y,color,tint:.98+(salt%12)*.009});
      for(let i=0;i<4;i++){
        const a=q.points[i],b=q.points[(i+1)%4],s=q.sides[i];
        const below=s?height(key(s)):-3.25;
        // The fitted bank already spans this wall. Keep the doorway clear of a second soil face.
        if(y>below+.001&&(!s||!filled.has(key(s)))){
          const cut=Math.max(below,y-.12);
          if(cut>below)terrain.wall(a,b,below,cut,0x372d2c,0x85583c);
          terrain.wall(a,b,cut,y,0x83633e,pool?0x2f5254:color);
        }
        if(survey.has(k)&&(!s||!survey.has(key(s)))){
          const p=mid(a,b),delta=sub(b,a);
          batch.box(0xffde7e,p.x,.017,p.z,gap(a,b)+.02,.035,.042,Math.atan2(-delta.z,delta.x));
        }
      }
      if(road){
        const {x,z}=q.center;
        pavedPath(paving,q,view,road.mask,salt);
        if(same(q.id,view.station))batch.draw(kit.ring,0xffebae,x,.048,z,.62,.62,.62,0,0,Math.PI/2);
      } else if(!digging&&!pool&&!survey.has(k)){
        const rng=(n:number)=>variation(salt,String(n))/4294967296;
        for(let i=0;i<5;i++){
          const p=mapSquare(bindSquare(rng(i*3)*.9+.05,rng(i*3+1)*.86+.07),q.points);
          const size=.03+.05*rng(i*3+2);
          if(i===0&&salt%3===0)batch.draw(kit.ball,0xffe8ad,p.x,.032,p.z,.075,.065,.075);
          batch.draw(kit.cone,i%2?0x647b39:0xa3b95c,p.x,-.01,p.z,size,size*1.7,size,.3,.45);
        }
      }
    }
    const junctions=new Map<Vec2,DualKind>();
    for(const patch of view.dualTiles){
      junctions.set(view.grid.vertices[patch.vertex],patch.kind);
      for(const [i,sector] of patch.sectors.entries()){
        if(patch.states[i]!=='pool')continue;
        const deep=patch.kind==='water';
        terrain.top(sector.points,-.5,0x35575a,deep?0x264e52:0x658379);
        filled.get(key(sector.tile))!.top(sector.points,0,0xffffff,deep?0x96dfe3:0xffffff);
      }
    }
    for(const t of view.lamps) {
      const p=view.grid.center(t);
      batch.model('lamp',p.x,-.04,p.z,-Math.PI/2,.71,.71,.71);
    }
    for(const pool of view.pools){
      // A small backing, on the DRY side of the ladder, does not cross the descent.
      if(pool.door){
        const t=tangent(pool.door),back=offset(pool.door.slot,normal(t),-.325);
        terrain.wall(offset(back,t,-.36),offset(back,t,.36),-.5,-.035,0x334849,0x694f34);
      }
      // Dress only the free dry shoulder. The structural stone seam and the rigid landing stay untouched.
      for(const loop of [pool.shape.outer,...pool.shape.islands])for(const edge of loop.edges){
        if(paths.has(key(edge.dry))||holes.has(key(edge.dry))||view.lamps.some(t=>same(t,edge.dry))||pool.door?.id===edge.id)continue;
        const t=tangent(edge),n=normal(t),len=gap(edge.start,edge.end),count=Math.max(2,Math.round(len/.38));
        for(let i=0;i<count;i++){
          const style=crowns[junctions.get(i<count/2?edge.start:edge.end)!];
          if(!style)continue;
          const salt=variation(edge.variant,'rock'+i),a=(salt%37)/37;
          if(a<.17)continue;
          const pos=offset(offset(edge.start,t,len*(i+.52)/count),n,-.16);
          if(pool.door&&gap(pool.door.slot,pos)<.64)continue;
          const angle=Math.atan2(-t.z,t.x)+a*.46-.23;
          const w=(.74+.27*a)*len/count,h=(.085+.16*a*a)*style.scale,d=(.197+.101*a)*style.scale;
          batch.draw(kit.stone,salt%3?style.stone:0x76716b,pos.x,h*.31,pos.z,w,h,d,angle);
          if(a>style.moss) {
            const moss=offset(pos,n,-.055);
            batch.draw(kit.stone,0x779040,moss.x,h*.77,moss.z,w*.71,.037,d*.52,angle);
          }
        }
      }
      const surface=new T.Mesh(water.get(pool.id)!.geom(),new T.MeshStandardMaterial({
        vertexColors:true,color:0x50ded0,roughness:.23,metalness:.04,transparent:true,opacity:.79,
        emissive:0x136364,emissiveIntensity:.28,side:T.DoubleSide}));
      this.surfaces.add(surface);this.waters.set(pool.id,surface);
      for(const p of pool.parts) {
        if(p.part==='ladder'||p.part==='steps'){
          const pos=mid(p.a.at,p.b.at),d=sub(p.b.at,p.a.at);
          batch.model(p.part==='ladder'?'bank_ladder':'bank_steps',pos.x,0,pos.z,Math.atan2(-d.z,d.x));
        } else banks.add(kit,p);
      }
    }
    if(paving.pos.length)this.surfaces.add(new T.Mesh(paving.geom(),this.ground));
    const stone=banks.mesh();
    if(stone)this.surfaces.add(stone);
    this.surfaces.add(new T.Mesh(terrain.geom(),this.ground),
      new T.Mesh(this.template.build(view.dualTiles,paint),this.grass));
    this.surfaces.traverse(o=>{if(o instanceof T.Mesh)o.receiveShadow=true;});
    batch.build(this.fixed);
  }
  private clear(){
    clearInstances(this.fixed);
    this.surfaces.traverse(child=>{if(child instanceof T.Mesh)child.geometry.dispose();});
    this.surfaces.clear();
    this.waters.forEach(w=>w.material.dispose());this.waters.clear();
  }
  dispose(){this.clear();this.ground.dispose();this.grass.dispose();}
}
