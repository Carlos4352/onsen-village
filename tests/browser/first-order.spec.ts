import { expect, test } from '@playwright/test';

for (const backend of ['webgl2', 'auto']) test(backend + ' 庭院、俯视、逐桶注水、首单与刷新读档', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  page.on('requestfailed', request => errors.push(request.url() + ' ' + request.failure()?.errorText));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.location().url + ' ' + m.text()); });
  await page.goto('?backend=' + backend + '&quality=low');
  await expect(page.locator('canvas')).toBeVisible({ timeout: 30000 });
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
  const action = page.locator('.do');
  async function act(label: string) {
    await expect(action).toHaveText(label, { timeout: 15000 });
    await action.click();
    await expect(action).toBeEnabled({ timeout: 20000 });
  }
  for (let i=0;i<4;i++) await act('探挖泉眼');
  for (let i=0;i<2;i++) await act('开挖试浴池');
  await act('砌好池岸');
  await page.locator('.door').click();
  await expect(page.locator('.status')).toHaveText('闭店准备中');
  for (let i=0;i<16;i++) {
    await act('到泉边打水');
    await act('倒入汤池');
  }
  await act('开门迎客');
  await page.locator('.speed').click();
  await expect(page.locator('.guests')).toContainText('1 /', { timeout: 30000 });
  await expect(page.locator('.revenue')).toHaveText('18 mon', { timeout: 30000 });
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
  expect(errors).toEqual([]);
});

test('默认后端及双视角初始化', async ({ page }, info) => {
  page.on('console', m => { if (m.type() === 'error') console.log(m.text()); });
  page.on('pageerror', e => console.log(e.message));
  await page.goto('./');
  await expect(page.locator('canvas, .loading a')).toBeVisible({ timeout: 30000 });
  expect(await page.locator('.loading a').count()).toBe(0);
  await expect(page.locator('canvas')).toBeVisible({ timeout: 30000 });
  console.log('Selected backend', await page.locator('.backend').textContent());
  const isWebGL = await page.locator('canvas').evaluate(c => !!(c as HTMLCanvasElement).getContext('webgl2'));
  await expect(page.locator('.backend')).toHaveText(isWebGL ? 'WEBGL2' : 'WEBGPU');
  await page.locator('[data-mode="build"]').click();
  await expect(page.locator('#app')).toHaveAttribute('data-mode','build');
  await page.screenshot({ path: info.outputPath('default.png') });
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

test('现场用木桶瞄准泉眼取水，再瞄准试浴池倒水', async ({page}) => {
  await page.goto('?backend=webgl2&quality=low');
  const action = page.locator('.do');
  await expect(action).toBeVisible({timeout:30000});
  for (let i=0;i<4;i++) {
    await page.keyboard.press('f');
    await expect(action).toBeEnabled({timeout:20000});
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
  await page.mouse.click(683,384);
  await expect(page.locator('.volume')).toHaveText('20');
  await expect(page.locator('.work-detail')).toContainText('木桶 0 L');
});
