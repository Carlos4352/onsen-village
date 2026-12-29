import {defaultLens,horizontalFov,lensKeys,lensRanges,sanitizeLens,type CoastLens,type LensKey} from '../ports/coastLens';
import type {LookState} from '../adapters/input/coastLook';
import {icon} from './coastIcons';

const titles:Record<LensKey,string>={
  fov:'垂直视野 FOV',eye:'第一人称眼高',distance:'远景视距',shoulder:'越肩后距',look:'转向灵敏度',
};
const labels:Record<LookState,string>={
  ready:'点击画面转头 · WASD 移动',locking:'正在接管视角…',locked:'按住 Alt / ⌘ 操作界面',
  free:'自由鼠标',bounded:'浏览器未锁定 · 窗内移动转向',
};
const valueText=(key:LensKey,n:number)=>key==='look'?n+'%':key==='fov'?n+'°':n.toFixed(key==='distance'?0:2)+' 米';

/** A non-modal panel keeps the world in view while tuning its projection. */
export class CoastCameraPanel {
  private panel:HTMLElement;
  private readout:HTMLElement;
  private lockText:HTMLElement;
  private trigger:HTMLButtonElement;
  private fields=new Map<LensKey,{input:HTMLInputElement;out:HTMLOutputElement}>();
  private mode:'first'|'shoulder'|'map'='first';
  constructor(private root:HTMLElement,private values:CoastLens,change:(lens:CoastLens)=>boolean,preview=false){
    const dock=root.querySelector<HTMLElement>('.co-cameras')!;
    dock.insertAdjacentHTML('beforeend',
      '<button type="button" data-act="lens" class="co-lens-toggle" aria-expanded="false" title="实时调节视野、视距和转向">镜头 <kbd>C</kbd></button><span class="co-look"></span>');
    this.trigger=dock.querySelector('.co-lens-toggle')!;
    this.lockText=dock.querySelector('.co-look')!;
    this.panel=document.createElement('section');
    this.panel.className='co-lens co-panel';
    this.panel.setAttribute('aria-label','镜头调节');
    this.panel.hidden=true;
    this.panel.innerHTML=`
      <div class="co-head"><b>镜头调节</b><button type="button" data-act="lens" aria-label="收起镜头调节">${icon('close')}</button></div>
      <div class="co-projection"></div>
      ${lensKeys.map(key=>{
        const {min,max,step}=lensRanges[key];
        return '<label><span>'+titles[key]+'</span><output></output><input type="range" aria-label="'+titles[key]+'" data-lens-key="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
      }).join('')}
      <div class="co-presets"><span>试看</span>${[55,64,69,78].map(f=>'<button type="button" data-angle="'+f+'">'+f+'°</button>').join('')}</div>
      <div class="co-lens-footer"><button type="button" data-reset>恢复默认</button><button type="button" data-act="lens">完成 <kbd>C</kbd></button></div>
      <p>拖动即时生效，自动记在本机。</p>`;
    if(!preview){
      const link=document.createElement('button');
      link.className='co-try';link.dataset.act='preview';link.textContent='去池畔试镜　→';
      link.title='在独立场景比较镜头，试镜岛的施工不会改动你的进度';
      this.panel.append(link);
    }else{
      this.panel.querySelector('p')!.textContent='仅保存镜头 · V 切换视角 · C 收起';
    }
    root.append(this.panel);
    this.readout=this.panel.querySelector('.co-projection')!;
    const update=(lens:CoastLens)=>{
      this.values=lens;
      this.panel.querySelector('p')!.textContent=change(lens)?'已保存到本机 · V 切换现场视角':'本次生效 · 浏览器存储不可用';
      this.draw();
    };
    for(const key of lensKeys){
      const input=this.panel.querySelector<HTMLInputElement>('[data-lens-key="'+key+'"]')!;
      this.fields.set(key,{input,out:input.parentElement!.querySelector('output')!});
      input.oninput=()=>update(sanitizeLens({...this.values,[key]:input.valueAsNumber}));
    }
    for(const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-angle]')){
      button.onclick=()=>update({...this.values,fov:Number(button.dataset.angle)});
    }
    this.panel.querySelector<HTMLButtonElement>('[data-reset]')!.onclick=()=>update(defaultLens);
    this.draw();
  }
  get open(){return !this.panel.hidden;}
  bounds(){return this.open?this.panel.getBoundingClientRect():undefined;}
  restore(lens:CoastLens){this.values=lens;this.draw();}
  show(open:boolean){
    this.panel.hidden=!open;this.root.dataset.lens=open?'open':'closed';
    this.trigger.setAttribute('aria-expanded',String(open));
    if(open)this.draw();
  }
  camera(mode:typeof this.mode){
    this.mode=mode;
    this.trigger.hidden=this.lockText.hidden=mode==='map';
    if(this.open)this.draw();
  }
  look(state:LookState){
    this.root.dataset.look=state;
    this.lockText.textContent=labels[state];
  }
  draw(){
    const fov=this.values.fov,aspect=window.innerWidth/Math.max(1,window.innerHeight);
    this.readout.textContent=(this.mode==='shoulder'?'越肩':'第一人称')+'　水平视野 '+horizontalFov(fov,aspect).toFixed(1)+'°';
    for(const [key,{input,out}] of this.fields){
      const n=this.values[key],value=valueText(key,n);
      input.value=String(n);out.value=value;input.setAttribute('aria-valuetext',value);
      input.parentElement!.hidden=key==='shoulder'&&this.mode!=='shoulder';
    }
    for(const el of this.panel.querySelectorAll<HTMLButtonElement>('[data-angle]')){
      el.setAttribute('aria-pressed',String(Number(el.dataset.angle)===fov));
    }
  }
}
