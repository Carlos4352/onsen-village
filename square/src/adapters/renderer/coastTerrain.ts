import * as T from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import {bindSquare,mapSquare} from '../../domain/quadCage';
import {gap,mid,sub} from '../../domain/quadGrid';
import {key,same,variation} from '../../domain/tilemap';
import {drawDecoration} from './garden';
import {Batch,CoastAssets,clearInstances} from './coastAssets';
import {DualGroundTemplate,TurfBridges,type GroundPaint} from './coastDual';
import {ExcavationWalls} from './coastExcavation';
import {Surface,pavedPath,roundedCorner} from './coastMasonry';
import {buildCliffs,liftPaving,sameTerrace,supportBank,waterFace,wetSide,wildGarden} from './squareTerrain';
import type {Tile,Vec2} from '../../domain/types';
export {roadEnd} from './coastMasonry';

const ribbons={straight:'bank_straight',concave:'bank_concave',convex:'bank_convex'} as const;

export class CoastTerrain {
  readonly root=new T.Group();
  private readonly fixed=new T.Group();
  private readonly surfaces=new T.Group();
  private readonly waters=new Map<string,T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>>();
  private readonly ground:T.MeshStandardMaterial;
  private grass:T.MeshStandardMaterial;
  private turf?:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  private readonly template:DualGroundTemplate;
  private revision=-1;
  private builtGrid?:CoastView['grid'];
  constructor(private kit:CoastAssets){
    const paint=kit.parts('ground')[0].material as T.MeshStandardMaterial;
    this.template=new DualGroundTemplate(kit.parts('ground')[0].geometry);
    // The standalone GLB carries its default grass tint. The assembled mesh
    // supplies that tint per vertex so that soil and paths can share it.
    this.grass=paint.clone();this.grass.color.setHex(0xffffff);this.grass.vertexColors=true;
    this.ground=(kit.parts('bank_straight')[0].material as T.MeshStandardMaterial).clone();
    this.ground.vertexColors=true;this.ground.side=T.DoubleSide;
    this.root.add(this.fixed,this.surfaces);
  }
  update(view:CoastView){
    // Undo restores a new session. A second action in the same frame may
    // already have advanced to the previous revision number on a new grid.
    if(this.revision!==view.revision||this.builtGrid!==view.grid){
      this.rebuild(view);this.revision=view.revision;this.builtGrid=view.grid;
    }
    for(const p of view.pools){
      const water=this.waters.get(p.id)!;
      water.visible=p.volume>0;
      water.position.y=p.surfaceY+(view.relief?.height(p.shape.cells[0])??0);
      water.material.color.set(p.waste?0x6b8541:0x43babc).lerp(new T.Color(0x46863c),1-p.quality/100);
    }
  }
  /** The highlighted lip follows the visible cut. Picking stays on the grid. */
  outline(tile:Tile){
    return [0,1,2,3].flatMap(side=>this.template.edge(this.turf!.geometry,tile,side).slice(0,-1));
  }
  private rebuild(view:CoastView){
    this.clear();
    const kit=this.kit,batch=new Batch(kit),terrain=new Surface(),paving=new Surface(),banks=new Surface();
    const paint=new Map<string,GroundPaint>();
    const {relief}=view;
    const holes=new Map(view.holes.map(t=>[key(t),t.height]));
    const water=new Map(view.pools.map(p=>[p.id,new Surface()]));
    const filled=new Map(view.pools.flatMap(p=>p.shape.cells.map(t=>[key(t),water.get(p.id)!] as const)));
    const wet=new Map(view.pools.flatMap(p=>p.cuts.map(t=>[key(t),t.turn] as const)));
    const survey=new Set(view.source?[]:view.survey.map(key));
    const mark=(a:Vec2,b:Vec2)=>{
      const p=mid(a,b),delta=sub(b,a);
      batch.box(0xffde7e,p.x,.017,p.z,gap(a,b)+.013,.035,.042,Math.atan2(-delta.z,delta.x));
    };
    const outline=survey.size?view.grid.trace(view.survey):undefined;
    if(outline?.ok){
      const p=outline.value.outer.vertices,n=p.length;
      const ring=p.flatMap((at,i)=>roundedCorner(p[(i+n-1)%n],at,p[(i+1)%n],.22,5));
      ring.forEach((a,i)=>mark(a,ring[(i+1)%ring.length]));
    }
    const paths=new Map(view.roads.map(t=>[key(t),t]));
    const height=(id:string)=>filled.has(id)?-.5:holes.get(id)??-.04;
    for(const q of view.grid.cells) {
      const k=key(q.id),color=holes.has(k)?0x956041:survey.has(k)?0xc3a151:0x829e51;
      if(!filled.has(k)||wet.has(k))paint.set(k,{height:wet.has(k)?-.04:height(k),color,tint:1});
    }
    const bridges=new TurfBridges(),walls=new ExcavationWalls();
    const mesh=this.template.build(view.dualTiles,paint,this.turf?.geometry,view.seed,relief,wet);
    if(relief){
      const escarpment=new T.Mesh(buildCliffs(view,relief),this.grass);
      escarpment.name='台地断面';escarpment.castShadow=true;
      this.surfaces.add(escarpment);
    }
    const occupied=new Set(view.lamps.map(key));
    for(const q of view.grid.cells) {
      const rise=relief?.height(q.id)??0;
      const k=key(q.id),y=height(k)+rise,salt=variation(view.seed,k);
      const digging=holes.has(k),pool=filled.has(k),road=paths.get(k);
      const color=paint.get(k)?.color??0x35575a;
      for(let i=0;i<4;i++){
        const a=q.points[i],b=q.points[(i+1)%4],s=q.sides[i];
        if(relief&&!sameTerrace(relief,q.id,s))continue;
        const turn=wet.get(k),dryReturn=!wetSide(turn,i);
        const side=s?view.grid.cell(s).sides.indexOf(q.id):-1;
        const dryNeighbor=s&&!wetSide(wet.get(key(s)),side);
        const above=dryReturn?rise-.04:y;
        const below=s?(dryNeighbor?-.04:height(key(s)))+rise:-3.25;
        // The fitted bank already spans this wall. Keep the doorway clear of a second soil face.
        if(above>below+.001&&(!s||dryNeighbor||!filled.has(key(s)))){
          if(s&&(!pool||dryReturn)){
            const edge=this.template.edge(mesh,s,side).reverse();
            bridges.join(mesh,this.template.edge(mesh,q.id,i),edge);
            walls.add(edge,below,above,!digging);
          }else{
            const cut=Math.max(below,above-.12);
            if(cut>below)terrain.wall([a,b],below,cut,0x372d2c,0x85583c);
            terrain.wall([a,b],cut,above,0x83633e,pool?0x2f5254:color);
          }
        }
        if(!outline?.ok&&survey.has(k)&&(!s||!survey.has(key(s))))mark(a,b);
      }
      if(road){
        const {x,z}=q.center;
        const start=paving.pos.length;
        pavedPath(paving,q,view,road.mask,salt);
        if(relief)liftPaving(paving,start,q.id,relief);
        if(same(q.id,view.station))batch.draw(kit.ring,0xffebae,x,.048,z,.62,.62,.62,0,0,Math.PI/2);
      } else if(!digging&&!pool&&!survey.has(k)&&!q.indices.some(i=>view.dualTiles[i].poolMask)){
        if(relief){
          const open=q.sides.every(s=>!s||(!occupied.has(key(s))&&!paths.has(key(s))&&!holes.has(key(s))));
          if(!occupied.has(k))wildGarden(batch,kit,q,relief,salt,open);
          continue;
        }
        const rng=(n:number)=>variation(salt,String(n))/4294967296;
        for(let i=0;i<3+salt%4;i++){
          const p=mapSquare(bindSquare(rng(i*3)*.84+.08,rng(i*3+1)*.82+.09),q.points);
          const size=.052+.082*rng(i*3+2),turn=6.28*rng(i+33);
          batch.draw(kit.tuft,i%2?0x7b9946:0xa2b95d,p.x,y,p.z,size,size,size,turn);
          if(i===0&&salt%3===0){
            batch.draw(kit.bar,0x678038,p.x,y+.045,p.z,.009,.09,.009);
            batch.draw(kit.blossom,salt%2?0xffedbc:0xf3cf72,p.x,y+.09,p.z,.115,.11,.115,turn);
          }
        }
      }
    }
    for(const patch of view.dualTiles){
      for(const [i,sector] of patch.sectors.entries()){
        if(patch.states[i]!=='pool')continue;
        const id=key(sector.tile),points=waterFace(sector,wet.get(id));
        if(!points)continue;
        const deep=patch.kind==='water';
        terrain.top(points,(relief?.height(sector.tile)??0)-.5,0x35575a,deep?0x264e52:0x658379);
        filled.get(id)!.top(points,0,0xffffff,deep?0x96dfe3:0xffffff);
      }
    }
    for(const t of view.lamps) {
      const p=view.grid.center(t);
      batch.atHeight(relief?.height(t)??0,()=>drawDecoration(batch,kit,t.decoration,p.x,p.z,t.turn*Math.PI/2));
    }
    for(const pool of view.pools){
      const surface=new T.Mesh(water.get(pool.id)!.geom(false),new T.MeshStandardMaterial({
        vertexColors:true,color:0x50ded0,roughness:.23,metalness:.04,transparent:true,opacity:.79,
        emissive:0x136364,emissiveIntensity:.28,side:T.DoubleSide}));
      this.surfaces.add(surface);this.waters.set(pool.id,surface);
      const level=relief?.height(pool.shape.cells[0])??0;
      for(const p of pool.parts) {
        if(p.part==='ladder'||p.part==='steps'){
          const pos=mid(p.a.at,p.b.at),d=sub(p.b.at,p.a.at);
          batch.model(p.part==='ladder'?'bank_ladder':'bank_steps',pos.x,level,pos.z,Math.atan2(-d.z,d.x));
        } else {
          banks.bank(kit.parts(ribbons[p.part])[0].geometry,p,level);
          if(relief)supportBank(banks,p,level,view,holes);
        }
      }
    }
    const cut=walls.geometry();
    if(cut)this.surfaces.add(new T.Mesh(cut,this.grass));
    const bridge=bridges.geometry();
    if(bridge)this.surfaces.add(new T.Mesh(bridge,this.grass));
    if(paving.pos.length)this.surfaces.add(new T.Mesh(paving.geom(),this.ground));
    if(banks.pos.length)this.surfaces.add(new T.Mesh(banks.geom(),this.ground));
    if(terrain.pos.length){
      const floor=new T.Mesh(terrain.geom(),this.ground);
      if(relief)floor.name='池底';
      this.surfaces.add(floor);
    }
    if(!this.turf){
      this.turf=new T.Mesh(mesh,this.grass);this.turf.receiveShadow=true;this.root.add(this.turf);
    }else if(this.turf.geometry!==mesh){
      this.turf.geometry.dispose();this.turf.geometry=mesh;
    }
    this.turf.castShadow=!!relief;
    if(relief)this.turf.name='台地草皮';
    this.surfaces.traverse(o=>{if(o instanceof T.Mesh)o.receiveShadow=true;});
    batch.build(this.fixed);
  }
  private clear(){
    clearInstances(this.fixed);
    this.surfaces.traverse(child=>{if(child instanceof T.Mesh)child.geometry.dispose();});
    this.surfaces.clear();
    this.waters.forEach(w=>w.material.dispose());this.waters.clear();
  }
  dispose(){this.clear();this.turf?.geometry.dispose();this.ground.dispose();this.grass.dispose();}
}
