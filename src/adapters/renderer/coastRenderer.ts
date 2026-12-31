import * as T from 'three/webgpu';
import {WorksRenderer,type WorksPreview} from './islandWorks';
import {defaultLens,handFraming,type CoastLens} from '../../ports/coastLens';
import type {DecorationId} from '../../domain/decorations';
import {blocksCamera,drawDecoration} from './garden';
import {Batch,clearInstances,CoastAssets} from './coastAssets';
import {CoastTerrain} from './coastTerrain';
import {roundedCorner} from './coastMasonry';
import {Scenery} from './coastSea';
import {CoastMotion} from './coastMotion';
import {CoastMaintenance} from './coastMaintenance';
import {frameField,frameMap} from './coastCamera';
import {CoastPicking} from './coastPicking';
import {baseY,groundY,rampAt} from '../../domain/coastElevation';
import {timetable,type CoastRules} from '../../domain/coastGuests';
import type {CoastView,CoastTool} from '../../domain/coast';
import type {Tile,Vec2} from '../../domain/types';
import {mid,standingPoint,type IslandGrid} from '../../domain/quadGrid';
import {key} from '../../domain/tilemap';

export type GridOverlay='off'|'dual'|'main';
export interface CoastCameraState {
  first:boolean;shoulder?:boolean;lens:CoastLens;position:Vec2;groundY?:number;yaw:number;pitch:number;zoom:number;pan:Vec2;
}
export class CoastRenderer {
  private renderer!:T.WebGPURenderer;
  private scene=new T.Scene();
  // 试玩可挂载独立的实物。调用方负责释放自己的资源。
  readonly props=new T.Group();
  private map=new T.OrthographicCamera(-1,1,1,-1,.06,150);
  private fp=new T.PerspectiveCamera(defaultLens.fov,1,.045,150);
  private camera:T.Camera=this.map;
  private kit=new CoastAssets();
  private preview=new T.Group();
  private previewId?:DecorationId;
  private blocked=false;
  private terrain!:CoastTerrain;
  private environment!:Scenery;
  private motion!:CoastMotion;
  private care?:CoastMaintenance;
  private works?:WorksRenderer;
  private worksHint?:WorksPreview;
  previewWorks(hint?:WorksPreview){this.worksHint=hint;}
  private brushTarget?:number;
  private pressing=false;
  setBrush(patch?:number,pressing=false){this.brushTarget=patch;this.pressing=pressing;}
  private readonly ray=new T.Raycaster();
  private picking:CoastPicking;
  private readonly reception:boolean;
  private readonly hover=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
    color:0xffe387,transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide}));
  private readonly edge=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffefac}));
  private gridLines!:T.LineSegments<T.BufferGeometry,T.LineBasicMaterial>;
  private readonly outlines=new Map<string,Vec2[][]>();
  private overlay:GridOverlay='off';
  private hovered?:string;
  private outlineRevision=-1;
  private aspect=1;
  private clock=0;
  private obstacles:Vec2[]=[];
  constructor(private canvas:HTMLCanvasElement,private grid:IslandGrid,private rules:CoastRules,view?:Pick<CoastView,'elevations'|'ramps'>&Partial<Pick<CoastView,'field'>>){
    this.reception=!!view?.field;
    this.picking=new CoastPicking(grid,view?.elevations,view?.ramps);
  }
  private low=false;
  private setOutlines(){
    this.outlines.clear();this.hovered=undefined;this.outlineRevision=-1;
    for(const {id,points:p} of this.grid.cells){
      this.outlines.set(key(id),p.map((v,i)=>this.grid.primal?[v]:roundedCorner(p[(i+3)%4],v,p[(i+1)%4],.14)));
    }
    const contour=Array.from({length:Math.max(...Array.from(this.outlines.values(),a=>a.flat().length))},(_,i)=>i);
    for(const object of [this.hover,this.edge]){
      object.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*(contour.length+1)),3));
      object.frustumCulled=false;
    }
    this.hover.geometry.setIndex(this.grid.primal?Array<number>(3*contour.length).fill(0):
      contour.slice(2).flatMap(i=>[0,i,i-1]));
  }
  async init(webgl:boolean,low:boolean){
    this.low=low;
    this.renderer=new T.WebGPURenderer({canvas:this.canvas,antialias:!low,forceWebGL:webgl});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,low?1:1.5));
    await this.renderer.init();this.resize();
    this.scene.background=new T.Color(0xbce1df);
    this.scene.fog=new T.FogExp2(0xc3ded5,.026);
    const sun=new T.DirectionalLight(0xffe7bc,2.92);
    sun.position.set(-10,14,6);
    const sky=new T.HemisphereLight(0xd5f3ff,0xc09c87,1.74);
    if(!low){
      sun.castShadow=true;
      sun.target.position.set(this.grid.width*.5,0,this.grid.depth*.5);
      sun.position.add(sun.target.position);
      const shadow=sun.shadow;
      shadow.mapSize.set(2048,2048);shadow.radius=2.25;shadow.normalBias=.017;shadow.bias=-.00022;
      const span=Math.hypot(this.grid.width,this.grid.depth)*.5+1;
      Object.assign(shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:54});
      shadow.camera.updateProjectionMatrix();
      this.renderer.shadowMap.enabled=true;
      this.scene.add(sun.target);
    }
    this.scene.add(sun,sky,this.fp);
    await this.kit.load();
    this.motion=new CoastMotion(this.kit);this.fp.add(this.motion.firstHand);
    this.environment=new Scenery(this.kit,this.grid,low,this.reception);
    this.terrain=new CoastTerrain(this.kit);
    this.scene.add(this.environment.root,this.terrain.root,this.motion.root,this.props);
    this.gridLines=new T.LineSegments(new T.BufferGeometry(),
      new T.LineBasicMaterial({color:0xe7e4ad,transparent:true,opacity:.23}));
    this.setOutlines();
    this.scene.add(this.hover,this.edge,this.gridLines,this.preview);
    return (this.renderer.backend as unknown as {isWebGLBackend?:boolean}).isWebGLBackend?'webgl2' as const:'webgpu' as const;
  }
  resize(){
    const w=this.canvas.clientWidth||window.innerWidth,h=this.canvas.clientHeight||window.innerHeight;
    this.renderer.setSize(w,h,false);this.aspect=w/h;
    this.fp.aspect=this.aspect;this.fp.updateProjectionMatrix();
  }
  pose(state:CoastCameraState) {
    const field=state.first||!!state.shoulder;
    this.camera=field?this.fp:this.map;
    if(field){
      frameField(this.fp,state,this.obstacles);
      const scale=handFraming(state.lens.fov);
      this.motion.firstHand.scale.set(scale,scale,1);
    } else frameMap(this.map,this.aspect,this.grid.width,this.grid.depth,state.zoom,state.pan,!!this.picking.elevations.length);
    this.gridLines.visible=!field&&this.overlay!=='off';
    // A light outline remains readable through the shoulder and close foliage.
    this.edge.material.depthTest=!field;
    this.edge.renderOrder=field?6:0;
    (this.scene.fog as T.FogExp2).density=field?2/state.lens.distance:.002;
  }
  /** 试玩在相机上挂手持物，场景重建后再沿实际坑沿放置物件。 */
  attachHand(object:T.Object3D){this.fp.add(object);}
  lowerHand(metres:number){this.motion.firstHand.position.y=-metres;}
  prepareGround(view:CoastView,clear:ReadonlySet<number>,soil?:T.MeshStandardMaterial,deposit?:ReadonlySet<number>){
    this.terrain.update(view,clear,soil,deposit);
  }
  rim(tile:Tile):readonly Vec2[]{
    const {points}=this.grid.cell(tile);
    const ring=this.terrain.outline(tile,points.length);
    return ring.length>=3?ring:points;
  }
  setCornerPreview(show:boolean){this.terrain.setCornerPreview(show);}
  get mapHeight(){return this.map.top-this.map.bottom;}
  project(p:Vec2,y=0){
    const v=new T.Vector3(p.x,y,p.z).project(this.camera);
    if(v.z< -1||v.z>1||Math.abs(v.x)>1||Math.abs(v.y)>1)return;
    return {x:(v.x+1)*.5*this.canvas.clientWidth,y:(1-v.y)*.5*this.canvas.clientHeight};
  }
  projectGuest(id:string){
    const p=this.motion.guestHead(id);
    return p&&this.project(p,p.y);
  }
  previewDecoration(tile:Tile|undefined,id:DecorationId,turn:number,blocked:boolean){
    this.blocked=blocked;
    this.preview.visible=!!tile&&!blocked;
    if(!this.preview.visible||!tile)return;
    if(id!==this.previewId){
      clearInstances(this.preview);
      const batch=new Batch(this.kit);
      drawDecoration(batch,this.kit,id,0,0,0);
      batch.build(this.preview);
      this.previewId=id;
    }
    const p=standingPoint(this.grid.cell(tile));
    this.preview.position.set(p.x,baseY(this.picking,tile)+.025,p.z);
    this.preview.rotation.y=turn*Math.PI/2;
  }
  pick(x:number,y:number){
    const rect=this.canvas.getBoundingClientRect();
    const nx=(x-rect.x)/rect.width*2-1,ny=1-(y-rect.y)/rect.height*2;
    this.ray.setFromCamera(new T.Vector2(nx,ny),this.camera);
    return this.picking.pick(this.ray.ray);
  }
  action(t:Tile,height=baseY(this.picking,t),showRing=true){
    this.motion.action(this.grid.center(t),this.clock,height,showRing);
  }
  // Grid visibility does not change the interaction topology.
  setGridOverlay(mode:GridOverlay){
    this.overlay=mode;
    this.gridLines.visible=this.camera===this.map&&mode!=='off';
    const enabled=mode==='dual';
    this.outlineRevision=-1;
    this.gridLines.material.color.setHex(enabled?0xb9fff7:0xe7e4ad);
    this.gridLines.material.opacity=enabled?(this.grid.primal ? .52 : .92):.23;
  }
  render(v:CoastView,tool:CoastTool|null,hover:Tile|undefined,pose:CoastCameraState,time:number,alpha:number,detail?:T.Camera){
    if(v.grid!==this.grid){
      this.grid=v.grid;
      this.scene.remove(this.environment.root);this.environment.dispose();
      this.environment=new Scenery(this.kit,this.grid,this.low,this.reception);
      this.scene.add(this.environment.root);
      if(this.works){this.scene.remove(this.works.root);this.works.dispose();this.works=undefined;}
      this.setOutlines();
    }
    if(this.picking.elevations!==v.elevations)this.picking=new CoastPicking(this.grid,v.elevations,v.ramps);
    this.terrain.update(v);this.clock=time;
    if(v.waterway){
      if(!this.works){
        this.works=new WorksRenderer(this.grid,id=>this.rim(this.grid.cells[id].id));
        this.scene.add(this.works.root);
      }
      this.works.update(v,time,this.worksHint,!pose.first);
    }
    if(v.maintenance){
      if(!this.care){this.care=new CoastMaintenance();this.scene.add(this.care.root);}
      this.care.update(v,time,this.brushTarget,this.pressing,pose.position);
      if(pose.first&&(tool==='brush'||v.pools.some(p=>p.maintenance?.inside)))hover=undefined;
    }
    if(this.outlineRevision!==v.revision){
      this.obstacles=v.lamps.filter(t=>blocksCamera(t.decoration))
        .map(t=>standingPoint(v.grid.cell(t)));
      if(pose.shoulder)this.pose(pose);
      const lines:T.Vector3[]=[];
      if(this.grid.primal&&this.overlay!=='off'){
        const display=this.overlay==='dual'?this.grid:this.grid.primal;
        for(const q of display.cells)q.points.forEach((a,i)=>{
          const j=(i+1)%q.points.length,b=q.points[j];
          if(q.sides[i]&&q.indices[i]>=q.indices[j])return;
          const point=(p:Vec2,h:number)=>new T.Vector3(p.x,h+.045,p.z);
          if(display===this.grid){
            const rim=(p:Vec2)=>Math.max(groundY(v,q.id,p),groundY(v,q.sides[i],p));
            lines.push(point(a,rim(a)),point(b,rim(b)));
          }else{
            // A primal edge runs from one dual centre to the next. Break it
            // at the welded midpoint where it crosses a terrace riser.
            const from=this.grid.cells[q.indices[i]].id,to=this.grid.cells[q.indices[j]].id;
            const start=baseY(v,from),end=baseY(v,to),m=mid(a,b);
            const left=groundY(v,from,m),right=groundY(v,to,m);
            lines.push(point(a,start),point(m,left),point(m,right),point(b,end));
            if(Math.abs(left-right)>1e-6)lines.push(point(m,left),point(m,right));
          }
        });
      }else if(this.overlay==='dual'){
        const segment=(a:Vec2,b:Vec2)=>lines.push(new T.Vector3(a.x,.045,a.z),new T.Vector3(b.x,.045,b.z));
        for(const d of v.dualTiles){
          // Each spoke is shared by two dual cells. Emit only the outgoing
          // one per sector plus the open ends at the world boundary.
          for(const s of d.sectors)segment(s.points[1],s.points[2]);
          if(d.boundary){
            segment(d.center,d.sectors[0].points[1]);
            segment(d.center,d.sectors.at(-1)!.points[3]);
          }
        }
      }else if(this.overlay==='main'){
        const filled=new Set([...v.roads,...v.pools.flatMap(p=>p.shape.cells)].map(key));
        const segment=(a:Vec2,b:Vec2)=>lines.push(new T.Vector3(a.x,.017,a.z),new T.Vector3(b.x,.017,b.z));
        for(const q of this.grid.cells){
          if(filled.has(key(q.id)))continue;
          const corners=this.outlines.get(key(q.id))!;
          corners.forEach((arc,i)=>{
            const peer=q.sides[i],prior=q.sides[(i+3)%4],j=(i+1)%4;
            if(peer&&filled.has(key(peer)))return;
            if(!prior||!filled.has(key(prior)))for(let k=1;k<arc.length;k++)segment(arc[k-1],arc[k]);
            if(!peer||q.indices[i]<q.indices[j])segment(arc.at(-1)!,corners[j][0]);
          });
        }
      }
      this.canvas.dataset.grid=this.overlay;
      this.canvas.dataset.editGrid=this.grid.primal?'dual':'main';
      this.canvas.dataset.dualCells=String(v.dualTiles.length);
      this.gridLines.geometry.dispose();
      this.gridLines.geometry=new T.BufferGeometry().setFromPoints(lines);
      this.outlineRevision=v.revision;
      this.hovered=undefined;
    }
    this.environment.extension.visible=!!v.tech?.tools.find(t=>t.id==='station')?.owned;
    this.environment.setTrain(timetable(v.tick+alpha,this.rules.train).offset);
    this.motion.update(v,detail?null:tool,pose.position,Math.PI-pose.yaw,!!detail||pose.first,time,alpha,this.environment.stationX,
      pose.shoulder?pose.pitch:undefined,pose.shoulder?this.fp:undefined,pose.groundY,this.pressing);
    const accent=this.blocked||tool==='erase'?0xfb7952:tool==='bucket'?0x56eeed:0xffdd78;
    if(hover&&this.hovered!==key(hover)){
      this.hovered=key(hover);
      const dug=v.holes.some(t=>key(t)===this.hovered);
      const basin=v.pools.some(p=>p.shape.cells.some(t=>key(t)===this.hovered));
      // A translucent lid looks like a filled bath. Limit the tint to dry
      // ground so that only simulated water can change the waterline.
      this.hover.visible=!dug&&!basin;
      const points=dug?this.terrain.outline(hover,this.grid.cell(hover).points.length):this.outlines.get(this.hovered)!.flat();
      if(this.edge.geometry.getAttribute('position').count<points.length+1){
        this.edge.geometry.dispose();
        this.edge.geometry=new T.BufferGeometry();
        this.edge.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*(points.length+1)),3));
      }
      // Close the line explicitly on both WebGPU and WebGL 2.
      this.edge.geometry.setDrawRange(0,points.length+1);
      const line=this.edge.geometry.getAttribute('position'),fill=this.hover.geometry.getAttribute('position');
      const ramp=rampAt(v,hover);
      points.forEach((p,n)=>{
        const y=groundY(v,hover,p)+(dug?-.023:.054);
        line.setXYZ(n,p.x,y,p.z);
        if(this.hover.visible)fill.setXYZ(n,p.x,y,p.z);
      });
      line.setXYZ(points.length,line.getX(0),line.getY(0),line.getZ(0));
      line.needsUpdate=true;
      if(this.hover.visible){
        if(this.grid.primal){
          // Ramps follow the actual non-coplanar fan. Flat, clipped shores
          // can be concave, so their outline needs a polygon triangulator.
          if(ramp)fill.setXYZ(points.length,ramp.center.x,baseY(v,hover)+.054,ramp.center.z);
          const triangles=ramp?points.flatMap((_,i)=>[points.length,(i+1)%points.length,i]):
            T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(p.x,p.z)),[]).flat();
          const index=this.hover.geometry.index!;
          index.array.set(triangles);index.needsUpdate=true;
          this.hover.geometry.setDrawRange(0,triangles.length);
        }
        fill.needsUpdate=true;
      }
    }
    if(!hover){this.hover.visible=false;this.hovered=undefined;}
    this.edge.visible=!!hover;
    this.edge.material.color.setHex(this.hover.visible?0xffefac:accent);
    this.hover.material.color.setHex(accent);
    this.renderer.render(this.scene,detail??this.camera);
  }
  dispose(){
    clearInstances(this.preview);
    this.works?.dispose();this.care?.dispose();this.motion.dispose();this.environment.dispose();this.terrain.dispose();
    for(const o of [this.hover,this.edge,this.gridLines]){o.geometry.dispose();o.material.dispose();}
    this.scene.traverse(o=>{if(o instanceof T.DirectionalLight)o.shadow.dispose();});
    this.kit.dispose();this.renderer.dispose();
  }
}
