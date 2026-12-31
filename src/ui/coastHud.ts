import type {GridOverlay} from '../adapters/renderer/coastRenderer';
import {poolName,previewTitles,type CoastMode,type GardenMode,type Waypoint,type Preview} from '../app/coastField';
import {mapRestriction,type CoastSession} from '../application/coastSession';
import {CoastActivity} from './coastActivity';
import type {RodSignal} from '../domain/springDiscovery/field';
import {poolSprings,rodReading,springInspection,springName,surveyHelp,surveyNote,temperature,type SurveyState} from './coastSurvey';
import {gap,sub} from '../domain/quadGrid';
import {baseY,rampAt,terraceStepM} from '../domain/coastElevation';
import {waterReadout} from './waterReadout';
import {displayLiters} from '../domain/coastWater';
import {tools,bucketPreview,constructionSite,type roadWork,discardError,type CoastTool,type CoastView} from '../domain/coast';
import type {Tile,Vec2} from '../domain/types';
import {key,same} from '../domain/tilemap';
import {decorations,type DecorationId} from '../domain/decorations';
import {gardenPicker,selectDecoration} from './coastGarden';
import {CoastVisitors,type ProjectGuest} from './coastVisitors';
import {layoutLabels,type Bounds} from './coastLabels';
import {icon} from './coastIcons';
import {careHelp,careTip,dirtText,signText} from './coastCare';
import type {BrushContact} from '../application/coastBrush';
import './coast.css';

const labels:Record<CoastTool,[string,string]>={
  dig:['挖掘','点一格挖一铲 · 土层烫手就试相邻格'],
  build:['砌池','选挖深半米的地格 · 同高的相邻池会合并'],
  bucket:['木桶','先从泉眼取水，再走到远池倒入 · Shift + F 对空地倒空'],
  road:['铺路','沿金点按 F 铺到梯前 · 俯视可用左键拖动'],
  erase:['拆填','点一下拆路、移除装饰或回填 · 拆池需再点确认'],
  entry:['梯位','点池内靠岸的一侧 · 重复点切石阶、恢复自动'],
  lamp:['建造','选择庭院装饰 · Q 旋转 · 点空地放置'],
  bridge:['木桥','点一格放桥，俯视拖动铺一段 · Shift + F 拆一格'],
  gate:['水闸','对准沟边装闸，再点调开度 · Shift + F 拆闸'],
  brush:['刷洗','灵客出浴后点池子清理'],
};
type Pool=CoastView['pools'][number];
interface State {
  survey?:SurveyState;
  sketch:boolean;planned:number;workHint?:string;contact?:BrushContact;tool:CoastTool;mode:CoastMode;reachError?:string;speed:number;paused:boolean;
  decoration:DecorationId;turn:number;garden?:GardenMode;stroke:Tile[];facility?:ReturnType<CoastSession['inspect']>;
  focus?:Tile;hover?:Tile;walking:boolean;overlay:GridOverlay;road?:ReturnType<typeof roadWork>;guide?:Waypoint;
}
type Projection=(p:Vec2,y?:number)=>{x:number;y:number}|undefined;
const status={closed:'已谢客',reserved:'本批满额',road:'待铺路',water:'水位不足',dirty:'待清理',ready:'可入浴'};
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
  if(!p&&v.field)return ['02','砌第一座汤池','按 2 选砌池，对准泉眼按 F。泉池会自行蓄水。远处砌池可用 3 提水。'];
  if(!p)return ['02','砌第一座汤池','用砌池工具点泉眼，或在别处挖两铲、砌池，再提桶运水。'];
  if(!p.candidates.length)return ['02','拓宽入口','梯前要留一格同高的平地。沿这一层挖开邻格，再砌池扩岸。'];
  if(!p.door)return ['03','清理梯口','入口前有坑或装饰。用拆填恢复平地，或选择另一侧。'];
  if(p.maintenance)return careHelp(v,p,paused);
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
  private readonly report:ReturnType<typeof waterReadout>;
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
  private surveyButtons='';
  private readingRod=false;
  private hideGuide=false;
  private pins:{node:HTMLElement;point:Vec2;y:number}[]=[];
  constructor(root:HTMLElement,backend:string,classic:string,seed:number,preview?:Preview,rehearsal=false) {
    const care=preview==='heights';
    this.root=root;
    const buttons=tools.map((tool,i)=>'<button data-tool="'+tool+'" aria-label="'+labels[tool][0]+'" title="'+labels[tool][1]+'"><kbd>'+
      (tool==='bridge'?'J':tool==='gate'?'K':i+1)+'</kbd>'+icon(tool)+'<span>'+labels[tool][0]+'</span></button>').join('');
    root.innerHTML=`
      <div class="co-markers"></div><div class="co-speech"></div>
      <header class="co-brand"><span>${icon('steam')}</span><div><b>海雾汤庭</b><small>温 泉 乡　 /　潮 见 岛</small></div></header>
      <section class="co-guide co-panel">
        <div class="co-chapter"><i></i><span>探泉手记</span><em class="co-number"></em></div>
        <h2 class="co-title"></h2><p class="co-instruction"></p>
        <div class="co-progress"><i></i><i></i><i></i><i></i></div>
        <div class="co-survey" role="group" aria-label="探泉手记" hidden></div>
        <div class="co-strata" aria-label="各片剩余笔数" hidden></div>
        ${care&&!rehearsal?'<button class="co-wash-link" data-act="wash-scene">清池换水试玩 <span>→</span></button>':''}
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
        <div class="co-level-line"><div class="co-level"></div><small class="co-pool-temp" hidden></small></div><div class="co-meter"><span></span><i></i></div>
        <div class="co-depth"></div><div class="co-fouling" hidden></div><div class="co-pool-wait"></div></div>
      </aside>
      <div class="co-toast" role="status" hidden></div>
      <div class="co-center" aria-hidden="true" hidden></div>
      <div class="co-action" hidden></div>
      <div class="co-brush-meter" hidden><i></i><span></span></div>
      <footer class="co-dock">
        <div class="co-hint"></div>
        <nav class="co-tools" aria-label="造园工具">${buttons}
          <button data-act="sketch" hidden title="标出沟线，回到地面逐铲挖"><kbd>N</kbd>${icon('dig')}<span>沟线</span></button>
          <button data-act="move" title="选择已放置的装饰，再确认新位置"><kbd>9</kbd>${icon('build')}<span>移动</span></button>
          <button data-act="cancel" hidden><kbd>Esc</kbd>${icon('close')}<span>取消</span></button>
        </nav>
      </footer>
      <div class="co-cameras"><button data-act="map" class="co-view">${icon('eye')} <span class="co-mode"></span><kbd>M</kbd></button></div>
      <div class="co-bucket">${icon('bucket')}<span></span><small hidden></small></div>
      <dialog class="co-dialog"><div class="co-head"><b>潮见岛 · 手记</b><button data-act="close" aria-label="关闭">${icon('close')}</button></div>
        <section class="co-facility" hidden><h3></h3><p></p><div class="co-options">
          <button data-equip="bucket">拿木桶</button><button data-equip="brush">拿刷子</button>
          <button data-equip="move">移动</button><button data-equip="erase">切到拆填</button>
        </div></section>
        <div class="co-book">
        <p>地图编号 ${seed}　·　${backend.toUpperCase()}　·　${care?'高差试玩独立存档':preview?'仅保存镜头设置':'自动存档'}</p>
        <h3 class="co-ledger-title">逐客账单</h3><div class="co-ledger"></div>
        <h3 class="co-events-title">营业动态</h3><div class="co-events"></div>
        <h3>造园与迎客</h3>
        <p>灵客喜欢的大小与位置各算一项。两项都满足时赏钱最多。候客没有时限，满座后在站台等空位。动身占座，出浴付款让座，回站才可改岸。</p>
        <p class="co-rules"></p>
        ${care?`<h3>清池与换水</h3>
        <p>直接用 WASD 从同高的平岸走进或走出温泉。池内可涉水，排水中或暂停排水时要等到 0 升。排空后也能走进去刷洗。按 E 回梯旁，F 上岸。</p>
        <p>用 3 逐桶送水，接通道路，水量达线后用 8 在梯前翻牌。每池积垢单独计算，75 点亮黄牌，100 点亮红牌并谢客。想提前清池，也可以用 8 在梯前手动谢客。</p>
        <p>等灵客全部回站，再按 F 开栓。水退到 0 升，按 F 下梯。按 R 对准污迹，E 走近。左键按住横刷再松开，或按一次 F 刷一笔。两笔刷净一片。</p>
        <p>Shift + E 回到梯旁，Shift + F 可提前上岸。全部刷净后，按 F 上岸，再按 F 关栓。用 3 重新提水，最后用 8 翻牌。清池和补水都免费。</p>
        <div class="co-options"><button data-act="wash-scene">${rehearsal?'返回台地漫游':'从红牌池开始'}</button>
        <button data-act="restart-wash">重开当前试玩</button></div>`:
        '<p class="co-spring-help"></p>'}
        <p>第一人称下可暂停迎客，走近后用 6 调整木梯、石阶与自动选岸，或用 5 拆路、拆装饰、回填坑洞。拆池需再次确认，${care?'先排空、刷净并关栓。':'超出剩余池容的水会排出。'}</p>
        <p>开泉后按 5 回填多余的坑，按 1 从泉边逐格挖到海岸。积水能用 3 舀走，漫水会退去。俯视按 N 拖动规划沟线，回地面逐铲挖。按 J 拖动铺桥，按 K 点相邻沟格之间或海口的边装闸，再点调开度。回地面选同一工具，Shift + F 拆除。</p>
        <h3>操作</h3>
        <p>M 在第一人称和俯视之间切换。第一人称点击画面转头，按住 Alt 或 Command 操作界面。C 调镜头，WASD 移动，滚轮抬头或低头。R 对准提示，E 走近，再按 E 取消。到达后不会自动作业。F 或左键操作准星处。拿铲、桶或刷子时按 T 查看近处的池、泉眼或装饰。</p>
        <p>正式地图仅第一人称可用 1 挖掘、3 拿桶、5 拆填、8 刷洗。空桶对泉眼打水，有水对池倒入，Shift + F 对空地倒空。按住 F 可连续铺路。空格暂停时间。</p>
        <p>两边都能用 2 砌池、4 铺路、6 固定或移动梯位、7 建造、9 移动庭院装饰。Q 旋转，左键或 F 确认，Esc 取消。俯视用滚轮缩放、右键或 WASD 平移、R 回到店主、G 切换网格。铺路时左键拖过地格，松开提交。</p>
        <div class="co-options">
          <button type="button" data-act="switch-island" hidden></button>
          <button data-act="service" class="co-service"></button><button data-act="save">保存进度</button>
          <button data-act="new">换岛重开</button><a class="co-classic">旧版经营</a>
          <button data-act="grid" class="co-grid"></button><a class="co-lab" target="_blank" rel="noopener">对偶网格工坊 ↗</a></div>
        </div>
      </dialog>`;
    if(preview){
      root.dataset.preview=preview;
      this.get('.co-brand small').textContent=care?(rehearsal?'高差试玩　/　清池换水':'台地漫游　/　独立存档'):previewTitles[preview]+'　/　仅保存镜头';
      if(care){
        root.dataset.bath=rehearsal?'red':'free';
        this.get('[data-tool=brush]').title='清池刷 · 梯前谢客、排水、下池刷洗、翻牌';
      }
      const back=document.createElement('button');
      back.className='co-return';back.dataset.act='preview';back.textContent='返回海岛';
      this.get('.co-top').prepend(back);
      this.get('.co-funds').hidden=preview==='camera';
      this.get('[data-act=save]').hidden=!care;
      this.get('[data-act=new]').hidden=true;
    }
    this.get('.co-classic').setAttribute('href',classic);
    this.get('.co-lab').setAttribute('href','?mode=grid&step=dual&seed='+seed);
    this.dialog=root.querySelector('dialog')!;
    this.dialog.addEventListener('close',()=>{
      this.get('.co-facility').hidden=true;
      this.get('.co-book').hidden=false;
    });
    this.toolbar=Array.from(root.querySelectorAll('button[data-tool]'));
    this.report=waterReadout(this.get('.co-guide'));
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
  switchIsland(label:string){
    const button=this.get('[data-act=switch-island]');
    button.textContent=label;
    button.hidden=!label;
  }
  stroke(progress?:number,active=false){
    const el=this.get('.co-brush-meter');
    if(progress===undefined){if(!el.hidden)el.hidden=true;return;}
    if(el.hidden)this.get('.co-toast').hidden=true;
    el.hidden=false;el.dataset.state=!active?'miss':progress>=1?'ready':'press';
    this.get('.co-brush-meter i').style.width=Math.round(progress*100)+'%';
    this.set('.co-brush-meter span',!active?'离开污迹，松开重试':progress>=1?'松开刷子':'沿石面拖刷');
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
    el.hidden=!target||this.hideGuide;
    if(!target||this.hideGuide)return;
    const d=sub(target.point,at);
    this.get('.co-waypoint i').style.transform='rotate('+(Math.atan2(d.x,-d.z)-yaw)+'rad)';
    this.set('.co-waypoint span',target.label+' · '+gap(at,target.point).toFixed(1)+' 米');
  }
  /** Only these short readings follow the rod each frame. */
  signal(signal:RodSignal|undefined){
    if(!this.readingRod)return;
    const reading=rodReading(signal);
    this.set('.co-number',reading.count);
    this.set('.co-hint',reading.hint);
    this.set('.co-action',reading.action);
    const label=this.get('.co-action');
    if(label.hidden!==!reading.action)label.hidden=!reading.action;
  }
  showFacility(v:CoastView,target:NonNullable<State['facility']>){
    this.get('.co-book').hidden=true;
    this.get('.co-facility').hidden=false;
    const item=target.kind==='item',p=target.kind==='pool'?target.pool:undefined;
    if(target.kind==='spring'){
      const {name,text}=springInspection(v,target.tile);
      this.set('.co-facility h3',name);
      this.set('.co-facility p',text);
    }else if(item){
      this.set('.co-facility h3',decorations[target.item.decoration][0]);
      this.set('.co-facility p','先选择工具，回到现场后对准装饰确认。');
    }else if(p){
      this.set('.co-facility h3',poolName(v,p));
      this.set('.co-facility p',displayLiters(p.volume)+' / '+p.capacity+' 升 · '+
        (p.maintenance?signText(p.maintenance)+' · 积垢 '+dirtText(p.maintenance.actual):'水质 '+Math.floor(p.quality))+
        (v.field&&p.volume&&p.temperatureC!==undefined?' · '+temperature(p.temperatureC):'')+
        ' · '+(p.waitReason??status[p.status])+poolSprings(v,p.shape.cells));
    }
    this.get('[data-equip=bucket]').hidden=item;
    this.get('[data-equip=brush]').hidden=!p||!p.maintenance&&(!!p.bathing||!(p.dirty||p.waste));
    this.get('[data-equip=move]').hidden=this.get('[data-equip=erase]').hidden=!item;
    this.dialog.showModal();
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
          '.co-dock','.co-toast','.co-cameras','.co-bucket','.co-feed','.co-garden','.co-action']){
          const rect=this.get(selector).getBoundingClientRect();
          if(rect.width&&rect.height)avoid.push(rect);
        }
        if(panel)avoid.push(panel);
      }
      layoutLabels(labels,avoid,window.innerWidth,window.innerHeight);
    }
    for(const {node,xy} of fixed){
      node.hidden=!xy;
      if(xy){node.style.left=xy.x+'px';node.style.top=xy.y+'px';}
    }
  }
  update(v:CoastView,state:State){
    this.report(v);
    const {tool,mode,speed,paused,hover,focus,walking,garden,stroke,facility}=state;
    const field=mode!=='map';
    const survey=v.field?surveyNote(v.field,state.survey,field,hover?.i,state.planned):undefined;
    const task=survey?.task;
    this.readingRod=!!survey?.reading;
    this.hideGuide=!!survey?.hideGuide;
    const buttons=survey?.controls??'';
    if(buttons!==this.surveyButtons){
      this.surveyButtons=buttons;
      const area=this.get('.co-survey');
      area.innerHTML=buttons;area.hidden=!buttons;
    }
    if(this.root.dataset.preview!=='heights')this.set('.co-spring-help',v.field?surveyHelp:
      '金色区域内藏有泉眼，挖中后继续挖到一米。泉上砌池会自流注入。远处挖半米再砌池，用桶从喷泉搬水。铺路连接站台和池岸，灵客才能入浴。');
    selectDecoration(this.get('.co-garden'),garden==='catalog',state.decoration,state.turn);
    this.get('.co-guide').hidden=garden==='catalog';
    const pool=(t?:Tile)=>t?v.pools.find(p=>p.shape.cells.some(c=>same(c,t))):undefined;
    const {road,guide}=state,hoverPool=pool(hover);
    const site=(tool==='dig'||tool==='build')&&hover&&!hoverPool?constructionSite(v,hover):undefined;
    const plan=site?.plan;
    const editing=!!plan?.pool||!!hoverPool&&['dig','build','entry','erase'].includes(tool);
    const delivery=guide?.poolId?v.pools.find(q=>q.id===guide.poolId):undefined;
    // Show the delivery while approaching it. Leave the completed bath on the
    // card after a pour, even when the compass already suggests the next one.
    const selected=tool==='road'?road?.pool??pool(focus):
      delivery&&(walking||!hoverPool)?delivery:hoverPool??plan?.pool??pool(focus);
    if(selected)this.currentPool=selected.id;
    const p=v.pools.find(q=>q.maintenance?.inside)??v.pools.find(q=>q.id===this.currentPool)??v.pools.at(-1);
    const m=p?.maintenance;
    if(v.maintenance)this.root.dataset.basin=m?.inside?p?.volume?'water':'floor':'shore';
    const [number,title,text]=instruction(v,p,editing,paused);
    let help=text;
    if(field&&!v.field&&!v.source&&!v.holes.length)help='你是潮见岛的新店主。先到金色区域找泉，再接待第一位灵客。按 E 走近，F 或左键挖掘。';
    if(field&&tool==='bucket'&&p?.status==='water'&&!p.source&&!m){
      help=v.bucket?'瞄准要补水的池，按 E 走近，再按 F 倒水。':
        '空桶先按 R 找泉眼，E 走近，F 取水。再按 R 回看要补水的池。';
    }
    if(road&&p?.candidates.length){
      if(road.blockedByPool)help=field?'汤池占了通道。按 R 看向阻路池格，走近后用 5 拆除、回填。':'汤池占了通道。按 M 回现场，走近标出的池格，用 5 拆除、回填。';
      else if(road.clear)help=field?'按 R 看向障碍，E 走近后用 5 拆填。清理完再按 4 继续铺路。':'用 9 移走装饰，或按 M 回第一人称，走近后用 5 拆填。';
      else if(!road.remaining.length)help='这段岸线没有可铺的路线。换一个梯位，或向站台一侧扩池。';
      else if(field)help='R 看下一处金点，E 绕开池岸走近，按 F 铺路。也可按住 F 边走边铺。';
    }
    if(!field){
      if(!v.source&&!v.field)help='按 M 回到第一人称，按 1 拿铲、E 走近金色区域，再按 F 挖掘。';
      else if(tool==='entry')help='点池内靠岸的一侧固定或移动入口。按 M 回第一人称可调整样式或恢复自动选岸。';
      else if(!road)help='7 建造 · 9 移动 · 4 铺路。右键或 WASD 平移，滚轮缩放，R 回到店主。';
    }
    this.set('.co-number',task?.count??(field?(number==='成'?'完成':number+' / 04'):'45°'));
    if(!field&&this.root.dataset.preview==='terrain')help='仅限验收样地 · 按 1 后点格试挖，按 7 放摆件。不会写入经营进度。';
    const overview=!field&&!v.source&&this.root.dataset.preview==='heights';
    if(overview)help='草坡连接低地、中地和高地，每层相差 0.8 米。指向地面看高度，G 看网格，M 回现场探泉。';
    if(tool==='bridge')help=field?'F 在脚前搭桥，按 M 可拖动铺一段。两岸接好才能过桥。':'从一侧平岸拖过沟渠到另一岸。松开铺桥，Esc 取消。';
    if(tool==='gate')help='瞄准沟边或海口装闸。再点可切到全开、关闸或半开。回地面按 Shift + F 拆闸。';
    this.set('.co-title',task?.title??(field?title:overview?'潮见岛台地':v.source?'布置庭院':'先回现场探泉'));
    this.set('.co-instruction',task?.help??help);
    this.get('.co-progress').hidden=!!task;
    this.get('.co-progress').style.setProperty('--steps',String(Number(number)||4));
    const link=this.root.querySelector<HTMLElement>('.co-wash-link');
    if(link)link.hidden=field||!!v.source;
    const strata=this.get('.co-strata');
    strata.hidden=!field||!m?.inside||!m.remaining;
    if(m?.inside&&m.remaining){
      const key=String(m.doubleBrush)+m.patches.map(s=>s.layers+(state.contact?.id===s.id?'*':'')).join('/');
      if(strata.dataset.progress!==key){
        strata.dataset.progress=key;
        strata.replaceChildren(...m.patches.map(s=>{
          const node=document.createElement('span');
          const left=m.doubleBrush?Math.min(1,s.layers):s.layers;
          node.dataset.left=String(left);
          if(state.contact?.id===s.id)node.className='active';
          node.textContent=left?String(left):'✓';
          node.title=s.label+' · 剩 '+left+' 笔';return node;
        }));
      }
    }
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
    const beforeOpening=!!v.field&&v.field.shallow.stage!=='flowing';
    const activity=beforeOpening?'开泉后迎客':blocked?'入浴受阻':guest?'灵客 · '+stage[guest.stage]:v.open?'等待下一班灵客':'暂停迎客';
    this.set('.co-guest',activity+(v.waiting?'　候客 '+v.waiting+'/'+v.queueLimit:''));
    this.get('.co-ledger-title').hidden=!v.receipts.length;
    this.set('.co-income','已接待 '+v.paid+' 位　收入 '+v.money.cumulativeRevenueMon+' 文');
    this.set('.co-service',beforeOpening?'开泉后迎客':v.open?'暂停迎客':'恢复迎客');
    this.get('.co-service').toggleAttribute('disabled',beforeOpening);
    this.set('.co-grid',state.overlay==='main'?'隐藏网格线　G':state.overlay==='dual'?'显示主网格　G':'显示对偶格　G');
    this.set('.co-bucket span',displayLiters(v.bucket)+' / '+v.bucketCapacity+' 升');
    const bucketTemp=v.field&&v.bucket?temperature(v.bucketTemperatureC):'';
    this.get('.co-bucket small').hidden=!bucketTemp;
    this.set('.co-bucket small',bucketTemp);
    this.set('.co-mode',field?'第一人称 → 俯视':'俯视 → 第一人称');
    this.get('.co-service').hidden=!field;
    this.get('.co-center').hidden=!field;
    this.get('.co-center').classList.toggle('far',!!state.reachError&&!this.hideGuide);
    this.set('.co-chapter span',task?.chapter??(field?'第一人称':'俯视'));
    this.get('.co-pool').hidden=!p;
    if(p){
      this.set('.co-pool-name',poolName(v,p));
      this.set('.co-status',m?signText(m):!p.candidates.length?'岸边太窄':p.status==='ready'&&p.waitReason?'已满座':status[p.status]);
      this.set('.co-pool-wait',p.waitReason&&p.waitReason!==v.waitReason?p.waitReason:'');
      this.set('.co-seats',p.size+'　'+p.occupied+' / '+p.seats+' 席 · '+p.bathing+' 位入浴');
      this.set('.co-area',p.shape.areaM2.toFixed(2)+' ㎡ · '+p.locations.join(' / '));
      this.set('.co-level',displayLiters(p.volume)+' / '+p.capacity+' 升');
      const warm=v.field&&p.volume?temperature(p.temperatureC):'';
      this.get('.co-pool-temp').hidden=!warm;this.set('.co-pool-temp',warm);
      this.get('.co-meter span').style.width=p.volume/p.capacity*100+'%';
      this.get('.co-meter i').style.left=p.minimum/p.capacity*100+'%';
      this.set('.co-depth','入浴需 '+p.minimum+' 升 · '+(m?m.temperature?Number(m.temperature.toFixed(1))+' ℃':'空池':'水质 '+Math.floor(p.quality)));
      const line=this.get('.co-fouling');
      line.hidden=!m;
      if(m){
        this.get('.co-pool').dataset.plate=m.plate;
        this.get('.co-pool').dataset.stage=m.stage;
        this.get('.co-pool').dataset.inside=String(m.inside);
        this.set('.co-fouling','积垢 '+dirtText(m.actual)+' / '+m.stopDirt+
          (m.reserved>m.actual?' · 预计 '+dirtText(m.reserved):m.drainOpen?' · 排栓开':m.inletOpen?' · 进水开':' · 进水关'));
      }
    }
    let detail=v.field&&tool==='dig'?'走近后逐铲挖掘':labels[tool][1];
    const hole=v.holes.find(h=>hover&&same(h,hover));
    if(!walking&&hover){
      if(hoverPool&&tool!=='entry')detail=poolName(v,hoverPool)+' · '+hoverPool.shape.areaM2.toFixed(2)+' ㎡ · '+displayLiters(hoverPool.volume)+' 升 · '+status[hoverPool.status];
      else if(hole&&tool!=='road')detail=hole.hint;
      else if(same(hover,v.station))detail='海上列车站 · 从这里向池岸拖动铺路';
      else if(tool==='dig')detail=(!v.field&&v.survey.some(t=>same(t,hover))&&!v.source?'探泉区':'草地')+' · '+v.grid.cell(hover).area.toFixed(2)+' ㎡ · 点一下挖 0.25 米';
    }
    if(plan){
      const diff=plan.seats-plan.previous;
      const change=!plan.previous?'':diff?' · '+(diff>0?'新增 ':'减少 ')+Math.abs(diff)+' 席':' · 席位不变';
      detail+=' · 砌好共 '+plan.seats+' 席'+change;
    }
    if(hoverPool&&hoverPool.status==='ready'&&hoverPool.waitReason)detail=detail.replace('可入浴','已满座');
    if(hoverPool)detail+=' · '+hoverPool.occupied+'/'+hoverPool.seats+' 席 · '+hoverPool.locations.join(' / ');
    const prop=v.lamps.find(t=>hover&&same(t,hover));
    if(tool==='erase'&&prop)detail='移除'+decorations[prop.decoration][0];
    const protectedShore=editing&&p?.busy;
    if(protectedShore)detail=plan?detail+' · 回站后可砌':poolName(v,p)+' · 等灵客回站再改岸';
    const quote=tool==='bucket'&&hover?bucketPreview(v,hover):undefined;
    if(tool==='bucket'&&!walking){
      if(!v.source)detail='先用 1 挖出泉眼';
      else if(quote?.intent==='fill')detail=quote.temperatureC!==undefined?
        (v.field?'取水 ':'舀积水 ')+displayLiters(quote.liters)+' 升 · '+quote.temperatureC.toFixed(1)+' ℃':
        quote.liters?'取泉水 '+displayLiters(quote.liters)+' 升':paused?'泉口待补水 · 空格恢复时间':'泉口正在补水';
      else if(quote?.intent==='pour'&&hoverPool){
        const name=poolName(v,hoverPool);
        if(!quote.liters)detail=name+'已满 · '+(delivery&&field?'R 看'+poolName(v,delivery):'水留在桶里');
        else{
          const effect=quote.short?'水位还差 '+displayLiters(quote.short)+' 升':quote.left?'桶余 '+displayLiters(quote.left)+' 升':
            hoverPool.volume<hoverPool.minimum?'水位达标':'继续补水';
          detail=name+' · 倒入 '+displayLiters(quote.liters)+' 升后，'+effect;
        }
      }else if(v.bucket)detail=hover&&!discardError(v,hover)?'对准池子倒水 · Shift + F 在此倒空':'对准池子倒水 · Shift + F 对空地倒空';
      else detail=emptyBucketHint(v,hoverPool);
    }
    const moving=garden==='select'||garden==='move';
    const placing=garden==='place'||garden==='move';
    const route=[...new Map(stroke.map(t=>[key(t),t])).values()];
    if(field){
      if(tool==='road')detail=road?.clear?'R 对准障碍 · 先用 5 拆填':road?.remaining.length?
        '按住 F 沿金点铺路 · R 看下一个落点':p?.route?'已接通 · 继续铺路或切换工具':help;
      if(!hover)detail='稍微低头，瞄准岛上的地面';
      else if(tool==='bucket'&&!quote&&guide&&state.reachError)detail=v.bucket?
        '瞄准池子 · 或按 R 看推荐位置':'R 看向泉眼 · E 走近取水';
      else if(state.reachError)detail=state.reachError;
      if(state.reachError&&road?.remaining.length)detail+=' · R 对准金点';
      if(state.reachError&&road?.clear)detail+=' · R 对准障碍';
    }
    if(!field&&state.reachError)detail=state.reachError;
    if(tool==='gate'||tool==='bridge'){
      const existing=tool==='bridge'&&v.bridges?.ids.includes(hover?.i??-1);
      detail=(!existing&&state.reachError)||state.workHint||labels[tool][1];
    }
    if(!field&&tool==='entry'&&!state.reachError)detail='点池内靠岸的一侧固定或移动入口 · 保留原样式';
    if(!field&&tool==='road'&&v.source&&(!state.reachError||hover&&v.roads.some(t=>same(t,hover))))
      detail='左键拖动预览石路 · 松开铺设';
    if(route.length)detail='途经 '+route.length+' 格 · 松开铺设 · Esc 取消';
    if(garden==='idle')detail=hoverPool?mapRestriction('brush')!:prop?decorations[prop.decoration][0]+' · 9 移动':'7 建造 · 9 移动 · 4 铺路';
    if(garden==='catalog')detail='选择庭院装饰 · Esc 取消';
    if(garden==='select')detail=state.reachError??(prop?'选取'+decorations[prop.decoration][0]+' · 左键或 F 确认':'指向已放置的庭院装饰');
    if(placing)detail=(moving?'移动':'建造')+' · '+decorations[state.decoration][0]+' · '+
      (state.reachError??(hover?'左键或 F 确认 · Q 旋转':'指向岛上平地'))+' · Esc 取消';
    if(!field&&!v.source)detail='按 M 返回第一人称 · 挖出泉眼后再布置庭院';
    if(site?.warning&&(!field||!state.reachError))
      detail=(hole?'已挖 '+(-hole.height).toFixed(2)+' 米 · ':'')+site.warning;
    if(hover&&v.elevations.length&&!walking&&garden!=='catalog'&&
      (!field||!state.reachError&&['dig','build','entry','road'].includes(tool))){
      const height=baseY(v,hover),ramp=rampAt(v,hover);
      const level=ramp?'坡道 '+ramp.bottom.toFixed(2)+' → '+(ramp.bottom+terraceStepM).toFixed(2)+' 米 · 可顺坡铺路':
        height?(height>terraceStepM?'高地':'中地')+' +'+height.toFixed(2)+' 米':'低地 0 米';
      detail=overview?level+' · '+v.grid.cell(hover).area.toFixed(2)+' ㎡'+(hole?' · '+hole.hint:''):level+' · '+detail;
    }
    const tip=field&&p&&m&&v.maintenance&&!walking?careTip(p,v.maintenance,tool,state.contact,state.reachError):undefined;
    if(tip)detail=tip.hint;
    if(walking)detail='正在绕行走近 · E、WASD 或转头取消';
    const verbs={bridge:'搭桥',gate:'装闸或调节',dig:'挖掘',brush:'清理',build:'砌池',bucket:quote?.liters?quote.intent==='fill'?'打水':'倒水':'',
      road:'铺路',entry:'调整梯位',erase:hoverPool?'拆池':'拆填',lamp:placing?moving?'确认移动':'放置':garden==='select'&&prop?'选取':''};
    const tips=[];
    if(tip){
      if(tip.action&&(hoverPool||m?.inside))tips.push(tip.action);
    }else if(survey?.hint||this.readingRod){
      if(survey?.action&&!walking&&!state.reachError)tips.push(survey.action);
    }else if(field&&hover&&!walking&&!state.reachError&&verbs[tool])tips.push('F '+verbs[tool]);
    if(facility&&!tip)tips.push('T 查看'+(facility.kind==='item'?decorations[facility.item.decoration][0]:facility.kind==='pool'?poolName(v,facility.pool):'泉眼'));
    this.get('.co-action').hidden=!tips.length;
    this.set('.co-action',tips.join('　'));
    const pencil=this.get('[data-act=sketch]');
    pencil.hidden=field||!v.source||!v.waterway;
    pencil.setAttribute('aria-pressed',String(state.sketch));
    this.root.dataset.planned=String(state.planned);
    if((state.sketch||tool==='dig'&&state.planned)&&state.workHint&&!walking)detail=state.workHint;
    if(!walking&&survey?.hint)detail=survey.hint;
    else if(survey?.resumeFromChannel&&state.planned&&!walking&&field&&tool==='dig')detail+=' · N 切回探泉';
    this.set('.co-hint',detail);
    this.signal(state.survey?.signal);
    for(const btn of this.toolbar){
      btn.hidden=(btn.dataset.tool==='bridge'||btn.dataset.tool==='gate')&&!v.waterway||!field&&!!mapRestriction(btn.dataset.tool as CoastTool,this.root.dataset.preview==='terrain');
      if(btn.dataset.tool==='entry')btn.title=field?labels.entry[1]:'点池内靠岸的一侧固定或移动入口，保留原样式';
      if(btn.dataset.tool==='dig')btn.title=v.field?'拿铲 · 走近后逐铲挖掘':labels.dig[1];
      btn.setAttribute('aria-pressed',String(!this.readingRod&&!moving&&garden!=='idle'&&tool===btn.dataset.tool));
    }
    this.get('[data-act=move]').setAttribute('aria-pressed',String(moving));
    this.get('[data-act=cancel]').hidden=garden==='idle'||(!garden&&['dig','brush','bucket'].includes(tool));
    const rev=[v.revision,tool,garden,mode,p?.id,guide?.poolId,m?.inside,!!v.source,...route.map(key)].join('/');
    if(this.markerKey!==rev){
      this.markerKey=rev;this.pins=[];this.markers.replaceChildren();

      if(v.source&&(tool==='build'||placing))this.mark('co-hub','建造中心',v.center,baseY(v,v.grid.at(v.center))+.15);
      if(!field||tool==='road')this.mark('co-stop','站台',v.grid.center(v.station),.63);
      if(v.field){
        if(!field)for(const source of v.waterway?.sources??[]){
          const cell=v.grid.cells[source.id];
          this.mark('co-source',springName(v,source.id),cell.center,baseY(v,cell.id)+.78);
        }
      }else if(!v.source&&!field){
        const anchor=v.survey.map(t=>v.grid.cell(t)).sort((a,b)=>a.center.z-b.center.z)[0];
        this.mark('co-source','探泉区',anchor.center,1.13);
      }else if(v.source&&(tool==='bucket'||tool==='build'||!v.pools.length)){
        this.mark('co-source','泉眼',v.grid.center(v.source),1.53);
      }
      if(road){
        if(road.clear)this.mark('co-stop',road.blockedByPool?'池格挡路':field?'待拆填':'路障',v.grid.center(road.clear),baseY(v,road.clear)+.45);
        for(const t of road.remaining)this.mark('co-dot','',v.grid.center(t),baseY(v,t)+.09);
      }
      for(const t of route)this.mark('co-dot co-stroke','',v.grid.center(t),baseY(v,t)+.1);
      const markPools=tool==='bucket'&&v.pools.filter(q=>!q.source).length>1;
      for(const current of v.pools){
        if(markPools&&!current.source){
          const cell=current.door?.water??current.shape.cells[0];
          const active=current.id===(guide?.poolId??p?.id);
          this.mark('co-pool-tag'+(active?' current':''),current.number+' 号 · '+current.size,v.grid.center(cell),current.baseY+.42);
        }
        const list=field&&m&&(m.inside||tool==='brush')?[]:tool==='entry'?current.candidates:current.door?[current.door]:[];
        for(const d of list)this.mark('co-entry'+(d.id===current.door?.id?' current':''),'',d.slot,current.baseY+.13);
      }
    }
  }
}
