import {tools,proposeRoad,type CoastTool,type CoastView} from '../domain/coast';
import type {Tile,Vec2} from '../domain/types';
import {key,same} from '../domain/tilemap';
import {icon} from './coastIcons';
import './coast.css';

const labels:Record<CoastTool,[string,string]>={
  dig:['挖掘','点一格挖一铲 · 土层烫手就试相邻格'],
  build:['砌池','选挖深半米的地格 · 相邻池会合并'],
  bucket:['木桶','先点喷泉，再点远池 · 俯视自动走近'],
  road:['铺路','从站台向梯口拖动 · 金点是建议路线'],
  erase:['拆填','点一下拆路、移灯或回填 · 拆池需再点确认'],
  entry:['梯位','点池内靠岸的一侧 · 重复点切石阶、恢复自动'],
  lamp:['石灯','点空地安放石灯 · 避开梯口和道路'],
  brush:['刷洗','灵客出浴后点池子清理'],
};
type Pool=CoastView['pools'][number];
interface State {
  tool:CoastTool;first:boolean;speed:number;paused:boolean;
  focus?:Tile;hover?:Tile;walking:boolean;dual:boolean;
}
type Projection=(p:Vec2,y?:number)=>{x:number;y:number}|undefined;
const status={road:'待铺路',water:'水位不足',dirty:'待清理',ready:'可入浴'};
const stage={walking:'前往汤池',waiting:'在站台等候',bathing:'正在泡汤',returning:'返回车站',boarding:'候车离岛'};

function instruction(v:CoastView,p?:Pool){
  if(!v.source) {
    const hot=v.holes.find(h=>h.rumbling);
    return hot?['01','挖到泉脉了',hot.hint.split(' · ').at(-1)!]:
      ['01','寻找泉眼','用铲子挖金色区域。土层烫手，说明泉眼就在邻格。'];
  }
  if(!p)return ['02','砌第一座汤池','用砌池工具点泉眼，或在别处挖两铲、砌池，再提桶运水。'];
  if(!p.candidates.length)return ['02','拓宽入口','这段岸线放不下整梯。挖开旁边一格，再砌池扩岸。'];
  if(!p.door)return ['03','清理梯口','入口前有坑或灯柱。用拆填恢复平地，或选择另一侧。'];
  if(!p.route)return ['03','接通车站','选铺路，沿金点从站台铺到池前。入口会自动朝向来路。'];
  if(p.status==='dirty')return ['04','打扫汤池','灵客出浴后，用刷洗工具清理池子。'];
  if(p.status==='water')return ['04',p.source?'等待蓄水':'提桶注水',p.source?
    '泉眼正在注水。可调快时间，也可再挖一座远池。':
    '用木桶点泉眼，再点这座池。还需 '+Math.ceil((p.minimum-p.volume)/v.bucketCapacity)+' 桶。'];
  if(!v.open)return ['04','恢复迎客','在菜单中恢复迎客，下一班列车会送来灵客。'];
  if(v.paid)return ['成','初汤开张','已有 '+v.paid+' 位灵客泡过汤。可以继续扩岸、换梯、点灯或开辟远池。'];
  return ['04','迎接灵客','路已铺通，水温正好。灵客会从站台走进池子，出浴时付款。'];
}

export class CoastHud {
  private refs=new Map<string,HTMLElement>();
  private timer?:number;
  private readonly root:HTMLElement;
  readonly dialog:HTMLDialogElement;
  private readonly toolbar:HTMLButtonElement[];
  private readonly markers:HTMLElement;
  private currentPool?:string;
  private markerKey='';
  private pins:{node:HTMLElement;point:Vec2;y:number}[]=[];
  constructor(root:HTMLElement,backend:string,classic:string,seed:number) {
    this.root=root;
    const buttons=tools.map((tool,i)=>'<button data-tool="'+tool+'" aria-label="'+labels[tool][0]+'" title="'+labels[tool][1]+'"><kbd>'+
      (i+1)+'</kbd>'+icon(tool)+'<span>'+labels[tool][0]+'</span></button>').join('');
    root.innerHTML=`
      <div class="co-markers"></div>
      <header class="co-brand"><span>${icon('steam')}</span><div><b>海雾汤庭</b><small>温 泉 乡　 /　潮 见 岛</small></div></header>
      <section class="co-guide co-panel">
        <div class="co-chapter"><i></i><span>探泉手记</span><em class="co-number"></em></div>
        <h2 class="co-title"></h2><p class="co-instruction"></p>
        <div class="co-progress"><i></i><i></i><i></i><i></i></div>
      </section>
      <div class="co-top">
        <span class="co-funds">${icon('coin')}<b class="co-money"></b><small>文</small></span>
        <button data-act="pause" class="co-pause" title="空格 暂停或继续" aria-label="暂停"></button>
        <button data-act="speed" aria-label="切换倍速" class="co-speed">1×</button>
        <button data-act="menu" aria-label="菜单" title="菜单">${icon('menu')}</button>
      </div>
      <aside class="co-board co-panel">
        <strong>${icon('train')} <span class="co-train"></span></strong>
        <div class="co-guest"></div>
        <div class="co-income"></div>
        <div class="co-pool" hidden><div><b class="co-pool-name"></b><span class="co-status"></span></div>
        <div class="co-level"></div><div class="co-meter"><span></span><i></i></div>
        <div class="co-depth"></div></div>
      </aside>
      <div class="co-toast" role="status" hidden></div>
      <div class="co-center" hidden>＋</div>
      <footer class="co-dock">
        <div class="co-hint"></div>
        <nav class="co-tools" aria-label="造园工具">${buttons}</nav>
      </footer>
      <button data-act="camera" class="co-view">${icon('eye')} <span class="co-mode"></span><kbd>V</kbd></button>
      <div class="co-bucket">${icon('bucket')}<span></span></div>
      <dialog class="co-dialog"><div class="co-head"><b>潮见岛 · 手记</b><button data-act="close" aria-label="关闭">${icon('close')}</button></div>
        <p>地图编号 ${seed}　·　${backend.toUpperCase()}　·　自动存档</p>
        <h3>造园与迎客</h3>
        <p>金色区域内藏有泉眼，挖中后继续挖到一米。泉上砌池会自流注入。远处挖半米再砌池，用桶从喷泉搬水。铺路连接站台和池岸，灵客才能入浴。</p>
        <p>改建前可暂停迎客。入口工具点外岸切换木梯、石阶与自动选岸。刷洗清除污物。拆池会失去超出剩余池容的水。</p>
        <h3>操作</h3>
        <p>数字 1–8 切换工具，空格暂停，V 切视角。俯视滚轮缩放、右键拖动画面、R 复位、G 切换网格线。第一人称用 WASD 移动，按住右键看向目标，F 操作准星处。</p>
        <div class="co-options"><button data-act="service" class="co-service"></button><button data-act="save">保存进度</button>
          <button data-act="new">换岛重开</button><a class="co-classic">旧版经营</a>
          <button data-act="grid" class="co-grid"></button><a class="co-lab" target="_blank" rel="noopener">对偶网格工坊 ↗</a></div>
      </dialog>`;
    this.get('.co-classic').setAttribute('href',classic);
    this.get('.co-lab').setAttribute('href','?mode=grid&step=dual&seed='+seed);
    this.dialog=root.querySelector('dialog')!;
    this.toolbar=Array.from(root.querySelectorAll('button[data-tool]'));
    this.markers=this.get('.co-markers');
  }
  private get(selector:string){
    if(!this.refs.has(selector))this.refs.set(selector,this.root.querySelector<HTMLElement>(selector)!);
    return this.refs.get(selector)!;
  }
  private set(selector:string,text:string){
    const el=this.get(selector);
    if(el.textContent!==text)el.textContent=text;
  }
  message(text:string,warning=false){
    const el=this.get('.co-toast');el.textContent=text;el.hidden=false;el.classList.toggle('warn',warning);
    clearTimeout(this.timer);
    this.timer=window.setTimeout(()=>{el.hidden=true;},warning?3400:2100);
  }
  private mark(cls:string,label:string,point:Vec2,y:number){
    const node=document.createElement('span');
    node.className='co-pin '+cls;node.textContent=label;this.markers.append(node);
    this.pins.push({node,point,y});
  }
  position(project:Projection){
    for(const pin of this.pins) {
      const xy=project(pin.point,pin.y);pin.node.hidden=!xy;
      if(xy){pin.node.style.left=xy.x+'px';pin.node.style.top=xy.y+'px';}
    }
  }
  update(v:CoastView,state:State){
    const {tool,first,speed,paused,hover,focus,walking}=state;
    const pool=(t?:Tile)=>t?v.pools.find(p=>p.shape.cells.some(c=>same(c,t))):undefined;
    const selected=pool(focus);
    if(selected)this.currentPool=selected.id;
    const p=v.pools.find(q=>q.id===this.currentPool)??v.pools.at(-1);
    const [number,title,text]=instruction(v,p);
    this.set('.co-number',number==='成'?'完成':number+' / 04');
    this.set('.co-title',title);this.set('.co-instruction',text);
    this.get('.co-progress').style.setProperty('--steps',String(Number(number)||4));
    this.set('.co-money',String(v.money.cashMon));
    this.set('.co-speed',speed+'×');
    const pause=this.get('.co-pause');
    if(pause.dataset.paused!==String(paused)){
      pause.dataset.paused=String(paused);pause.innerHTML=icon(paused?'play':'pause');
      pause.setAttribute('aria-label',paused?'继续':'暂停');
    }
    const stopped=v.train.phase==='stopped';
    this.set('.co-train',stopped?'停靠中 · '+v.train.toDeparture+' 分离站':'海上列车 · '+v.train.toArrival+' 分');
    const guest=v.guests.find(g=>g.stage!=='boarding')??v.guests[0];
    this.set('.co-guest',guest?'苔灵 · '+stage[guest.stage]:v.open?'等待下一班灵客':'暂停迎客');
    this.set('.co-income','已接待 '+v.paid+' 位　收入 '+v.money.cumulativeRevenueMon+' 文');
    this.set('.co-service',v.open?'暂停迎客':'恢复迎客');
    this.set('.co-grid',state.dual?'显示主网格　G':'显示对偶格　G');
    this.set('.co-bucket span',v.bucket+' / '+v.bucketCapacity+' 升');
    this.set('.co-mode',first?'俯视造园':'第一人称');
    this.get('.co-center').hidden=!first;
    this.get('.co-pool').hidden=!p;
    if(p){
      this.set('.co-pool-name',p.source?'泉眼池':'提水池');
      this.set('.co-status',p.candidates.length?status[p.status]:'岸边太窄');
      this.set('.co-level',p.volume+' / '+p.capacity+' 升');
      this.get('.co-meter span').style.width=p.volume/p.capacity*100+'%';
      this.get('.co-meter i').style.left=p.minimum/p.capacity*100+'%';
      this.set('.co-depth','入浴需 '+p.minimum+' 升 · 水质 '+Math.floor(p.quality));
    }
    let detail=walking?'正在提桶走近目标 · 右键取消':labels[tool][1];
    const hole=v.holes.find(h=>hover&&same(h,hover)),hoverPool=pool(hover);
    if(!walking&&hover){
      if(hoverPool&&tool!=='entry')detail=(hoverPool.source?'泉眼池':'提水池')+' · '+hoverPool.shape.areaM2.toFixed(2)+' ㎡ · '+hoverPool.volume+' 升 · '+status[hoverPool.status];
      else if(hole&&tool!=='road')detail=hole.hint;
      else if(same(hover,v.station))detail='海上列车站 · 从这里向池岸拖动铺路';
      else if(tool==='dig')detail=(v.survey.some(t=>same(t,hover))&&!v.source?'探泉区':'草地')+' · '+v.grid.cell(hover).area.toFixed(2)+' ㎡ · 点一下挖 0.25 米';
    }
    this.set('.co-hint',detail);
    for(const btn of this.toolbar)btn.setAttribute('aria-pressed',String(tool===btn.dataset.tool));
    const rev=[v.revision,tool,first,p?.id,!!v.source].join('/');
    if(this.markerKey!==rev){
      this.markerKey=rev;this.pins=[];this.markers.replaceChildren();
      if(first)return;
      this.mark('co-stop','站台',v.grid.center(v.station),.63);
      if(!v.source){
        const anchor=v.survey.map(t=>v.grid.cell(t)).sort((a,b)=>a.center.z-b.center.z)[0];
        this.mark('co-source','探泉区',anchor.center,1.13);
      }else if(tool==='bucket'||tool==='build'||!v.pools.length){
        this.mark('co-source','泉眼',v.grid.center(v.source),1.53);
      }
      if(p&&tool==='road'&&!p.route){
        const placed=new Set(v.roads.map(key));
        for(const t of proposeRoad(v,p))if(!placed.has(key(t)))this.mark('co-dot','',v.grid.center(t),.09);
      }
      for(const current of v.pools){
        const list=tool==='entry'?current.candidates:current.door?[current.door]:[];
        for(const d of list)this.mark('co-entry'+(d.id===current.door?.id?' current':''),'',d.slot,.13);
      }
    }
  }
}
