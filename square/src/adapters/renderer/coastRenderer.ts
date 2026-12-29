import * as T from 'three/webgpu';
import {defaultLens,handFraming,type CoastLens} from '../../ports/coastLens';
import type {DecorationId} from '../../domain/decorations';
import {blocksCamera,drawDecoration} from './garden';
import {Batch,clearInstances,CoastAssets} from './coastAssets';
import {CoastTerrain} from './coastTerrain';
import {roundedCorner} from './coastMasonry';
import {Scenery} from './coastSea';
import {CoastMotion} from './coastMotion';
import {aimAtGround,frameField,frameMap} from './coastCamera';
import {standingY} from './squareTerrain';
import {TerraceOverlay,TerracePicker,frameTerraceMap,terraceHeight,terraceLines,type TerrainPreview} from './terraceView';
import {timetable,type CoastRules} from '../../domain/coastGuests';
import type {CoastView,CoastTool} from '../../domain/coast';
import type {Tile,Vec2} from '../../domain/types';
import type {QuadGrid} from '../../domain/quadGrid';
import {key} from '../../domain/tilemap';

export type GridOverlay='off'|'dual'|'main';
export interface CoastCameraState {
  first:boolean;shoulder?:boolean;lens:CoastLens;position:Vec2;yaw:number;pitch:number;zoom:number;pan:Vec2;
  terrace?:{view:CoastView;angle:number;edit?:TerrainPreview};
}
export class CoastRenderer {
  private renderer!:T.WebGPURenderer;
  private scene=new T.Scene();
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
  private readonly ray=new T.Raycaster();
  private readonly plane=new T.Plane(new T.Vector3(0,1,0),0);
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
  private fieldTarget?:Vec2;
  private picker?:TerracePicker;
  private terraceHover?:TerraceOverlay;
  private terraceView?:CoastView;
  private framed?:{aspect:number;angle:number;zoom:number;x:number;z:number};
  private fieldHit?:ReturnType<TerracePicker['hit']>;
  get eyeTarget(){return this.fieldHit?.point;}
  constructor(private canvas:HTMLCanvasElement,private grid:QuadGrid,private rules:CoastRules){}
  async init(webgl:boolean,low:boolean){
    this.renderer=new T.WebGPURenderer({canvas:this.canvas,antialias:!low,forceWebGL:webgl});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,low?1:1.5));
    await this.renderer.init();this.resize();
    this.scene.background=new T.Color(0x9ac8ce);
    this.scene.fog=new T.FogExp2(0xa0c8cd,.026);
    const sun=new T.DirectionalLight(0xffe2b0,2.52);
    sun.position.set(-9,16,5);
    const sky=new T.HemisphereLight(0xe0f7fd,0x857362,1.86);
    if(!low){
      sun.castShadow=true;
      sun.target.position.set(this.grid.width*.5,0,this.grid.depth*.5);
      sun.position.add(sun.target.position);
      const shadow=sun.shadow;
      shadow.mapSize.set(2048,2048);shadow.normalBias=.017;shadow.bias=-.00022;
      const span=Math.hypot(this.grid.width,this.grid.depth)*.5+1;
      Object.assign(shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:54});
      shadow.camera.updateProjectionMatrix();
      this.renderer.shadowMap.enabled=true;
      this.scene.add(sun.target);
    }
    this.scene.add(sun,sky,this.fp);
    await this.kit.load();
    this.motion=new CoastMotion(this.kit);this.fp.add(this.motion.firstHand);
    this.environment=new Scenery(this.kit,this.grid,low);
    this.terrain=new CoastTerrain(this.kit);
    this.scene.add(this.environment.root,this.terrain.root,this.motion.root);
    this.gridLines=new T.LineSegments(new T.BufferGeometry(),
      new T.LineBasicMaterial({color:0xe7e4ad,transparent:true,opacity:.23}));
    for(const {id,points:p} of this.grid.cells){
      this.outlines.set(key(id),p.map((v,i)=>roundedCorner(p[(i+3)%4],v,p[(i+1)%4],.14)));
    }
    const contour=this.outlines.get(key(this.grid.station))!.flat().map((_,i)=>i);
    for(const object of [this.hover,this.edge]){
      object.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*(contour.length+1)),3));
      object.frustumCulled=false;
    }
    this.hover.geometry.setIndex(contour.slice(2).flatMap(i=>[0,i,i-1]));
    this.scene.add(this.hover,this.edge,this.gridLines,this.preview);
    if(this.grid.square){
      this.picker=new TerracePicker(this.grid);
      this.terraceHover=new TerraceOverlay();
      this.scene.add(this.terraceHover.root);
    }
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
    const terrace=state.terrace;
    if(terrace&&this.terraceView?.grid!==terrace.view.grid)this.outlineRevision=-1;
    this.terraceView=terrace?.view;
    if(terrace?.view.relief)this.picker!.sync(terrace.view.relief);
    if(field){
      if(terrace){
        const floor=standingY(terrace.view,state.position);
        this.fieldHit=this.picker!.eye(state,floor);
        frameField(this.fp,state,this.obstacles,{
          floor,target:this.eyeTarget,elevationAt:p=>terraceHeight(terrace.view,p),
        });
      }else{
        frameField(this.fp,state,this.obstacles);
        this.fieldTarget=aimAtGround(state);
      }
      const scale=handFraming(state.lens.fov);
      this.motion.firstHand.scale.set(scale,scale,1);
    } else if(terrace){
      const {angle}=terrace,{zoom,pan}=state,{aspect,framed}=this;
      if(!framed||framed.angle!==angle||framed.aspect!==aspect||framed.zoom!==zoom||
         framed.x!==pan.x||framed.z!==pan.z){
        frameTerraceMap(this.map,aspect,this.grid,zoom,pan,angle);
        this.framed={aspect,angle,zoom,x:pan.x,z:pan.z};
      }
    } else frameMap(this.map,this.aspect,this.grid.width,this.grid.depth,state.zoom,state.pan);
    this.gridLines.visible=!field&&this.overlay!=='off';
    // A light outline remains readable through the shoulder and close foliage.
    this.edge.material.depthTest=!field;
    this.edge.renderOrder=field?6:0;
    (this.scene.fog as T.FogExp2).density=field?2/state.lens.distance:.002;
  }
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
    const p=this.grid.center(tile);
    this.preview.position.set(p.x,(this.terraceView?.relief?.height(tile)??0)+.025,p.z);
    this.preview.rotation.y=turn*Math.PI/2;
  }
  pick(x:number,y:number){
    const rect=this.canvas.getBoundingClientRect();
    const nx=(x-rect.x)/rect.width*2-1,ny=1-(y-rect.y)/rect.height*2;
    let p:Vec2|null|undefined;
    if(this.camera===this.fp&&Math.abs(nx)<1e-6&&Math.abs(ny)<1e-6){
      if(this.picker)return this.fieldHit;
      p=this.fieldTarget;
    }else{
      this.ray.setFromCamera(new T.Vector2(nx,ny),this.camera);
      if(this.picker)return this.picker.hit(this.ray.ray);
      p=this.ray.ray.intersectPlane(this.plane,new T.Vector3());
    }
    if(!p)return;
    const tile=this.grid.at(p);
    if(!tile)return;
    return {tile,side:this.grid.sideAt(tile,p)};
  }
  action(t:Tile){this.motion.action(this.grid.center(t),this.clock,this.terraceView?.relief?.height(t)??0);}
  // A diagnostic only. Gameplay always picks a primal quad, even under cyan lines.
  setGridOverlay(mode:GridOverlay){
    this.overlay=mode;
    this.gridLines.visible=this.camera===this.map&&mode!=='off';
    const enabled=mode==='dual';
    this.outlineRevision=-1;
    this.gridLines.material.color.setHex(enabled?0xb9fff7:0xe7e4ad);
    this.gridLines.material.opacity=enabled?.92:this.grid.square?.32:.23;
  }
  render(v:CoastView,tool:CoastTool,hover:Tile|undefined,pose:CoastCameraState,time:number,alpha:number){
    this.terrain.update(v);this.clock=time;
    if(this.outlineRevision!==v.revision){
      this.obstacles=v.lamps.filter(t=>blocksCamera(t.decoration))
        .map(t=>v.grid.center(t));
      if(pose.shoulder)this.pose(pose);
      const lines:T.Vector3[]=[];
      if(!v.relief&&this.overlay==='dual'){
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
      }else if(!v.relief&&this.overlay==='main'){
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
      this.canvas.dataset.dualCells=String(v.dualTiles.length);
      this.gridLines.geometry.dispose();
      this.gridLines.geometry=v.relief&&this.overlay!=='off'?
        terraceLines(v,this.overlay==='dual'):new T.BufferGeometry().setFromPoints(lines);
      this.outlineRevision=v.revision;
      this.hovered=undefined;
    }
    this.environment.setTrain(timetable(v.tick+alpha,this.rules.train).offset);
    this.motion.update(v,tool,pose.position,Math.PI-pose.yaw,pose.first,time,alpha,this.environment.stationX,
      pose.shoulder?pose.pitch:undefined,pose.shoulder?this.fp:undefined);
    const accent=this.blocked||tool==='erase'?0xfb7952:tool==='bucket'?0x56eeed:0xffdd78;
    if(this.terraceHover){
      this.hover.visible=this.edge.visible=false;
      this.terraceHover.draw(v,hover,accent,this.blocked,pose.terrace?.edit);
      this.renderer.render(this.scene,this.camera);
      return;
    }
    if(hover&&this.hovered!==key(hover)){
      this.hovered=key(hover);
      const dug=v.holes.some(t=>key(t)===this.hovered);
      const basin=v.pools.some(p=>p.shape.cells.some(t=>key(t)===this.hovered));
      // A translucent lid looks like a filled bath. Limit the tint to dry
      // ground so that only simulated water can change the waterline.
      this.hover.visible=!dug&&!basin;
      const points=dug?this.terrain.outline(hover):this.outlines.get(this.hovered)!.flat();
      if(this.edge.geometry.getAttribute('position').count<points.length+1){
        this.edge.geometry.dispose();
        this.edge.geometry=new T.BufferGeometry();
        this.edge.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*(points.length+1)),3));
      }
      // Close the line explicitly on both WebGPU and WebGL 2.
      this.edge.geometry.setDrawRange(0,points.length+1);
      const line=this.edge.geometry.getAttribute('position'),fill=this.hover.geometry.getAttribute('position');
      points.forEach((p,n)=>{
        line.setXYZ(n,p.x,dug?-.023:.054,p.z);
        if(this.hover.visible)fill.setXYZ(n,p.x,.054,p.z);
      });
      line.setXYZ(points.length,line.getX(0),line.getY(0),line.getZ(0));
      line.needsUpdate=true;
      if(this.hover.visible)fill.needsUpdate=true;
    }
    if(!hover){this.hover.visible=false;this.hovered=undefined;}
    this.edge.visible=!!hover;
    this.edge.material.color.setHex(this.hover.visible?0xffefac:accent);
    this.hover.material.color.setHex(accent);
    this.renderer.render(this.scene,this.camera);
  }
  dispose(){
    clearInstances(this.preview);
    this.motion.dispose();this.environment.dispose();this.terrain.dispose();
    this.terraceHover?.dispose();
    for(const o of [this.hover,this.edge,this.gridLines]){o.geometry.dispose();o.material.dispose();}
    this.scene.traverse(o=>{if(o instanceof T.DirectionalLight)o.shadow.dispose();});
    this.kit.dispose();this.renderer.dispose();
  }
}
