type Point={x:number;y:number};
export type Bounds=Pick<DOMRectReadOnly,'left'|'right'|'top'|'bottom'>;
export interface SceneLabel {
  node:HTMLElement;
  anchor?:Point;
  kind:'pool'|'guest'|'payment';
}

// The label is bottom-centred on its tail. Prefer lifting it over moving it
// to the next guest. A hidden label still has its full entry in the ledger.
const slots=[[0,0],[0,38],[-44,0],[44,0],[-44,38],[44,38],[0,76],[-90,0],[90,0],[-90,38],[90,38],[-65,76],[65,76],[0,114]];
export function labelSlot(anchor:Point,half:number,width:number,height:number,reserved:readonly Bounds[]){
  for(const [dx,up] of slots){
    const x=Math.round(Math.min(width-half-3,Math.max(half+3,anchor.x+dx)));
    const y=Math.round(anchor.y-6-up);
    const box={left:x-half,right:x+half,top:y-30,bottom:y+5};
    if(box.left<1||box.right>=width||box.top<2||box.bottom>=height||Math.abs(x-anchor.x)>92)continue;
    if(reserved.some(r=>box.left<r.right+2&&box.right>r.left-2&&box.top<r.bottom+2&&box.bottom>r.top-2))continue;
    return {x,y,box};
  }
}

export function layoutLabels(labels:SceneLabel[],blocked:Bounds[],width:number,height:number){
  const priority={payment:0,guest:1,pool:2};
  for(const {anchor:p,kind} of labels){
    if(p&&kind!=='pool')blocked.push({left:p.x-27,right:p.x+27,top:p.y+5,bottom:p.y+62});
  }
  for(const {node,anchor:p,kind} of labels.sort((a,b)=>priority[a.kind]-priority[b.kind])){
    const half=kind==='pool'?44:59;
    const pos=p&&labelSlot(p,half,width,height,blocked);
    node.hidden=!pos;
    if(!p||!pos)continue;
    blocked.push(pos.box);
    node.style.transform='translate('+pos.x+'px,'+pos.y+'px) translate(-50%,-100%)';
    const limit=half-16;
    node.style.setProperty('--tail',Math.min(limit,Math.max(-limit,p.x-pos.x))+'px');
  }
}
