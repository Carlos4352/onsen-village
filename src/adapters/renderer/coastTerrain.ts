import * as T from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import {baseY,groundY,rampAt,terraceStepM} from '../../domain/coastElevation';
import {pointInPolygon} from '../../domain/geometry';
import {bindSquare,mapSquare} from '../../domain/quadCage';
import {gap,mid,standingPoint,sub} from '../../domain/quadGrid';
import {key,same,variation} from '../../domain/tilemap';
import {SpringSoil} from './spring3d/soil';
import {drawDecoration} from './garden';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import {DualGroundTemplate,TurfBridges,type GroundPaint} from './coastDual';
import {LawnDetail} from './coastVerge';
import {plantGrove} from './coastGrove';
import {DuoCorner} from './duoCorner';
import {shoreBacking} from './duoShore';
import {DuoSurface,turfDrop} from './duoSurface';
import {ExcavationWalls} from './coastExcavation';
import {Surface,pavedPath,roundedCorner} from './coastMasonry';
import type {Tile,Vec2} from '../../domain/types';
export {roadEnd} from './coastMasonry';

const ribbons={straight:'bank_straight',concave:'bank_concave',convex:'bank_convex'} as const;
const murk=new T.Color(0x9d8444),dimGlow=new T.Color(0x584323),algae=new T.Color(0x46863c);

export class CoastTerrain {
  readonly root=new T.Group();
  private readonly fixed=new T.Group();
  private readonly surfaces=new T.Group();
  private readonly waters=new Map<string,T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>>();
  private readonly ground:T.MeshStandardMaterial;
  private grass:T.MeshStandardMaterial;
  private turf?:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial|T.MeshStandardMaterial[]>;
  private readonly template:DualGroundTemplate;
  private readonly lawn=new LawnDetail();
  private readonly corner?:DuoCorner;
  private readonly cliff?:T.MeshStandardMaterial;
  private fittedOutline?:ReturnType<DuoSurface['build']>['outline'];
  private showPieces=false;
  private revision=-1;
  private minerals?:SpringSoil;
  constructor(private kit:CoastAssets){
    const paint=kit.parts('ground')[0].material as T.MeshStandardMaterial;
    this.template=new DualGroundTemplate(kit.parts('ground')[0].geometry);
    // The standalone GLB carries its default grass tint. The assembled mesh
    // supplies that tint per vertex so that soil and paths can share it.
    this.grass=paint.clone();this.grass.color.setHex(0xffffff);this.grass.vertexColors=true;
    this.ground=(kit.parts('bank_straight')[0].material as T.MeshStandardMaterial).clone();
    this.ground.vertexColors=true;this.ground.side=T.DoubleSide;
    const part=kit.parts('duo_corner')?.[0];
    if(part){
      this.corner=new DuoCorner(part.geometry);
      this.cliff=(part.material as T.MeshStandardMaterial).clone();
      this.cliff.vertexColors=true;
      this.cliff.map=paint.map;
    }
    this.root.add(this.fixed,this.surfaces);
  }
  update(view:CoastView,clear?:ReadonlySet<number>,soil?:T.MeshStandardMaterial,deposit?:ReadonlySet<number>){
    if(this.revision!==view.revision){this.rebuild(view,clear,soil,deposit);this.revision=view.revision;}
    for(const p of view.pools){
      const water=this.waters.get(p.id)!;
      water.visible=p.volume>0;
      water.position.y=p.surfaceY;
      if(p.maintenance){
        // Only actual deposits tint the water. A reserved seat has no colour.
        const dirt=Math.min(1,p.maintenance.actual/p.maintenance.stopDirt);
        water.material.color.set(0x58c9c4).lerp(murk,dirt);
        water.material.emissive.set(0x136364).lerp(dimGlow,dirt);
        water.material.roughness=.23+.21*dirt;
        water.material.opacity=.79+.11*dirt;
      }else water.material.color.set(p.waste?0x6b8541:0x43babc).lerp(algae,1-p.quality/100);
    }
  }
  setCornerPreview(show:boolean){
    if(this.showPieces===show)return;
    this.showPieces=show;
    this.revision=-1;
  }
  /** The highlighted lip follows the visible cut. Picking stays on the grid. */
  outline(tile:Tile,count=4){
    if(this.fittedOutline)return this.fittedOutline(tile)??[];
    return Array.from({length:count},(_,side)=>this.template.edge(this.turf!.geometry,tile,side).slice(0,-1)).flat();
  }
  private rebuild(view:CoastView,clear?:ReadonlySet<number>,soil?:T.MeshStandardMaterial,deposit?:ReadonlySet<number>){
    this.clear();
    if(view.grid.primal&&view.survey.length&&view.holes.length&&!soil){
      this.minerals??=new SpringSoil(view.grid,view.seed);
      deposit=new Set(view.survey.map(t=>t.i));
      soil=this.minerals.survey(view.survey,view.holes);
    }
    if(view.bridges?.ids.length||view.buildings.length)
      clear=new Set([...(clear??[]),...(view.bridges?.ids??[]),...view.buildings.map(t=>t.i)]);
    const kit=this.kit,batch=new Batch(kit),terrain=new Surface(),paving=new Surface(),banks=new Surface();
    const paint=new Map<string,GroundPaint>();
    const holes=new Map(view.holes.map(t=>[key(t),t.height]));
    const water=new Map(view.pools.map(p=>[p.id,new Surface()]));
    const filled=new Map(view.pools.flatMap(p=>p.shape.cells.map(t=>[key(t),water.get(p.id)!] as const)));
    const survey=new Set(view.source?[]:view.survey.map(key));
    const surveyY=baseY(view,view.survey[0]);
    const mark=(a:Vec2,b:Vec2)=>{
      const p=mid(a,b),delta=sub(b,a);
      batch.box(0xe4d991,p.x,surveyY+.006,p.z,gap(a,b)*.82,.017,.026,Math.atan2(-delta.z,delta.x));
    };
    const outline=survey.size?view.grid.trace(view.survey):undefined;
    if(outline?.ok){
      const p=outline.value.outer.vertices,n=p.length;
      const ring=p.flatMap((at,i)=>roundedCorner(p[(i+n-1)%n],at,p[(i+1)%n],.22,5));
      ring.forEach((a,i)=>mark(a,ring[(i+1)%ring.length]));
    }
    const occupiedTiles=new Set(view.lamps.map(key));
    const paths=new Map(view.roads.map(t=>[key(t),t]));
    const modern=!!view.grid.primal;
    const raised=view.elevations.length>0;
    // Warmer grass on the exposed ridges, without tint changes along any
    // continuous meadow. The middle of a ramp takes the two adjacent hues.
    const grass=new T.Color(),low=new T.Color(0x5db247),high=new T.Color(0x8cbb4c);
    for(const q of view.grid.cells) {
      const k=key(q.id),depth=holes.get(k)??0;
      if(filled.has(k))continue;
      // Apply the grass/flagstone clearance *after* the sum. A cut exactly
      // down to the next terrace must share its vertices without a 4 cm lip.
      const y=baseY(view,q.id),height=y+depth-(raised||!depth ? turfDrop : 0);
      const color=depth?0x956041:survey.has(k)?modern?0x97b957:0xe0ac44:grass.lerpColors(low,high,y/(2*terraceStepM)).getHex();
      paint.set(k,{height,color,tint:modern?Math.max(.7,1+.18*depth):1});
    }
    const height=(t:Tile)=>paint.get(key(t))?.height??baseY(view,t)-.5;
    const bridges=new TurfBridges(),walls=new ExcavationWalls(),wet=new Set(view.groundTiles.filter(p=>p.poolMask).flatMap(p=>p.sectors.map(s=>key(s.tile))));
    if(modern&&!this.corner)throw Error('缺少潮见岛共用角件 duo_corner');
    const fitted=modern?new DuoSurface(this.corner!,view.grid,view.groundTiles,paint,view.seed,this.showPieces,view.ramps,soil?deposit??true:false).build():undefined;
    this.fittedOutline=fitted?.outline;
    if(fitted){
      const cliff=new T.Mesh(fitted.edge,this.cliff!);
      cliff.castShadow=raised;
      cliff.name='duo_corner';cliff.userData=fitted.stats;
      this.surfaces.add(cliff);
    }
    if(!modern)this.lawn.restore(this.turf?.geometry);
    const mesh=fitted?.deck??this.template.build(view.groundTiles,paint,this.turf?.geometry,view.seed);
    for(const q of view.grid.cells) {
      const k=key(q.id),y=height(q.id),salt=variation(view.seed,k);
      const digging=holes.has(k),pool=filled.has(k),road=paths.get(k);
      const ramp=rampAt(view,q.id);
      const grassY=(p:Vec2)=>ramp?groundY(view,q.id,p)-turfDrop:y;
      if(q.fan?.boundary)shoreBacking(terrain,q,y);
      const color=paint.get(k)?.color??0x35575a;
      for(let i=0;i<q.points.length;i++){
        const a=q.points[i],b=q.points[(i+1)%q.points.length],s=q.sides[i];
        const below=s?height(s):-3.25;
        // The bank stays level. Close only the part of the sloping flank
        // above the rim or below the bottom of this neighbouring bath.
        if(ramp&&s&&filled.has(key(s))){
          const rim=baseY(view,s)-.025;
          terrain.taper(a,b,rim,rim,grassY(a),grassY(b));
          terrain.taper(b,a,grassY(b),grassY(a),below,below);
          continue;
        }
        if(pool&&rampAt(view,s))continue;
        // The top of a lower bath stops at its own rim. Close the exposed
        // strip above that rim without extending or scaling the bank rig.
        if(modern&&!pool&&s&&filled.has(key(s))&&y>baseY(view,s))
          terrain.wall([a,b],baseY(view,s)-.025,y,0x614436,0x95704c);
        // The fitted bank already spans this wall. Keep the doorway clear of a second soil face.
        if((!modern||pool)&&y>below+.001&&(!s||!filled.has(key(s)))){
          if(s&&!pool){
            const side=view.grid.cell(s).points.indexOf(b);
            const edge=this.template.edge(mesh,s,side).reverse();
            const top=this.template.edge(mesh,q.id,i);
            bridges.join(mesh,top,edge);
            walls.add(edge,below,y,!digging,top);
          }else{
            const cut=Math.max(below,y-.12);
            if(cut>below)terrain.wall([a,b],below,cut,0x372d2c,0x85583c);
            terrain.wall([a,b],cut,y,0x83633e,pool?0x2f5254:color);
          }
        }
        if(!outline?.ok&&survey.has(k)&&(!s||!survey.has(key(s))))mark(a,b);
      }
      if(road){
        const {x,z}=q.center;
        pavedPath(paving,q,view,road.mask,salt);
        if(same(q.id,view.station))batch.draw(kit.ring,0xffebae,x,baseY(view,q.id)+.048,z,.62,.62,.62,0,0,Math.PI/2);
      } else if(!digging&&!pool&&!survey.has(k)&&!wet.has(k)&&!clear?.has(q.id.i)){
        const rng=(n:number)=>variation(salt,String(n))/4294967296;
        // Group flecks into small patches with breathing space in between.
        // Fewer stems grow in the shadow of a placed ornament.
        const occupied=occupiedTiles.has(k);
        const rim=fitted?.outline(q.id);
        const count=occupied||ramp?1:2+salt%4;
        for(let i=0;i<count;i++){
          const p=mapSquare(bindSquare(rng(i*3)*.84+.08,rng(i*3+1)*.82+.09),q.fan?.sectors[(salt+i)%q.fan.sectors.length].points??q.points);
          if(rim&&!pointInPolygon(p,rim))continue;
          if(ramp&&gap(p,q.center)<.4)continue;
          const size=.47+.58*rng(i*3+2),turn=6.28*rng(i+33);
          const tint=i%2?0xf5e889:0xd1efa2;
          const kind=i===0&&!occupied&&salt%4===0?(salt%8?'cream':'gold'):i%2?'tuft':'clover';
          const s=kind==='tuft'?size*.91:size;
          batch.herb(kind,kind==='cream'||kind==='gold'?0xffffff:tint,p.x,grassY(p),p.z,s,s,s,turn);
          if(i===1&&!occupied&&salt%3===0){
            const q2=mapSquare(bindSquare(rng(i*3)*.73+.11,rng(i*3+1)*.73+.19),q.fan?.sectors[(salt+i)%q.fan.sectors.length].points??q.points);
            if(rim&&!pointInPolygon(q2,rim))continue;
            batch.herb('tuft',0xfde6a0,q2.x,grassY(q2),q2.z,.57,.61,.62,turn+1.82);
          }
        }
      }
    }
    this.lawn.apply(mesh,view,paving.footprints,batch,this.showPieces?undefined:fitted?.edge);
    plantGrove(view,batch,kit,clear);
    for(const patch of view.groundTiles){
      for(const [i,sector] of patch.sectors.entries()){
        if(patch.states[i]!=='pool')continue;
        const deep=patch.kind==='water';
        terrain.top(sector.points,height(sector.tile),0x35575a,deep?0x264e52:0x658379);
        filled.get(key(sector.tile))!.top(sector.points,0,0xffffff,deep?0x96dfe3:0xffffff);
      }
    }
    for(const t of view.lamps) {
      const p=standingPoint(view.grid.cell(t));
      drawDecoration(batch,kit,t.decoration,p.x,p.z,t.turn*Math.PI/2,baseY(view,t));
    }
    for(const pool of view.pools){
      const surface=new T.Mesh(water.get(pool.id)!.geom(false),new T.MeshStandardMaterial({
        vertexColors:true,color:0x50ded0,roughness:.23,metalness:.04,transparent:true,opacity:.79,
        emissive:0x136364,emissiveIntensity:.28,side:T.DoubleSide}));
      this.surfaces.add(surface);this.waters.set(pool.id,surface);
      for(const p of pool.parts) {
        if(p.part==='ladder'||p.part==='steps'){
          const pos=mid(p.a.at,p.b.at),d=sub(p.b.at,p.a.at);
          batch.model(p.part==='ladder'?'bank_ladder':'bank_steps',pos.x,pool.baseY,pos.z,Math.atan2(-d.z,d.x));
        } else banks.bank(kit.parts(ribbons[p.part])[0].geometry,p,pool.baseY);
      }
    }
    const cut=walls.geometry(mesh);
    if(cut)this.surfaces.add(new T.Mesh(cut,this.grass));
    const bridge=bridges.geometry();
    if(bridge)this.surfaces.add(new T.Mesh(bridge,this.grass));
    if(paving.pos.length)this.surfaces.add(new T.Mesh(paving.geom(),this.ground));
    if(banks.pos.length)this.surfaces.add(new T.Mesh(banks.geom(),this.ground));
    if(terrain.pos.length)this.surfaces.add(new T.Mesh(terrain.geom(),this.ground));
    if(!this.turf){
      this.turf=new T.Mesh(mesh,this.grass);this.turf.receiveShadow=true;this.root.add(this.turf);
    }else if(this.turf.geometry!==mesh){
      this.turf.geometry.dispose();this.turf.geometry=mesh;
    }
    // The caller owns this optional material. Backfilling restores the
    // single grass draw, with no leftover overlay to hide or dispose.
    this.turf.material=soil&&mesh.groups.length?[this.grass,soil]:this.grass;
    this.turf.castShadow=raised;
    this.surfaces.traverse(o=>{if(o instanceof T.Mesh)o.receiveShadow=true;});
    batch.build(this.fixed);
  }
  private clear(){
    clearInstances(this.fixed);
    this.surfaces.traverse(child=>{if(child instanceof T.Mesh)child.geometry.dispose();});
    this.surfaces.clear();
    this.waters.forEach(w=>w.material.dispose());this.waters.clear();
  }
  dispose(){this.clear();this.minerals?.dispose();this.turf?.geometry.dispose();this.ground.dispose();this.grass.dispose();this.cliff?.dispose();}
}
