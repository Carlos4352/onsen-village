import * as T from 'three/webgpu';
import type {IslandGrid} from '../../../domain/quadGrid';
import type {FieldView,RockView} from '../../../domain/springDiscovery/field';
import {block,Clay,density,stride} from './soilClay';
import {cellBounds,extent,SoilLayers,SoilMarks} from './soilClues';

const minimum=16;
type SoilView={shallow:Pick<FieldView['shallow'],'hotStone'|'rocks'|'stage'|'frontier'>;deep?:FieldView['deep']};
const bedKey=(v:SoilView)=>v.deep?'deep/'+v.deep.hotStone:'shallow/'+v.shallow.hotStone;
const signature=(r:RockView)=>[r.id,+r.warm,+r.vent,+r.broken,r.edges.join('.'),r.grooves.join('.')].join('/');
const wrap=(i:number,n:number)=>((i%n)+n)%n;

/** 以原地表的 UV1 (X/1.35, Z/1.35) 采样。每块的世界坐标保持不变，
 * 边缘可绕回纹理另一侧，避免从热石向外揭土时重排已露出的纹理。 */
function sheet(name:string,width:number,height:number){
  const map=new T.DataTexture(new Uint8Array(width*height*4),width,height);
  map.name='spring-soil/'+name;
  map.channel=1;
  map.flipY=false;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(1.35*density/width,1.35*density/height);
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.anisotropy=4;
  return map;
}

class SoilAtlas {
  readonly color:T.DataTexture;
  readonly normal:T.DataTexture;
  readonly orm:T.DataTexture;
  readonly maps:T.DataTexture[];
  private readonly width:number;
  readonly material:T.MeshStandardMaterial;
  private readonly layers=new SoilLayers();
  private readonly clay=new Map<number,Clay>();
  private readonly baked=new Map<number,string>();
  private originX=0;
  private originZ=0;

  constructor(private readonly seed:number,readonly columns:number,readonly rows:number){
    const width=this.width=columns*block,height=rows*block;
    this.color=sheet('clay',width,height);
    this.normal=sheet('normal',width,height);
    this.orm=sheet('roughness',width,height);
    this.maps=[this.color,this.normal,this.orm];
    this.color.colorSpace=T.SRGBColorSpace;
    this.material=new T.MeshStandardMaterial({map:this.color,normalMap:this.normal,roughnessMap:this.orm,roughness:1});
    this.material.name='探泉 · 碎岩湿土';
  }

  center(x:number,z:number){
    this.originX=Math.floor(x*density/block)-Math.floor(this.columns/2);
    this.originZ=Math.floor(z*density/block)-Math.floor(this.rows/2);
    const reset=this.clay.size>0;
    this.clay.clear();this.baked.clear();
    for(const t of this.maps){
      t.offset.set(-this.originX/this.columns,-this.originZ/this.rows);
      t.updateMatrix();
      if(reset)t.image.data!.fill(0);
    }
  }

  private write(start:number,base:Clay,marks:SoilMarks[]){
    const rgb=this.color.image.data!,normal=this.normal.image.data!,orm=this.orm.image.data!;
    const {wet,warm,chalk,pigment,height}=this.layers;
    this.layers.paint(base,marks);
    for(let j=0;j<block;j++){
      let i=(j+1)*stride+1,k=4*(start+j*this.width);
      for(let x=0;x<block;x++,i++,k+=4){
        const t=base.tone[i],s=warm[i],w=wet[i],stone=chalk[i]/255;
        let r=157+t,g=106+t,b=74+t*.79;
        if(s){
          const gold=s*base.seam[i]/255;
          r=Math.min(255,r+s*25+gold*31);
          g+=s*24+gold*38;
          b+=gold*24;
        }
        if(stone){
          // 冷灰页岩与暖褐碎屑的色相独立于其明度，细粒随周围土色过渡。
          const cool=pigment[i]<128,grey=96+(pigment[i]&127)+t*.21;
          r+=(grey+(cool?-5:6)-r)*stone;
          g+=(grey+(cool?-1:-4)-g)*stone;
          b+=(grey+(cool?1:-19)-b)*stone;
        }
        if(w){
          const damp=w*(.306+base.fleck[i]*.00031);
          r*=1-damp;g*=1-damp;b*=1-.93*damp;
        }
        rgb[k]=r;rgb[k+1]=g;rgb[k+2]=b;rgb[k+3]=255;
        // T=(1,0,0,-1), N=+Y，故 B=+Z。高度单位为纹素，取负梯度。
        const dx=(height[i-1]-height[i+1])*.5,dz=(height[i-stride]-height[i+stride])*.5;
        const scale=127.5/Math.sqrt(1+dx*dx+dz*dz);
        normal[k]=128+dx*scale;
        normal[k+1]=128+dz*scale;
        normal[k+2]=128+scale;
        normal[k+3]=255;
        const dry=214+t*.43-stone*24;
        orm[k]=255;
        orm[k+1]=w?Math.max(136+stone*21+t*.12,dry-w*88):dry;
        orm[k+2]=0;orm[k+3]=255;
      }
    }
  }

  private address(x:number,z:number){
    return block*(wrap(x-this.originX,this.columns)+this.width*wrap(z-this.originZ,this.rows));
  }

  // 只缓存底土计算结果，不写贴图。环绕地址已占用时留给 bake 检查实际世界坐标。
  prime(x:number,z:number){
    const at=this.address(x,z);
    if(this.clay.has(at))return false;
    this.clay.set(at,new Clay(x,z,this.seed));
    return true;
  }

  bake(rocks:SoilMarks[]){
    const pages=new Map<number,{x:number;z:number;marks:SoilMarks[];key:string}>();
    for(const mark of rocks){
      const {x0,x1,z0,z1}=mark.bounds;
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        const ink=mark.pageKey(x,z);
        if(ink===undefined)continue;
        const at=this.address(x,z);
        let page=pages.get(at);
        if(!page)pages.set(at,page={x,z,marks:[],key:x+','+z});
        if(ink){page.key+='|'+ink;page.marks.push(mark);}
      }
    }
    for(const at of this.baked.keys())if(!pages.has(at)){
      for(const t of this.maps)for(let j=0;j<block;j++)
        t.image.data!.fill(0,4*(at+j*this.width),4*(at+j*this.width+block));
      this.baked.delete(at);
    }
    for(const [at,{x,z,marks,key}] of pages){
      if(this.baked.get(at)===key)continue;
      let base=this.clay.get(at);
      if(!base||base.left!==x*block-1||base.top!==z*block-1){
        base=new Clay(x,z,this.seed);
        this.clay.set(at,base);
      }
      this.write(at,base,marks);
      this.baked.set(at,key);
    }
    for(const t of this.maps)t.needsUpdate=true;
  }

  dispose(){
    this.material.dispose();
    for(const t of this.maps)t.dispose();
    this.clay.clear();this.baked.clear();
  }
}

/** 只给揭开的坑底分组设置材质。切换、换签或确认时可反复传入公开快照。 */
export class SpringSoil {
  private atlas?:SoilAtlas;
  private origin='';
  private last='';
  constructor(private readonly grid:IslandGrid,private readonly seed:number){}

  private sheet(view:SoilView,{columns,rows}={columns:minimum,rows:minimum}){
    const active=view.deep??view.shallow;
    const origin=bedKey(view);
    let atlas=this.atlas;
    if(!atlas||columns>atlas.columns||rows>atlas.rows){
      atlas?.dispose();
      this.atlas=atlas=new SoilAtlas(this.seed,Math.max(columns,atlas?.columns??minimum),Math.max(rows,atlas?.rows??minimum));
      this.origin='';
    }
    if(this.origin!==origin){
      const p=this.grid.cells[active.hotStone].center;
      atlas.center(p.x,p.z);
      this.origin=origin;this.last='';
    }
    return atlas;
  }

  /** 在帧间准备可挖方向的普通泥纹。每次最多算一块，不预知盖、暖土或水痕。 */
  *prepare(view:FieldView){
    const active=view.deep??view.shallow;
    if(active.stage!=='dig')return;
    const atlas=this.sheet(view);
    for(const id of active.frontier){
      const {x0,x1,z0,z1}=cellBounds(this.grid.cells[id].points);
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        if(atlas!==this.atlas)return;
        if(atlas.prime(x,z))yield;
      }
    }
  }

  /** 经营版延用九格探泉区。只有真实挖开的坑底才会改变材质。 */
  survey(area:readonly {i:number}[],holes:readonly {i:number;hot:boolean;rumbling:boolean}[]){
    const ids=new Set(area.map(t=>t.i)),dug=new Set(holes.map(t=>t.i));
    const rocks=holes.filter(t=>ids.has(t.i)).map(t=>({
      id:t.i,warm:t.hot||t.rumbling,vent:false,broken:false,grooves:[],
      edges:this.grid.adjacent(this.grid.cells[t.i].id).map(n=>n.i).filter(id=>ids.has(id)&&!dug.has(id))
    }));
    return this.update({shallow:{hotStone:area[0].i,stage:'dig',rocks,frontier:[...ids].filter(i=>!dug.has(i))}});
  }

  update(view:SoilView,retained?:ReadonlySet<number>):T.MeshStandardMaterial|undefined{
    const active=view.deep??view.shallow;
    // Keep the exposed mineral soil in both pits. Only the puzzle clues
    // disappear when the vent opens. Backfill restores the original turf.
    const rocks:RockView[]=active.stage==='flowing'?[]:[...active.rocks];
    if(retained)for(const site of [view.shallow,view.deep]){
      if(site?.stage!=='flowing')continue;
      for(const r of site.rocks)if(retained.has(r.id))rocks.push({
        id:r.id,warm:false,vent:false,broken:false,grooves:[],edges:[]
      });
    }
    if(!rocks.length)return;
    const origin=bedKey(view);
    rocks.sort((a,b)=>a.id-b.id);
    const key=rocks.map(signature).join('|');
    if(this.atlas&&this.origin===origin&&this.last===key)return this.atlas.material;
    const bed=new Set([...rocks.map(r=>r.id),...active.frontier]);
    const marks=rocks.map(r=>new SoilMarks(this.grid.cells[r.id],r,this.seed,bed));
    // 两个轴分别容下全部公开图块，才可循环寻址。狭长地形只扩展不足的那一轴。
    const atlas=this.sheet(view,extent(marks));
    atlas.bake(marks);
    this.last=key;
    return atlas.material;
  }

  dispose(){
    this.atlas?.dispose();
    this.atlas=undefined;this.origin='';this.last='';
  }
}
