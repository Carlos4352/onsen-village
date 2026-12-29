import type {GridOverlay} from '../adapters/renderer/coastRenderer';
import {poolName,type CoastMode,type Waypoint} from '../app/coastField';
import {CoastActivity} from './coastActivity';
import {gap,sub} from '../domain/quadGrid';
import {tools,bucketPreview,constructionPreview,type roadWork,discardError,type CoastTool,type CoastView} from '../domain/coast';
import type {Tile,Vec2} from '../domain/types';
import {same} from '../domain/tilemap';
import {decorations,type DecorationId} from '../domain/decorations';
import {gardenPicker,selectDecoration} from './coastGarden';
import {CoastVisitors,type ProjectGuest} from './coastVisitors';
import {layoutLabels,type Bounds} from './coastLabels';
import {icon} from './coastIcons';
import {terraceButton,terraceMapTools,terraceTools,terraceFacings,terrainDetail,terrainHelp,updateTerrainControls} from './terraceTools';
import type {TerrainPreview} from '../adapters/renderer/terraceView';
import './coast.css';

const labels:Record<CoastTool,[string,string]>={
  dig:['挖掘','点一格挖一铲 · 土层烫手就试相邻格'],
  build:['砌池','选挖深半米的地格 · 相邻池会合并'],
  bucket:['木桶','先从泉眼取水，再走到远池倒入 · Shift + F 对空地倒空'],
  road:['铺路','沿金点按 F 铺到梯前 · 俯视可用左键拖动'],
  erase:['拆填','点一下拆路、移除装饰或回填 · 拆池需再点确认'],
  entry:['梯位','点池内靠岸的一侧 · 重复点切石阶、恢复自动'],
  lamp:['装饰','选择庭院装饰 · Q 旋转 · 点空地放置'],
  brush:['刷洗','灵客出浴后点池子清理'],
};
type Pool=CoastView['pools'][number];
interface State {
  tool:CoastTool;mode:CoastMode;reachError?:string;speed:number;paused:boolean;
  decoration:DecorationId;turn:number;decorationError?:string;
  focus?:Tile;hover?:Tile;walking:boolean;overlay:GridOverlay;road?:ReturnType<typeof roadWork>;guide?:Waypoint;
  terrain?:TerrainPreview;mapAngle?:number;canUndo?:boolean;
}
type Projection=(p:Vec2,y?:number)=>{x:number;y:number}|undefined;
const status={road:'待铺路',water:'水位不足',dirty:'待清理',ready:'可入浴'};
const stage={walking:'前往汤池',waiting:'在站台等候',bathing:'正在泡汤',returning:'返回车站',boarding:'候车离岛'};

function emptyBucketHint(v:CoastView,p?:Pool){
  if(!p||p.source||p.status==='water')return '对准泉眼或泉眼池取水';
  if(p.status!=='ready')return poolName(v,p)+' · '+(p.waitReason??status[p.status]);
  // The compass still leads back to the well. Describe an optional next trip
  // only if another connected bath actually needs a bucket to open.
  const next=v.pools.find(q=>!q.source&&q.status==='water');
  const name=next?p.number+' 号池':poolName(v,p);
  const state=p.waitReason?' · 已满座':!v.open?' · 已暂停迎客':'';
  return name+'水位已达标'+state+(next?' · 可取水后瞄准 '+next.number+' 号池':' · 无需再补水');
}

function instruction(v:CoastView,p:Pool|undefined,editing:boolean,paused:boolean){
  if(!v.source) {
    const hot=v.holes.find(h=>h.rumbling);
    return hot?['01','挖到泉脉了',hot.hint.split(' · ').at(-1)!]:
      ['01','寻找泉眼','用铲子挖金色区域。土层烫手，说明泉眼就在邻格。'];
  }
  if(!p)return ['02','砌第一座汤池','用砌池工具点泉眼，或在别处挖两铲、砌池，再提桶运水。'];
  if(!p.candidates.length&&v.relief)return ['02','给梯口留平地','入口要接同一高度的平地。用地形工具调整池外地格，或在同层扩池。'];
  if(!p.candidates.length)return ['02','拓宽入口','这段岸线放不下整梯。挖开旁边一格，再砌池扩岸。'];
  if(!p.door)return ['03','清理梯口','入口前有坑或装饰。用拆填恢复平地，或选择另一侧。'];
  if(!p.route)return ['03','接通车站','选 4 铺路，沿金点从站台铺到池前。入口会自动朝向来路。'];
  if(p.status==='dirty')return ['04','打扫汤池',p.bathing?'等池里的灵客出浴，再用 8 刷洗。':
    '池里已无人。用 8 刷洗这口池，梯前的灵客就能继续入浴。'];
  if(p.busy&&(editing||!v.open)){
    const state=p.occupied?'还有灵客在用这口池。':'客人已付款让座，正在回站。';
    const next=v.open?'要改岸，先在菜单暂停迎客，等灵客回站。':
      paused?'按空格恢复时间，等灵客回站后再改岸。':'等灵客回站后再改岸。';
    return ['04','等灵客回站',state+next];
  }
  if(!v.open&&editing)return ['04','可以改岸','这口池已无人使用。改好池岸、确认道路和水位后，在菜单恢复迎客。'];
  if(p.status==='water')return ['04',p.source?'等待蓄水':'提桶注水',p.source?
    '泉眼正在注水。可调快时间，也可再挖一座远池。':
    '用木桶点泉眼，再点这座池。还需 '+Math.ceil((p.minimum-p.volume)/v.bucketCapacity)+' 桶。'];
  if(!v.open)return ['04','恢复迎客','在菜单中恢复迎客，站台上的灵客会继续选池。'];
  if(v.paid)return ['成','初汤开张','已接待 '+v.paid+' 位灵客。'+(p.busy?
    '想扩池，先在菜单暂停迎客，等灵客回站。也可另建新池。':'拿铲子瞄准池边，看扩一格能多几席。也可另建新池。')];
  return ['04','迎接灵客','路已铺通，水温正好。灵客会从站台走进池子，出浴时付款。'];
}

export class CoastHud {
  private activity:CoastActivity;
  private visitors:CoastVisitors;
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
    const island='叠翠岛';
    root.dataset.island='square';
    const buttons=tools.map((tool,i)=>'<button data-tool="'+tool+'" aria-label="'+labels[tool][0]+'" title="'+labels[tool][1]+'"><kbd>'+
      (i+1)+'</kbd>'+icon(tool)+'<span>'+labels[tool][0]+'</span></button>').join('');
    root.innerHTML=`
      <div class="co-markers"></div><div class="co-speech"></div>
      <header class="co-brand"><span>${icon('steam')}</span><div><b>叠翠岛</b><small>方格试验版　/　独立存档</small></div></header>
      ${terraceMapTools()}
      <section class="co-guide co-panel">
        <div class="co-chapter"><i></i><span>探泉手记</span><em class="co-number"></em></div>
        <h2 class="co-title"></h2><p class="co-instruction"></p>
        <div class="co-progress"><i></i><i></i><i></i><i></i></div>
        ${terraceFacings()}
        <button class="tr-quick" data-act="terrain">${icon('build')}<span>试试斜切半格</span><kbd>9</kbd></button>
      </section>
      ${gardenPicker()}
      <div class="co-waypoint" hidden><button data-act="aim" title="对准提示"><i>↑</i><span></span><kbd>R</kbd></button><button data-act="approach" title="沿可通行地面走近，停下后自行操作">走近 <kbd>E</kbd></button></div>
      <div class="co-feed" role="log" aria-label="营业动态" aria-live="polite"></div>
      <div class="co-top">
        <span class="co-funds">${icon('coin')}<b class="co-money"></b><small>文</small></span>
        <button data-act="pause" class="co-pause" title="空格 暂停或继续" aria-label="暂停"></button>
        <button data-act="speed" aria-label="切换倍速" class="co-speed">1×</button>
        <button data-act="menu" aria-label="菜单" title="菜单">${icon('menu')}</button>
      </div>
      <aside class="co-board co-panel">
        <strong>${icon('train')} <span class="co-train"></span></strong>
        <div class="co-guest"></div>
        <div class="co-traffic"></div>
        <div class="co-income"></div>
        <div class="co-wait" hidden></div>
        <button data-act="ledger" class="co-latest" hidden aria-label="查看逐客账单" aria-live="polite"></button>
        <div class="co-pool" hidden><div><b class="co-pool-name"></b><span class="co-status"></span></div>
        <div class="co-seats"></div><div class="co-area"></div>
        <div class="co-level"></div><div class="co-meter"><span></span><i></i></div>
        <div class="co-depth"></div><div class="co-pool-wait"></div></div>
      </aside>
      <div class="co-toast" role="status" hidden></div>
      <div class="co-center" aria-hidden="true" hidden></div>
      <footer class="co-dock">
        <div class="co-hint"></div>
        <nav class="co-tools" aria-label="造园工具">${buttons}${terraceButton()}</nav>
        ${terraceTools()}
      </footer>
      <div class="co-cameras"><button data-act="camera" class="co-view">${icon('eye')} <span class="co-mode"></span><kbd>V</kbd></button><button data-act="map" class="co-map">俯视 <kbd>M</kbd></button></div>
      <div class="co-bucket">${icon('bucket')}<span></span></div>
      <dialog class="co-dialog"><div class="co-head"><b>${island} · 手记</b><button data-act="close" aria-label="关闭">${icon('close')}</button></div>
        <p>地图编号 ${seed}　·　${backend.toUpperCase()}　·　自动存档</p>
        <a class="tr-switch"><span></span><small>两座岛分别保存进度 ↗</small></a>
        <h3>修整台地</h3><p>按 9 切换地形工具。斜切把一格分成两个三角面，绿色是高处，琥珀色是低处。Q 转向，沿斜线拖动可一次修出长边，并补齐两侧平台。松手前按 Esc 取消，松手后按 Z 撤回一笔。按 [ 或 ] 转动俯视镜头。只有同层平地可以连池，跨层的道路要沿坡道铺设。</p><p>点汤池外凸角可以收斜岸。青色三角朝池内，琥珀色一侧补草皮。斜角只能逐格修整。扩建或拆除前先用「整平」补回池角。</p>
        <h3 class="co-ledger-title">逐客账单</h3><div class="co-ledger"></div>
        <h3 class="co-events-title">营业动态</h3><div class="co-events"></div>
        <h3>造园与迎客</h3>
        <p>灵客喜欢的大小与位置各算一项。两项都满足时赏钱最多。候客没有时限，满座后在站台等空位。动身占座，出浴付款让座，回站才可改岸。</p>
        <p class="co-rules"></p>
        <p>金色区域内藏有泉眼，挖中后继续挖到一米。泉上砌池会自流注入。远处挖半米再砌池，用桶从喷泉搬水。铺路连接站台和池岸，灵客才能入浴。</p>
        <p>改建前可暂停迎客。入口工具点外岸切换木梯、石阶与自动选岸。刷洗清除污物。拆池会失去超出剩余池容的水。</p>
        <h3>操作</h3>
        <p>第一人称与越肩用 V 切换。点击画面后，移动鼠标即可转头。按住 Alt 或 Command 操作界面，松开继续转向。C 打开镜头调节，WASD 移动，滚轮抬头或低头。R 对准提示，E 走近，再按 E 取消。按 F 或左键操作准星处。</p>
        <p>数字 1–8 切换工具，按住 F 铺路，7 选装饰，Q 旋转。装水后瞄准要补水的提水池，按 E 走近再按 F 倒水。再取一桶时，R 会优先看向上次补水的池。对着空地按 Shift + F 可倒空余水。空格暂停时间。</p>
        <p>M 打开俯视或返回现场。俯视用滚轮缩放、右键平移、R 复位、G 依次显示对偶格、主格、隐藏网格线。</p>
        <div class="co-options"><button data-act="service" class="co-service"></button><button data-act="save">保存进度</button>
          <button data-act="new">换岛重开</button><a class="co-classic">旧版经营</a>
          <button data-act="grid" class="co-grid"></button><a class="co-lab" target="_blank" rel="noopener">对偶网格工坊 ↗</a></div>
      </dialog>`;
    const other=new URLSearchParams(location.search);
    for(const name of ['preview','seed','grid','dual','view','step'])other.delete(name);
    other.set('mode','coast');
    this.set('.tr-switch span','返回潮见岛 · 原版');
    this.get('.tr-switch').setAttribute('href','?'+other);
    this.get('.co-classic').setAttribute('href',classic);
    this.get('.co-lab').setAttribute('href','?mode=grid&step=dual&seed='+seed);
    this.dialog=root.querySelector('dialog')!;
    this.toolbar=Array.from(root.querySelectorAll('button[data-tool]'));
    this.activity=new CoastActivity(this.get('.co-feed'),this.get('.co-events'));
    this.visitors=new CoastVisitors(this.get('.co-speech'),this.get('.co-latest'),this.get('.co-ledger'));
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
  guide(target:Waypoint|undefined,at:Vec2,yaw:number){
    const el=this.get('.co-waypoint');
    el.hidden=!target;
    if(!target)return;
    const d=sub(target.point,at);
    this.get('.co-waypoint i').style.transform='rotate('+(Math.atan2(d.x,-d.z)-yaw)+'rad)';
    this.set('.co-waypoint span',target.label+' · '+gap(at,target.point).toFixed(1)+' 米');
  }
  showLedger(){
    this.dialog.showModal();
    this.get('.co-ledger-title').scrollIntoView({block:'nearest'});
  }
  position(project:Projection,guest:ProjectGuest,panel?:Bounds){
    const labels=this.visitors.labels(guest);
    const fixed:{node:HTMLElement;xy:ReturnType<Projection>}[]=[];
    for(const pin of this.pins) {
      const xy=project(pin.point,pin.y);
      if(pin.node.classList.contains('co-pool-tag'))labels.push({node:pin.node,anchor:xy,kind:'pool'});
      else fixed.push({node:pin.node,xy});
    }
    if(labels.length){
      const avoid:Bounds[]=[];
      if(labels.some(l=>l.anchor)){
        // Read before writing any transforms, even when the board grows a row.
        for(const selector of ['.co-center','.co-board','.co-brand','.co-guide','.co-top','.co-waypoint',
          '.co-dock','.co-toast','.co-cameras','.co-bucket','.co-feed','.co-garden']){
          const rect=this.get(selector).getBoundingClientRect();
          if(rect.width&&rect.height)avoid.push(rect);
        }
        if(panel)avoid.push(panel);
      }
      avoid.push(this.get('.tr-map').getBoundingClientRect());
      layoutLabels(labels,avoid,window.innerWidth,window.innerHeight);
    }
    for(const {node,xy} of fixed){
      node.hidden=!xy;
      if(xy){node.style.left=xy.x+'px';node.style.top=xy.y+'px';}
    }
  }
  update(v:CoastView,state:State){
    const {tool,mode,speed,paused,hover,focus,walking}=state;
    const field=mode!=='map';
    selectDecoration(this.get('.co-garden'),tool==='lamp',state.decoration,state.turn);
    this.get('.co-guide').hidden=tool==='lamp';
    const pool=(t?:Tile)=>t?v.pools.find(p=>p.shape.cells.some(c=>same(c,t))):undefined;
    const {road,guide}=state,hoverPool=pool(hover);
    const plan=!state.terrain&&(tool==='dig'||tool==='build')&&hover&&!hoverPool?constructionPreview(v,hover):undefined;
    const editing=!!plan?.pool||!!hoverPool&&['dig','build','entry','erase'].includes(tool);
    const delivery=guide?.poolId?v.pools.find(q=>q.id===guide.poolId):undefined;
    // Show the delivery while approaching it. Leave the completed bath on the
    // card after a pour, even when the compass already suggests the next one.
    const selected=tool==='road'?road?.pool??pool(focus):
      delivery&&(walking||!hoverPool)?delivery:hoverPool??plan?.pool??pool(focus);
    if(selected)this.currentPool=selected.id;
    const p=v.pools.find(q=>q.id===this.currentPool)??v.pools.at(-1);
    const [number,title,text]=instruction(v,p,editing,paused);
    let help=text;
    if(field&&!v.source&&!v.holes.length)help='你是叠翠岛的新店主。先到金色区域找泉，再接待第一位灵客。按 E 走近，F 或左键挖掘。';
    if(field&&tool==='bucket'&&p?.status==='water'&&!p.source){
      help=v.bucket?'瞄准要补水的池，按 E 走近，再按 F 倒水。':
        '空桶先按 R 找泉眼，E 走近，F 取水。再按 R 回看要补水的池。';
    }
    if(road&&p?.candidates.length){
      if(road.clear)help=field?'按 R 看向障碍，E 走近后用 5 拆填。清理完再按 4 继续铺路。':'清理路上的坑或装饰，再沿金点铺路。';
      else if(!road.remaining.length)help='这段岸线没有可铺的路线。换一个梯位，或向站台一侧扩池。';
      else if(field)help='R 看下一处金点，E 绕开池岸走近，按 F 铺路。也可按住 F 边走边铺。';
    }
    const terrain=state.terrain&&terrainHelp(state.terrain);
    if(v.relief)updateTerrainControls(this.root,state.overlay,state.terrain,!!state.canUndo,state.mapAngle??0);
    this.set('.co-number',terrain?'09':number==='成'?'完成':number+' / 04');
    this.set('.co-title',terrain?.title??title);this.set('.co-instruction',terrain?.help??help);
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
    this.set('.co-rules',`每满 ${v.seatAreaM2} 平方米算一席，最少一席，每格最多一席。两席起为大池。池心距建造中心 ${v.centerRadiusM} 米内算繁华，外围算幽静，池边贴海另有临海标签。道路、池格和装饰都会改变中心。`);
    this.activity.update(v);
    this.get('.co-events-title').hidden=!v.events.length;
    this.set('.co-traffic','累计到站 '+v.arrived+' 位　离岛 '+v.departed+' 位');
    const blocked=v.guests.filter(g=>g.blocked).length;
    const waiting=blocked?blocked+' 位在梯前等候 · 池内无人后刷洗':v.waitReason;
    this.get('.co-wait').hidden=!waiting;
    this.set('.co-wait',waiting??'');
    this.visitors.update(v);
    const guest=v.guests.find(g=>g.stage==='walking'||g.stage==='bathing')??v.guests.find(g=>g.stage!=='boarding')??v.guests[0];
    const activity=blocked?'入浴受阻':guest?'灵客 · '+stage[guest.stage]:v.open?'等待下一班灵客':'暂停迎客';
    this.set('.co-guest',activity+(v.waiting?'　候客 '+v.waiting+'/'+v.queueLimit:''));
    this.get('.co-ledger-title').hidden=!v.receipts.length;
    this.set('.co-income','已接待 '+v.paid+' 位　收入 '+v.money.cumulativeRevenueMon+' 文');
    this.set('.co-service',v.open?'暂停迎客':'恢复迎客');
    this.set('.co-grid',state.overlay==='main'?'隐藏网格线　G':state.overlay==='dual'?'显示主网格　G':'显示对偶格　G');
    this.set('.co-bucket span',v.bucket+' / '+v.bucketCapacity+' 升');
    this.set('.co-mode',mode==='first'?'越肩视角':'第一人称');
    this.get('.co-map').firstChild!.textContent=field?'俯视 ':'返回现场 ';
    this.get('.co-center').hidden=!field;
    this.get('.co-center').classList.toggle('far',!!state.reachError);
    this.set('.co-chapter span',terrain?'修整地形':field?(mode==='first'?'第一人称':'越肩视角'):'俯视造园');
    this.get('.co-pool').hidden=!p;
    if(p){
      this.set('.co-pool-name',poolName(v,p));
      this.set('.co-status',!p.candidates.length?'岸边太窄':p.status==='ready'&&p.waitReason?'已满座':status[p.status]);
      this.set('.co-pool-wait',p.waitReason&&p.waitReason!==v.waitReason?p.waitReason:'');
      this.set('.co-seats',p.size+'　'+p.occupied+' / '+p.seats+' 席 · '+p.bathing+' 位入浴');
      this.set('.co-area',p.shape.areaM2.toFixed(2)+' ㎡ · '+p.locations.join(' / '));
      this.set('.co-level',p.volume+' / '+p.capacity+' 升');
      this.get('.co-meter span').style.width=p.volume/p.capacity*100+'%';
      this.get('.co-meter i').style.left=p.minimum/p.capacity*100+'%';
      this.set('.co-depth','入浴需 '+p.minimum+' 升 · 水质 '+Math.floor(p.quality));
    }
    let detail=walking?'正在提桶走近目标 · 右键取消':labels[tool][1];
    const hole=v.holes.find(h=>hover&&same(h,hover));
    if(!walking&&hover){
      if(hoverPool&&tool!=='entry')detail=poolName(v,hoverPool)+' · '+hoverPool.shape.areaM2.toFixed(2)+' ㎡ · '+hoverPool.volume+' 升 · '+status[hoverPool.status];
      else if(hole&&tool!=='road')detail=hole.hint;
      else if(same(hover,v.station))detail='海上列车站 · 从这里向池岸拖动铺路';
      else if(tool==='dig')detail=(v.survey.some(t=>same(t,hover))&&!v.source?'探泉区':'草地')+' · '+v.grid.cell(hover).area.toFixed(2)+' ㎡ · 点一下挖 0.25 米';
    }
    if(plan){
      const diff=plan.seats-plan.previous;
      const change=!plan.previous?'':diff?' · '+(diff>0?'新增 ':'减少 ')+Math.abs(diff)+' 席':' · 席位不变';
      detail+=' · 砌好共 '+plan.seats+' 席'+change;
    }
    if(hoverPool&&hoverPool.status==='ready'&&hoverPool.waitReason)detail=detail.replace('可入浴','已满座');
    if(hoverPool)detail+=' · '+hoverPool.occupied+'/'+hoverPool.seats+' 席 · '+hoverPool.locations.join(' / ');
    if(tool==='lamp')detail=decorations[state.decoration][0]+' · '+(state.decorationError??'点空地放置 · Q 旋转 · 5 拆除');
    if(tool==='erase'&&hover){
      const prop=v.lamps.find(t=>same(t,hover));
      if(prop)detail='移除'+decorations[prop.decoration][0];
    }
    const protectedShore=editing&&p?.busy;
    if(protectedShore)detail=plan?detail+' · 回站后可砌':poolName(v,p)+' · 等灵客回站再改岸';
    const quote=tool==='bucket'&&hover?bucketPreview(v,hover):undefined;
    if(tool==='bucket'&&!walking){
      if(!v.source)detail='先用 1 挖出泉眼';
      else if(quote?.intent==='fill')detail=quote.liters?'取泉水 '+quote.liters+' 升':paused?'泉口待补水 · 空格恢复时间':'泉口正在补水';
      else if(quote?.intent==='pour'&&hoverPool){
        const name=poolName(v,hoverPool);
        if(!quote.liters)detail=name+'已满 · '+(delivery&&field?'R 看'+poolName(v,delivery):'水留在桶里');
        else{
          const effect=quote.short?'水位还差 '+quote.short+' 升':quote.left?'桶余 '+quote.left+' 升':
            hoverPool.volume<hoverPool.minimum?'水位达标':'继续补水';
          detail=name+' · 倒入 '+quote.liters+' 升后，'+effect;
        }
      }else if(v.bucket)detail=hover&&!discardError(v,hover)?'对准池子倒水 · Shift + F 在此倒空':'对准池子倒水 · Shift + F 对空地倒空';
      else detail=emptyBucketHint(v,hoverPool);
    }
    if(field){
      if(tool==='road')detail=road?.clear?'R 对准障碍 · 先用 5 拆填':road?.remaining.length?
        '按住 F 沿金点铺路 · R 看下一个落点':p?.route?'已接通 · 继续铺路或切换工具':help;
      if(!hover)detail='稍微低头，瞄准岛上的地面';
      else if(tool==='bucket'&&!quote&&guide&&state.reachError)detail=v.bucket?
        '瞄准池子 · 或按 R 看推荐位置':'R 看向泉眼 · E 走近取水';
      else if(state.reachError&&quote?.liters!==0)detail='距离过远 · 按 E 走近'+
        (delivery?poolName(v,delivery):guide?.label==='取水'?'泉眼':guide?.label??'准星处');
      else if(tool!=='road'&&(tool!=='bucket'||quote?.liters)&&(!protectedShore||tool==='dig'&&plan))detail='F　'+detail;
      if(state.reachError&&road?.remaining.length)detail+=' · R 对准金点';
      if(state.reachError&&road?.clear)detail+=' · R 对准障碍';
      if(walking)detail='正在绕行走近 · E、WASD 或转头取消';
    }
    if(v.relief&&hover&&!walking&&!state.terrain&&!field){
      const shape=v.relief.get(hover);
      if(shape.kind!=='flat'&&tool!=='road'&&tool!=='erase')detail=shape.kind==='cut'?
        '斜切半格 · 按 9 可整平或换方向':'坡道 · 可顺坡铺路，挖池前先整平';
    }
    this.set('.co-hint',terrainDetail(v,hover,state.terrain)||detail);
    for(const btn of this.toolbar)btn.setAttribute('aria-pressed',String(tool===btn.dataset.tool));
    const rev=[v.revision,tool,mode,p?.id,guide?.poolId,!!v.source].join('/');
    if(this.markerKey!==rev){
      this.markerKey=rev;this.pins=[];this.markers.replaceChildren();

      if(v.source&&(tool==='build'||tool==='lamp'))this.mark('co-hub','建造中心',v.center,.15);
      if(!field||tool==='road')this.mark('co-stop','站台',v.grid.center(v.station),.63);
      if(!v.source&&!field){
        const anchor=v.survey.map(t=>v.grid.cell(t)).sort((a,b)=>a.center.z-b.center.z)[0];
        this.mark('co-source','探泉区',anchor.center,1.13);
      }else if(v.source&&(tool==='bucket'||tool==='build'||!v.pools.length)){
        this.mark('co-source','泉眼',v.grid.center(v.source),1.53);
      }
      if(road){
        if(road.clear)this.mark('co-stop','待拆填',v.grid.center(road.clear),.45);
        for(const t of road.remaining)this.mark('co-dot','',v.grid.center(t),.09);
      }
      const markPools=tool==='bucket'&&v.pools.filter(q=>!q.source).length>1;
      for(const current of v.pools){
        if(markPools&&!current.source){
          const cell=current.door?.water??current.shape.cells[0];
          const active=current.id===(guide?.poolId??p?.id);
          this.mark('co-pool-tag'+(active?' current':''),current.number+' 号 · '+current.size,v.grid.center(cell),.42);
        }
        const list=tool==='entry'?current.candidates:current.door?[current.door]:[];
        for(const d of list)this.mark('co-entry'+(d.id===current.door?.id?' current':''),'',d.slot,.13);
      }
    }
  }
}
