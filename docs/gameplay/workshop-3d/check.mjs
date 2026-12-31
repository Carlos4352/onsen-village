// 在仓库根目录运行 node docs/gameplay/workshop-3d/check.mjs，直接验收已生成的单文件。
import assert from 'node:assert/strict'
import { protectWorkshop } from '../../../scripts/guard-workshop.mjs'
import { existsSync } from 'node:fs'
import { chromium, expect } from '@playwright/test'

const file = new URL('../../../本地交付/潮见岛手作图册.html', import.meta.url)
if (!existsSync(file)) throw Error('找不到图册，请先运行 node docs/gameplay/workshop-3d/build.mjs')
const channel = process.env.BROWSER_CHANNEL || (existsSync(chromium.executablePath()) ? 'chromium' : 'chrome')
const browser = await chromium.launch({ channel, headless: true, args: ['--enable-unsafe-swiftshader'] })

async function check(backend, query) {
  console.log('检查', channel, backend)
  const viewport = { width: 1366, height: 768 }
  const p = await browser.newPage({ offline: true, screen: viewport, viewport, reducedMotion: 'reduce' })
  await protectWorkshop(p)
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  p.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  const stage = p.locator('#stage'), tip = p.locator('#tip')
  const station = id => p.locator(`[data-place="${id}"]`).click()
  const button = id => p.locator(`[data-act="${id}"]`)
  // 月柚、风铃叶、赤穗姜、茶杯、团子串、药包、累计花费。
  const stock = (...counts) => expect(p.locator('#pocket b')).toHaveText(counts.map(String))
  async function enter() {
    await p.keyboard.press('f')
    await expect(p.locator('#loading')).toBeHidden({ timeout: 15000 })
    await expect(stage).toBeVisible()
  }
  // 辅助按钮只用来定位。鼠标移到模型上，核对射线命中的名称再点。
  async function hit(id) {
    await button(id).hover()
    await expect(tip, id).toBeVisible()
    const { name, x, y } = await tip.evaluate(t => ({
      name: t.textContent, x: parseFloat(t.style.left) / 100, y: parseFloat(t.style.top) / 100,
    }))
    const box = await stage.boundingBox()
    const position = { x: box.width * x, y: box.height * y }
    await stage.hover({ position })
    await expect(tip, id).toBeVisible()
    await expect(tip, id).toHaveText(name)
    await stage.click({ position })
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
  await hit('bowl1')
  await hit('smell')
  await expect(p.locator('.taste')).toContainText('晚风汤')
  await hit('makeHerb')
  await stock(2, 2, 3, 0, 0, 1, 0)

  await station('tea')
  await hit('tea0')
  for (let i = 0; i < 3; i++) await hit('cup0')
  await expect(button('cup1')).toContainText('3/3')
  await button('undoTea').click()
  await station('dango')
  await hit('fire')
  await hit('flip')
  await station('tea')
  await expect(button('cup0')).toContainText('2/3')
  await expect(button('cup1')).toContainText('0/3')
  await hit('cup0')
  await button('makeTea').click()
  await expect(p.locator('#hint')).toContainText('两杯柚子茶')
  await stock(1, 2, 3, 2, 0, 1, 2)

  await station('dango')
  await hit('fire')
  await expect(p.locator('#controls')).toContainText(/正面 · 金黄.*背面 · 金黄/)
  await hit('sauce0')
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
  await p.close()
  assert.deepEqual(errors, [])
  console.log(backend, '通过。4 张图、41 项清单、四工位点击、库存、退镜和刷新均已核对。')
}
try {
  await check('WebGPU', '')
  await check('WebGL 2', '?backend=webgl2&quality=low')
} finally {
  await browser.close()
}
