import {DualGrid,type DualKind,type DualState} from '../domain/dualGrid';
import type {IslandGrid,QuadGrid} from '../domain/quadGrid';
import {dualQuality} from '../domain/quadQuality';
import {DualIsland} from '../domain/dualIsland';
import {entrances} from '../domain/quadFit';
import {key} from '../domain/tilemap';
import type {Tile,Vec2} from '../domain/types';
const states:Record<DualState,string>={pool:'水池',dug:'挖土',road:'道路',land:'草地'};
const kinds:Record<DualKind,string>={
  grass:'草地',earth:'土坡',road:'路肩',water:'池心',
  tip:'岸尖',bank:'连岸',inlet:'凹岸',split:'分离岸段',
};
const polygon=(points:readonly Vec2[],attr:string)=>'<polygon points="'+points.map(p=>p.x+','+p.z).join(' ')+'" '+attr+'/>';
const dot=(p:Vec2,r:number,attr:string)=>'<circle cx="'+p.x+'" cy="'+p.z+'" r="'+r+'" '+attr+'/>';
const option=(name:string,k:string,text:string)=>'<button data-'+name+'="'+k+'">'+text+'</button>';

export const dualTools=`<div class="dual-tools" hidden>
  <div class="dual-brush" role="group" aria-label="试铺材料">${Object.entries(states).map(([id,text])=>option('brush',id,text)).join('')}</div>
  <button data-clear>清空试铺</button>
</div>`;
export const dualInspector=`<aside class="dual-inspector" hidden>
  <small>共用顶点　 /　 试铺不写入存档</small>
  <h2 data-junction></h2>
  <div class="dual-presets" aria-label="切换交点" role="group"></div>
  <svg data-detail viewBox="0 0 360 196" aria-label="选中交点的对偶扇区"></svg>
  <div class="dual-sectors" role="group" aria-label="切换扇区材料"></div>
  <div class="dual-result"><b data-kind aria-live="polite"></b><span data-pattern></span></div>
  <p data-tip>按编号查看相邻主格。点击上方扇区，把选中的材料铺到对应主格。亮线围出本片的实际边界。</p>
  <hr><p data-dual-summary></p>
</aside>`;
/** Scratch occupancy only. Both this inspector and Coast use the same resolver.
 * A non-buildable pattern is allowed here, e.g. two shores touching at one point. */
export class DualLab {
  private dual:DualGrid;
  private readonly paint=new Map<string,DualState>();
  private brush:DualState='pool';
  private vertex:number;

  private showMain=false;
  private before?:IslandGrid;
  private readonly current:IslandGrid;
  private grid:IslandGrid;

  constructor(grid:QuadGrid,private readonly root:HTMLElement,private readonly unrelaxed?:()=>QuadGrid) {
    this.current=this.grid=unrelaxed?new DualIsland(grid,grid.survey.length):grid;
    this.dual=new DualGrid(this.grid);
    const counts=[...new Set(this.dual.cells.filter(c=>!c.boundary).map(c=>c.sectors.length))].sort();
    this.find('.dual-presets').innerHTML=counts.map(n=>option('fan',String(n),n+' 格')).join('')+
      option('fan','edge','边界');
    const first=this.dual.cells.find(c=>!c.boundary&&c.sectors.length===5)??
      this.dual.cells.find(c=>!c.boundary)!;
    this.vertex=first.vertex;
    if(this.current.primal){
      this.paint.set(key(first.sectors[0].tile),'pool');
      this.find('.dual-inspector small').textContent='对偶地块　 /　 试铺不写入存档';
      this.find('[data-tip]').textContent='红点是原格顶点，绿点是原格中心，空心点是边中点。点任一编号区，整块地一起变化。';
      this.find('.dual-sectors').innerHTML=option('phase','before','松弛前')+option('phase','after','松弛后')+option('lines','main','叠加原格');
    }else for(const s of first.sectors.slice(0,2))this.paint.set(key(s.tile),'pool');
  }

  private find(selector:string){return this.root.querySelector<HTMLElement>(selector)!;}

  private stamp(t:Tile){
    const k=key(t);
    if(this.brush==='land'||this.paint.get(k)===this.brush)this.paint.delete(k);
    else this.paint.set(k,this.brush);
    // Keep the current junction selected while editing any of its neighbours.
    const around=this.dual.around(t);
    if(!around.some(c=>c.vertex===this.vertex))this.vertex=around[0].vertex;
  }

  click(target:Element){
    const el=target.closest<HTMLElement>('[data-fan],[data-brush],[data-clear],[data-sector],[data-tile],[data-vertex],[data-phase],[data-lines]');
    if(!el)return;
    const {fan,brush,clear,sector,tile,vertex,phase,lines}=el.dataset;
    if(phase&&this.unrelaxed){
      this.grid=phase==='before'?(this.before??=new DualIsland(this.unrelaxed(),this.current.survey.length)):this.current;
      this.dual=new DualGrid(this.grid);
    }else if(lines)this.showMain=!this.showMain;
    else if(fan){
      const choices=this.dual.cells.filter(c=>fan==='edge'?c.boundary:!c.boundary&&c.sectors.length===Number(fan));
      const index=choices.findIndex(c=>c.vertex===this.vertex);
      this.vertex=choices[(index+1)%choices.length].vertex;
    }else if(brush)this.brush=brush as DualState;
    else if(clear!==undefined)this.paint.clear();
    else if(vertex!==undefined)this.vertex=Number(vertex);
    else if(sector!==undefined)this.stamp(this.dual.cells[this.vertex].sectors[Number(sector)].tile);
    else if(tile!==undefined)this.stamp(this.grid.cells[Number(tile)].id);
    this.draw();
  }

  draw(){
    const state=(t:Tile)=>this.paint.get(key(t))??'land';
    const tiles=this.dual.resolve(state),focus=tiles[this.vertex];
    const map=this.find('[data-map]');
    const grid=this.grid.cells.map((q,i)=>polygon(q.points,'data-tile="'+i+'" class="land-'+state(q.id)+'"')).join('');
    const primary=this.grid.primal;
    if(primary)map.setAttribute('viewBox',[-.4,-.4,primary.width+.8,primary.depth+.8].join(' '));
    const layers=primary?(this.showMain?primary.cells.map(q=>polygon(q.points,'class="dual-line"')).join(''):''):
      tiles.map(t=>polygon(t.points,'class="dual-line" data-piece="'+t.kind+'"')).join('');
    const dots=primary?dot(focus.center,.115,'class="selected-dot" pointer-events="none"'):
      tiles.map(t=>dot(t.center,t.vertex===this.vertex?.127:.079,
      'data-vertex="'+t.vertex+'" class="'+(t.vertex===this.vertex?'selected-dot':'')+'"')).join('');
    map.innerHTML=grid+layers+polygon(focus.points,'class="dual-focus"')+dots;
    const n=focus.sectors.length;
    this.find('[data-count]').textContent=(primary??this.grid).cells.length+' 主格　/　'+tiles.length+' 对偶格';
    this.find('[data-junction]').textContent='顶点 '+focus.vertex+'　·　'+n+' 格'+(focus.boundary?'（边界）':'共用');
    for(const btn of this.root.querySelectorAll<HTMLElement>('[data-brush],[data-fan]')){
      const active=btn.dataset.brush===this.brush||btn.dataset.fan===(focus.boundary?'edge':String(n));
      btn.setAttribute('aria-pressed',String(active));
    }

    const x=focus.points.map(p=>p.x),z=focus.points.map(p=>p.z);
    const width=Math.max(...x)-Math.min(...x),height=Math.max(...z)-Math.min(...z);
    const scale=Math.min(318/width,164/height);
    const project=(p:Vec2)=>({x:180+(p.x-Math.min(...x)-width/2)*scale,z:98+(p.z-Math.min(...z)-height/2)*scale});
    const sample=focus.sectors.map((s,i)=>{
      const p=s.points.map(project);
      const c=p.reduce((o,v)=>({x:o.x+v.x/4,z:o.z+v.z/4}),{x:0,z:0});
      return polygon(p,'data-sector="'+i+'" class="land-'+focus.states[i]+'"')+
        '<text x="'+c.x+'" y="'+(c.z+4)+'">'+(i+1)+'</text>';
    }).join('');
    this.find('[data-detail]').innerHTML=sample+dot(project(focus.center),5,'class="probe"');
    if(primary){
      const metrics=dualQuality(tiles),q=this.grid.cells[focus.vertex];
      this.find('[data-detail]').innerHTML+=focus.sectors.map(s=>
        dot(project(s.points[1]),3,'class="half-node"')+dot(project(s.points[2]),4.2,'class="centre-node"')).join('')+
        (focus.boundary?dot(project(focus.sectors.at(-1)!.points[3]),3,'class="half-node"'):'');
      const after=this.grid===this.current;
      this.find('[data-phase="before"]').setAttribute('aria-pressed',String(!after));
      this.find('[data-phase="after"]').setAttribute('aria-pressed',String(after));
      this.find('[data-lines]').setAttribute('aria-pressed',String(this.showMain));
      this.find('[data-kind]').textContent='整块 · '+states[focus.states[0]];
      this.find('[data-pattern]').textContent=n+' 个角区合为 '+q.area.toFixed(2)+' ㎡';
      const shape=this.grid.trace([q.id]),doors=shape.ok?entrances(this.grid,shape.value).length:0;
      const fit=!after?'松弛前仅作形状对照。':q.id===this.grid.station?'这里是站台，实机保留通道。':
        doors?'单格成池可选 '+doors+' 个梯位。':'单格放不下木梯，需要扩池。';
      this.find('[data-dual-summary]').textContent=fit+'岛内 '+metrics.sides+' 条共边中，折角超过 1° 的有 '+
        metrics.overDegree+' 条，最大折角 '+(metrics.maxBend<.001?'小于 0.001':metrics.maxBend.toFixed(3))+
        '°。海岸最大内凹 '+metrics.maxShore.toFixed(1)+'°。';
      this.find('[data-caption]').textContent='已试铺 '+this.paint.size+' 块。点地块试铺，再点一次恢复草地。'+
        (this.showMain?'虚线是原格边，越过虚线仍可选中同一地块。':'切换松弛前后可对比同一地块。');
      return;
    }
    this.find('.dual-sectors').innerHTML=focus.states.map((s,i)=>option('sector',String(i),(i+1)+' '+states[s])).join('');
    this.find('[data-kind]').textContent='选件　'+kinds[focus.kind];
    this.find('[data-pattern]').textContent='池格 '+focus.states.map(s=>s==='pool'?1:0).join(' ');
    this.find('[data-dual-summary]').textContent='已试铺 '+this.paint.size+' 个主格。'+(focus.boundary?
      '海岛边界在岸边截断，首尾两格不会跨海相连。':'对偶片沿格心和共边中点拼接。主格只在一个角相遇时，岸段保持分离。');
    this.find('[data-caption]').textContent='点小圆点选交点，点地块试铺，再点一次恢复草地。虚线是对偶边，实线是主格边。';
  }
}
