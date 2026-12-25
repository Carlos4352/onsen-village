import { expect, test, type Page } from '@playwright/test';

async function walkUntil(page: Page, keys: string[], stop: (metres: number) => boolean) {
  for (const key of keys) await page.keyboard.down(key);
  try {
    await expect.poll(async () => {
      const metres = (await page.locator('.reach').innerText()).match(/([\d.]+) m/);
      return !!metres && stop(Number(metres[1]));
    }, {intervals: [20, 25, 30], timeout: 6000}).toBe(true);
  } finally {
    for (const key of keys) await page.keyboard.up(key);
  }
}

// Follow only the visible direction and confirmation, with the same key events as a player.
async function followMarker(page: Page) {
  const reach = page.locator('.reach'), marker = page.locator('.waypoint');
  if (!await reach.isVisible()) return;
  await expect(marker).toBeVisible();
  for (let leg = 0; leg < 20; leg++) {
    const instruction = await marker.innerText();
    if (instruction.includes('✓')) {
      await expect(reach).toHaveAttribute('data-allowed', 'true');
      return;
    }
    const keys = instruction.match(/[WASD]{1,2}/)?.[0].toLowerCase().split('');
    if (!keys) throw Error('没有明确的行走方向 ' + instruction);
    for (const key of keys) await page.keyboard.down(key);
    try {
      await expect.poll(() => marker.innerText(), { intervals:[25,35,45], timeout:5000 }).not.toBe(instruction);
    } finally {
      for (const key of keys) await page.keyboard.up(key);
    }
  }
  throw Error('未能按标记走到目标附近');
}

const errors = new WeakMap<object, string[]>();
test.beforeEach(async ({page}) => {
  const failures: string[] = [];
  errors.set(page, failures);
  page.on('response', response => { if (response.status() >= 400) failures.push(response.status() + ' ' + response.url()); });
  page.on('requestfailed', request => failures.push(request.url() + ' ' + request.failure()?.errorText));
  page.on('pageerror', e => failures.push(e.message));
  page.on('console', m => { if (m.type() === 'error') failures.push(m.location().url + ' ' + m.text()); });
});
test.afterEach(async ({page}) => {
  expect(errors.get(page)).toEqual([]);
});

for (const viewport of [{width:1280,height:720}, {width:1920,height:1080}]) {
  test(viewport.width + ' 现场距离、助行默认关闭和紧凑底栏', async ({page}, info) => {
    await page.setViewportSize(viewport);
    await page.goto('?mode=classic&backend=webgl2&quality=low');
    const action = page.locator('.do'), reach = page.locator('.reach');
    await expect(action).toBeVisible({timeout:30000});
    await expect(page.locator('.assist')).toHaveAttribute('aria-pressed','false');
    await expect(reach).toContainText('右前 WD 7.84 m');
    const bar = await page.locator('.work').boundingBox();
    expect(bar!.height).toBeLessThanOrEqual(62);
    expect(bar!.width).toBeLessThan(400);
    await page.keyboard.press('f');
    await expect(page.locator('.work-detail')).toContainText('7.84 米');
    await expect(page.locator('.objective > p')).toContainText('0.00 米');
    await page.screenshot({path:info.outputPath('far.png')});
    await walkUntil(page,['w','d'], distance => distance < 1.65);
    await expect(reach).toHaveAttribute('data-allowed','true');
    await expect(page.locator('.work-detail')).not.toContainText('靠近至 2.5 米内', {timeout:500});
    const marker = page.locator('.waypoint');
    for (let i=0;i<4;i++) await page.keyboard.press('f');
    await expect(marker).toContainText('试浴池');
    await expect(reach).toHaveAttribute('data-allowed','false');
    await page.keyboard.press('f');
    await expect(page.locator('.work-detail')).toContainText('挖掘距离');
    await page.screenshot({path:info.outputPath('walk-to-starter.png')});
    await followMarker(page);
    for (let i=0;i<3;i++) await page.keyboard.press('f');
    await expect(action).toHaveText('到泉边打水');
    await expect(marker).toContainText('泉眼');
    await expect(reach).toHaveAttribute('data-allowed','false');
    await page.keyboard.press('f');
    await expect(page.locator('.work-detail')).toContainText('取水距离');
    await expect(action).toHaveText('到泉边打水');
    await followMarker(page);
    await page.keyboard.press('f');
    await expect(action).toHaveText('倒入汤池');
    await expect(marker).toContainText('汤池岸边');
    await expect(reach).toHaveAttribute('data-allowed','false');
    await page.keyboard.press('f');
    await expect(page.locator('.work-detail')).toContainText('倒水距离');
    await expect(page.locator('.volume')).toHaveText('0');
    await expect(action).toHaveText('倒入汤池');
    await page.screenshot({path:info.outputPath('must-carry.png')});
    await followMarker(page);
    await page.keyboard.press('f');
    await expect(page.locator('.volume')).toHaveText('20');
    await expect(page.locator('.work-detail')).toContainText('木桶 0 L');
    await expect(reach).toHaveAttribute('data-allowed','false');
    await page.keyboard.press('f');
    await expect(page.locator('.work-detail')).toContainText('取水距离');
    await expect(action).toHaveText('到泉边打水');
    await page.screenshot({path:info.outputPath('near.png')});
    console.log('纯手动远拒近成', {viewport, bar, finalAction:await action.innerText()});
  });
}

test('俯视开挖不受限制，出生点瞄准已出水的泉眼不能隔空打水', async ({page}, info) => {
  await page.goto('?mode=classic&backend=webgl2&quality=low');
  await expect(page.locator('.do')).toBeVisible({timeout:30000});
  await page.keyboard.press('v');
  await page.locator('[data-build="dig"]').click();
  // Look down on the steam ring and excavate the spring tile from the building view.
  for (let i=0;i<4;i++) await page.mouse.click(813,542);
  await page.keyboard.press('v');
  await expect(page.locator('.pill')).toHaveText('已出水');
  await page.keyboard.press('2');
  await page.mouse.move(500,370);
  await page.mouse.down({button:'right'});
  await page.mouse.move(850,401,{steps:10});
  await page.mouse.up({button:'right'});
  await page.mouse.click(683,384);
  await expect(page.locator('.work-detail')).toContainText('取水距离 7.84 米');
  await page.screenshot({path: info.outputPath('distant-bucket.png')});
  await expect(page.locator('.work-detail')).toContainText('木桶 0 L');
});

for (const backend of ['auto', 'webgl2']) test(backend + ' 庭院、俯视、逐桶注水、首单与刷新读档', async ({ page }, info) => {
  await page.goto('?mode=classic&backend=' + backend + '&quality=low');
  await expect(page.locator('canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#app')).toHaveAttribute('data-mode','firstPerson');
  await expect(page.locator('.crosshair')).toBeVisible();
  await expect(page.locator('.build-options')).toBeHidden();
  const gl = await page.locator('canvas').evaluate(c => !!(c as HTMLCanvasElement).getContext('webgl2'));
  if (backend === 'webgl2') expect(gl).toBe(true);
  await expect(page.locator('.backend')).toHaveText(gl ? 'WEBGL2' : 'WEBGPU');
  console.log('First order backend', gl ? 'WebGL 2' : 'WebGPU');
  if (!gl) {
    const gpu = await page.locator('canvas').evaluate(c => {
      const context = (c as HTMLCanvasElement).getContext('webgpu');
      if (!context || !('getConfiguration' in context) || typeof context.getConfiguration !== 'function')
        throw Error('缺少已配置的 WebGPU 画布');
      const config = context.getConfiguration();
      return { context: context?.constructor.name, format: config?.format, device: config?.device.constructor.name };
    });
    console.log('Configured canvas', gpu);
    expect(gpu.context).toBe('GPUCanvasContext');
    expect(gpu.device).toBe('GPUDevice');
    expect(gpu.format).toBeTruthy();
  }
  await page.screenshot({ path: info.outputPath('courtyard.png') });
  await page.keyboard.press('v');
  await expect(page.locator('#app')).toHaveAttribute('data-mode','build');
  await page.screenshot({ path: info.outputPath('overview.png') });
  await page.keyboard.press('v');
  await expect(page.locator('#app')).toHaveAttribute('data-mode','firstPerson');
  await expect(page.locator('.assist')).toHaveAttribute('aria-pressed','false');
  if (backend === 'webgl2') {
    await page.locator('.assist').click();
    await expect(page.locator('.assist')).toHaveAttribute('aria-pressed','true');
  } else {
    await walkUntil(page,['w','d'], distance => distance < 1.65);
    await expect(page.locator('.reach')).toHaveAttribute('data-allowed','true');
  }
  const action = page.locator('.do');
  async function act(label: string) {
    await expect(action).toHaveText(label, { timeout: 15000 });
    if (backend === 'auto') {
      await followMarker(page);
      await page.keyboard.press('f');
    } else await action.click();
    await expect(action).toBeEnabled({ timeout: 20000 });
  }
  for (let i=0;i<4;i++) await act('探挖泉眼');
  for (let i=0;i<2;i++) await act('开挖试浴池');
  await act('砌好池岸');
  await page.locator('.door').click();
  await expect(page.locator('.status')).toHaveText('闭店准备中');
  await expect(page.locator('.threshold')).toContainText('300 L');
  await page.locator('.guide').click();
  await expect(page.locator('.goals')).toContainText('300 L，建议搬 16 桶');
  await page.locator('.guide').click();
  let walks = 0;
  for (let i=0;i<16;i++) {
    for (const [label, marker] of [['到泉边打水','泉眼'],['倒入汤池','汤池岸边']]) {
      await expect(page.locator('.waypoint')).toContainText(marker);
      await expect(page.locator('.reach')).toHaveAttribute('data-allowed', 'false');
      await act(label);
      walks++;
    }
    if (i === 14) {
      await expect(page.locator('.do')).toHaveText('到泉边打水');
      await expect(page.locator('.status')).toHaveText('闭店准备中');
    }
  }
  console.log('新档逐桶往返', {backend, walks, assist:await page.locator('.assist').innerText(),
    water:await page.locator('.volume').innerText(), clock:await page.locator('.clock').innerText()});
  await act('开门迎客');
  await page.locator('.speed').click();
  await expect(page.locator('.guests')).toContainText('1 /', { timeout: 30000 });
  await expect(page.locator('.revenue')).toHaveText('18 mon', { timeout: 30000 });
  console.log('首客付款', {backend, money:await page.locator('.revenue').innerText(), clock:await page.locator('.clock').innerText()});
  await page.screenshot({ path: info.outputPath('first-order.png') });
  await page.locator('.save').click();
  await page.reload();
  await expect(page.locator('.revenue')).toHaveText('18 mon', { timeout: 30000 });
  await expect(page.locator('.status')).toHaveText('营业中');
  await act('刷洗池壁');
  await page.keyboard.press('Tab');
  await expect(page.locator('.ledger-overlay')).toBeVisible();
  await expect(page.locator('.ledger-revenue')).toHaveText('18 mon');
  await page.keyboard.press('Tab');
  await expect(page.locator('.ledger-overlay')).toBeHidden();
  // Continue the same paid game. The management panel freezes time while hiring.
  {
    const readNumber = async (selector: string) => Number.parseFloat(await page.locator(selector).innerText());
    for (const money of [36, 54, 72]) {
      await expect(page.locator('.revenue')).toHaveText(money + ' mon', { timeout: 18000 });
      if (money < 72) await act('刷洗池壁');
    }
    await expect(page.locator('.threshold')).toContainText('污物 1 处');
    await page.locator('.staff-open').click();
    await expect(page.locator('.ledger-overlay')).toContainText('开门后第 50 分钟可达');
    await expect(page.locator('.cash')).toHaveText('312 mon');
    const dirtyQuality = await readNumber('.quality');
    await page.screenshot({path: info.outputPath('fourth-guest.png')});
    await page.locator('.hire-cleaner').click();
    await expect(page.locator('.staff-empty')).toContainText('1 位在岗');
    await expect(page.locator('.cash')).toHaveText('222 mon');
    await page.locator('.panel-close').click();
    await expect(page.locator('.threshold')).not.toContainText('污物');
    await expect.poll(() => readNumber('.quality'), {timeout:5000}).toBeGreaterThan(dirtyQuality);
    const cleanQuality = await readNumber('.quality');
    await expect(page.locator('.objective > p')).toContainText('7 格 · 共 116 mon');
    const volume = await readNumber('.volume');
    const before = await readNumber('.cash');
    await act('安装泵和管线');
    const after = await readNumber('.cash');
    expect(before-after).toBeGreaterThanOrEqual(116);
    expect(before-after).toBeLessThanOrEqual(117);
    await expect.poll(() => readNumber('.volume')).toBeGreaterThan(volume);
    await expect(page.locator('.work-detail')).toContainText('引泉运行中');
    const delivered = await readNumber('.volume');
    await page.screenshot({path: info.outputPath('automated.png')});
    await page.locator('.save').click();
    await page.reload();
    await expect(page.locator('.staff-empty')).toContainText('1 位在岗', {timeout:30000});
    await expect(page.locator('.work-detail')).toContainText('引泉运行中');
    await expect.poll(() => readNumber('.volume')).toBeGreaterThan(delivered);
    await expect(page.locator('.status')).toHaveText('营业中');
    await expect(page.locator('.spring p')).toContainText('已供');
    console.log('四客后雇工、铺管与读档', {dirtyQuality,cleanQuality,before,after,volume,delivered,
      restored:await readNumber('.volume'), ledger:await page.locator('.work-detail').innerText()});
    await page.screenshot({path: info.outputPath('automation-restored.png')});
    await page.locator('.speed').click();
    await expect(page.locator('.revenue')).toHaveText('90 mon', {timeout:10000});
    await expect(page.locator('.spring p')).toContainText('已供');
    await expect.poll(() => readNumber('.volume')).toBeGreaterThan(delivered);
  }
});

test('默认后端及双视角初始化', async ({ page }, info) => {
  await page.goto('?mode=classic');
  await expect(page.locator('canvas, .loading a')).toBeVisible({ timeout: 30000 });
  expect(await page.locator('.loading a').count()).toBe(0);
  await expect(page.locator('canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#app')).toHaveAttribute('data-mode','firstPerson');
  await expect(page.locator('.crosshair')).toBeVisible();
  await page.screenshot({ path: info.outputPath('new-game.png') });
  console.log('Selected backend', await page.locator('.backend').textContent());
  const isWebGL = await page.locator('canvas').evaluate(c => !!(c as HTMLCanvasElement).getContext('webgl2'));
  await expect(page.locator('.backend')).toHaveText(isWebGL ? 'WEBGL2' : 'WEBGPU');
  await page.locator('[data-mode="build"]').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode','build');
  await page.screenshot({ path: info.outputPath('default.png') });
  await page.locator('.save').click();
  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-mode','build', {timeout:30000});
  await expect(page.locator('.build-options')).toBeVisible();
  await expect(page.locator('.crosshair')).toBeHidden();
  await page.screenshot({ path: info.outputPath('restored-build.png') });
  await page.locator('[data-build="dig"]').click();
  await page.mouse.click(685, 375);
  await page.locator('[data-build="pool"]').click();
  await page.mouse.click(610, 335);
  await page.mouse.click(710, 335);
  await page.mouse.click(710, 435);
  await page.mouse.dblclick(610, 435);
  await expect(page.locator('.capacity')).not.toHaveText('/ 500 L');
  await page.locator('[data-build="island"]').click();
  await page.mouse.click(660, 385);
  await page.locator('[data-build="tree"]').click();
  await page.mouse.click(660, 385);
  await page.screenshot({ path: info.outputPath('free-pool.png') });
});

test('现场用木桶瞄准泉眼取水，再瞄准试浴池倒水', async ({page}, info) => {
  await page.goto('?mode=classic&backend=webgl2&quality=low');
  const action = page.locator('.do');
  await expect(action).toBeVisible({timeout:30000});
  await page.locator('.assist').click();
  for (let i=0;i<4;i++) {
    await page.keyboard.press('f');
    await expect(action).toBeEnabled({timeout:20000});
    if (i === 1) {
      // Photograph the middle of the 420 ms swing and the same view once it settles.
      await page.waitForTimeout(125);
      const clip = { x: 925, y: 135, width: 140, height: 265 };
      const digging = await page.screenshot({clip, path: info.outputPath('digging.png')});
      await page.waitForTimeout(450);
      const resting = await page.screenshot({clip, path: info.outputPath('spade-rest.png')});
      expect(digging.equals(resting)).toBe(false);
    }
  }
  await expect(page.locator('.pill')).toHaveText('已出水');
  await page.keyboard.press('2');
  await page.mouse.click(683,384);
  await expect(page.locator('.work-detail')).toContainText('木桶 20 L');
  for (let i=0;i<3;i++) {
    await page.keyboard.press('f');
    await expect(action).toBeEnabled({timeout:20000});
  }
  await expect(action).toHaveText('倒入汤池');
  const clip = { x: 35, y: 470, width: 290, height: 180 };
  const still = await page.screenshot({clip, path: info.outputPath('bucket-rest.png')});
  await page.mouse.click(683,384);
  await page.waitForTimeout(125);
  const pouring = await page.screenshot({clip, path: info.outputPath('pouring.png')});
  expect(pouring.equals(still)).toBe(false);
  await expect(page.locator('.volume')).toHaveText('20');
  await expect(page.locator('.work-detail')).toContainText('木桶 0 L');
  await page.screenshot({ path: info.outputPath('poured.png') });
});

test('工具栏、暂停和账本可用，未达门槛不能雇工', async ({page}) => {
  await page.goto('?mode=classic&backend=webgl2&quality=low');
  await expect(page.locator('.do')).toBeVisible({timeout:30000});
  await page.locator('[data-tool="bucket"]').click();
  await expect(page.locator('[data-tool="bucket"]')).toHaveClass(/selected/);
  await page.keyboard.press('3');
  await expect(page.locator('[data-tool="brush"]')).toHaveClass(/selected/);
  await page.locator('.pause').click();
  await expect(page.locator('.do')).toHaveText('继续经营');
  await page.locator('.do').click();
  await expect(page.locator('.do')).toHaveText('探挖泉眼');
  await page.locator('.ledger-open').click();
  await expect(page.locator('.ledger-cash')).toHaveText('240 mon');
  await page.locator('.panel-close').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode','firstPerson');
  await page.keyboard.press('Tab');
  await expect(page.locator('.ledger-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.ledger-overlay')).toBeHidden();
  await expect(page.locator('#app')).toHaveAttribute('data-mode','firstPerson');
  await page.locator('.staff-open').click();
  await expect(page.locator('.hire-cleaner')).toBeVisible();
  if (await page.locator('.hire-cleaner').isEnabled()) await page.locator('.hire-cleaner').click();
  await page.locator('.panel-close').click();
  await expect(page.locator('.cash')).toHaveText('240 mon');
  await expect(page.locator('.staff-empty')).toContainText('72 mon');
});
