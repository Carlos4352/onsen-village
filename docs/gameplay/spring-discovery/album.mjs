import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
// Use the guarded captures from spring-3d.spec.ts and waterworks.spec.ts.
const here=fileURLToPath(new URL('../../../本地交付/验收/',import.meta.url))
const out=join(here,'..','探泉实机图.html')
const scenes=[
  ['探泉','hot-stone','草里找热石','看草丛里几簇铁褐色碎矿。它们都在同一格，热石只透露地下有一片探泉区。','F 揭开草皮'],
  ['探泉','field-edge','认出碎石边界','靠坑壁的白色碎屑连成断续的边。挖到区外，颜色回到普通土，碎石明显变少。可以把这一铲填回去。','B 回填'],
  ['探泉','shallow-caps','读懂水痕','比较三片板岩。既埋在淡金暖土里，水痕又能一直连到气孔的那一块才是泉眼。','1 / 2 / 3 选盖 · F 插签 · 回车确认'],
  ['水路','field-filling','泉水填进原坑','开泉后，水会流进你挖出的地形。坑底的碎石仍然可见，水位会随进水量上升，水花从新的液面溅起。','L 切换观察速度'],
  ['水路','field-flood','漫过草边','坑道满了，浅水越过草皮。白色水纹指示去向，水退后草地恢复。建筑和灵客都不受损。','M 俯看漫流'],
  ['水路','field-plan','自己画出水路','按住左键一路拖到想要的海岸，可转弯或沿原路回拖修改。图上的虚线只做标记，松手也不挖土。','M 俯视 · N 画沟线 · Esc 撤销'],
  ['水路','field-guide','回地面跟小旗','每挖开一格，黄色小旗就会移向下一格。可以自己走，也可以让角色走近后再落铲。','R 对准 · E 走近 · F 挖一铲'],
  ['水路','field-mouth','挖到海岸','沿共边连通大海以后，水位牌会显示实际出海量。看到「正在退水」时可以先等一等。水位降低后流速会放缓，泉口和海口都留底水。','B 回填 · V 取水'],
  ['桥闸','field-bridge-map','一笔跨过沟渠','从草地拖到另一岸。实地自动铺出桥头，挖空的地格出桥身，两岸接好才能过桥，桥下的水继续流。','J 拖动架桥'],
  ['桥闸','field-bridge-ground','站在桥头','接岸处是落地的木板，跨空处带护栏。改变地形或接入支桥时，桥板和开口随相邻格变化。','J 选木桥 · Shift + F 拆一格'],
  ['桥闸','field-gate-ground','贴着格边装闸','水闸跟着地块弯折。关闸截断这一条边的水，其他支沟照常流。关久了也要注意上游水位。','K 选水闸 · 点击轮换半开、全开、关闭'],
  ['经营','coast-plan','经营局也能画沟','从营业中的岛上选一条路线。经营存档会记住所有已确认、尚未挖开的标记。','M 俯视 · N 画沟线'],
  ['经营','coast-scoop','从沟里提水','刚流进沟的水可以直接舀出来。木桶按实际取走的升数装水，再提去缺水的汤池。','3 选木桶 · F 取水或倒水'],
  ['经营','coast-bridge-map','把两岸的路接起来','木桥可以接石板路。灵客会通过已经接好两岸的桥，等客人回站再拆桥或改岸。','4 铺路 · J 搭桥 · K 调闸'],
  ['探泉','rod-locked','再找一眼深泉','开出暖雾泉后，按 T 手动花 1 点解锁寻龙尺。两尺合拢时留下尺印。中途也能换铲去挖水沟。','Q 切换铲与尺 · F 留下尺印'],
  ['水路','field-deep-guide','在探泉和挖沟间切换','尺印下的硬泥只挖了一半，也可以先去开沟。跟着小旗走，挖完它会切回探泉。想提前回去，按 N 就能保留剩下的标记。','N 切换「跟沟线」和「回探泉」'],
  ['探泉','deep-caps','辨认赤晶泉','深层多一层硬泥。对比岩盖上的晶簇和涌水高度，寻找同时长着赤晶、涌水又高的一片。','F 插签 · 回车确认 · F 分三铲开泉'],
  ['水路','both-springs','两眼泉留多大','两眼泉可以分开储水，也能接到同一条沟里。单独存放时保持原温。若要分开保留两种水温，趁水还没混合就回填交界处。','M 看全岛 · 右键拖图 · 滚轮缩放']
]
const data=scenes.map(([group,file,label,caption,keys])=>({
  group,file,label,caption,keys,
  images:['webgpu','webgl2'].map(mode=>{
    const dir=/^(field|coast)-/.test(file)?'水工-'+mode:'探泉-'+(mode==='webgpu'?'auto':mode)
    const f=join(here,dir,file+'.png')
    if(!existsSync(f))throw Error('缺少实机图 '+f)
    return 'data:image/png;base64,'+readFileSync(f).toString('base64')
  })
}))
const html=`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>潮见岛 · 开泉之后</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f2e9;color:#163d36;font:15px/1.65 "Microsoft YaHei UI","PingFang SC",sans-serif}
button{font:inherit;cursor:pointer;border:0;background:none;color:inherit;border-radius:8px}button:hover{background:#173e3614}button:focus-visible{outline:3px solid #db8f45}
main{margin:auto;width:min(96vw,calc((100vh - 213px)*1.778 + 232px),1660px);padding:16px 0;min-width:min(96vw,1000px)}
header,.logo,.tabs,footer,.count,.step{display:flex;align-items:center;gap:12px}header{justify-content:space-between;margin-bottom:14px}h1,h2,p{margin:0}
.logo span{font-size:13px;border-left:1px solid #b9c7bb;padding-left:16px;letter-spacing:2px}.logo svg{width:42px}
h1{font:700 24px/1.45 "Noto Serif SC","Songti SC","SimSun",serif;letter-spacing:2px}.tabs{gap:2px;padding:3px;background:#dfe6da;border-radius:11px}.tabs button{padding:5px 14px;font-size:14px}
section{display:grid;grid-template-columns:200px minmax(0,1fr);gap:20px}.media{position:relative;overflow:hidden;border-radius:16px;background:#28493f;aspect-ratio:1366/768}
figure{margin:0}figure img{display:block;width:100%;height:100%;object-fit:contain}.media button{width:50%;height:100%;position:absolute;top:0;border:0;border-radius:0}.media button:hover{background:none}.media button:first-of-type{left:0;cursor:w-resize}.media button:last-of-type{right:0;cursor:e-resize}
nav{display:flex;flex-direction:column;gap:2px;max-height:calc((min(96vw,calc((100vh - 213px)*1.778 + 232px),1660px) - 220px)*.5622);overflow-y:auto;scrollbar-width:thin;padding-right:3px}nav button{flex:1 0 26px;line-height:1.35;display:flex;align-items:center;text-align:left;gap:10px;white-space:nowrap;padding:3px 9px;font-size:14px;font-weight:600}
nav i{font:normal 12px/1.5 ui-monospace,monospace;opacity:.65}button[aria-pressed=true]{background:#164c42;color:#fff}nav button[aria-pressed=true] i{opacity:1;color:#f6d394}
footer{justify-content:space-between;align-items:start;padding-top:14px}h2{font-size:19px;letter-spacing:.3px;line-height:1.45}h2 small{color:#a55727;font-size:13px;padding-right:12px}
p{max-width:65em;margin:4px 0;font-size:14px}strong{color:#916029;font-weight:600;font-size:13px}.count{font:15px ui-monospace,monospace;font-variant-numeric:tabular-nums;white-space:nowrap;gap:6px}.step{gap:6px;flex-shrink:0}
.step button{width:36px;height:36px;border:1px solid #b6c5b8;font-size:19px;line-height:1;background:#faf9f4}
@media(max-width:980px),(max-height:648px){main{width:min(95vw,1100px);min-width:0}section{display:flex;flex-direction:column;gap:8px}nav{flex-direction:row;max-height:none;overflow-x:auto;padding-bottom:4px}nav button{padding:7px 12px}.step{margin-top:0}.logo span{display:none}}
@media(max-width:600px){main{padding-top:10px}header{gap:5px;margin-bottom:8px}.logo{gap:5px}h1{font-size:17px}.tabs button{font-size:12px;padding:6px 8px}.logo svg{width:31px}footer{flex-wrap:wrap;gap:8px}.media{border-radius:9px}.step{margin:auto}nav button{font-size:13px}.count{font-size:14px}}
</style>
<main><header><div class="logo"><svg viewBox="0 0 44 44" fill="none"><rect width="44" height="44" rx="13" fill="#164c42"/><g stroke="#f3d192" stroke-width="2" stroke-linecap="round"><path d="M10 27 Q22 35 34 27 M13 32 Q22 37 31 32"/><path d="M16 24 C9 16 19 17 16 12 M23 23 C15 14 26 15 23 8 M29 24 C24 19 32 17 29 14" stroke="#f0f4da"/></g></svg><h1>潮见岛 · 开泉之后</h1><span>实机手册</span></div>
<div class="tabs" aria-label="切换实拍版本"><button>WebGPU</button><button>WebGL 2</button></div></header>
<section><nav aria-label="选择画面"></nav><figure><div class="media"><img alt=""><button aria-label="上一张"></button><button aria-label="下一张"></button></div>
<footer><div aria-live="polite"><h2></h2><p></p><strong></strong></div><div class="step"><button aria-label="上一张">←</button><span class="count"></span><button aria-label="下一张">→</button></div></footer></figure></section></main>
<script>
const scenes=${JSON.stringify(data)},q=s=>document.querySelector(s),nav=q('nav'),picture=q('img')
let pos=0,renderer=0
const seq=i=>String(i+1).padStart(2,'0')
const toggles=[...document.querySelectorAll('.tabs button')]
const links=scenes.map((scene,i)=>{
  const b=document.createElement('button')
  b.innerHTML='<i>'+seq(i)+'</i>'+scene.label
  b.onclick=()=>jump(i)
  nav.appendChild(b)
  return b
})
function jump(i){
  pos=(i+scenes.length)%scenes.length
  const v=scenes[pos]
  picture.src=v.images[renderer]
  picture.alt=v.label+'，'+v.caption
  q('h2').innerHTML='<small>'+v.group+'</small>'+v.label
  q('p').textContent=v.caption
  q('strong').textContent=v.keys
  q('.count').textContent=seq(pos)+' / '+scenes.length
  links.forEach((el,j)=>el.setAttribute('aria-pressed',String(pos===j)))
  toggles.forEach((el,j)=>el.setAttribute('aria-pressed',String(renderer===j)))
  const target=links[pos]
  const a=target.getBoundingClientRect(),b=nav.getBoundingClientRect()
  if(a.top<b.top||a.bottom>b.bottom)nav.scrollTop+=a.top-b.top
  if(a.left<b.left||a.right>b.right)nav.scrollLeft+=a.left-b.left
}
toggles.forEach((el,i)=>el.onclick=()=>{renderer=i;jump(pos)})
for(const b of document.querySelectorAll('[aria-label="下一张"]'))b.onclick=()=>jump(pos+1)
for(const b of document.querySelectorAll('[aria-label="上一张"]'))b.onclick=()=>jump(pos-1)
document.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(pos+(e.key==='ArrowLeft'?-1:1))}
})
jump(0)
</script></html>`
writeFileSync(out,html)
console.log(out,data.length*2,'张实机图')
