import {expect, test} from '@playwright/test'

test.use({reducedMotion:'reduce'})

for (const backend of ['auto','webgl2']) test(backend+' · 池畔手作从两畦收成到备齐茶点和药包', async ({page}) => {
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  const key='bor-onsen-coast-v3'
  await page.addInitScript(k=>{
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(k,'保留原岛')
      sessionStorage.setItem('seeded','1')
    }
  },key)
  await page.goto('?preview=workshop'+(backend==='webgl2'?'&backend=webgl2&quality=low':''))
  const hud=page.locator('.ws'), canvas=page.locator('canvas'), tip=hud.locator('.ws-pointer')
  await expect(hud).toBeVisible({timeout:30000})
  const actual=await canvas.evaluate((el:HTMLCanvasElement)=>{
    if (el.getContext('webgl2')) return 'webgl2'
    const gpu=el.getContext('webgpu')
    if (gpu && 'getConfiguration' in gpu && typeof gpu.getConfiguration==='function' && gpu.getConfiguration()?.device) return 'webgpu'
    throw Error('工位画布未初始化')
  })
  console.log('池畔手作实际后端',actual)
  if (backend==='webgl2') expect(actual).toBe('webgl2')
  await expect(hud).toHaveAttribute('data-backend',actual)

  const press=(key:string)=>page.keyboard.press(key)
  const button=(id:string)=>hud.locator('[data-act="'+id+'"]')
  const stock=(...values:number[])=>expect(hud.locator('.ws-stock b')).toHaveText(values.map(String))
  async function enter(shortcut:string, station:string) {
    await press(shortcut)
    await expect(hud).toHaveAttribute('data-near',station,{timeout:20000})
    await expect(hud.locator('[data-enter]')).toBeVisible({timeout:15000})
    await expect(hud).toHaveAttribute('data-station','yard')
    await press('f')
    await expect(hud).toHaveAttribute('data-station',station)
  }
  // 辅助按钮只用来找位置。再移到画布核对射线命中，直接点 3D 实物。
  async function hit(id:string) {
    await button(id).hover()
    await expect(tip,id).toBeVisible()
    const {name,x,y}=await tip.evaluate((t:HTMLElement)=>({
      name:t.textContent!,x:parseFloat(t.style.left)/100,y:parseFloat(t.style.top)/100,
    }))
    const box=(await canvas.boundingBox())!
    const position={x:box.width*x,y:box.height*y}
    await canvas.hover({position})
    await expect(tip,id).toBeVisible()
    await expect(tip,id).toHaveText(name)
    await canvas.click({position})
  }

  await stock(0,0,0,0)
  await press('f')
  await expect(hud).toHaveAttribute('data-station','yard')
  await enter('e','garden')
  await hit('harvest')
  await stock(3,3,0,0)
  await press('Escape')
  await enter('2','tea')
  for(let i=0;i<3;i++) await hit('cup0')
  await expect(button('cup1')).toContainText('3/3')
  await button('undoTea').click()
  await press('Escape')
  await press('f')
  await expect(button('cup0')).toContainText('2/3')
  await expect(button('cup1')).toContainText('0/3')
  await hit('cup0')
  await button('makeTea').click()
  await stock(2,3,0,2)
  await expect(hud.locator('.ws-made')).toContainText('左淡右浓')
  await hud.locator('[data-more]').click()
  await expect(button('cup0')).toContainText('0/3')
  await stock(2,3,0,2)
  await press('Escape')
  await enter('3','dango')
  for(const cmd of ['fire','flip','fire','sauce2']) await hit(cmd)
  await expect(button('makeDango')).toBeDisabled()
  await expect(hud.locator('.ws-response')).toContainText('还缺赤穗姜')
  await stock(2,3,0,2)
  await hit('sauce0')
  await button('makeDango').click()
  await stock(1,3,0,4)
  await press('Escape')
  await enter('4','herbs')
  await hit('bowl1')
  await hit('smell')
  await expect(hud.locator('.taste')).toContainText('晚风汤')
  await hit('makeHerb')
  await stock(0,2,0,4)
  await expect(hud).toHaveAttribute('data-goal','done')
  await expect(hud.locator('.ws-made')).toContainText('晚风汤')
  await expect(hud.locator('.ws-response')).toContainText('备货完成，共花了 4 文')
  await expect(hud.locator('.ws-order b')).toHaveText(['2','1','1'])
  await press('Escape')
  for(let i=0;i<3;i++) await hud.locator('[data-wait]').click()
  await enter('1','garden')
  await expect(button('harvest')).toContainText('6 份')
  await page.reload()
  await expect(hud).toHaveAttribute('data-goal','garden',{timeout:30000})
  await stock(0,0,0,0)
  expect(await page.evaluate(()=>({...localStorage}))).toEqual({[key]:'保留原岛'})
  expect(errors).toEqual([])
})
