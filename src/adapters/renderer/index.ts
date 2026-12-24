import * as THREE from 'three/webgpu';
import type { BathSnapshot, GuestView, WaterSnapshot } from '../../ports/types';
import type { TerrainSnapshot, Tile, Vec2 } from '../../domain/types';
import { SceneMotion } from './motion';

export type RenderFrame = Readonly<{
  terrain: TerrainSnapshot;
  water: WaterSnapshot & { sources: readonly { tile: Tile }[]; pools: readonly RenderPool[]; pipes: readonly Readonly<{sourceId:string;poolId:string;tiles:readonly Readonly<{i:number;j:number}>[];connected:boolean;flowLPerMinute:number}>[] };
  baths: readonly BathSnapshot[];
  guests: readonly (GuestView & { bathPosition?: Vec2 })[];
  decorations?: readonly Readonly<Record<string, unknown>>[];
  selection?: Readonly<{ kind: 'tile' | 'pool' | 'guest'; id: string }>;
  tick: number;
}>;
type RenderPool = Readonly<{ id:string; vertices: readonly Vec2[]; islands: readonly (readonly Vec2[])[]; volumeL:number; capacityL:number; quality:number }>;
export type RendererMode = 'firstPerson' | 'build';
export type RendererAdapter = {
  init(canvas: HTMLCanvasElement, opts: { forceWebGL: boolean; quality: 'low' | 'high' }): Promise<{ backend: 'webgpu' | 'webgl2' }>;
  render(frame: RenderFrame): void;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
  setMode(mode: RendererMode): void;
  setBuildPreview(points: readonly Readonly<{ x: number; z: number }>[], valid?: boolean): void;
  clearBuildPreview(): void;
  pick(clientX: number, clientY: number): Readonly<{ tile: Readonly<{ i: number; j: number }> | null; poolId?: string }>;
  setLook(yaw: number, pitch: number): void;
  setPosition(x: number, y: number, z: number): void;
  projectTarget(point: Vec2): { x: number; y: number } | undefined;
  triggerAction(action: 'dig' | 'pour'): void;
  isHandheldVisible(): boolean;
};

const mat = (color: number, roughness = .78, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const mats = {
  timber: mat(0x68432e), timberLight: mat(0x9b6843), lacquer: mat(0x382b29, .32), stone: mat(0x58625f), stoneLight: mat(0x87908a), moss: mat(0x536b47), paper: new THREE.MeshStandardMaterial({ color: 0xffdca2, roughness: .86, emissive: 0xb96b24, emissiveIntensity: .32 }), roof: mat(0x34434a, .58), water: new THREE.MeshStandardMaterial({ color: 0x93d5d0, roughness: .2, metalness: .04, transparent: true, opacity: .82 }), steam: new THREE.MeshBasicMaterial({ color: 0xdcebe8, transparent: true, opacity: .15, depthWrite: false }),
};
const box = (w: number, h: number, d: number, material: THREE.Material, x=0,y=0,z=0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material); o.position.set(x,y,z); o.castShadow = true; o.receiveShadow = true; return o; };
const releaseGeometries = (group: THREE.Object3D) => group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });

class OnsenRenderer implements RendererAdapter {
  private motion = new SceneMotion();
  private toolRoot = new THREE.Group();
  private bucketRoot = new THREE.Group();
  private renderer!: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private fp = new THREE.PerspectiveCamera(68, 1, .08, 180);
  private top = new THREE.PerspectiveCamera(48, 1, .1, 220);
  private active: THREE.Camera = this.fp;
  private root = new THREE.Group();
  private terrainRoot = new THREE.Group();
  private waterRoot = new THREE.Group();
  private springRoot = new THREE.Group();
  private guestRoot = new THREE.Group();
  private pipeRoot = new THREE.Group();
  private decorationRoot = new THREE.Group();
  private preview?: THREE.Mesh;
  private ray = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private tileMeshes: THREE.InstancedMesh[] = [];
  private poolMeshes = new Map<string, THREE.Object3D>();
  private terrainMaterials = [0x435747,0x4d6049,0x58684b,0x667150,0x756f4d].map(c=>mat(c));
  private quality: 'low' | 'high' = 'high';
  private yaw = Math.PI * .12; private pitch = -.04;

  async init(canvas: HTMLCanvasElement, opts: { forceWebGL: boolean; quality: 'low' | 'high' }) {
    this.quality = opts.quality;
    this.scene.background = new THREE.Color(0x71828b);
    this.scene.fog = new THREE.FogExp2(0x71828b, .018);
    this.scene.add(this.root);
    this.root.add(this.terrainRoot, this.waterRoot, this.guestRoot, this.pipeRoot, this.decorationRoot);
    this.scene.add(this.fp, this.top);
    const hemi = new THREE.HemisphereLight(0xc8e4ed, 0x344038, 2.1); this.scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xffd8a5, 3.4); moon.position.set(-14, 22, -8); moon.castShadow = opts.quality === 'high'; this.scene.add(moon);
    const ambient = new THREE.PointLight(0xffac5e, 45, 20); ambient.position.set(4, 4, 7); this.scene.add(ambient);
    this.makeBackdrop(); this.makeBathhouse(); this.makeGarden(); this.makeFirstPersonHands();
    this.fp.position.set(5.5, 1.68, 10.8); this.setLook(this.yaw, this.pitch);
    this.top.position.set(8, 30, 12); this.top.lookAt(8, 0, 8);
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: opts.quality === 'high', forceWebGL: opts.forceWebGL });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.quality === 'high' ? 1.5 : 1));
    await this.renderer.init();
    this.renderer.shadowMap.enabled = opts.quality === 'high';
    this.renderer.setAnimationLoop((time) => { this.motion.update(time); this.renderer.render(this.scene, this.active); });
    const backendName = this.renderer.backend.constructor.name.toLowerCase();
    return { backend: backendName.includes('webgl') ? 'webgl2' as const : 'webgpu' as const };
  }

  private makeBackdrop() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(64,64), mat(0x34483e)); ground.rotation.x = -Math.PI/2; ground.position.set(8,-.12,8); ground.receiveShadow = true; this.scene.add(ground);
    const hillMat = mat(0x4b625f); const farMat = mat(0x596e78);
    for (let n=0;n<9;n++) { const r=3.8+(n%3)*.8; const h=4+(n%4)*1.1; const hill=new THREE.Mesh(new THREE.SphereGeometry(r,32,20), n%2?hillMat:farMat); hill.scale.set(1.8,h/r,1.25); hill.position.set(-7+n*5, h*.25-1, -8-(n%2)*4); hill.castShadow=true; this.scene.add(hill); }
  }

  private makeBathhouse() {
    const house = new THREE.Group(); house.position.set(8,0,3); this.root.add(house);
    house.add(box(8.2,3.3,4.2,mats.timber,0,1.75,0));
    house.add(box(8.8,.38,4.8,mats.stone,0,.25,0));
    // layered eaves and curved gable silhouette
    for (const y of [3.35,3.62]) { const roof=new THREE.Mesh(new THREE.BoxGeometry(9.1,.2,5.7),mats.roof); roof.position.set(0,y,-.05); house.add(roof); }
    const ridge=box(8.8,.22,.28,mats.timberLight,0,4.02,-.05); house.add(ridge);
    for (const x of [-4.1,4.1]) for (const z of [-2,2]) house.add(box(.23,3.6,.24,mats.timberLight,x,1.95,z));
    for(let i=0;i<7;i++){ const panel=box(.9,1.45,.08,i%2?mats.paper:mats.lacquer,-3+i,1.9,2.12); house.add(panel); house.add(box(.055,1.52,.1,mats.timberLight,-3+i,1.9,2.2)); }
    for(let i=0;i<8;i++) house.add(box(.09,1.25,.11,mats.timberLight,-3.55+i*.9,1.88,2.25));
    // entrance noren, lanterns and hand-finished timber details
    house.add(box(1.35,1.55,.12,mat(0x8a4d3d),0,2.15,2.21));
    for(const x of [-3.2,3.2]) { const lantern=new THREE.Group(); lantern.position.set(x,3.02,2.8); lantern.add(new THREE.Mesh(new THREE.CylinderGeometry(.27,.32,.68,20),mats.paper)); lantern.add(box(.72,.09,.72,mats.lacquer,0,.4,0)); lantern.add(box(.7,.09,.7,mats.lacquer,0,-.4,0)); house.add(lantern); }
    for(let i=0;i<18;i++){ const plank=box(.12,.045,3.8,mats.timberLight,-3.75+i*.44,1.2,-.02); house.add(plank); }
    // eave brackets and stone lanterns
    for(let x=-3;x<=3;x+=1.5) house.add(box(.38,.16,.22,mats.timberLight,x,3.17,-2.1));
    for(const x of [-5.4,5.4]) { const base=new THREE.Mesh(new THREE.CylinderGeometry(.4,.52,.35,16),mats.stone); base.position.set(x,.2,1); house.add(base); const lamp=new THREE.Mesh(new THREE.BoxGeometry(.52,.62,.52),mats.paper); lamp.position.set(x,.66,1); house.add(lamp); }
  }

  private makeGarden() {
    const rockGeo=new THREE.DodecahedronGeometry(.5,2); const rockMat=mats.stoneLight;
    for(let i=0;i<42;i++){ const x=(i*37%180)/10-1,z=(i*61%150)/10-2; if(z>1&&z<6&&x>3&&x<13) continue; const rock=new THREE.Mesh(rockGeo,rockMat); rock.scale.set(.65+(i%4)*.17,.32+(i%3)*.1,.6+(i%5)*.12); rock.position.set(x,.03,z); rock.rotation.y=i*1.7; this.root.add(rock); }
    const treeMat=mat(0x2e5144); const trunkMat=mats.timberLight;
    for(let i=0;i<17;i++){ const x=(i*29%190)/10-1,z=(i*43%160)/10-4; const h=2.8+(i%4)*.65; const tree=new THREE.Group(); tree.position.set(x,0,z); tree.add(new THREE.Mesh(new THREE.CylinderGeometry(.12,.22,h*.52,16),trunkMat)); for(let k=0;k<4;k++){const crown=new THREE.Mesh(new THREE.SphereGeometry(.75-k*.08,24,18),treeMat); crown.scale.set(1.2,.75,1); crown.position.set(Math.sin(i+k)*.25,h*.44+k*.28,Math.cos(i+k)*.2); tree.add(crown);} this.root.add(tree); }
    // spring basin with stacked wet stone lips and low steam
    const spring = this.springRoot;
    this.root.add(spring);
    for(let i=0;i<18;i++){const a=i/18*Math.PI*2; const r=1.05+(i%3)*.06; const s=new THREE.Mesh(new THREE.SphereGeometry(.48,20,14),i%4?mats.stone:mats.moss); s.scale.set(1,.55,.8); s.position.set(Math.cos(a)*r,.08,Math.sin(a)*r); spring.add(s);}
    const hot=new THREE.Mesh(new THREE.CircleGeometry(.82,48),mats.water); hot.rotation.x=-Math.PI/2; hot.position.y=.12; spring.add(hot);
    for(let i=0;i<7;i++){const puff=new THREE.Mesh(new THREE.SphereGeometry(.27+(i%3)*.08,20,16),mats.steam); puff.position.set(Math.sin(i*8)*.34,.7+i*.38,Math.cos(i*4)*.27); spring.add(puff); this.motion.registerSteam(puff);}
  }

  private makeFirstPersonHands() {
    const hand=new THREE.Group(); hand.position.set(.46,-.38,-.75); this.fp.add(hand);
    hand.add(new THREE.Mesh(new THREE.CapsuleGeometry(.13,.42,6,12),mat(0xb77a59))); this.toolRoot=new THREE.Group(); this.toolRoot.rotation.z=-.42; this.toolRoot.position.set(-.08,.22,0); this.toolRoot.add(new THREE.Mesh(new THREE.CylinderGeometry(.035,.05,.8,16),mats.timberLight)); const blade=new THREE.Mesh(new THREE.BoxGeometry(.32,.3,.06),mats.stoneLight); blade.position.y=.47; this.toolRoot.add(blade); hand.add(this.toolRoot);
    this.bucketRoot.position.set(-.68,-.28,-.7); const bucketMesh=new THREE.Mesh(new THREE.CylinderGeometry(.2,.15,.34,24,1,true),mats.timberLight); this.bucketRoot.add(bucketMesh); this.bucketRoot.add(new THREE.Mesh(new THREE.TorusGeometry(.18,.025,8,24),mats.lacquer)); this.fp.add(this.bucketRoot); this.motion.registerTool(this.toolRoot); this.motion.registerBucket(this.bucketRoot);
  }

  render(frame: RenderFrame) {
    const source = frame.water.sources[0]?.tile;
    if (source) this.springRoot.position.set(source.i + .5, .05, source.j + .5);
    this.syncTerrain(frame.terrain); this.syncPools(frame.water.pools, frame.baths, frame.tick); this.syncGuests(frame.guests);
    this.syncPipes(frame.water.pipes); this.syncDecorations(frame.decorations ?? []);
    if(this.renderer) this.renderer.render(this.scene,this.active);
  }
  private syncTerrain(t: TerrainSnapshot) {
    if((this.terrainRoot.userData.revision as number|undefined)===t.revision) return;
    releaseGeometries(this.terrainRoot); this.terrainRoot.clear(); this.tileMeshes=[]; this.terrainRoot.userData.revision=t.revision;
    const dummy=new THREE.Object3D();
    for(let cj=0;cj<t.depth;cj+=16) for(let ci=0;ci<t.width;ci+=16) {
      const members=[...Array(5)].map(()=>[] as Readonly<{i:number;j:number;height:number}>[]);
      for(let j=cj;j<Math.min(cj+16,t.depth);j++) for(let i=ci;i<Math.min(ci+16,t.width);i++){const height=t.heights[j*t.width+i]??0;const color=Math.max(0,Math.min(4,Math.floor((height+1.5)*1.2)));members[color].push({i,j,height});}
      for(let color=0;color<members.length;color++){const cells=members[color];if(!cells.length)continue;const chunk=new THREE.InstancedMesh(new THREE.BoxGeometry(t.tileSizeM,.16,t.tileSizeM),this.terrainMaterials[color],cells.length);chunk.userData.cells=cells;chunk.userData.castShadow=false;for(let n=0;n<cells.length;n++){const c=cells[n];dummy.position.set((c.i+.5)*t.tileSizeM,c.height-.08,(c.j+.5)*t.tileSizeM);dummy.updateMatrix();chunk.setMatrixAt(n,dummy.matrix);}chunk.instanceMatrix.needsUpdate=true;chunk.receiveShadow=true;this.terrainRoot.add(chunk);this.tileMeshes.push(chunk);}
    }
    this.terrainRoot.position.set(0,0,0);
  }
  private syncPools(pools: readonly RenderPool[], baths: readonly BathSnapshot[], tick:number) {
    for(const pool of pools){ let group=this.poolMeshes.get(pool.id); if(!group){group=new THREE.Group();this.waterRoot.add(group);this.poolMeshes.set(pool.id,group);}
      const bath=baths.find(b=>b.poolId===pool.id);
      const signature=JSON.stringify([pool.vertices,pool.islands,pool.volumeL,pool.quality,pool.capacityL,bath?.quality,tick]);
      if(group.userData.signature===signature) continue;
      group.userData.signature=signature; group.traverse(o=>{if(o instanceof THREE.Mesh){this.motion.unregisterWater(o);o.geometry.dispose();if(o.material!==mats.stone&&o.material!==mats.stoneLight&&o.material!==mats.moss&&o.material!==mats.timberLight)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());}});group.clear();
      const pts=pool.vertices; if(pts.length<3) continue;
      const center=pts.reduce((a: {x:number;z:number},p: {x:number;z:number})=>({x:a.x+p.x/pts.length,z:a.z+p.z/pts.length}),{x:0,z:0});
      const shape=new THREE.Shape(); shape.moveTo(pts[0].x,-pts[0].z); for(let k=1;k<pts.length;k++)shape.lineTo(pts[k].x,-pts[k].z); shape.closePath();
      const rimGeo=new THREE.ShapeGeometry(shape,5); const rim=new THREE.Mesh(rimGeo,mats.stone); rim.rotation.x=-Math.PI/2; rim.position.y=-.02; group.add(rim);
      const smooth=[] as THREE.Vector2[]; for(let k=0;k<pts.length;k++){const p=pts[k],q=pts[(k+1)%pts.length];for(let s=0;s<5;s++){const f=s/5;smooth.push(new THREE.Vector2(p.x+(q.x-p.x)*f,-(p.z+(q.z-p.z)*f)));}}
      for(let k=0;k<smooth.length;k++){const p=smooth[k],q=smooth[(k+1)%smooth.length]; const stone=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),k%4?mats.stoneLight:mats.moss); stone.position.set((p.x+q.x)/2,.08,-(p.y+q.y)/2); stone.rotation.y=-Math.atan2(q.y-p.y,q.x-p.x); stone.scale.set(.28,.18,Math.max(.2,Math.hypot(q.x-p.x,q.y-p.y)*.72)); group.add(stone); }
      const inset=pts.map(p=>({x:center.x+(p.x-center.x)*.82,z:center.z+(p.z-center.z)*.82})); const waterShape=new THREE.Shape(); waterShape.moveTo(inset[0].x,-inset[0].z); for(let i=1;i<inset.length;i++)waterShape.lineTo(inset[i].x,-inset[i].z); waterShape.closePath();
      const water=new THREE.Mesh(new THREE.ShapeGeometry(waterShape,8),mats.water.clone()); water.rotation.x=-Math.PI/2; water.position.y=.12+Math.sin(tick*.08)*.012; water.userData.baseY=water.position.y; const m=water.material as THREE.MeshStandardMaterial; m.color.setHSL(.49-(100-(bath?.quality??pool.quality))*.0012,.42,.68); m.opacity=.45+(pool.volumeL/Math.max(1,pool.capacityL))*.4; group.add(water); this.motion.registerWater(water);
      for(let i=0;i<pool.islands.length;i++){const island=pool.islands[i];if(!island.length)continue;const c=island.reduce((a: {x:number;z:number},p: {x:number;z:number})=>({x:a.x+p.x/island.length,z:a.z+p.z/island.length}),{x:0,z:0});const base=new THREE.Mesh(new THREE.CylinderGeometry(.55,.72,.35,32),mats.stone);base.position.set(c.x,.18,c.z);group.add(base);const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.1,.18,1.3,16),mats.timberLight);trunk.position.set(c.x,.95,c.z);group.add(trunk);const crown=new THREE.Mesh(new THREE.SphereGeometry(.8,28,20),mats.moss);crown.scale.y=.72;crown.position.set(c.x,1.7,c.z);group.add(crown);}
    }
  }
  private syncGuests(guests: RenderFrame['guests']){const signature=JSON.stringify(guests.map(g=>[g.id,g.state,g.comfort,g.bathPosition]));if(this.guestRoot.userData.signature===signature)return;this.guestRoot.userData.signature=signature;this.guestRoot.traverse(o=>{if(o instanceof THREE.Group&&o.userData.baseY!==undefined)this.motion.unregisterGuest(o);if(o instanceof THREE.Mesh){o.geometry.dispose();if(o.material!==mats.paper)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose());}});this.guestRoot.clear();guests.forEach((g,i)=>{const guest=new THREE.Group();const bath = g.bathPosition;
      if (bath) guest.position.set(bath.x, -.65, bath.z);
      else guest.position.set(4+(i%4)*1.3,.35,7+Math.floor(i/4)*1.2);
      guest.userData.baseY=guest.position.y;const bodyMat=mat(g.state==='bathing'?0x98c9c3:0xd5aa78);const body=new THREE.Mesh(new THREE.CapsuleGeometry(.3,.62,6,16),bodyMat);body.position.y=.68;guest.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.32,24,18),mat(i%3===0?0xe4c987:i%3===1?0x84a98e:0xc4a6c7));head.position.y=1.45;guest.add(head);const halo=new THREE.Mesh(new THREE.TorusGeometry(.36,.035,8,24),mats.paper);halo.position.y=1.9;guest.add(halo);this.motion.registerGuest(guest);this.guestRoot.add(guest);});}
  private syncPipes(pipes: RenderFrame['water']['pipes']){const signature=JSON.stringify(pipes);if(signature===this.pipeRoot.userData.signature)return;this.pipeRoot.userData.signature=signature;releaseGeometries(this.pipeRoot);this.pipeRoot.clear();for(const pipe of pipes){if(!pipe.connected)continue;const pts=pipe.tiles.map((t: {i:number;j:number})=>new THREE.Vector3((t.i+.5),.28,(t.j+.5)));for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],d=new THREE.Vector3().subVectors(b,a);const mesh=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,d.length(),12),mats.lacquer);mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());this.pipeRoot.add(mesh);}}}
  private syncDecorations(items: readonly Readonly<Record<string,unknown>>[]){const signature=JSON.stringify(items);if(signature===this.decorationRoot.userData.signature)return;this.decorationRoot.userData.signature=signature;releaseGeometries(this.decorationRoot);this.decorationRoot.clear();for(const item of items){const tile=item.tile as {i:number;j:number}|undefined;if(!tile)continue;const tree=new THREE.Group();tree.position.set(tile.i+.5,0,tile.j+.5);tree.add(new THREE.Mesh(new THREE.CylinderGeometry(.12,.2,1.1,16),mats.timberLight));const crown=new THREE.Mesh(new THREE.SphereGeometry(.72,24,18),mats.moss);crown.position.y=1.4;tree.add(crown);this.decorationRoot.add(tree);}}

  setMode(mode:RendererMode){const firstPerson=mode==='firstPerson';this.active=firstPerson?this.fp:this.top;this.toolRoot.visible=firstPerson;this.bucketRoot.visible=firstPerson;}
  isHandheldVisible(){return this.toolRoot.visible&&this.bucketRoot.visible;}
  setBuildPreview(points:readonly Readonly<{x:number;z:number}>[],valid=true){this.clearBuildPreview();if(points.length<3)return;const s=new THREE.Shape();s.moveTo(points[0].x,-points[0].z);points.slice(1).forEach(p=>s.lineTo(p.x,-p.z));s.closePath();this.preview=new THREE.Mesh(new THREE.ShapeGeometry(s,5),new THREE.MeshBasicMaterial({color:valid?0x70e0a0:0xff6a55,transparent:true,opacity:.38,side:THREE.DoubleSide,depthWrite:false}));this.preview.rotation.x=-Math.PI/2;this.preview.position.y=.2;this.root.add(this.preview);}
  clearBuildPreview(){if(this.preview){this.root.remove(this.preview);this.preview.geometry.dispose();(this.preview.material as THREE.Material).dispose();this.preview=undefined;}}
  pick(clientX:number,clientY:number){const rect=this.renderer.domElement.getBoundingClientRect();this.pointer.set(((clientX-rect.left)/rect.width)*2-1,-((clientY-rect.top)/rect.height)*2+1);this.ray.setFromCamera(this.pointer,this.active);const hits=this.ray.intersectObjects([...this.tileMeshes,...this.waterRoot.children],true);for(const h of hits){if(h.object instanceof THREE.InstancedMesh&&h.instanceId!==undefined){const cells=h.object.userData.cells as readonly Readonly<{i:number;j:number}>[];const tile=cells[h.instanceId];if(tile)return {tile:{i:tile.i,j:tile.j}};}let o:THREE.Object3D|null=h.object;while(o){if(o.userData.tile)return {tile:o.userData.tile as {i:number;j:number}};o=o.parent;}}return {tile:null};}
  setLook(yaw:number,pitch:number){this.yaw=yaw;this.pitch=Math.max(-1.1,Math.min(1.1,pitch));this.fp.rotation.order='YXZ';this.fp.rotation.set(this.pitch,this.yaw,0);}
  setPosition(x:number,y:number,z:number){this.fp.position.set(x,y,z);}
  projectTarget(point: Vec2) {
    this.active.updateMatrixWorld();
    const p = new THREE.Vector3(point.x, .45, point.z).project(this.active);
    if (p.z < 0 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return;
    const canvas = this.renderer.domElement;
    return { x: (p.x + 1) * canvas.clientWidth / 2, y: (1 - p.y) * canvas.clientHeight / 2 };
  }
  triggerAction(action:'dig'|'pour'){this.motion.trigger(action);}
  resize(width:number,height:number,dpr:number){for(const camera of [this.fp,this.top]){camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();}this.renderer?.setPixelRatio(Math.min(dpr,this.quality==='high'?1.5:1));this.renderer?.setSize(width,height,false);}
  dispose(){this.renderer?.setAnimationLoop(null);this.clearBuildPreview();this.motion.dispose();this.root.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(m=>m.dispose());}});this.renderer?.dispose();this.poolMeshes.clear();this.tileMeshes=[];}
}

export function createRendererAdapter(): RendererAdapter { return new OnsenRenderer(); }
