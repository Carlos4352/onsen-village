import * as T from 'three/webgpu';
import type {CoastView} from '../../domain/coast';
import {groundY} from '../../domain/coastElevation';
import type {MarketPlace} from '../../domain/coastMarket';
import {standingPoint} from '../../domain/quadGrid';
import type {Tile} from '../../domain/types';
import {bed,cart,stallPose,StreetBatch} from './coastStreetParts';
import {corridor,pavilion,stationRoof} from './coastStreetRoof';
import {turfDrop} from './duoSurface';
import {clear} from './spring3d/shapes';
import {cedarMaterial} from './tileBridgeWood';

export type StreetView=Pick<CoastView,'grid'|'station'|'ramps'|'elevations'>&{
  roads:readonly Tile[];
  market?:{places:readonly MarketPlace[]};
  street?:{covered:readonly number[];rest?:number};
  tech?:{tools:readonly {id:string;owned:boolean}[]};
};

/** Stable terrain batches. Harvesting a crop never reallocates a long
 * arcade, and switching the camera only swaps the two visibility layers. */
export class StreetRenderer {
  readonly root=new T.Group();
  private readonly plots=new T.Group();
  private readonly ground=new T.Group();
  private readonly high=new T.Group();
  private readonly outline=new T.Group();
  private readonly paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.77});
  private timber?:T.MeshStandardMaterial;
  private grid?:StreetView['grid'];
  private heights?:StreetView['elevations'];
  private ramps?:StreetView['ramps'];
  private crops='';
  private built='';

  constructor(){
    this.root.name='汤街';
    this.plots.name='田畦';
    this.ground.name='摊车与坐凳';
    this.high.name='廊檐与幌子';
    this.outline.name='连廊俯视标线';
    this.root.add(this.plots,this.ground,this.high,this.outline);
  }

  private mount(root:T.Group,batch:StreetBatch){
    clear(root);
    batch.detail.attach(root,this.paint);
    if(batch.wood.indices.length){
      this.timber??=cedarMaterial();
      const wood=new T.Mesh(batch.wood.geom(),this.timber);
      wood.receiveShadow=true;
      root.add(wood);
    }
  }

  update(v:StreetView,map:boolean){
    this.high.visible=!map;
    this.outline.visible=map;
    const terrain=this.grid!==v.grid||this.heights!==v.elevations||this.ramps!==v.ramps;
    this.grid=v.grid;this.heights=v.elevations;this.ramps=v.ramps;
    const places=v.market?.places??[];
    const plots=places.filter(p=>p.kind==='bed');
    const crops=plots.map(p=>p.id+(p.ripe?'*':'')).join(',');
    if(terrain||this.crops!==crops){
      this.crops=crops;
      const batch=new StreetBatch();
      for(const p of plots){
        const q=v.grid.cells[p.id];
        if(!q)continue;
        const y=groundY(v,q.id,standingPoint(q))-turfDrop;
        batch.place(stallPose(q,y,undefined,.411,.341),()=>bed(batch,!!p.ripe));
      }
      this.mount(this.plots,batch);
    }

    const carts=places.filter(p=>p.kind!=='bed');
    const expanded=!!v.tech?.tools.find(t=>t.id==='station')?.owned;
    const rest=v.street?.rest;
    const roads=v.street?.covered.length?new Set(v.roads.map(r=>r.i)):undefined;
    const covered=v.street?.covered.filter(i=>roads?.has(i))??[];
    const key=JSON.stringify([carts.map(p=>[p.id,p.kind,p.front]),covered,rest,expanded]);
    if(!terrain&&key===this.built)return;
    this.built=key;
    const low=new StreetBatch(),top=new StreetBatch(),plan=new StreetBatch();
    for(const p of carts){
      const q=v.grid.cells[p.id];
      if(!q)continue;
      const y=groundY(v,q.id,standingPoint(q))-turfDrop;
      const pose=stallPose(q,y,p.front,.425,.295);
      cart(low,top,pose,p.kind==='tea');
    }
    const ids=new Set(covered);
    for(const id of ids)if(v.grid.cells[id])corridor(v,v.grid.cells[id],ids,low,top,plan);
    if(rest!==undefined&&v.grid.cells[rest]){
      const q=v.grid.cells[rest],front=q.sides.find(t=>t&&ids.has(t.i));
      const y=groundY(v,q.id,standingPoint(q))-turfDrop;
      const pose=stallPose(q,y,front?.i,.472,.377);
      // The hut narrows on small lots but never lowers the eaves into the view.
      pose.elements[5]=1;
      low.place(pose,()=>top.place(pose,()=>pavilion(low,top)));
    }
    if(expanded)stationRoof(v.grid.cell(v.station),top,plan);
    this.mount(this.ground,low);
    this.mount(this.high,top);
    this.mount(this.outline,plan);
  }

  dispose(){
    for(const group of [this.plots,this.ground,this.high,this.outline])clear(group);
    this.root.clear();
    this.timber?.map?.dispose();
    this.timber?.normalMap?.dispose();
    this.timber?.roughnessMap?.dispose();
    this.timber?.dispose();
    this.paint.dispose();
  }
}
