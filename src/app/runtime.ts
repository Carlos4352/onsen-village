import { createRendererAdapter } from '../adapters/renderer';
import { createInputAdapter, type WorldPoint } from '../adapters/input';
import { mountHud } from '../ui/hud';
import { LocalSaveStore } from '../adapters/persistence/save';
import { content } from '../content/load';
import { createGameApp, bucketId, sourceId, spring, type SaveGame } from './app';
import { frameFor, poolAt } from './frame';
import { nextAction } from './guide';
import { interactionRangeM, laborReach, nearestBank } from './reach';
import type { GameCommand, GameCommandBus, HudViewModel, Vec2 } from '../ports/types';

export async function start(root: HTMLElement) {
  const store = new LocalSaveStore();
  let restoreFailed = false;
  const app = await Promise.resolve().then(() => createGameApp(store.read<SaveGame>()))
    .catch(() => { restoreFailed = true; return createGameApp(); });
  const sim = app.simulation;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', '汤屋庭院');
  const hud = document.createElement('div');
  const controls = document.createElement('section');
  controls.className = 'work';
  controls.innerHTML = '<div class="work-note"></div><div class="work-row"><span class="reach"></span><button class="do"></button><button class="assist" aria-pressed="false" title="主动开启后，按 F 会先走到目标附近。鼠标操作仍须自己靠近。">助行关</button><button class="save">存档</button><button class="speed">1×</button></div><div class="work-detail" role="status"></div>';
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)!;
  const opts = new URLSearchParams(location.search);
  const renderer = createRendererAdapter();
  const info = await renderer.init(canvas, { forceWebGL: opts.get('backend') === 'webgl2', quality: opts.get('quality') === 'low' ? 'low' : 'high' });
  app.backend = info.backend;
  const waypoint = document.createElement('div');
  waypoint.className = 'waypoint';
  waypoint.hidden = true;
  root.replaceChildren(canvas, hud, controls, waypoint);
  const tools = document.createElement('nav');
  tools.className = 'build-options';
  tools.setAttribute('aria-label', '建造工具');
  tools.innerHTML = '<button data-build="pool" aria-pressed="true">画池</button><button data-build="dig">挖地</button><button data-build="island">岛台</button><button data-build="tree">植树</button><button data-build="select">选池</button>';
  controls.prepend(tools);
  const resize = () => renderer.resize(innerWidth, innerHeight, devicePixelRatio);
  resize();
  const abort = new AbortController();
  const signal = abort.signal;
  window.addEventListener('resize', () => { resize(); updateReach(); }, { signal });
  let mode: HudViewModel['mode'] | undefined;
  let buildTool = 'pool';
  let speed = 1, dirty = false, busy = false, assisted = false;
  let target: WorldPoint | undefined;
  let messageUntil = 0;
  let rejectedTarget: GameCommand | undefined;
  let lastDirection: string | undefined;
  const taskNames: Partial<Record<GameCommand['type'],string>> = {
    Dig:'挖掘', FillBucket:'取水', Pour:'倒水', Clean:'清洁', CreatePool:'砌岸', ConnectPipe:'铺管', PlaceDecoration:'摆放',
  };
  const tooFar = (command: GameCommand, reach: NonNullable<ReturnType<typeof laborReach>>) =>
    taskNames[command.type] + '距离 ' + reach.distance.toFixed(2) + ' 米 · ' + reach.direction + ' · 靠近至 ' + interactionRangeM + ' 米内';
  const message = (text: string) => {
    rejectedTarget = undefined;
    messageUntil = performance.now() + 2400;
    find('.work-detail').textContent = text;
  };
  const save = (manual = false) => {
    if (restoreFailed && !manual) return;
    try {
      store.write(app.save());
      dirty = false;
      restoreFailed = false;
      if (manual) message('进度已保存到本机');
    } catch { message('无法写入本机存档，请检查浏览器存储权限'); }
  };
  const bus: GameCommandBus = {
    async dispatch(command) {
      if (command.type === 'CreatePool') {
        const vertices = command.vertices.filter((p, i, all) => !i || p.x !== all[i-1].x || p.z !== all[i-1].z);
        if (vertices.length > 1 && vertices[0].x === vertices.at(-1)!.x && vertices[0].z === vertices.at(-1)!.z) vertices.pop();
        command = { type: 'CreatePool', vertices };
      }
      const reach = mode !== 'build' ? laborReach(app, command, lastDirection) : undefined;
      if (reach && !reach.allowed) {
        message(tooFar(command, reach));
        rejectedTarget = command;
        return {ok:false, error:'OUT_OF_REACH'} as const;
      }
      if (rejectedTarget) { rejectedTarget = undefined; messageUntil = 0; }
      const result = await app.dispatch(command);
      if (result.ok) {
        dirty = true;
        if (mode === 'firstPerson') {
          if (command.type === 'Dig') renderer.triggerAction('dig');
          if (command.type === 'Pour') renderer.triggerAction('pour');
        }
        for (const e of result.value.events) {
          if (e.type === 'WaterPoured' && Number(e.data.spilledL) > 0) message('池满，溢出 ' + Number(e.data.spilledL).toFixed(1) + ' 升');
          if (e.type === 'StaffHired') message('清扫灵已到岗');
          if (e.type === 'PipeConnected') message('引泉泵已启动');
          if (e.type === 'PoolCreated') message(mode === 'build' ? '池岸已砌好，切回现场即可搬水' : '池岸已砌好，按标记去泉眼打水');
        }
        if (command.type !== 'SetMode') save();
      } else message(({ NOT_READY:'水量或水质未达标', NOT_FOUND:'请对准目标', INVALID_COMMAND:'请检查位置、池形或工具', LOCKED:'累计收入还未达到要求', INSUFFICIENT_CASH:'零钱不足', OUT_OF_REACH:'请走近目标' })[result.error]);
      return result;
    },
  };
  const input = createInputAdapter({
    worldFromScreen(x, y) {
      const screenX = document.pointerLockElement === canvas ? innerWidth / 2 : x;
      const screenY = document.pointerLockElement === canvas ? innerHeight / 2 : y;
      const point = renderer.pick(screenX, screenY);
      let { i, j } = point.tile ?? { i: -1, j: -1 };
      let center = { x: i + .5, z: j + .5 };
      // A submerged tile may be occluded by its rim. Intersect the water plane first.
      if (mode === 'firstPerson') {
        const { x: px, z: pz, pitch, yaw } = app.pose;
        const scale = 2 * Math.tan(34 * Math.PI / 180) / innerHeight;
        const right = (screenX - innerWidth/2) * scale, up = (innerHeight/2 - screenY) * scale;
        const vertical = Math.sin(pitch) + up * Math.cos(pitch);
        if (vertical < -.01) {
          const eye = 1.68 + Math.max(-.5, sim.terrain.heightAt({i:Math.floor(px), j:Math.floor(pz)}) ?? 0);
          const distance = (.12 - eye) / vertical;
          const forward = Math.cos(pitch) - up * Math.sin(pitch);
          const hit = { x: px + distance * (right * Math.cos(yaw) - forward * Math.sin(yaw)),
            z: pz - distance * (right * Math.sin(yaw) + forward * Math.cos(yaw)) };
          if (poolAt(app, hit) || Math.hypot(hit.x - (spring.i + .5), hit.z - (spring.j + .5)) < 1.25) {
            center = hit; i = Math.floor(hit.x); j = Math.floor(hit.z);
          }
        }
      }
      const poolId = point.poolId ?? poolAt(app, center);
      const isSpring = !poolId && Math.hypot(center.x - (spring.i + .5), center.z - (spring.j + .5)) <= 1.5;
      target = { i, j, ...center, poolId, springId: isSpring ? sourceId : undefined,
        target: poolId ? 'pool' : isSpring ? 'spring' : 'terrain' };
      return target;
    },
    getContext: () => ({ bucketId, springId: sourceId, poolId: target ? target.poolId : app.selected }),
  });
  const { firstOrder, firstAutomation, starterPool, reproducibleRun } = content.scenario;
  const unmount = mountHud(hud, app, bus, {
    ...firstAutomation.recommendedStaff, unlockRevenueMon: firstAutomation.unlockRevenueMon,
    revenueGateMinute: reproducibleRun.expected.revenueGateMinute,
    minimumL: firstOrder.requires.poolVolumeL, recommendedBuckets: starterPool.recommendedBuckets,
    priceMon: firstOrder.priceMon,
  });
  const detach = input.attach(canvas, bus);
  tools.addEventListener('click', e => {
    const tool = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-build]')?.dataset.build;
    if (!tool) return;
    buildTool = tool;
    tools.querySelectorAll<HTMLElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.build === tool)));
    input.setMode('build');
    app.notify();
  }, { signal });
  canvas.addEventListener('mousedown', e => {
    if (mode !== 'build' || buildTool === 'pool' || e.button !== 0) return;
    e.stopImmediatePropagation();
    const { tile } = renderer.pick(e.clientX, e.clientY);
    if (!tile) return message('请在庭院内选择地块');
    const poolId = poolAt(app, { x: tile.i + .5, z: tile.j + .5 });
    if (buildTool === 'select') {
      if (!poolId) return message('这里没有汤池');
      app.selected = poolId;
      app.notify();
      save();
    } else if (buildTool === 'dig') {
      void bus.dispatch({ type: 'Dig', tile, depthM: content.balance.terrain.digRateM3PerMinute });
    } else if (buildTool === 'tree' || buildTool === 'island') {
      if (buildTool === 'island' && !poolId) return message('请将岛台放在池中');
      if (sim.decorationSnapshot.some(d => d.tile.i === tile.i && d.tile.j === tile.j && d.kind === buildTool)) return message('此处已有相同景物');
      void bus.dispatch({ type: 'PlaceDecoration', kind: buildTool, tile });
    }
  }, { capture: true, signal });
  const pose = app.pose;
  function placeCamera() {
    const ground = sim.terrain.heightAt({ i: Math.floor(pose.x), j: Math.floor(pose.z) }) ?? 0;
    renderer.setPosition(pose.x, 1.68 + Math.max(-.5, ground), pose.z);
    renderer.setLook(pose.yaw, pose.pitch);
  }
  const compass = find('.reach');
  function updateReach(action = nextAction(app)) {
    if (rejectedTarget) {
      const current = laborReach(app, rejectedTarget, lastDirection);
      if (!current || performance.now() > messageUntil) rejectedTarget = undefined;
      else if (current.allowed) {
        message('已走近 · 可以' + taskNames[rejectedTarget.type]);
        messageUntil = 0;
      } else find('.work-detail').textContent = tooFar(rejectedTarget, current);
    }
    const reach = mode === 'firstPerson' && !app.paused ? laborReach(app, action.command, lastDirection) : undefined;
    lastDirection = reach?.direction;
    compass.hidden = !reach;
    waypoint.hidden = !reach;
    if (!reach) return;
    compass.dataset.allowed = String(reach.allowed);
    compass.textContent = (reach.allowed ? '✓ ' : reach.direction + ' ') + reach.distance.toFixed(2) + ' m';
    compass.title = '靠近至 ' + interactionRangeM + ' 米内即可操作';
    const projected = renderer.projectTarget(reach.target);
    const onScreen = projected && projected.x > 350 && projected.x < innerWidth - 350 &&
      projected.y > 115 && projected.y < innerHeight - 115;
    const toSpring = action.destination?.i === spring.i && action.destination.j === spring.j;
    const name = toSpring && (action.command?.type === 'FillBucket' || action.command?.type === 'Dig') ?
      '泉眼' : app.pool ? '汤池岸边' : '试浴池';
    waypoint.dataset.located = String(!!onScreen);
    waypoint.dataset.allowed = String(reach.allowed);
    waypoint.style.left = onScreen ? projected.x + 'px' : '50%';
    waypoint.style.top = onScreen ? projected.y + 'px' : '108px';
    waypoint.textContent = name + '　' + (reach.allowed ? '✓ 按 F' : reach.direction);
  }
  function sync(vm: HudViewModel) {
    if (mode !== vm.mode) {
      mode = vm.mode;
      if (document.pointerLockElement) document.exitPointerLock();
      input.setMode(mode);
      renderer.setMode(mode === 'build' ? 'build' : 'firstPerson');
      renderer.clearBuildPreview();
      root.dataset.mode = mode;
      const panel = find('.ledger-overlay');
      if (mode === 'ledger' && panel.hidden) {
        panel.innerHTML = '<button class="panel-close" aria-label="关闭">×</button><h2>汤屋经营簿</h2><p>当前零钱　<b class="ledger-cash"></b></p><p>服务收入　<b class="ledger-revenue"></b></p><p>营业状态　<b class="ledger-open-state"></b></p>';
        find('.ledger-cash').textContent = Math.floor(vm.cashMon) + ' mon';
        find('.ledger-revenue').textContent = vm.revenueMon + ' mon';
        find('.ledger-open-state').textContent = vm.statusText;
        panel.hidden = false;
      } else if (mode !== 'ledger') panel.hidden = true;
    }
    const action = nextAction(app);
    updateReach(action);
    const buildHint = buildTool === 'pool' ? '单击落点，双击收边 · 右键取消' : '单击地块操作 · 选择画池可继续描边';
    find('.work-note').textContent = app.paused ? '经营已暂停' : mode === 'build' ? buildHint : action.hint;
    find('.do').textContent = app.paused ? '继续经营' : mode === 'build' ? '返回现场' : action.label;
    const pumped = app.selected && sim.automationReady(app.selected);
    const supply = pumped ? ' · 已供 ' + sim.getWaterLedger().pipeInputL.toFixed(1) + ' L' : '';
    if (performance.now() > messageUntil) {
      const delivery = pumped ? '引泉运行中' + supply : '木桶 ' + app.bucketL + ' L';
      const outOfReach = mode === 'firstPerson' && !compass.hidden && compass.dataset.allowed === 'false';
      find('.work-detail').textContent = outOfReach && !assisted
        ? 'WASD 走近至 ' + interactionRangeM + ' 米内 · F 操作 · 木桶 ' + app.bucketL + ' L'
        : delivery + '　·　累计溢流 ' + sim.waterSnapshot().cumulativeSpillL.toFixed(1) + ' L';
    }
    find('.spring .pill').textContent = vm.springFlowLPerMinute ? '已出水' : '未发现';
    find('.spring p').textContent = vm.springFlowLPerMinute ? '热泉 ' + content.balance.spring.temperatureC + ' ℃' + supply : '寻找庭院石圈上方的蒸汽';
    find('.meter i').style.width = vm.springFlowLPerMinute ? '100%' : '0%';
    find('.capacity').textContent = ' / ' + Math.round(vm.capacityL!) + ' L';
    find('.pool-meter i').style.width = Math.min(100, vm.waterL / vm.capacityL! * 100) + '%';
    const missing = Math.ceil(vm.minimumL! - vm.waterL);
    find('.threshold').textContent = vm.solidWaste ? '请捞走污物 ' + vm.solidWaste + ' 处' :
      missing > 0 ? '开门需 ' + Math.ceil(vm.minimumL!) + ' L · 还差 ' + missing + ' L' :
      vm.quality < content.balance.guests.minimumQuality ? '水量足够，请先刷洗池壁' : '水量和水质已达标';
    find('.guests').textContent = vm.guestCount + ' / ' + sim.guestsSnapshot.filter(g => g.state === 'arriving').length;
    if (vm.staffCount) find('.staff-empty').textContent = '清扫灵 ' + vm.staffCount + ' 位在岗';
    const stage = vm.revenueMon ? 4 : sim.canOpen() ? 3 : app.pool ? 2 : vm.springFlowLPerMinute ? 1 : 0;
    find('.objective h2').textContent = ['掘开石圈里的泉眼','在前院开挖汤池','逐桶注入温泉水','迎接第一位灵客','让汤屋运转起来'][stage];
    find('.objective .eyebrow span').textContent = Math.min(4,stage+1) + ' / 4';
    find('.objective > p').textContent = action.hint;
    find('.progress i').style.width = stage * 25 + '%';
    hud.querySelectorAll<HTMLElement>('.goals p').forEach((line, i) => {
      line.textContent = (i < stage ? '✓' : '○') + (line.textContent ?? '').slice(1);
    });
    renderer.render(frameFor(app));
  }
  const unsubscribe = app.subscribe(sync);
  function togglePause() {
    app.paused = !app.paused;
    find('.pause').textContent = app.paused ? '▶' : 'Ⅱ';
    if (app.paused && document.pointerLockElement) document.exitPointerLock();
    app.notify();
  }
  const event = <T>(name: string, listener: (detail: T) => void) =>
    canvas.addEventListener('onsen:' + name, e => listener((e as CustomEvent<T>).detail), { signal });
  let keys: string[] = [];
  event<{ keys: string[] }>('movement', d => { keys = d.keys; });
  event<{ dx:number; dy:number }>('look', d => {
    if (app.paused || mode !== 'firstPerson') return;
    pose.yaw -= d.dx * .002;
    pose.pitch = Math.max(-1.1, Math.min(1.1, pose.pitch - d.dy * .002));
    placeCamera();
    updateReach();
  });
  event<{ vertices: Vec2[] }>('preview', d => renderer.setBuildPreview(d.vertices));
  event('undo', () => {
    if (mode === 'build') { input.setMode('build'); message('已撤销本次未确认的描边'); }
  });
  event<{ tool: string }>('tool', ({ tool }) => {
    app.tool = tool;
    hud.querySelectorAll<HTMLElement>('[data-tool]').forEach(b => b.classList.toggle('selected', b.dataset.tool === tool));
  });
  event('pause', togglePause);
  event('interact', () => void perform());
  event<{ tool:string }>('actionstart', d => { if (d.tool === 'interact') void perform(); });
  window.dispatchEvent(new CustomEvent('onsen:tool', { detail:{ tool: app.tool } }));
  let walking: { to: Vec2; look: Vec2; done: () => void } | undefined;
  async function perform() {
    if (app.paused) { togglePause(); return; }
    if (busy) return;
    if (mode !== 'firstPerson') { await bus.dispatch({type:'SetMode', mode:'firstPerson'}); return; }
    const { command, destination } = nextAction(app);
    if (!command) return;
    busy = true;
    find('.do').setAttribute('disabled','');
    try {
      if (assisted && destination) {
        let to = {x: destination.i + .5, z: destination.j + 1.9};
        let look = {x: destination.i + .5, z: destination.j + .5};
        if ('poolId' in command && app.pool) {
          const bank = nearestBank(pose, app.pool.vertices);
          if (bank && Math.hypot(bank.x - to.x, bank.z - to.z) > interactionRangeM) {
            const d = Math.hypot(pose.x - bank.x, pose.z - bank.z) || 1;
            look = bank;
            to = {x: bank.x + (pose.x - bank.x) / d, z: bank.z + (pose.z - bank.z) / d};
          }
        }
        await new Promise<void>(done => { walking = { to, look, done }; });
      }
      if (mode === 'firstPerson' && !app.paused) await bus.dispatch(command);
    } finally { busy = false; find('.do').removeAttribute('disabled'); }
  }
  find('.do').addEventListener('click', () => void perform(), { signal });
  find('.assist').addEventListener('click', () => {
    assisted = !assisted;
    find('.assist').setAttribute('aria-pressed', String(assisted));
    find('.assist').textContent = assisted ? '助行开' : '助行关';
    if (!assisted && walking) { walking.done(); walking = undefined; }
    message(assisted ? '助行已开 · 按 F 先走近再操作' : '助行已关 · WASD 移动，F 就近操作');
  }, { signal });
  find('.save').addEventListener('click', () => save(true), { signal });
  find('.speed').addEventListener('click', () => {
    speed = speed === 1 ? 3 : 1;
    find('.speed').textContent = speed + '×';
  }, { signal });
  find('.pause').addEventListener('click', togglePause, { signal });
  window.addEventListener('blur', () => { keys = []; }, { signal });
  window.addEventListener('pagehide', () => save(), { signal });
  placeCamera();
  sync(app.getSnapshot());
  // Three creates its WebGPU canvas context lazily during the first render.
  // Probing WebGL before that render would bind the canvas to the wrong API.
  if (app.backend === 'webgpu' && canvas.getContext('webgl2')) {
    app.backend = 'webgl2';
    app.notify();
  }
  if (restoreFailed) message('原存档无法读取，手动存档后才会替换');
  let last = performance.now(), elapsed = 0, raf = 0;
  function update(now: number) {
    const dt = Math.min(.25, (now - last) / 1000);
    last = now;
    if (!app.paused && !document.hidden && mode !== 'ledger') {
      if (mode !== 'firstPerson' && walking) { walking.done(); walking = undefined; }
      if (mode === 'firstPerson') {
        const velocity = app.bucketL ? content.balance.water.bucketCarrySpeedMPerSecond : 3.4;
        if (walking) {
          const dx = walking.to.x - pose.x, dz = walking.to.z - pose.z;
          const distance = Math.hypot(dx, dz), fraction = Math.min(1, velocity * dt / Math.max(.001, distance));
          pose.x += dx * fraction; pose.z += dz * fraction;
          pose.yaw = Math.atan2(pose.x - walking.look.x, pose.z - walking.look.z);
          pose.pitch = -.75;
          if (distance < .04) { walking.done(); walking = undefined; }
          placeCamera();
          updateReach();
        } else if (keys.length) {
          const f = +keys.includes('w') - +keys.includes('s'), r = +keys.includes('d') - +keys.includes('a');
          const step = dt * velocity / Math.max(1, Math.hypot(f, r));
          const x = pose.x + (r * Math.cos(pose.yaw) - f * Math.sin(pose.yaw)) * step;
          const z = pose.z - (f * Math.cos(pose.yaw) + r * Math.sin(pose.yaw)) * step;
          if (!(x > 3.6 && x < 12.4 && z < 5.6)) {
            pose.x = Math.max(.3, Math.min(19.7, x)); pose.z = Math.max(.3, Math.min(17.7, z));
          }
          placeCamera();
          updateReach();
        }
      }
      elapsed += dt * speed;
      while (elapsed >= content.balance.simulation.realSecondsPerGameMinute) {
        elapsed -= content.balance.simulation.realSecondsPerGameMinute;
        const events = app.step();
        for (const e of events) {
          if (e.type === 'GuestServiceCompleted') message('灵客离店 · 收入 ' + e.data.paidMon + ' mon');
          if (e.type === 'GuestServiceStarted') message('灵客已入池');
          if (e.type === 'SolidWasteCreated' && e.entityId && sim.getPool(e.entityId)?.solidWaste) message('池中有污物，请用刷子清理');
        }
        if (sim.currentTick % 15 === 0 && (dirty || app.actions.length)) save();
      }
    }
    raf = requestAnimationFrame(update);
  }
  raf = requestAnimationFrame(update);
  return () => { cancelAnimationFrame(raf); abort.abort(); unsubscribe(); detach(); unmount(); renderer.dispose(); };
}
