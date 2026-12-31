import {expect,test,type Page} from './guarded'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {OrthographicCamera,Vector3} from 'three/webgpu'
import {frameMap,mapHome} from '../../src/adapters/renderer/coastCamera'
import {CoastSession,dualCoastKey,type CoastSave} from '../../src/application/coastSession'
import coast from '../../data/coast.json' with {type:'json'}
import balance from '../../data/balance.json' with {type:'json'}
import {baseY,surfaceY} from '../../src/domain/coastElevation'
import {mid,standingPoint} from '../../src/domain/quadGrid'
import type {CoastView} from '../../src/domain/coast'
import type {Vec2} from '../../src/domain/types'

const terraceConfig={balance,coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1'}}} as const
const offline=process.env.BOR_LOCAL_HTML==='1'
const capture=process.env.BOR_SPRING_SHOTS==='1'
const saveKey=dualCoastKey+'-1'
const paint=(page:Page,ms=0)=>page.evaluate(delay=>new Promise<void>(done=>{
  const until=performance.now()+delay
  function next(t:number){if(t<until)requestAnimationFrame(next);else requestAnimationFrame(()=>done())}
  requestAnimationFrame(next)
}),ms)
function tools(page:Page,backend:string,entry:string){
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  if(offline)page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const key=(s:string)=>page.keyboard.press(s)
  const readout=page.locator('.water-readout')
  const shot=async(name:string)=>{
    if(!capture)return
    await paint(page,480)
    await page.screenshot({path:resolve('本地交付/验收','水工-'+backend,entry+'-'+name+'.png')})
  }
  const enter=async()=>{
    const label=entry==='field'?'探泉实地试玩':'海雾汤庭'
    const url=offline?pathToFileURL(resolve('本地交付/'+label+'.html')).href:''
    const opts=entry==='field'?'preview=spring3d&seed=1':'seed=1&view=map'
    if(offline)await page.context().setOffline(true)
    await page.goto(url+'?'+opts+(backend==='webgl2'?'&backend=webgl2&quality=low':''))
    await expect(page.locator('[data-backend]').first()).toHaveAttribute('data-backend',backend==='webgl2'?'webgl2':
      process.env.SPRING_REQUIRE_WEBGPU==='1'?'webgpu':/webgpu|webgl2/,{timeout:45000})
    const actual=await page.locator('canvas').first().evaluate(e=>(e as HTMLCanvasElement).getContext('webgl2')?'webgl2':'webgpu')
    if(backend==='webgl2'||process.env.SPRING_REQUIRE_WEBGPU==='1')expect(actual).toBe(backend)
    console.log(entry,actual,offline?'离线':'预览')
    await paint(page)
  }
  return {key,readout,shot,enter,errors}
}
function projection(page:Page,v:CoastView,pan={x:0,z:0},zoom=1){
  const {width,height}=page.viewportSize()!,cam=new OrthographicCamera(-1,1,1,-1,.06,150)
  const {grid}=v
  frameMap(cam,width/height,grid.width,grid.depth,zoom,pan,true)
  return (id:number,p?:Vec2):[number,number]=>{
    const q=grid.cells[id],at=p??standingPoint(q)
    const t=new Vector3(at.x,baseY(v,q.id),at.z).project(cam)
    return [(1+t.x)*width*.5,(1-t.y)*height*.5]
  }
}
async function drag(page:Page,xy:ReturnType<typeof projection>,ids:number[]){
  await page.mouse.move(...xy(ids[0]))
  await page.mouse.down()
  for(const id of ids.slice(1))await page.mouse.move(...xy(id))
  await paint(page)
  await page.mouse.up()
  await paint(page)
}
function coastEdge(v:CoastView,id:number){
  const q=v.grid.cells[id],i=q.sides.indexOf(undefined)
  const rim=mid(q.points[i],q.points[(i+1)%q.points.length])
  return mid(rim,mid(rim,standingPoint(q)))
}

async function openField(page:Page,backend:string,checkOutside=false){
  const {key,readout,shot,enter,errors}=tools(page,backend,'field')
  const hud=page.locator('.spring-field')
  const check=(k:string,x:string|number)=>expect(hud).toHaveAttribute('data-'+k,String(x),{timeout:16000})
  const walk=async()=>{
    await key('r');await key('e');await paint(page);await check('moving','false')
    await key('r');await paint(page);await check('reach','true')
  }
  await enter()
  const view=new CoastSession(terraceConfig,1).view,xy=projection(page,view)
  await check('mode','first')
  for(let n=1;n<=9;n++){
    await walk();await key('f');await check('count',n)
    if(checkOutside&&n===1){
      // Tip the standing view from uncovered P183 to ordinary P54 in front of it.
      await page.mouse.move(680,382);await page.mouse.wheel(0,158);await paint(page)
      await key('f');await check('count',1)
      await expect(hud.locator('.sf-flash')).toContainText('探泉区外')
      await shot('edge')
      await key('b');await check('count',1)
      await expect(hud.locator('.sf-flash')).toContainText('已填平')
    }
  }
  await hud.locator('[data-evidence="暖土内 · 水痕连通"]').click()
  await walk();await key('f');await key('Enter');await check('stage','opening')
  for(let n=0;n<3;n++){await key('r');await key('f')}
  await check('stage','flowing')
  return {key,readout,shot,errors,hud,check,walk,view,xy}
}

for(const backend of ['webgpu','webgl2']){
  test(backend+' 探泉 · 整条沟线、原坑漫水、舀水回填、搭桥和贴边调闸',async({page})=>{
    const {key,readout,shot,errors,hud,check,walk,view,xy}=await openField(page,backend,true)
    await expect(readout).toHaveAttribute('data-connected','0')
    await expect(readout).toHaveAttribute('data-sea','0')
    await expect.poll(async()=>Number(await readout.getAttribute('data-stored'))).toBeGreaterThanOrEqual(32)
    await key('v');await check('tool','bucket');await key('r');await key('f')
    await check('bucket',20)
    await expect(hud.locator('.sf-flash')).toContainText('41.0 ℃')
    await shot('scoop')
    await key('Shift+f');await check('bucket',0)
    await key('q');await key('l');await key('l');await check('speed',12)
    await shot('filling')
    await expect(readout).toHaveAttribute('data-alert','flood',{timeout:35000})
    await shot('flood')
    await key('m');await check('mode','map')
    await shot('flood-map')
    await key('n');await check('sketch','true')
    const plan=[87,88,24,191,16]
    await drag(page,xy,plan)
    await check('planned',5)
    await shot('plan')
    await key('f');await key('b');await check('planned',5)
    await key('m');await check('mode','first')
    for(let i=0;i<plan.length;i++){
      await walk()
      if(i===1)await shot('guide')
      await key('f');await paint(page)
      await check('planned',plan.length-i-1)
    }
    await expect(readout).toHaveAttribute('data-connected','1')
    await expect.poll(async()=>Number(await readout.getAttribute('data-sea')),{timeout:18000}).toBeGreaterThan(0)
    await expect(readout).toHaveAttribute('data-alert','none',{timeout:30000})
    await key('b');await expect(readout).toHaveAttribute('data-connected','0')
    await key('f');await expect(readout).toHaveAttribute('data-connected','1')
    await shot('mouth')
    await key('m');await check('mode','map')
    await key('j');await check('tool','bridge')
    await drag(page,xy,[89,90])
    await expect(readout).toHaveAttribute('data-bridges','3')
    await key('k');await check('tool','gate')
    const sea=xy(16,coastEdge(view,16))
    await page.mouse.move(...sea);await paint(page)
    await shot('gate-preview')
    await page.mouse.click(...sea)
    await expect(readout).toHaveAttribute('data-gates','1')
    await expect(hud.locator('.sf-flash')).toContainText('半开')
    await page.mouse.click(...sea)
    await expect(hud.locator('.sf-flash')).toContainText('全开')
    await page.mouse.click(...sea)
    await expect(hud.locator('.sf-flash')).toContainText('关闸')
    await expect(readout).toHaveAttribute('data-connected','0')
    await expect(readout).toHaveAttribute('data-outflow','0')
    await key('m');await check('mode','first')
    await shot('gate-ground')
    await key('Shift+f')
    await expect(readout).toHaveAttribute('data-gates','0')
    await expect(readout).toHaveAttribute('data-connected','1')
    await key('m');await page.mouse.click(...sea);await page.mouse.click(...sea)
    await expect(readout).toHaveAttribute('data-connected','1')
    // The two keydowns can arrive between display frames. Keep the real
    // keyboard path above and force this timing once on the same gate.
    await expect(readout).toHaveAttribute('data-gates','1')
    await paint(page)
    await page.evaluate(()=>{
      for(const code of ['KeyM','KeyF']){
        const init={code,shiftKey:code==='KeyF',cancelable:true,bubbles:true}
        window.dispatchEvent(new KeyboardEvent('keydown',init))
        window.dispatchEvent(new KeyboardEvent('keyup',init))
      }
    })
    await check('mode','first')
    await expect(readout).toHaveAttribute('data-gates','0')
    await key('m');await page.mouse.click(...sea);await page.mouse.click(...sea)
    await expect(readout).toHaveAttribute('data-gates','1')
    await expect(readout).toHaveAttribute('data-connected','1')
    await key('q');await page.mouse.move(800,130)
    await shot('channel')
    // Drag the island while the pencil is active. No new trenches or marks.
    await key('n')
    const [x,z]=xy(87),center:[number,number]=[682,391]
    await page.mouse.move(x,z)
    await page.mouse.down({button:'right'})
    await page.mouse.move(...center,{steps:4})
    await page.mouse.up({button:'right'});await paint(page)
    await check('planned',0)
    const moved=(id:number):[number,number]=>[xy(id)[0]+center[0]-x,xy(id)[1]+center[1]-z]
    await drag(page,moved,[87])
    await expect(hud.locator('.sf-flash')).toContainText('已经挖开')
    if(capture){
      await key('h');await page.mouse.move(677,380);await page.mouse.wheel(0,-740)
      await paint(page,320);await shot('bridge-map')
      await page.mouse.wheel(0,740);await paint(page,300);await key('h')
    }
    // After researching, a player can take out the spade, continue a marked line
    // and return to the rods without spending another research point.
    await drag(page,moved,[89]);await check('planned',1)
    await key('m');await key('t')
    await page.getByRole('button',{name:/解锁寻龙尺/}).click()
    await check('tool','rod')
    await key('q');await check('tool','dig')
    await walk()
    await key('m');await key('n');await drag(page,moved,[90])
    await key('m');await key('r')
    await key('m');await key('n');await key('Escape');await check('planned',0)
    await key('m');await key('h');await shot('bridge-ground');await key('h')
    await key('q');await check('tool','rod')
    expect(errors).toEqual([])
  })

  test(backend+' 深泉 · 保留半挖的尺印，跟沟线开挖，再回去挖穿硬泥',async({page})=>{
    const {key,check,walk,hud,errors,xy,shot}=await openField(page,backend)
    await key('t');await page.getByRole('button',{name:/解锁寻龙尺/}).click()
    await check('tool','rod')
    await key('r');await page.keyboard.down('w')
    try{await check('turn','locked')}finally{await page.keyboard.up('w')}
    await key('f');await check('spring','deep')
    await walk();await key('f')
    await check('partial','true');await check('count',0)

    await key('m');await key('n');await paint(page)
    await drag(page,xy,[191,16])
    await check('planned',2)
    await key('m');await check('guide','channel')
    await hud.getByRole('button',{name:/回探泉/}).click()
    await check('guide','survey');await check('planned',2);await check('partial','true')
    await key('n');await check('guide','channel')
    for(const count of [1,0]){
      await walk()
      if(count===1)await shot('deep-guide')
      await key('f')
      await check('planned',count)
      await check('count',0);await check('partial','true')
    }
    await check('guide','')
    await walk();await key('f')
    await check('partial','false');await check('count',1)
    expect(errors).toEqual([])
  })

  test(backend+' 经营 · 沟线逐格开挖、提水、搭桥、海边调闸和读档',async({page})=>{
    const {key,readout,shot,enter,errors}=tools(page,backend,'coast')
    const session=new CoastSession(terraceConfig,1),{grid}=session.view
    for(let i=0;i<4;i++)expect(session.perform({tool:'dig',tile:grid.cells[268].id}).ok).toBe(true)
    for(let i=0;i<144;i++)session.step()
    const payload:CoastSave={...session.save(),position:standingPoint(grid.cells[184])}
    await page.addInitScript(({key,payload})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({schemaVersion:1,savedAt:new Date().toISOString(),payload}))
    },{key:saveKey,payload})
    const saved=()=>page.evaluate<CoastSave,string>(k=>JSON.parse(localStorage.getItem(k)!).payload,saveKey)
    const hud=page.locator('.co-game')
    const check=(k:string,x:string|number)=>expect(hud).toHaveAttribute('data-'+k,String(x),{timeout:16000})
    const cast=async()=>{
      const current=await saved(),v=CoastSession.restore(terraceConfig,current).view
      const pan=mapHome(grid.width,grid.depth,current.position,surfaceY(v,grid.at(current.position),current.position),true)
      return projection(page,v,pan)
    }
    await enter()
    await check('view','map')
    await expect(readout).toHaveAttribute('data-alert','flood')
    await shot('flood')
    const plan=[34,89,24,191,16]
    await key('n')
    await drag(page,await cast(),plan)
    await check('planned',5)
    await shot('plan')
    await key('f')
    expect((await saved()).actions).toHaveLength(4)
    expect((await saved()).channelPlan).toEqual(plan)
    await page.reload()
    await check('planned',5)
    await key('m');await check('view','first')
    for(let i=0;i<plan.length;i++){
      await key('r');await key('e');await paint(page)
      await expect(page.locator('.co-hint')).not.toContainText(/正在绕行|距离过远/,{timeout:16000})
      await key('r')
      if(i===0)await shot('guide')
      await key('f')
      await check('planned',plan.length-i-1)
      expect((await saved()).actions.at(-1)?.action).toMatchObject({tool:'dig',tile:{i:plan[i]}})
      expect((await saved()).channelPlan??[]).toEqual(plan.slice(i+1))
      if(i===0){
        // Idle progress is saved every ten game minutes at 1×. Digging
        // on an autosave tick can leave ten real seconds to the next one.
        await expect.poll(async()=>CoastSession.restore(terraceConfig,await saved()).view.waterway?.cells.find(c=>c.id===34)?.liters??0,
          {timeout:18000}).toBeGreaterThan(20)
        await key('3');await key('f')
        await expect.poll(async()=>(await saved()).actions.at(-1)?.action).toMatchObject({tool:'bucket',tile:{i:34}})
        await shot('scoop')
        await key('1')
      }
    }
    await expect(readout).toHaveAttribute('data-connected','1')
    await key('5');await key('f')
    await expect(readout).toHaveAttribute('data-connected','0')
    await key('1');await key('f')
    await expect(readout).toHaveAttribute('data-connected','1')
    await shot('mouth')
    await key('m');await check('view','map')
    const xy=await cast()
    await key('j');await drag(page,xy,[244,87])
    await expect(readout).toHaveAttribute('data-bridges','3')
    await key('k')
    // Either bank at the source must address a single shared gate.
    const aimBank=(i:number,other:number)=>{
      const q=grid.cells[i],side=q.sides.findIndex(t=>t?.i===other)
      const a=mid(q.points[side],q.points[(side+1)%q.points.length])
      return xy(i,mid(a,mid(a,standingPoint(q))))
    }
    await page.mouse.click(...aimBank(268,34))
    await expect(page.locator('.co-toast')).toContainText('半开')
    await page.mouse.click(...aimBank(34,268))
    await expect(page.locator('.co-toast')).toContainText('全开')
    await expect(readout).toHaveAttribute('data-gates','1')
    await page.mouse.click(...aimBank(268,34))
    await expect(readout).toHaveAttribute('data-connected','0')
    await page.mouse.click(...aimBank(34,268));await page.mouse.click(...aimBank(268,34))
    await expect(readout).toHaveAttribute('data-connected','1')
    const sea=xy(16,coastEdge(session.view,16))
    await page.mouse.click(...sea)
    await expect(readout).toHaveAttribute('data-gates','2')
    await expect(page.locator('.co-toast')).toContainText('半开')
    await shot('channel')
    await page.mouse.click(...sea);await page.mouse.click(...sea)
    await expect(readout).toHaveAttribute('data-connected','0')
    await page.reload()
    await check('view','map')
    await expect(readout).toHaveAttribute('data-gates','2')
    await expect(readout).toHaveAttribute('data-bridges','3')
    await expect(readout).toHaveAttribute('data-connected','0')
    await key('k')
    await page.mouse.click(...(await cast())(16,coastEdge(session.view,16)))
    await expect(readout).toHaveAttribute('data-connected','1')
    await key('m')
    await shot('gate-ground')
    if(capture){
      await key('m')
      const deck=(await cast())(89)
      await page.mouse.move(...deck)
      await page.mouse.down({button:'right'})
      await page.mouse.move(682,376,{steps:4})
      await page.mouse.up({button:'right'})
      await page.mouse.wheel(0,-1200)
      await page.mouse.move(920,135)
      await shot('bridge-map')
    }
    expect(errors).toEqual([])
  })
}
