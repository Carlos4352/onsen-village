import {quadQuality} from '../domain/quadQuality';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {coastModelUrl} from '../adapters/renderer/coastModelUrl';
import type {Mesh,MeshStandardMaterial} from 'three/webgpu';
import {QuadGrid,gap,offset,unit,sub,type GridStage} from '../domain/quadGrid';
import {bindSquare,mapSquare,type Weights} from '../domain/quadCage';
import {entrances} from '../domain/quadFit';
import type {Tile,Vec2} from '../domain/types';
import {same} from '../domain/tilemap';
import {coastConfig} from '../content/load';
import {DualLab,dualInspector,dualTools} from './dualLab';
import './gridLab.css';
const points=(p:readonly Vec2[])=>p.map(p=>p.x.toFixed(5)+','+p.z.toFixed(5)).join(' ');
const stages=['三角网','随机配对','四边细分','顶点松弛','对偶贴块'];
const draw=(list:readonly Vec2[],cls='')=>'<polygon class="'+cls+'" points="'+points(list)+'"/>';
const line=(a:Vec2,b:Vec2,cls:string)=>'<line class="'+cls+'" x1="'+a.x+'" y1="'+a.z+'" x2="'+b.x+'" y2="'+b.z+'"/>';
const labels=['00','10','11','01'];
async function loadWeights(){
  const model=await new GLTFLoader().loadAsync(coastModelUrl('ground'));
  const mesh=model.scene.getObjectByName('GrassRest') as Mesh;
  const weights=mesh.geometry.getAttribute('_cage_weight');
  const samples:Weights[]=Array.from({length:weights.count},(_,i)=>[
    weights.getX(i),weights.getY(i),weights.getZ(i),weights.getW(i),
  ]);
  const material=mesh.material as MeshStandardMaterial;
  for(const map of new Set([material.map,material.normalMap,material.aoMap,material.roughnessMap,material.metalnessMap])){
    map?.dispose();
    if(map?.image instanceof ImageBitmap)map.image.close();
  }
  material.dispose();mesh.geometry.dispose();
  return samples;
}

// This page consumes the same paired faces, cage weights and landing tests as the playable island.
export async function startGridLab(root:HTMLElement) {
  const samples=await loadWeights();
  const params=new URLSearchParams(location.search);
  let seed=Number(params.get('seed')??1);
  if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)seed=1;
  document.title='地格工坊 · 海雾汤庭';
  root.className='quad-lab';
  root.innerHTML=`<main>
    <header><div><small>海 雾 汤 庭　 /　 造 园 工 法</small><h1>方形母件怎样贴合不规则地格</h1></div>
      <div class="lab-actions"><a data-compare></a><button data-seed>换一张地图</button><a data-game>试玩这张岛 ↗</a></div></header>
    <section class="lab-board">
      <article>
        <nav aria-label="网格生成步骤">${stages.map((s,n)=>'<button data-step="'+n+'"><em>0'+(n+1)+'</em>'+s+'</button>').join('')}</nav>
        <div class="lab-map"><svg data-map aria-label="点选地格查看母件匹配"></svg>
          <span data-id></span><span data-count></span>
        </div>
        <div class="lab-legend"><i></i> 可安装入口 <i></i> 需扩岸或换边 <i></i> 选中地格</div>
        ${dualTools}
        <p data-caption></p>
      </article>
      ${dualInspector}
      <aside class="cage-inspector"><small>母件映射　 /　 真实 GLB 采样</small>
        <h2>四个角控制一块地</h2>
        <svg data-sample viewBox="0 0 410 196" aria-label="方形母件到目标四边形的映射"></svg>
        <div class="lab-controls"><label>横向 u<input data-u type="range" min="0" max="100" value="35"><b data-ulabel></b></label>
        <label>纵向 v<input data-v type="range" min="0" max="100" value="65"><b data-vlabel></b></label></div>
        <div class="lab-values"></div>
        <p>拖动滑块，看红点在两块地表上的对应位置。灰点取自海岛运行模型 A01 的 GrassRest，四角权重之和为 1。</p>
        <hr><h2 data-area></h2><div class="lab-edges"></div><p data-fit></p>
      </aside>
    </section>
    <footer>方向键切换步骤。前四步可以检查地块边长与梯位，第五步可试铺不同材料。长度单位为米。</footer>
  </main>`;
  const find=<T extends Element=HTMLElement>(selector:string)=>root.querySelector<T>(selector)!;
  const world=find<SVGSVGElement>('[data-map]'),sample=find<SVGSVGElement>('[data-sample]');
  const buttons=Array.from(root.querySelectorAll<HTMLButtonElement>('[data-step]'));
  let step=params.get('step')==='dual'?4:3,grid:QuadGrid,selected:Tile,lab:DualLab;
  let snapshots:GridStage[]=[];
  let available=new Map<Tile,ReturnType<typeof entrances>>();
  function inspect(){
    const q=grid.cell(selected),doors=available.get(selected)!;
    const u=Number(find<HTMLInputElement>('[data-u]').value)*.01;
    const v=Number(find<HTMLInputElement>('[data-v]').value)*.01;
    const w=bindSquare(u,v);
    find('[data-ulabel]').textContent=u.toFixed(2);find('[data-vlabel]').textContent=v.toFixed(2);
    let svg='';
    for(const which of [0,1]){
      const target=which===0?[{x:0,z:0},{x:1,z:0},{x:1,z:1},{x:0,z:1}]:q.points;
      const x=target.map(p=>p.x),z=target.map(p=>p.z);
      const cx=(Math.min(...x)+Math.max(...x))*.5,cz=(Math.min(...z)+Math.max(...z))*.5;
      const size=130/Math.max(Math.max(...x)-Math.min(...x),Math.max(...z)-Math.min(...z));
      const ox=which?311:98;
      const project=(p:Vec2)=>({x:ox+(p.x-cx)*size,z:88+(p.z-cz)*size});
      const corners=target.map(project);
      svg+=draw(corners,'mapped');
      for(const s of samples){
        const p=mapSquare(s,corners);
        svg+='<circle cx="'+p.x+'" cy="'+p.z+'" r=".97" fill="#789288"/>';
      }
      for(let n=0;n<4;n++){
        const a=corners[n],b=corners[(n+1)%4];
        const fits=which&&doors.some(d=>gap(d.start,target[n])<.0001);
        if(fits)svg+=line(a,b,'allowed');
        const label=offset(a,unit(sub(a,{x:ox,z:88})),13);
        svg+='<circle cx="'+a.x+'" cy="'+a.z+'" r="3" fill="#213939"/><text x="'+label.x+'" y="'+(label.z+3)+'">'+labels[n]+'</text>';
      }
      const p=mapSquare(w,corners);
      svg+='<circle class="probe" cx="'+p.x+'" cy="'+p.z+'" r="5.7"/><text x="'+ox+'" y="190">'+(which?'目标四边格':'1 米方形母件')+'</text>';
    }
    sample.innerHTML=svg+'<text x="205" y="92" style="font-size:20px">→</text>';
    find('.lab-values').innerHTML=w.map((value,i)=>'<div><small>角 '+labels[i]+'</small><b>'+(value*100).toFixed(1)+'%</b></div>').join('');
    find('[data-area]').textContent=(poleAware?'原格面积 ':'本格面积 ')+q.area.toFixed(3)+' 平方米';
    find('.lab-edges').innerHTML=q.points.map((p,i)=>{
      const fits=doors.some(d=>gap(p,d.start)<.0001);
      return '<span class="'+(fits?'yes':'')+'">'+labels[i]+' → '+labels[(i+1)%4]+' <b>'+gap(p,q.points[(i+1)%4]).toFixed(2)+'</b></span>';
    }).join('');
    find('[data-fit]').textContent=poleAware?'这里展示原格的母件映射。实际挖掘、装饰和梯位请看第 5 步。':'单格成池时，'+(doors.length?doors.length+' 条边可以装一米木梯。绿色边已检查槽宽、陆地落脚处和水下石阶。':
      '这里没有完整梯位。可以向邻格扩池，再试新外岸。');
  }
  const poleAware=params.get('grid')!=='legacy';
  if(poleAware)buttons[4].lastChild!.textContent='对偶松弛';
  const rules={...coastConfig.coast.grid,...(poleAware?{quality:'pole-aware-v1' as const}:{})};
  const compare=find<HTMLAnchorElement>('[data-compare]');
  compare.textContent=poleAware?'查看旧版同种子':'查看极点优化版';
  root.dataset.grid=poleAware?'pole-aware':'legacy';
  function drawGrid(){
    const dual=step===4;
    const url=new URL(location.href);
    url.searchParams.set('seed',String(seed));
    if(dual)url.searchParams.set('step','dual');else url.searchParams.delete('step');
    if(url.href!==location.href)history.replaceState(null,'',url);
    const alternate=new URL(url);
    if(poleAware)alternate.searchParams.set('grid','legacy');
    else alternate.searchParams.delete('grid');
    compare.href=alternate.href;
    url.searchParams.delete('mode');url.searchParams.delete('step');
    url.searchParams.delete('preview');
    if(dual)url.searchParams.set('dual','1');else url.searchParams.delete('dual');
    find<HTMLAnchorElement>('[data-game]').href=url.href;
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===step)));
    const bounds=snapshots[Math.min(step,3)].vertices;
    const width=Math.max(...bounds.map(p=>p.x)),depth=Math.max(...bounds.map(p=>p.z));
    world.setAttribute('viewBox',[-.4,-.4,width+.8,depth+.8].join(' '));
    find('[data-id]').textContent='地图 '+seed;
    find('.dual-tools').hidden=find('.dual-inspector').hidden=!dual;
    find('.cage-inspector').hidden=dual;
    find('.lab-legend').hidden=step<2||dual;
    find('h1').textContent=dual?(poleAware?'围绕一个顶点，挖一整块地':'主格决定挖哪里，对偶格决定怎样拼'):'方形母件怎样贴合不规则地格';
    world.setAttribute('aria-label',dual?(poleAware?'选择整个对偶地块试铺材料':'选择顶点或在主格上试铺材料'):'点选地格查看母件匹配');
    if(dual){lab.draw();return;}
    const stage=snapshots[step],stats=grid.stats;
    let svg=stage.faces.map((indices,i)=>{
      let cls=indices.length===3?'tri':'pair';
      if(step>=2) {
        const id=grid.cells[i].id;
        cls=same(id,selected)?'active':available.get(id)?.length?'free':'narrow';
      }
      return draw(indices.map(n=>stage.vertices[n]),cls);
    }).join('');
    const metrics=step===3?quadQuality(grid):undefined;
    if(metrics){
      for(const d of available.get(selected)!) {
        const dir=unit(sub(d.end,d.start));
        svg+=line(offset(d.slot,dir,-.5),offset(d.slot,dir,.5),'slot');
      }
      for(const {vertex,degree} of metrics.poles){
        const p=stage.vertices[vertex];
        svg+=`<circle cx="${p.x}" cy="${p.z}" r=".12" fill="${degree>=5?'#b6462c':'#356cbb'}" pointer-events="none"><title>${degree} 格共点</title></circle>`;
      }
    }
    world.innerHTML=svg;
    find('[data-count]').textContent=stage.faces.length+' 个面';
    find('[data-caption]').textContent=[
      '沿岛的轮廓铺 '+stats.triangles+' 个等边三角形。每条内部边都由两个面共享。',
      (poleAware?'优先合并交点拥挤处的三角形':'按地图编号给共享边排序')+'，配出 '+stats.pairs+' 对。剩下 '+stats.unpaired+' 个黄色三角形保留到下一步。',
      '共用边中点，再连到面心。每个四边形分成四块，剩下的三角形各分三块，一共 '+stats.quads+' 格。',
      (poleAware?'原格松弛 '+stats.iterations+' 轮，对偶松弛 '+stats.dualIterations+' 轮。':'旧版固定栈桥接口，松弛 '+stats.iterations+' 轮。亮线标出可装入口的位置。'),
    ][step];
    if(metrics){
      const {six,five,diamonds,cells,meanAngleError}=metrics;
      find('[data-caption]').textContent+=` 红点为五格共点（${five} 个）或更多（六价及以上 ${six} 个），蓝点为三格共点。菱形格 ${diamonds} / ${cells}，平均角差 ${meanAngleError.toFixed(2)}°。`;
    }
    inspect();
  }
  function load(){
    snapshots=[];available=new Map();
    grid=new QuadGrid(seed,rules,s=>snapshots.push(s));
    lab=new DualLab(grid,root,poleAware?()=>new QuadGrid(seed,rules,undefined,'primal'):undefined);
    selected=grid.survey[0];
    for(const q of grid.cells){
      const shape=grid.trace([q.id]);
      if(!shape.ok)throw Error('地格无效');
      available.set(q.id,same(q.id,grid.station)?[]:entrances(grid,shape.value));
    }
    drawGrid();
  }
  world.addEventListener('click',e=>{
    if(step===4)return;
    const face=Array.from(world.querySelectorAll('polygon')).indexOf(e.target as SVGPolygonElement);
    if(face<0)return;
    if(step>=2)selected=grid.cells[face].id;
    else{
      const s=snapshots[step],pts=s.faces[face].map(n=>s.vertices[n]);
      const center=pts.reduce((sum,p)=>offset(sum,p,1/pts.length),{x:0,z:0});
      selected=grid.at(center)??selected;
    }
    step=3;drawGrid();
  });
  root.addEventListener('click',e=>{if(step===4&&e.target instanceof Element)lab.click(e.target);});
  buttons.forEach((b,i)=>b.addEventListener('click',()=>{step=i;drawGrid();}));
  root.addEventListener('input',inspect);
  find('[data-seed]').addEventListener('click',()=>{seed=(seed+1)>>>0;load();});
  window.addEventListener('keydown',e=>{
    if(e.target instanceof HTMLInputElement)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      step=(step+(e.key==='ArrowRight'?1:stages.length-1))%stages.length;drawGrid();
    }
  });
  load();
}
