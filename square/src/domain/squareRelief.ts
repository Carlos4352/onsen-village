import type {QuadGrid} from './quadGrid';
import {squareColumns,squareSide} from './squareIsland';
import {clamp,ok,err,type Tile,type Vec2} from './types';

export type TerrainOp='raise'|'lower'|'ramp'|'cut'|'level';
export type TerrainForm=Readonly<{kind:'flat'|'ramp'|'cut';level:number;turn:number}>;
export type TerrainFace=readonly Readonly<{x:number;y:number;z:number}>[];
export const stepHeight=.8;
export const topLevel=3;

/** Positive XZ winding. The first triangle retains the chosen high or wet corner. */
export function squareHalves(points:readonly Vec2[],turn:number):[Vec2[],Vec2[]] {
  const triangle=(at:number)=>[at,at+1,at+3].map(n=>points[n%4]);
  return [triangle(turn),triangle(turn+2)];
}

/** Signed length along the chosen diagonal. The other diagonal never
 * flips the high side implicitly. A short wobble keeps a one-tile cut. */
export function cutSpan(from:Tile,to:Tile,turn:number){
  const dx=to.i-from.i,dz=(to.j-from.j)*(turn%2?1:-1);
  return dx*dz>0?Math.trunc((dx+dz)/2):0;
}
export function cutPath(t:Tile,turn:number,span:number):Tile[]{
  if(!t||!Number.isSafeInteger(span)||Math.abs(span)>=squareColumns||
    !Number.isInteger(turn)||turn<0||turn>3)return [];
  const step=Math.sign(span);
  return Array.from({length:Math.abs(span)+1},(_,n)=>({
    i:t.i+n*step,j:t.j+n*step*(turn%2?1:-1),
  }));
}

const slot=({i,j}:Tile)=>j*squareColumns+i;
const flat=(level:number):TerrainForm=>({kind:'flat',level,turn:0});
const cut=(level:number,turn:number):TerrainForm=>({kind:'cut',level,turn});
const ramp=(level:number,turn:number):TerrainForm=>({kind:'ramp',level,turn});

// The passes are carved into the rim of each shelf. Repeated cuts sharing
// their diagonal endpoints form long escarpments instead of staircase corners.
function initial({i,j}:Tile):TerrainForm {
  if(i===2&&j===6)return ramp(0,2);
  if(i===5&&j===10)return ramp(0,3);
  if(j>=7&&j<=13&&i<=Math.min(5,j-4,16-j)){
    if(i===j-4)return cut(0,3);
    if(i===16-j)return cut(0,0);
    return flat(1);
  }
  if(i===13&&j===9)return ramp(0,1);
  if(i===15&&j===6)return ramp(0,2);
  if(i===16&&j===8)return ramp(1,1);
  if(j>=7&&j<=9&&i>=Math.max(16,24-j,j+8)){
    if(i===24-j)return cut(1,2);
    if(i===j+8)return cut(1,1);
    return flat(2);
  }
  if(j>=4&&i>=Math.max(13,21-j)&&j<12){
    return i===21-j?cut(0,2):flat(1);
  }
  if(i===9&&j===12)return ramp(0,2);
  if(i===12&&j===14)return ramp(1,2);
  if(j>=14&&i>=Math.max(10,25-j)&&i<=Math.min(15,j)){
    if(i===25-j)return cut(1,2);
    if(i===j)return cut(1,3);
    return flat(2);
  }
  if(j>=12&&i>=Math.max(4,19-j))return i===19-j?cut(0,2):flat(1);
  return flat(0);
}

// A pass exposes only its two ends. Even parallel ramps cannot be entered
// sideways, and a diagonal cut has no level centreline for a passenger.
function sill(form:TerrainForm,side:number) {
  if(form.kind==='flat')return form.level;
  if(form.kind==='cut'||(form.turn-side)%2)return;
  return form.level+Number(form.turn===side);
}

/** Immutable, grid-sized elevation snapshot. Level refers to the low side.
 * Turns 0..3 name the high edge (-Z,+X,+Z,-X) or high corner (NW,NE,SE,SW).
 * preview describes geometry only. Occupancy is checked by Coast.terrainError.
 */
export class SquareRelief {
  private readonly forms:readonly TerrainForm[];
  constructor(private readonly grid:QuadGrid,forms?:readonly TerrainForm[]){
    if(!grid.square)throw Error('台地需要方格地图');
    if(forms)this.forms=forms;
    else {
      const cells:TerrainForm[]=[];
      for(const t of grid.cells)cells[slot(t.id)]=Object.freeze(initial(t.id));
      this.forms=Object.freeze(cells);
    }
  }
  get(t:Tile):TerrainForm {
    const form=this.forms[slot(t)];
    if(!form||t.i<0||t.i>=squareColumns||!Number.isInteger(t.i)||!Number.isInteger(t.j))throw Error('地格不存在');
    return form;
  }
  height(t:Tile,p:Vec2=this.grid.center(t)):number {
    const {kind,level,turn}=this.get(t);
    if(kind==='flat')return level*stepHeight;
    const x=clamp(p.x/squareSide-t.i,0,1),z=clamp(p.z/squareSide-t.j,0,1);
    if(kind==='ramp')return (level+[1-z,x,z,1-x][turn])*stepHeight;
    // Both faces own the diagonal line. Pick the upper lip at exact ties.
    const d=[1-x-z,x-z,x+z-1,z-x][turn];
    return (level+Number(d>=-1e-9))*stepHeight;
  }
  faces(t:Tile):readonly TerrainFace[] {
    const {kind,level,turn}=this.get(t),points=this.grid.cell(t).points;
    if(kind!=='cut')return [points.map(p=>({...p,y:this.height(t,p)}))];
    return squareHalves(points,turn).map((tri,n)=>tri.map(p=>({...p,y:(level+1-n)*stepHeight})));
  }
  canCross(a:Tile,b:Tile) {
    const dx=b.i-a.i,dz=b.j-a.j;
    if(Math.abs(dx)+Math.abs(dz)!==1||!this.grid.contains(a)||!this.grid.contains(b))return false;
    const side=dx===1?1:dx===-1?3:dz===1?2:0;
    const edge=sill(this.get(a),side);
    return edge!==undefined&&edge===sill(this.get(b),(side+2)%4);
  }
  /** Foot travel can enter a cut from either matching rim. Its two triangles
   * are independent floors. Crossing their diagonal would pass through a wall.
   * Road and route planning use canCross, which needs a whole centreline. */
  canStep(a:Tile,b:Tile,from:Vec2,to:Vec2) {
    if(!this.grid.contains(a)||!this.grid.contains(b))return false;
    const dx=b.i-a.i,dz=b.j-a.j;
    if(!dx&&!dz)return this.get(a).kind!=='cut'||this.height(a,from)===this.height(a,to);
    if(Math.abs(dx)+Math.abs(dz)!==1)return false;
    const side=dx===1?1:dx===-1?3:dz===1?2:0;
    const floor=(t:Tile,p:Vec2,s:number)=>{
      const form=this.get(t);
      if(form.kind!=='cut')return sill(form,s);
      const level=form.level+Number(s===form.turn||(s+1)%4===form.turn);
      return level*stepHeight===this.height(t,p)?level:undefined;
    };
    const edge=floor(a,from,side);
    return edge!==undefined&&edge===floor(b,to,(side+2)%4);
  }
  /** Connect successive triangles along their shared diagonal. Each pair
   * also has two square neighbours. Bring the intervening squares to the
   * matching height so the edge forms a shelf instead of isolated spikes. */
  diagonal(t:Tile,turn:number,span:number) {
    const path=cutPath(t,turn,span);
    if(path.length<2||path.some(p=>!this.grid.contains(p)))return err('斜边超出岛屿，请缩短拖动距离');
    const start=this.get(t);
    const base=start.kind==='flat'?Math.max(0,start.level-1):start.level;
    const forms=this.forms.slice(),tiles:Tile[]=[];
    const put=(p:Tile,want:TerrainForm)=>{
      if(!this.grid.contains(p))return false;
      const old=this.get(p);
      if(old.kind===want.kind&&old.level===want.level&&old.turn===want.turn)return true;
      if(old.kind!=='flat'||old.level<base||old.level>base+1)return false;
      forms[slot(p)]=Object.freeze(want);
      tiles.push(p);
      return true;
    };
    for(const [i,p] of path.entries()){
      if(!put(p,cut(base,turn)))return err('沿同一层的平地拖动，请绕开坡道和其他斜角');
      if(!i)continue;
      const prev=path[i-1],highX=turn===1||turn===2;
      const high=(p.i>prev.i)===highX;
      const a={i:p.i,j:prev.j},b={i:prev.i,j:p.j};
      if(!put(a,flat(base+Number(high)))||!put(b,flat(base+Number(!high))))
        return err('斜边两侧要能接成平台，请缩短拖动距离');
    }
    if(!tiles.length)return err('这一段已经是相同朝向的斜边');
    return ok({tiles,relief:new SquareRelief(this.grid,Object.freeze(forms))});
  }
  preview(t:Tile,op:TerrainOp,turn:number):SquareRelief|undefined {
    if(!this.grid.contains(t)||!Number.isInteger(turn)||turn<0||turn>3)return;
    const current=this.get(t),{level}=current;
    let next:TerrainForm;
    switch(op){
      case 'raise':next=flat(level+1);break;
      case 'lower':next=flat(level-1);break;
      case 'level':next=flat(level);break;
      // Shaving a raised shelf must keep the crest exactly where it was.
      // At sea level the inverse operation adds half a step instead.
      case 'cut':next=cut(current.kind==='flat'?Math.max(0,level-1):level,turn);break;
      case 'ramp':next=ramp(level,turn);break;
      default:return;
    }
    if(next.level<0||next.level+Number(next.kind!=='flat')>topLevel)return;
    if(next.kind===current.kind&&next.level===level&&next.turn===current.turn)return;
    const forms=this.forms.slice();
    forms[slot(t)]=Object.freeze(next);
    return new SquareRelief(this.grid,Object.freeze(forms));
  }
}
