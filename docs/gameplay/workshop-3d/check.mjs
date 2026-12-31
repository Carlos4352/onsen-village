// 在仓库根目录运行 node scripts/test-browser.mjs --album，验收已生成的单文件。
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import { assertBrowserIsolation, launchBrowser, guardedPage } from '../../../scripts/browser-guard.mjs'

assertBrowserIsolation()
const file = new URL('../../../本地交付/潮见岛手作图册.html', import.meta.url)
if (!existsSync(file)) throw Error('找不到图册，请先运行 node docs/gameplay/workshop-3d/build.mjs')
const browser = await launchBrowser()

async function check(backend, query) {
  console.log('检查', browser.version(), backend)
  const viewport = { width: 1366, height: 768 }
  const p = await guardedPage(browser, { offline: true, screen: viewport, viewport, reducedMotion: 'reduce' })
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  p.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  const stage = p.locator('#stage'), tip = p.locator('#tip')
  const station = id => p.locator(`[data-place="${id}"]`).click()
  const button = id => p.locator(`[data-act="${id}"]`)
  const part = id => p.locator('[data-part="'+id+'"]')
  // 月柚、风铃叶、赤穗姜、茶杯、团子串、药包、累计花费。
  const stock = (...counts) => expect(p.locator('#pocket b')).toHaveText(counts.map(String))
  async function enter() {
    await p.keyboard.press('f')
    await expect(p.locator('#loading')).toBeHidden({ timeout: 15000 })
    await expect(stage).toBeVisible()
  }
  // 侧栏悬停只给出物件位置。图册的画布没有铺满窗口，拖动时要加上画布偏移。
  async function locate(id) {
    await button(id).or(part(id)).hover()
    await expect(tip, id).toBeVisible()
    const { x, y } = await tip.evaluate(t => ({
      x: parseFloat(t.style.left) / 100, y: parseFloat(t.style.top) / 100,
    }))
    const box = await stage.boundingBox()
    return { x: box.x + box.width * x, y: box.y + box.height * y }
  }
  const move = ({ x, y }, steps = 1) => p.mouse.move(x, y, { steps })
  async function hit(id) {
    const pos = await locate(id)
    const name = await tip.textContent()
    await move(pos)
    await expect(tip, id).toBeVisible()
    await expect(tip, id).toHaveText(name)
    await p.mouse.click(pos.x, pos.y)
  }
  async function noClick(...ids) {
    const controls = p.locator('#controls')
    const before = await controls.innerText()
    for (const id of ids) {
      await expect(button(id)).toHaveCount(0)
      await part(id).click()
      assert.equal(await controls.innerText(), before, id + ' 侧栏')
      await hit(id)
      assert.equal(await controls.innerText(), before, id + ' 实物')
    }
  }
  async function drag(from, ...targets) {
    const start = await locate(from), path = []
    for (const id of targets) path.push(await locate(id))
    await move(start)
    await p.mouse.down()
    for (const pos of path) await move(pos, 5)
    await p.mouse.up()
  }
  async function grind() {
    const mid = await locate('mortar'), grip = await locate('grind')
    const angle = Math.atan2(grip.y - mid.y, grip.x - mid.x)
    const radius = Math.hypot(grip.x - mid.x, grip.y - mid.y) * .78
    await move(grip)
    await p.mouse.down()
    for (let i = 1; i <= 14; i++) {
      const a = angle + i * Math.PI / 14
      await move({ x: mid.x + radius * Math.cos(a), y: mid.y + radius * Math.sin(a) })
    }
    await expect(tip).toContainText('松手')
    await p.mouse.up()
  }

  await p.goto(file.href + query)
  const images = p.locator('#stations img')
  await expect(images).toHaveCount(4)
  await images.evaluateAll(list => Promise.all(list.map(img => img.decode())))
  await p.locator('[data-page="tasks"]').click()
  await expect(p.locator('#rows tr')).toHaveCount(41)
  await p.locator('[data-page="plates"]').click()
  await station('herbs')
  await enter()
  const actual = await stage.evaluate(c => c.getContext('webgl2') ? 'WebGL 2' :
    c.getContext('webgpu')?.getConfiguration()?.device ? 'WebGPU' : '未初始化')
  assert.equal(actual, backend)
  await stock(3, 3, 3, 0, 0, 0, 0)
  await noClick('bowl1', 'mortar')
  await drag('bowl1', 'mortar')
  await noClick('grind')
  await expect(part('bowl1')).toContainText('整片')
  await grind()
  await expect(part('bowl1')).toContainText('轻捣')
  await drag('bowl0', 'mortar')
  await hit('smell')
  await expect(p.locator('.taste')).toContainText('晚风汤')
  await hit('makeHerb')
  await stock(2, 2, 3, 0, 0, 1, 0)

  await station('tea')
  await hit('tea0')
  await noClick('spout', 'cup0', 'cup1')
  await drag('cup0', 'spout')
  await expect(part('cup0')).toContainText('0/3')
  for (let i = 0; i < 3; i++) await drag('spout', 'cup0')
  await expect(part('cup1')).toContainText('3/3')
  await button('undoTea').click()
  await station('dango')
  await hit('fire')
  await hit('flip')
  await station('tea')
  await expect(part('cup0')).toContainText('2/3')
  await expect(part('cup1')).toContainText('0/3')
  await drag('spout', 'cup0')
  await button('makeTea').click()
  await expect(p.locator('#hint')).toContainText('两杯柚子茶')
  await stock(1, 2, 3, 2, 0, 1, 2)

  await station('dango')
  await hit('fire')
  await expect(p.locator('#controls')).toContainText(/正面 · 金黄.*背面 · 金黄/)
  await noClick('brush', 'sauce0')
  await expect(button('makeDango')).toBeDisabled()
  await drag('brush', 'sauce0', 'fire')
  await button('makeDango').click()
  await expect(p.locator('#hint')).toContainText('柚蜜酱团子')
  await stock(0, 2, 3, 2, 1, 1, 4)

  await station('garden')
  await hit('keep0')
  await expect(button('harvest')).toContainText('3 份')
  await hit('harvest')
  await stock(0, 5, 3, 2, 1, 1, 4)
  await button('nextTrain').click()
  await p.keyboard.press('Escape')
  await expect(stage).toBeHidden()
  await enter()
  await expect(p.locator('#controls')).toContainText(/月柚成熟.*已留景.*风铃叶发芽/)
  await stock(0, 5, 3, 2, 1, 1, 4)
  await p.reload()
  await enter()
  await stock(3, 3, 3, 0, 0, 0, 0)
  await p.context().close()
  assert.deepEqual(errors, [])
  console.log(backend, '通过。4 张图、41 项清单、提壶倒茶、蘸酱刷串、拖料转杵、点击防误触、库存、退镜和刷新均已核对。')
}
try {
  await check('WebGPU', '')
  await check('WebGL 2', '?backend=webgl2&quality=low')
} finally {
  await browser.close()
}
