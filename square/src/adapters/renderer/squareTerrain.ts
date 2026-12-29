import type {CoastView} from '../../domain/coast';
import {mid,sub,dot,unit,normal,gap,offset,type Quad} from '../../domain/quadGrid';
import type {SquareRelief,TerrainFace} from '../../domain/squareRelief';
import type {DualSector} from '../../domain/dualGrid';
import {mapSweep,turnSegments} from '../../domain/quadCage';
import type {Piece} from '../../domain/quadFit';
import {key,same,variation} from '../../domain/tilemap';
import type {Tile,Vec2} from '../../domain/types';
import type {Batch,CoastAssets} from './coastAssets';
import {Surface} from './coastMasonry';
import {drawDecoration} from './garden';

/** Camera, coat and tools share the elevation of the player's actual foothold.
 * Retain the original flat island's pose, including its historical handling of pits. */
export function standingY(view:CoastView,p:Vec2):number {
  if(!view.relief)return 0;
  const t=view.grid.at(p);
  if(!t)return 0;
  return view.relief.height(t,p)+(view.holes.find(h=>same(h,t))?.height??0);
}

export type SplitSeam={top:number;bottom:number;floor:number};

/** A cut bath keeps its construction footprint. Only the two sides at
 * the wet right angle carry its floor. The other two are now dry turf. */
export function wetSide(turn:number|undefined,side:number){
  return turn===undefined||side===turn||(side+1)%4===turn;
}

/** The fitted stone fascia extends 32 cm into dry land. Where the land
 * drops away, return its underside into the cliff with a stepped corbel.
 * Never cap the water side, the ladder, or a neighbouring level lawn. */
export function supportBank(surface:Surface,piece:Piece,baseY:number,view:CoastView,holes:ReadonlyMap<string,number>) {
  const stations=piece.corner?turnSegments:Math.max(1,Math.ceil(gap(piece.a.at,piece.b.at)/.12));
  let exposed=false;
  for(let i=0;i<=stations&&!exposed;i++){
    const p=mapSweep(piece,i/stations,-.32),tile=view.grid.at(p);
    const y=tile?view.relief!.height(tile,p)+(holes.get(key(tile))??-.04):-.37;
    exposed=y<baseY-.505;
  }
  if(!exposed)return;
  const courses=[
    [-.305,-.492,0x756e60],[-.305,-.534,0x8f806b],[-.267,-.57,0x676456],
    [-.215,-.585,0x817864],[.022,-.83,0x6d5a49],
  ] as const;
  let prev:number[]=[],run=0;
  for(let i=0;i<=stations;i++){
    const t=i/stations;
    if(i)run+=gap(mapSweep(piece,(i-1)/stations,-.16),mapSweep(piece,t,-.16));
    const row=courses.map(([depth,y,color])=>surface.vertex(mapSweep(piece,t,depth),baseY+y,color,
      .063+run/1.32,.82+(y+.492)*.26,1,run,-y));
    if(i)for(let j=1;j<row.length;j++)surface.quad(prev[j],row[j],row[j-1],prev[j-1]);
    prev=row;
  }
}

/** Intersect one dual sector with the wet half. This yields one full
 * sector, two half sectors and no face at the discarded corner. */
export function waterFace({points,corner}:DualSector,turn:number|undefined) {
  if(turn===undefined||turn===corner)return points;
  if(turn===(corner+2)%4)return;
  return turn===(corner+1)%4?[points[0],points[1],points[2]]:[points[0],points[2],points[3]];
}

/** Retriangulate only a cut tile. A01 uses a non-uniform but symmetric
 * product lattice, including more samples near the lip. Preserve its weights,
 * UVs and original edge vertices. Only the diagonal needs a second row.
 * In a bath, the lower-index triangle is water: retain just the dry side. */
export function splitTurf(samples:readonly {u:number;v:number}[],ids:Int32Array,turn:number,
  uv:number[],indices:number[],seams:SplitSeam[],floor?:number){
  const axis=(v:number)=>Math.round(v*1e5);
  const coords=Array.from(new Set(samples.map(s=>axis(s.u)))).sort((a,b)=>a-b);
  const last=coords.length-1,n=last+1;
  const high=new Int32Array(n*n).fill(-1);
  for(const [i,s] of samples.entries()){
    const a=[s.u,s.v,1-s.u,1-s.v];
    const u=coords.indexOf(axis(a[turn])),v=coords.indexOf(axis(a[(turn+1)%4]));
    if(u<0||v<0||high[v*n+u]!==-1)throw Error('斜切需要对称的草地母件');
    high[v*n+u]=ids[i];
  }
  if(high.includes(-1))throw Error('草地母件样点不完整，无法生成斜切');
  const low=floor===undefined?high:high.slice();
  if(floor!==undefined)for(let i=0;i<n;i++){
    const k=i*n+last-i,top=high[k],bottom=uv.length/2;
    low[k]=bottom;
    uv.push(uv[top*2],uv[top*2+1]);
    seams.push({top,bottom,floor});
  }
  for(let j=0;j<last;j++)for(let i=0;i<last;i++){
    const k=j*n+i,upperA=i+j<last,upperB=i+j<last-1;
    const a=upperA?high:low,b=upperB?high:low;
    if(!upperA||floor!==undefined)indices.push(a[k],a[k+n],a[k+1]);
    if(!upperB||floor!==undefined)indices.push(b[k+1],b[k+n],b[k+n+1]);
  }
}

/** Project the stone road onto this one surface. The cross-section of
 * the slabs keeps its original thickness and hand-worn horizontal edges. */
export function liftPaving(road:Surface,start:number,tile:Tile,relief:SquareRelief){
  for(let i=start;i<road.pos.length;i+=3)
    road.pos[i+1]+=relief.height(tile,{x:road.pos[i],z:road.pos[i+2]});
}

// A directed edge of the visible skin; the higher level of a cut owns one
// diagonal direction, the lower level the reverse. Base heights on endpoints
// disambiguate the lip, where relief.height deliberately selects the upper face.
type Rim = {tile:Tile;a:TerrainFace[number];b:TerrainFace[number];offset:number;bank:boolean};

function wallStrip(surface:Surface,a:Vec2,b:Vec2,hiA:number,hiB:number,loA:number,loB:number,
  turf:boolean,wet:boolean){
  const length=gap(a,b),along=unit(sub(b,a)),inward=normal(along);
  const cuts=Math.max(2,Math.round(length*8));
  const strata=Math.max(1,Math.ceil(Math.max(hiA-loA,hiB-loB)/.42));
  let prev:number[]=[];
  for(let i=0;i<=cuts;i++){
    const t=i/cuts,p=offset(a,sub(b,a),t),u=dot(p,along);
    const top=hiA+(hiB-hiA)*t,bottom=loA+(loB-loA)*t,dy=Math.max(0,top-bottom);
    const ripple=.72*Math.sin(8.8*u+4*top)+.28*Math.sin(23*u-9*top);
    const shelf=Math.min(1,dy/.38);
    // The verge can overhang. Its anchors, cliff foot and both end posts
    // stay on the exact mathematical edge, including at Y-junctions.
    const bulge=shelf*Math.sin(Math.PI*t);
    const run:number[]=[];
    const push=(depth:number,lip:number,color:number,light=1)=>{
      if(dy<1e-7&&run.length){run.push(run[0]);return;}
      const q=offset(p,inward,-lip*bulge),y=top-depth;
      run.push(surface.vertex(q,y,color,u/1.35,-y/1.35,light,u*1.3/1.35,-y*1.3/1.35));
    };
    const roots=(.079+.019*ripple)*shelf;
    const clay=(.217+.031*ripple)*shelf;
    push(0,0,turf?0xb4d666:0x9c704e);
    push(roots,.06+.016*ripple,turf?0x8eb04c:0x986245);
    push(roots+.028*shelf,.03,turf?0x536635:0x855235);
    push(roots+.054*shelf,.005,0x774932);
    push(clay,.017,0xf3bd7a,1+.12*ripple);
    for(let j=1;j<=strata;j++){
      const k=j/strata;
      const ripple2=.65*Math.sin(5.9*u+top*4-j*2.21)+.35*Math.sin(10*u+top*3+j);
      // Taper the stone strata as a ramp reaches a low adjoining floor.
      // Even opposite ripple peaks must leave the next band below this one.
      const band=(dy-clay)/strata;
      const depth=clay+(dy-clay)*k+Math.min(.061,.22*band)*Math.sin(Math.PI*k)*ripple2;
      const submerged=wet&&top-depth<-.53;
      // Paired edges give a narrow, broken shelf of golden sediment below
      // each dark seam, still legible from the overhead construction view.
      const light=1+.18*ripple2;
      push(depth-.24*band,.032+.019*ripple2,submerged?0x706457:j%2?0xd99155:0xc38451,light);
      push(depth-.09*band,.006,submerged?0x665745:0x965737,light);
      push(depth,j===strata?0:.046+.019*ripple2,submerged?0x63574b:j===strata?0x724932:0xf9c282,light);
    }
    if(i)for(let j=1;j<run.length;j++){
      // At a crossing of two slopes one end collapses to a single point.
      // Emit the surviving triangle once, without degenerate UV tangents.
      const a=prev[j],b=run[j],c=run[j-1],d=prev[j-1];
      if(b!==c)surface.indices.push(a,c,b);
      if(a!==d)surface.indices.push(a,d,c);
    }
    prev=run;
  }
}

export function sameTerrace(relief:SquareRelief,a:Tile,b:Tile|undefined){
  if(!b)return false;
  const qa=relief.get(a),qb=relief.get(b);
  return qa.kind==='flat'&&qb.kind==='flat'&&qa.level===qb.level;
}

/** An edge common to two faces produces only its exposed vertical extent.
 * A roof over a lower pool terminates at the capstone, not at the pool floor.
 * The underside of a raised basin rests on a foundation below the bank GLB. */
function exposed(surface:Surface,top:Rim,other?:Rim){
  const hiA=top.a.y+top.offset,hiB=top.b.y+top.offset;
  const inset=other?.bank?-.04:other?.offset??0;
  const loA=other?other.b.y+inset:-3.25,loB=other?other.a.y+inset:-3.25;
  const start=hiA-loA,end=hiB-loB;
  if(Math.max(start,end)<1e-7)return;
  const t0=start<0?start/(start-end):0,t1=end<0?start/(start-end):1;
  const line=sub(top.b,top.a);
  wallStrip(surface,offset(top.a,line,t0),offset(top.a,line,t1),
    hiA+(hiB-hiA)*t0,hiA+(hiB-hiA)*t1,
    loA+(loB-loA)*t0,loA+(loB-loA)*t1,
    !top.bank&&top.offset>=-.04,!other);
}

/** Collect every real face edge, not just the four neighbour links.
 * Triangular halves therefore get a wall even in the middle of a tile. */
export function buildCliffs(view:CoastView,relief:SquareRelief){
  const surface=new Surface(),pending=new Map<string,Rim>();
  const pits=new Map(view.holes.map(h=>[key(h),h.height]));
  const pools=new Set(view.pools.flatMap(p=>p.shape.cells.map(key)));
  const cuts=new Map(view.pools.flatMap(p=>p.cuts.map(c=>[key(c),c.turn] as const)));
  for(const q of view.grid.cells){
    const tile=q.id,id=key(tile);
    for(const face of relief.faces(tile))for(let i=0;i<face.length;i++){
      const a=face[i],b=face[(i+1)%face.length];
      const bank=pools.has(id)&&wetSide(cuts.get(id),i);
      const rim={tile,a,b,bank,offset:bank?-.5:pits.get(id)??-.04};
      const reverse=b.x+','+b.z+'>'+a.x+','+a.z,peer=pending.get(reverse);
      if(!peer){pending.set(a.x+','+a.z+'>'+b.x+','+b.z,rim);continue;}
      pending.delete(reverse);
      // The existing A01 dig profiles own all cuts within a flat terrace.
      if(sameTerrace(relief,tile,peer.tile))continue;
      exposed(surface,rim,peer);exposed(surface,peer,rim);
    }
  }
  for(const edge of pending.values())exposed(surface,edge);
  return surface.geom();
}

// Low wild plants are part of the grass, never a blocking decoration. Keep
// the deep well and the slope centreline readable from either direction.
export function wildGarden(batch:Batch,kit:CoastAssets,q:Quad,relief:SquareRelief,salt:number,open:boolean){
  const rng=(n:number)=>variation(salt,'verge/'+n)/4294967296;
  const form=relief.get(q.id),size=gap(q.points[0],q.points[1]);
  const flowers=rng(1)>.66;
  const tints=[0xffe296,0xfff5ec,0xffaba1,0xf9c03e];
  const grass=[0xacc760,0x709948,0x9cba54,0x71944b];
  const count=3+salt%5;
  for(let i=0;i<count;i++){
    const p={x:q.center.x+(rng(i*4+2)-.5)*size*.86,z:q.center.z+(rng(i*4+3)-.5)*size*.86};
    const y=relief.height(q.id,p)-.044,a=rng(i*4+4)*Math.PI*2;
    const s=.075+.115*rng(i*4+5);
    batch.draw(kit.tuft,grass[i%4],p.x,y,p.z,s,s,s,a);
    if(i>1||!flowers||form.kind==='ramp')continue;
    const h=.065+s*.54;
    batch.draw(kit.bar,0x627734,p.x,y+h*.5,p.z,.012,h,.012);
    batch.draw(kit.blossom,tints[(salt+i)%4],p.x,y+h,p.z,.172,.16,.172,a);
    batch.draw(kit.rock,0xd18c27,p.x,y+h+.016,p.z,.053,.037,.053,a);
  }
  if(form.kind==='ramp')return;
  const y=relief.height(q.id)-.04;
  // Keep the slant itself uninterrupted. A low clump marks its upper side
  // without hiding the two corners used for placing another diagonal.
  if(form.kind==='cut'){
    const tip=q.points[form.turn],base=offset(q.center,sub(tip,q.center),.22);
    const along=unit(sub(q.points[(form.turn+1)%4],q.points[(form.turn+3)%4]));
    for(let i=0;i<3;i++){
      const p=offset(base,along,(i-1)*.158+(rng(68)-.5)*.83);
      batch.draw(kit.tuft,grass[(i+salt)%4],p.x,y-.003,p.z,.18,.14+rng(69+i)*.12,.18,rng(75+i)*6);
    }
    return;
  }
  if(form.level<1||!open)return;
  const edges=q.sides.flatMap((s,i)=>{
    const p=mid(q.points[i],q.points[(i+1)%4]);
    return !s||relief.height(s,p)<y?[i]:[];
  });
  if(!edges.length||rng(64)>.86)return;
  const side=edges[salt%edges.length],a=q.points[side],b=q.points[(side+1)%4];
  const along=unit(sub(b,a)),inward=normal(along),rim=mid(a,b);
  const point=offset(offset(rim,inward,.53),along,(rng(65)-.5)*.42);
  const passage=q.sides.some(s=>s&&relief.get(s).kind!=='flat');
  const species=passage||rng(66)<.34?'hydrangea':q.center.x<8?'bamboo':'pine';
  if(rng(67)<.61)batch.atHeight(y+.004,()=>{
    drawDecoration(batch,kit,species,point.x,point.z,rng(68)*Math.PI*2);
  });
  // A warm stone foot and two sizes of leafy groundcover tie the plant to
  // the verge. All roots stay inside this one tile and vanish on building.
  const dir=rng(69)>.5?1:-1;
  for(let i=0;i<3;i++){
    const p=offset(offset(rim,inward,.235+rng(70+i)*.16),along,dir*(.16+i*.165));
    const w=.19+rng(76+i)*.23,rotation=rng(79+i)*Math.PI;
    const stone=i===1&&rng(73)>.42;
    batch.draw(stone?kit.stone:kit.rock,stone?0x968b70:i===2?0x648538:0x4b743b,p.x,y+w*.135,p.z,
      w,w*(stone?.47:.62),w*.93,rotation);
    batch.draw(kit.tuft,0xb9d551,p.x,y+.015,p.z,.205,w*.64,.205,rotation);
    if(stone||rng(82+i)<.41)continue;
    for(let j=0;j<3;j++){
      const theta=rotation+j*2.1;
      const x=p.x+Math.sin(theta)*w*.21,z=p.z+Math.cos(theta)*w*.21;
      batch.draw(kit.blossom,j===1?0xffcf8b:0xff8d77,x,y+w*.38,z,.187,.161,.187,theta);
    }
  }
}
