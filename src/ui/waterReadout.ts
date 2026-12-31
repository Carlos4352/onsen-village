import {displayLiters} from '../domain/coastWater'
import type {CoastView} from '../domain/coast'
import './waterReadout.css'

export function waterReadout(parent:HTMLElement){
  const root=document.createElement('div')
  root.className='water-readout'
  root.hidden=true
  root.innerHTML='<div><b aria-live="polite"></b><span></span></div><i></i><small></small>'
  parent.append(root)
  const title=root.querySelector('b')!,amount=root.querySelector('span')!,hint=root.querySelector('small')!
  let last:CoastView|undefined
  return (v:CoastView)=>{
    if(last===v)return
    last=v
    const w=v.waterway
    root.hidden=!w?.sources.length
    if(!w?.sources.length)return
    const clear=w.connected.length===w.sources.length
    const spill=w.flooded.length
    const dam=w.edges.some(e=>e.setting==='closed'||e.setting==='half')
    const {capacity,liters}=w.buffer
    const rate=w.outflow>.05?displayLiters(w.outflow):'0'
    const rise=w.alert==='rising',flood=w.alert==='flood'
    const filling=v.pools.some(p=>p.source&&!p.maintenance&&p.volume<p.capacity)
    const description=flood?(w.receding?'正在退水':'水漫出坑')+' · '+spill+' 格':
      rise?'水位将满':filling?'泉池注水中':clear?'已通海':dam?'水闸拦水':'尚未通海'
    let message:string
    if(w.receding)message=rate!=='0'?'出海 '+rate+' 升 / 分钟 · 留意水位':'地表积水正回流或下渗'
    else if(clear&&rate==='0'&&!filling)message='水路已通，等水流到海口'
    else if(flood||rise){
      if(dam)message='开大水闸，或另挖一条出水沟'
      else if(clear)message='出海 '+rate+' 升 / 分钟 · 仍涨可加挖支沟'
      else message=flood?'M 看水纹去向 · N 画沟通海':'沿低地挖到海边，或先用桶取水'
    }else if(filling)message='满池后余水会沿池岸流出'
    else if(clear)message='出海 '+rate+' 升 / 分钟 · K 调闸'
    else if(dam)message='K 选中水闸，点击调节开度'
    else message=v.source?'M 俯视 · N 画沟 · 5 回填':'M 俯视，N 沿低地画沟到海岸'
    if(title.textContent!==description)title.textContent=description
    amount.textContent='积水 '+displayLiters(w.stored)+' 升'
    if(hint.textContent!==message)hint.textContent=message
    root.style.setProperty('--water',(capacity>0?100*liters/capacity:flood?100:0)+'%')
    root.title=capacity>0?'连通坑道已蓄 '+displayLiters(liters)+' / '+displayLiters(capacity)+' 升':'积水会沿低地漫开'
    Object.assign(root.dataset,{alert:w.alert,receding:w.receding,connected:w.connected.length,stored:Math.round(w.stored),sea:Math.floor(w.sea),
      flooded:spill,outflow:rate,gates:w.edges.filter(e=>e.setting).length,bridges:v.bridges?.ids.length??0})
  }
}
