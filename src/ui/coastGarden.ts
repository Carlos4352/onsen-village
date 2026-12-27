import {decorationIds,decorations,type DecorationId} from '../domain/decorations';

const directions=['正向','右转','反向','左转'];

// The catalog drives the picker. Saved keys never depend on display order.
export function gardenPicker(){
  const groups=new Map<string,DecorationId[]>();
  for(const id of decorationIds){
    const category=decorations[id][1];
    if(!groups.has(category))groups.set(category,[]);
    groups.get(category)!.push(id);
  }
  return `<section class="co-panel co-garden" hidden aria-label="庭院装饰">
    <div class="co-chapter"><i></i>庭院装饰</div>
    ${Array.from(groups,([group,items])=>`<div class="co-garden-row"><span>${group}</span>
      ${items.map(id=>`<button data-decoration="${id}">${decorations[id][0]}</button>`).join('')}</div>`).join('')}
    <button class="co-rotate" data-act="turn" aria-label="旋转装饰">↻ 旋转 <kbd>Q</kbd> <span></span></button>
  </section>`;
}
export function selectDecoration(root:HTMLElement,active:boolean,id:DecorationId,turn:number){
  root.hidden=!active;
  if(!active)return;
  for(const button of root.querySelectorAll<HTMLButtonElement>('[data-decoration]')){
    button.setAttribute('aria-pressed',String(button.dataset.decoration===id));
  }
  root.querySelector('.co-rotate span')!.textContent=directions[turn];
}
