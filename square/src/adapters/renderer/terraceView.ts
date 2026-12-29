import * as T from 'three/webgpu';
import type {QuadGrid} from '../../domain/quadGrid';
import {squareHalves,type SquareRelief,type TerrainFace,type TerrainOp} from '../../domain/squareRelief';
import type {CoastView} from '../../domain/coast';
import type {Tile,Vec2} from '../../domain/types';
import {key} from '../../domain/tilemap';
import type {FieldPose} from './coastCamera';
import {defaultLens} from '../../ports/coastLens';

// Start on the seaward side. A quarter-turn of the tool is independent of the
// eight possible map bearings. The logical grid never rotates.
export const mapBearing=(angle:number)=>Math.PI+angle*Math.PI/4;
const elevation=39*Math.PI/180;
const incline=Math.sin(elevation);
const centerBias=.117;

export function terraceDelta(angle:number,dx:number,dy:number):Vec2 {
  const a=mapBearing(angle),s=Math.sin(a),c=Math.cos(a);
  const forward=dy/incline;
  return {x:c*dx+s*forward,z:-s*dx+c*forward};
}

/** Keep the surface below the cursor fixed, including on an elevated shelf.
 * The orthographic shift is independent of the target's height. */
export function terraceZoomShift(angle:number,px:number,py:number,mapHeight:number,ratio:number) {
  const f=(1-1/ratio)*mapHeight;
  return terraceDelta(angle,px*f,(py+centerBias*.5)*f);
}

export function frameTerraceMap(camera:T.OrthographicCamera,aspect:number,grid:QuadGrid,
  zoom:number,pan:Vec2,angle:number) {
  const a=mapBearing(angle),s=Math.sin(a),c=Math.cos(a);
  // Project the island's actual outline once per view change. Leave room for
  // the station in front, the high ridge behind and the player's tool tray.
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const p of grid.vertices) {
    const u=c*p.x-s*p.z,v=s*p.x+c*p.z;
    left=Math.min(left,u);right=Math.max(right,u);
    top=Math.min(top,v);bottom=Math.max(bottom,v);
  }
  const half=Math.max(((bottom-top)*incline+1.15)*.70,(right-left)/aspect*.70)/zoom;
  const u=(left+right)*.5, v=(top+bottom)*.5+half*centerBias/incline;
  const x=c*u+s*v+pan.x, z=-s*u+c*v+pan.z;
  camera.top=half;camera.bottom=-half;camera.right=half*aspect;camera.left=-camera.right;
  camera.position.set(x+s*54*Math.cos(elevation),.46+54*incline,z+c*54*Math.cos(elevation));
  camera.lookAt(x,.46,z);
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
}

type Vertex=TerrainFace[number];
type FaceHit={tile:Tile;side:number;point:T.Vector3};
export type TerrainPreview={
  op:TerrainOp;turn:number;error?:string;basin?:boolean;
  line?:{span:number;tiles:readonly Tile[];relief?:SquareRelief};
};
interface Triangle {tile:Tile;a:T.Vector3;b:T.Vector3;c:T.Vector3}
const vector=(p:Vertex)=>new T.Vector3(p.x,p.y,p.z);

/** Ray-test solid terrain, including the vertical diagonal between half tiles.
 * Holes and pools keep their mouths pickable so a second stroke hits the
 * same cell even if its bottom was lowered by the first stroke. */
export class TerracePicker {
  private faces:Triangle[]=[];
  private last?:SquareRelief;
  private point=new T.Vector3();
  private ray=new T.Ray();
  constructor(private grid:QuadGrid){}
  sync(relief:SquareRelief){
    if(this.last===relief)return;
    this.last=relief;
    this.faces=[];
    for(const {id:tile} of this.grid.cells)for(const face of relief.faces(tile)){
      const pts=face.map(vector);
      const add=(a:T.Vector3,b:T.Vector3,c:T.Vector3)=>this.faces.push({tile,a,b,c});
      for(let i=2;i<pts.length;i++)add(pts[0],pts[i-1],pts[i]);
      for(let i=0;i<pts.length;i++){
        const a=pts[i],b=pts[(i+1)%pts.length];
        if(a.y===0&&b.y===0)continue;
        const lowA=new T.Vector3(a.x,0,a.z),lowB=new T.Vector3(b.x,0,b.z);
        if(a.y>0)add(a,b,lowA);
        if(b.y>0)add(lowA,b,lowB);
      }
    }
  }
  eye(pose:FieldPose,floor:number) {
    const {position,yaw,pitch,lens=defaultLens}=pose;
    this.ray.origin.set(position.x,floor+lens.eye,position.z);
    const d=Math.cos(pitch);
    this.ray.direction.set(Math.sin(yaw)*d,Math.sin(pitch),-Math.cos(yaw)*d);
    return this.hit(this.ray);
  }
  hit(ray:T.Ray):FaceHit|undefined {
    let nearest=Infinity,tile:Tile|undefined;
    const point=new T.Vector3();
    for(const tri of this.faces){
      if(!ray.intersectTriangle(tri.a,tri.b,tri.c,false,this.point))continue;
      const d=ray.origin.distanceToSquared(this.point);
      if(d<nearest){
        nearest=d;tile=tri.tile;point.copy(this.point);
      }
    }
    if(tile)return {tile,point,side:this.grid.sideAt(tile,point)};
  }
}

export function terraceHeight(view:CoastView,p:Vec2) {
  const tile=view.relief&&view.grid.at(p);
  return tile?view.relief!.height(tile,p):0;
}

function emitLine(points:number[],a:Vertex,b:Vertex,lift:number){
  points.push(a.x,a.y+lift,a.z,b.x,b.y+lift,b.z);
}
function place(target:T.Mesh|T.LineSegments,positions:number[]) {
  const attr=target.geometry.getAttribute('position');
  if(!attr||attr.array.length<positions.length){
    target.geometry.dispose();
    target.geometry=new T.BufferGeometry();
    target.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(T.MathUtils.ceilPowerOfTwo(Math.max(positions.length/3,60))*3),3));
  }
  const position=target.geometry.getAttribute('position');
  position.array.set(positions);position.needsUpdate=true;
  target.geometry.setDrawRange(0,positions.length/3);
  target.frustumCulled=false;
}
const stroke=(color:number)=>new T.LineSegments(new T.BufferGeometry(),
  new T.LineBasicMaterial({color,transparent:true,opacity:1,depthTest:false,depthWrite:false}));
const paint=(color:number)=>new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({
  color,transparent:true,opacity:.38,depthWrite:false,depthTest:false,side:T.DoubleSide,
}));

/** Overlay only. The preview uses the same candidate geometry as construction.
 * Teal keeps the crest (or water), amber marks the low (or dry) side. */
export class TerraceOverlay {
  readonly root=new T.Group();
  private readonly contour=stroke(0xfff0a8);
  private readonly split=stroke(0xfff9d1);
  private readonly cap=paint(0x9fffd0);
  private readonly apron=paint(0xffba4b);
  private cache='';
  private lastGrid?:QuadGrid;
  constructor(){
    this.root.add(this.cap,this.apron,this.contour,this.split);
    this.root.children.forEach((o,i)=>o.renderOrder=4+i);
  }
  draw(view:CoastView,tile:Tile|undefined,style:number,blocked:boolean,edit?:TerrainPreview){
    const relief=view.relief;
    this.root.visible=!!tile&&!!relief;
    if(!tile||!relief)return;
    const strip=edit?.line,basin=edit?.basin;
    const tag=[view.revision,key(tile),style,blocked,edit?.op,edit?.turn,edit?.error,
      strip?.span,strip?.tiles[0]&&key(strip.tiles[0])].join('/');
    if(tag===this.cache&&this.lastGrid===view.grid)return;
    this.cache=tag;this.lastGrid=view.grid;
    const preview=strip?.relief??(edit&&!edit.error&&!basin?relief.preview(tile,edit.op,edit.turn):undefined);
    const form=relief.get(tile),id=key(tile);
    const pond=strip?undefined:view.pools.find(p=>p.shape.cells.some(t=>key(t)===id));
    const dry=pond?.cuts.find(c=>key(c)===id);
    const sameForm=edit&&!strip&&!basin&&edit.op===form.kind&&edit.turn===form.turn;
    const danger=!!edit?.error&&!sameForm&&!(dry&&edit.op==='cut')||blocked;
    const angle=basin&&edit?.op==='cut'&&!edit.error?edit.turn:
      basin&&edit?.op==='level'&&!edit.error?undefined:dry?.turn;
    const hollow=!strip&&(!!pond||view.holes.some(t=>key(t)===id));
    const line:number[]=[],divider:number[]=[],high:number[]=[],low:number[]=[];
    for(const cell of strip?.tiles??[tile]){
      const faces=angle!==undefined?
        squareHalves(view.grid.cell(cell).points,angle).map(face=>face.map(p=>({...p,y:relief.height(cell)}))):
        (preview??relief).faces(cell);
      const lowered=strip&&preview&&faces.length===1&&preview.height(cell)<relief.height(cell);
      for(const [n,face] of faces.entries()){
        const target=n||lowered?low:high;
        for(let i=2;i<face.length;i++){
          for(const p of [face[0],face[i-1],face[i]])target.push(p.x,p.y+.04,p.z);
        }
        for(let i=0;i<face.length;i++){
          const a=face[i],b=face[(i+1)%face.length];
          const diagonal=a.x!==b.x&&a.z!==b.z;
          emitLine(diagonal?divider:line,a,b,.055);
          if(diagonal&&n===0&&angle===undefined){
            const lo=faces[1][0].y;
            for(const p of [a,b])emitLine(divider,p,{...p,y:lo},.055);
          }
        }
      }
      if(preview)for(const p of view.grid.cell(cell).points){
        const start={...p,y:relief.height(cell,p)},end={...p,y:preview.height(cell,p)};
        if(start.y!==end.y)emitLine(line,start,end,.05);
      }
    }
    this.contour.material.color.setHex(danger?0xff824a:edit?0xbeffe1:style);
    this.cap.material.color.setHex(danger?0xff5937:basin?0x44f2ee:edit?0x63f9b4:style);
    this.cap.material.opacity=edit?.op==='cut'?.48:.32;
    this.apron.material.color.setHex(danger?0xff5937:0xffb73a);
    this.apron.material.opacity=edit?.op==='cut'?.48:.28;
    this.cap.visible=!hollow||!!basin&&!danger;
    this.apron.visible=low.length>0&&this.cap.visible;
    this.split.visible=divider.length>0;
    place(this.cap,high);place(this.contour,line);
    if(low.length)place(this.apron,low);
    if(divider.length)place(this.split,divider);
  }
  dispose(){
    for(const o of [this.cap,this.apron,this.contour,this.split]){
      o.geometry.dispose();o.material.dispose();
    }
  }
}

// Follow ramps and split each diagonal into its two real top edges. Dual
// spokes stop at the centre of their own surface and are never pick targets.
export function terraceLines(view:CoastView,dual:boolean) {
  const r=view.relief!,lines:number[]=[];
  if(dual) {
    for(const {id,points,center} of view.grid.cells){
      const f=(p:Vec2)=>({...p,y:r.height(id,p)});
      for(let i=0;i<4;i++){
        const a=points[i],b=points[(i+1)%4];
        const m={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
        const start=f(m),end=f(center);
        if(r.get(id).kind==='cut')end.y=start.y;
        emitLine(lines,start,end,.04);
      }
    }
  }else{
    const seen=new Set<string>();
    for(const {id} of view.grid.cells)for(const face of r.faces(id))for(let i=0;i<face.length;i++){
      const a=face[i],b=face[(i+1)%face.length];
      const u=[a.x,a.y,a.z].join(','),v=[b.x,b.y,b.z].join(',');
      const segment=u<v?u+'/'+v:v+'/'+u;
      if(seen.has(segment))continue;
      seen.add(segment);
      emitLine(lines,a,b,.026);
    }
  }
  return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(lines,3));
}
