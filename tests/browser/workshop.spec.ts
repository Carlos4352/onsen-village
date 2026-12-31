import {expect, test} from './guarded'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

test.use({reducedMotion:'reduce'})
type XY={x:number,y:number}

for(const backend of ['auto','webgl2']) test(backend+' · 池畔手作，提壶、蘸刷、转杵，按四张单交付，再置办工具试卖',async({page,baseURL},info)=>{
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  const key='bor-onsen-coast-v3'
  await page.addInitScript(k=>{
    if(!sessionStorage.getItem('seeded')){
      localStorage.setItem(k,'保留原岛')
      sessionStorage.setItem('seeded','1')
    }
  },key)
  const url=process.env.BOR_LOCAL_HTML==='1'?pathToFileURL(resolve('本地交付/池畔手作.html')):new URL(baseURL!)
  if(url.protocol==='file:') {
    await page.context().setOffline(true)
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())})
  } else url.searchParams.set('preview','workshop')
  if(backend==='webgl2'){url.searchParams.set('backend','webgl2');url.searchParams.set('quality','low')}
  await page.goto(url.href)
  const hud=page.locator('.ws'),canvas=page.locator('canvas'),tip=hud.locator('.ws-pointer')
  await expect(hud).toBeVisible({timeout:30000})
  const actual=await canvas.evaluate((el:HTMLCanvasElement)=>{
    if(el.getContext('webgl2')) return 'webgl2'
    const gpu=el.getContext('webgpu')
    if(gpu && 'getConfiguration' in gpu && typeof gpu.getConfiguration==='function' && gpu.getConfiguration()?.device) return 'webgpu'
    throw Error('工位画布未初始化')
  })
  const parts=Number(await canvas.getAttribute('data-baked'))
  console.log('池畔手作实际后端',actual,'低模实例',parts)
  expect(parts).toBeGreaterThan(20)
  if(backend==='webgl2') expect(actual).toBe('webgl2')
  await expect(hud).toHaveAttribute('data-backend',actual)

  const press=(key:string)=>page.keyboard.press(key)
  const button=(id:string)=>hud.locator('[data-act="'+id+'"]')
  const part=(id:string)=>hud.locator('[data-part="'+id+'"]')
  const stock=(...values:number[])=>expect(hud.locator('.ws-stock b')).toHaveText(values.map(String))
  const ticket=(n:number)=>hud.locator('[data-ticket="'+n+'"]')
  const snap=async(name:string)=>{
    if(!process.env.BOR_WORKSHOP_SHOTS) return
    await page.waitForTimeout(130)
    await page.screenshot({path:`本地交付/池畔手作验收/点单/${actual}-${name}.png`})
  }
  async function enter(shortcut:string,station:string){
    if(shortcut) await press(shortcut)
    await expect(hud).toHaveAttribute('data-near',station,{timeout:20000})
    await expect(hud.locator('[data-enter]')).toBeVisible({timeout:15000})
    await expect(hud).toHaveAttribute('data-station','yard')
    await press('f')
    await expect(hud).toHaveAttribute('data-station',station)
  }
  // 用提示找到挂点，再对实际模型发鼠标事件。拾取、拖动和松手都用游戏的相机。
  async function locate(id:string){
    await button(id).or(part(id)).hover()
    await expect(tip,id).toBeVisible()
    const {x,y}=await tip.evaluate((t:HTMLElement)=>({x:parseFloat(t.style.left)/100,y:parseFloat(t.style.top)/100}))
    const box=(await canvas.boundingBox())!
    return {x:box.width*x,y:box.height*y}
  }
  async function hit(id:string){
    const position=await locate(id)
    const name=await tip.textContent()
    await canvas.hover({position})
    await expect(tip,id).toBeVisible()
    await expect(tip,id).toHaveText(name!)
    await canvas.click({position})
  }
  // 侧栏是读数和定位提示。点读数或点桌上的同一件物品都不能推进制作。
  async function noClick(...ids:string[]){
    const controls=hud.locator('.ws-controls')
    const before=await controls.innerText()
    for(const id of ids){
      await expect(button(id)).toHaveCount(0)
      await part(id).click()
      expect(await controls.innerText(),id+' 侧栏').toBe(before)
      await hit(id)
      expect(await controls.innerText(),id+' 实物').toBe(before)
    }
  }
  const move=(pos:XY,steps=1)=>page.mouse.move(pos.x,pos.y,{steps})
  async function interruptPour(resize:boolean){
    const start=await locate('spout'),end=await locate('cup0')
    await move(start)
    await page.mouse.down()
    try{
      await move(end,5)
      if(resize){
        await page.setViewportSize({width:1280,height:720})
        await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      }else{
        // Only dispatch to this test window. Never change desktop focus.
        await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
      }
    }finally{await page.mouse.up()}
    if(!resize)await hud.locator('.ws-resume').click()
    await expect(part('cup0')).toContainText('2/3')
    await expect(part('cup1')).toContainText('0/3')
    await stock(3,3,0,0)
  }
  let potShot=false
  async function drag(from:string,...to:string[]){
    const start=await locate(from)
    const route=[]
    for(const cmd of to) route.push(await locate(cmd))
    await move(start)
    await page.mouse.down()
    for(const [i,pos] of route.entries()){
      await move(pos,5)
      if(from==='spout' && to.length===1 && to[0]==='cup0' && !potShot){
        await snap('03a-提壶对准左杯')
        potShot=true
      }
      if(from==='brush' && to[0]==='sauce0' && i===0) await snap('05-蘸酱')
    }
    await page.mouse.up()
  }
  async function grind(){
    const mid=await locate('mortar'), start=await locate('grind')
    const a=Math.atan2(start.y-mid.y,start.x-mid.x)
    const r=Math.hypot(start.x-mid.x,start.y-mid.y)*.78
    await move(start)
    await page.mouse.down()
    for(let i=1;i<=14;i++) await move({x:mid.x+r*Math.cos(a+i*.225),y:mid.y+r*Math.sin(a+i*.225)})
    await expect(tip).toContainText('松手')
    await page.mouse.up()
  }

  await expect(hud.locator('.ws-ticket')).toHaveCount(4)
  await stock(0,0,0,0)
  await snap('01-客人点单')
  const manual=page.getByRole('dialog',{name:'手作科技树'})
  const buy=(id:string)=>manual.locator('[data-buy="'+id+'"]')
  await press('t')
  await expect(manual).toBeVisible()
  await expect(manual.locator('[data-buy]:disabled')).toHaveCount(12)
  await press('Escape')
  await expect(manual).toBeHidden()
  await press('f')
  await expect(hud).toHaveAttribute('data-station','yard')
  await enter('e','garden')
  await snap('02-药圃')
  await hit('harvest')
  await stock(3,3,0,0)
  await ticket(1).click()
  await enter('','tea')
  await snap('03-茶摊')
  await noClick('spout','cup0','cup1')
  await drag('cup0','spout')
  await drag('spout','cup0','tea0') // 途中掠过杯口，松手时已移开
  for(const cup of ['cup0','cup1']) await expect(part(cup)).toContainText('0/3')
  // 第一口保留完整倾壶、出水、收壶动画。后续走减少动态效果的路径。
  await page.emulateMedia({reducedMotion:'no-preference'})
  await drag('spout','cup0')
  await snap('03b-提壶倒茶')
  await expect(part('cup0')).toContainText('1/3')
  await page.waitForTimeout(700)
  await page.emulateMedia({reducedMotion:'reduce'})
  await drag('spout','cup0')
  await drag('spout','cup0')
  await expect(part('cup1')).toContainText('3/3')
  await button('undoTea').click()
  await press('Escape')
  await press('v')
  await enter('','tea')
  const original=page.viewportSize()!
  await interruptPour(false)
  await interruptPour(true)
  await drag('spout','cup0')
  await button('makeTea').click()
  await stock(2,3,0,2)
  await page.setViewportSize(original)
  await expect(hud.locator('.ws-made')).toContainText('左淡右浓')
  await expect(ticket(1)).toHaveAttribute('data-status','ready')
  await snap('04-分杯')
  await ticket(1).click()
  await expect(hud).toHaveAttribute('data-income','8')
  await expect(ticket(1)).toBeDisabled()
  await ticket(2).click()
  await expect(hud).toHaveAttribute('data-income','16')
  await hud.locator('[data-more]').click()
  await expect(part('cup0')).toContainText('0/3')
  await stock(2,3,0,2)
  await press('Escape')
  await press('v')
  await enter('3','dango')
  for(const cmd of ['fire','flip','fire']) await hit(cmd)
  await noClick('brush','sauce0','sauce1','sauce2')
  await expect(button('makeDango')).toBeDisabled()
  await drag('brush','sauce2','fire')
  await expect(button('makeDango')).toBeDisabled()
  await expect(hud.locator('.ws-response')).toContainText('还缺赤穗姜')
  await stock(2,3,0,2)
  await drag('brush','sauce0','fire')
  await expect(button('makeDango')).toBeEnabled()
  await snap('06-刷酱')
  await button('makeDango').click()
  await stock(1,3,0,4)
  await hud.locator('[data-serve]').click()
  await expect(hud).toHaveAttribute('data-income','26')
  await enter('e','herbs')
  await snap('07-石钵')
  await noClick('bowl0','bowl1','bowl2','mortar')
  await expect(button('smell')).toBeDisabled()
  await drag('bowl1','mortar')
  await noClick('grind','bowl1')
  await expect(part('bowl1')).toContainText('整片')
  await grind()
  await expect(part('bowl1')).toContainText('轻捣')
  await drag('bowl0','mortar')
  await hit('smell')
  await expect(hud.locator('.taste')).toContainText('晚风汤')
  await snap('08-试香')
  await hit('makeHerb')
  await stock(0,2,0,4)
  await expect(hud.locator('.ws-made')).toContainText('晚风汤')
  await press('e')
  await expect(hud).toHaveAttribute('data-goal','done')
  await expect(hud).toHaveAttribute('data-income','32')
  await expect(hud).toHaveAttribute('data-shelf','2')
  await expect(hud.locator('.ws-response')).toContainText('净赚 28 文')
  await snap('09-交齐')
  await hud.locator('[data-tech]').click()
  await expect(buy('bed3')).toBeEnabled()
  await expect(buy('sieve')).toBeEnabled()
  await expect(buy('bed4')).toBeDisabled()
  await expect(buy('dish')).toBeDisabled()
  await manual.locator('[data-close]').click()
  await hud.locator('.ws-detail [data-next]').click()
  await expect(hud).toHaveAttribute('data-round','2')
  for(let i=0;i<3;i++) await hud.locator('.ws-links [data-wait]').click()
  await enter('1','garden')
  await expect(button('harvest')).toContainText('6 份')
  await hit('seed1')
  await hit('harvest')
  await press('Escape')
  for(let i=0;i<3;i++) await hud.locator('.ws-links [data-wait]').click()
  await enter('1','garden')
  await hit('harvest')
  await press('Escape')
  await enter('4','herbs')
  for(const id of ['bowl0','bowl1','bowl2']) await drag(id,'mortar')
  await grind()
  await hit('smell')
  await expect(hud.locator('.taste')).toContainText('三和汤')
  await expect(hud.locator('.ws-response')).toContainText('不符')
  // 第二桌做错时重试不扣料，库存够用到第三桌。
  await stock(6,5,3,4)
  const click=async(...cmds:string[])=>{
    for(const cmd of cmds) await button(cmd).click()
  }
  const make=async(cmd:string)=>{
    await click(cmd)
    await press('e')
    await press('Escape')
  }
  await click('clearHerb')
  for(const id of ['bowl0','bowl1']) await drag(id,'mortar')
  await grind()
  await click('smell')
  await make('makeHerb')
  await enter('2','tea')
  await click('tea1')
  for(const cup of [0,1,0,1,0]) await drag('spout','cup'+cup)
  await make('makeTea')
  await enter('3','dango')
  await click('fire','fire','flip','fire','fire')
  await drag('brush','sauce1')
  await noClick('brush')
  await expect(button('makeDango')).toBeDisabled()
  await drag('brush','fire')
  await make('makeDango')
  await expect(hud).toHaveAttribute('data-income','64')
  await hud.locator('.ws-yard [data-next]').click()
  await expect(hud).toHaveAttribute('data-round','3')
  await enter('2','tea')
  await click('tea2')
  for(let i=0;i<3;i++) await drag('spout','cup1')
  await make('makeTea')
  await enter('3','dango')
  await click('fire','flip','fire')
  await drag('brush','sauce2','fire')
  await make('makeDango')
  await enter('4','herbs')
  for(const id of ['bowl0','bowl1','bowl2']) await drag(id,'mortar')
  await grind()
  await hit('smell')
  await expect(hud.locator('.taste')).toContainText('三和汤')
  await expect(hud.locator('.ws-response')).toContainText('符合 1 张单')
  await snap('10-三味同磨')
  await make('makeHerb')
  await stock(4,1,0,12)
  await expect(hud).toHaveAttribute('data-income','96')
  await expect(hud).toHaveAttribute('data-shelf','6')
  await expect(hud.locator('.ws-yard [data-replay]')).toBeVisible()
  await snap('11-三桌收工')
  // 先走完原三桌，第四桌用原料余量和已得收入试一次新做法。
  await press('t')
  const separate=backend==='auto'
  const tool=separate?'tray':'dish'
  await expect(buy(tool)).toBeEnabled()
  await page.screenshot({path:info.outputPath('handbook-'+actual+'.png')})
  await buy(tool).click()
  await expect(buy(tool)).toBeDisabled()
  await expect(hud).toHaveAttribute('data-budget','48')
  await manual.locator('[data-tab=menu]').click()
  await manual.locator('[data-sample="'+tool+'"]').click()
  await expect(manual.locator('.ws-sample')).toContainText(separate?'清叶茶':'两头甜')
  await press('Escape')
  await hud.locator('.ws-yard [data-next]').click()
  await expect(hud).toHaveAttribute('data-round','4')
  await enter('2','tea')
  if(separate){
    await drag('tea1','cup1')
    await expect(hud.locator('.ws-controls')).toContainText('右杯 · 风铃叶')
  }
  for(let i=0;i<3;i++) await drag('spout','cup0')
  await make('makeTea')
  await enter('3','dango')
  await click('fire','flip','fire')
  await drag('brush','sauce0','fire')
  await make('makeDango')
  if(!separate){
    await enter('4','herbs')
    await drag('bowl0','plate')
    await expect(part('plate')).toContainText('拖回石钵')
    await grind()
    await drag('bowl1','mortar')
    await grind()
    await drag('plate','mortar')
    await click('smell')
    await expect(hud.locator('.taste')).toContainText('两头甜')
    await page.screenshot({path:info.outputPath('split-dish-'+actual+'.png')})
    await make('makeHerb')
  }
  await expect(hud).toHaveAttribute('data-goal','done')
  await expect(hud).toHaveAttribute('data-budget',separate?'78':'76')
  await stock(separate?2:1,0,0,52)
  await press('t')
  await expect(manual.locator('[data-sample]')).toHaveCount(0)
  await manual.locator('[data-tab=tools]').click()
  await buy('bed3').click()
  await expect(buy('bed4')).toBeEnabled()
  await press('Escape')
  await enter('1','garden')
  await expect(button('seed2')).toContainText('赤穗姜')
  await press('Escape')
  await page.reload()
  await expect(hud).toHaveAttribute('data-goal','garden',{timeout:30000})
  await stock(0,0,0,0)
  expect(await page.evaluate(()=>({...localStorage}))).toEqual({[key]:'保留原岛'})
  expect(errors).toEqual([])
})
