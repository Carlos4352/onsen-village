import './hud.css';
import type { GameCommand, GameCommandBus, HudViewModel, ViewModelPort } from '../ports/types';

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
};
const mon = (n: number) => `${Math.floor(n)} mon`;

type Guidance = Readonly<{
  unlockRevenueMon: number;
  revenueGateMinute: number;
  hireCostMon: number;
  wageMonPerMinute: number;
  minimumL: number;
  recommendedBuckets: number;
  priceMon: number;
}>;

/** Mount a compact Chinese HUD. It reads the shared view model and sends only shared commands. */
export function mountHud(root: HTMLElement, vmPort: ViewModelPort, bus: GameCommandBus, guide: Guidance): () => void {
  const initial = vmPort.getSnapshot();
  root.classList.add('onsen-hud-root');
  const shell = node('div', 'onsen-hud');
  shell.innerHTML = `<header class="hud-top"><div class="hud-brand"><i>♨</i><b>汤屋町<small>Y U Y U</small></b></div><div class="hud-top-status"><span class="status">准备营业</span><strong class="cash">${mon(initial.cashMon)}</strong><span class="clock">第 1 日 · 08:00</span></div><button class="icon help" aria-label="操作说明">?</button><button class="icon pause" aria-label="暂停">Ⅱ</button></header>
  <aside class="hud-left"><nav class="mode-tabs"><button data-mode="firstPerson" class="active">◉ 现场</button><button data-mode="build">▦ 建造 <kbd>V</kbd></button><button data-mode="ledger">¥ 账本 <kbd>Tab</kbd></button></nav>
  <section class="card objective"><div class="eyebrow">今日小目标 <span>01 / 04</span></div><h2>让温泉先冒出热气</h2><p>找到泉眼，挖出浅池，再把泉水送到池里。</p><div class="progress"><i></i></div><button class="guide text-button">查看全部目标　⌄</button><div class="goals" hidden><p>○　探查场地，发现泉眼</p><p>○　在前院挖池并砌岸</p><p>○　试浴池需 ${guide.minimumL} L，建议搬 ${guide.recommendedBuckets} 桶</p><p>○　服务客人并改善汤池</p></div></section>
  <section class="card tools"><div class="card-title">手边工具 <span>1 — 4</span></div><div class="tool-grid"><button data-tool="dig"><kbd>1</kbd><i>⛏</i><b>石工铲</b><small>挖掘</small></button><button data-tool="bucket"><kbd>2</kbd><i>🪣</i><b>木桶</b><small>搬水</small></button><button data-tool="brush"><kbd>3</kbd><i>🧹</i><b>清池刷</b><small>清洁</small></button><button data-tool="interact"><kbd>4</kbd><i>✋</i><b>空手</b><small>交互</small></button></div><p class="tool-hint">按住 <kbd>左键</kbd> 使用　·　<kbd>F</kbd> 交互</p></section>
  <div class="move-help">WASD 移动　·　鼠标环顾（锁不可用时按住右键拖动）　·　V 切换俯视</div></aside>
  <aside class="hud-right"><section class="card spring"><div class="card-title">♨ 泉眼 <span class="pill">未发现</span></div><strong class="flow">— <small>L/min</small></strong><div class="meter"><i></i></div><p>顺着岩壁找找地热痕迹</p></section>
  <section class="card pool"><div class="card-title">汤池状态 <span class="quality-dot"></span></div><div class="pool-stats"><b class="volume">0</b><small class="capacity"> / ${initial.capacityL} L</small><b class="quality">100</b><small>水质</small></div><div class="pool-meter"><i></i></div><p class="threshold">距离开门水量还差 <b>${initial.minimumL} L</b></p></section>
  <section class="card business"><div class="card-title">今日经营 <button class="text-button ledger-open">打开账本 ↗</button></div><p>累计收入 <b class="revenue">0 mon</b></p><p>来客 / 等候 <b class="guests">0 / 0</b></p><button class="primary door">准备开门　→</button></section>
  <section class="card staff"><div class="card-title">员工 <button class="text-button staff-open">管理 ↗</button></div><p class="staff-empty">目前由你亲自打理。累计收入达到 <b>${mon(guide.unlockRevenueMon)}</b> 后可招募清扫灵。</p><div class="staff-list"></div></section></aside>
  <div class="crosshair"><i></i><i></i><i></i><i></i></div><footer class="hud-bottom"><span><kbd>V</kbd> 视角　·　<kbd>Tab</kbd> 账本　·　<kbd>Esc</kbd> 释放鼠标</span><b>F</b><span>靠近物件以交互</span><span class="backend">WEBGPU</span></footer><div class="toast" role="status" aria-live="polite"></div><section class="ledger-overlay" hidden></section>`;
  root.replaceChildren(shell);
  const toast = shell.querySelector<HTMLElement>('.toast')!;
  let timer = 0;
  const say = (s: string) => { toast.textContent = s; toast.classList.add('visible'); clearTimeout(timer); timer = window.setTimeout(() => toast.classList.remove('visible'), 2500); };
  const dispatch = async (command: GameCommand) => { try { const r = await bus.dispatch(command); if (!r.ok) say(({ INSUFFICIENT_CASH: '零钱不够，先完成一笔服务吧。', LOCKED: '这项设施还未解锁。', NOT_READY: '条件还没准备好，看看缺少什么。', NOT_FOUND: '附近没有找到目标。' } as Record<string, string>)[r.error] ?? '这个动作暂时无法完成。'); } catch { say('操作没有完成，请稍后重试。'); } };
  const panel = shell.querySelector<HTMLElement>('.ledger-overlay')!;
  const closeButton = '<button class="panel-close" aria-label="关闭">×</button>';
  function changeMode(mode: HudViewModel['mode']) {
    void dispatch({ type: 'SetMode', mode });
    window.dispatchEvent(new CustomEvent('onsen:mode', { detail: { mode } }));
  }
  function showPanel(staff: boolean) {
    changeMode('ledger');
    panel.innerHTML = closeButton + (staff
      ? `<div class="eyebrow">员工管理</div><h2>一起照看这座汤屋</h2>
        <p>累计收入达到 ${mon(guide.unlockRevenueMon)} 后解锁清扫灵。单池连续接客，开门后第 ${guide.revenueGateMinute} 分钟可达。</p>
        <p>雇佣费 ${mon(guide.hireCostMon)}，营业时工资 ${guide.wageMonPerMinute} mon / 分钟。</p>
        <button class="primary hire-cleaner">雇用清扫灵 · ${mon(guide.hireCostMon)}</button>`
      : `<div class="eyebrow">今日账目 · 第 1 日</div><h2>汤屋经营簿</h2>
        <div class="ledger-line"><span>当前零钱</span><b class="ledger-cash">—</b></div>
        <div class="ledger-line"><span>累计服务收入</span><b class="ledger-revenue">—</b></div>
        <div class="ledger-line"><span>营业状态</span><b class="ledger-open-state">—</b></div>
        <p>每位灵客结账 ${mon(guide.priceMon)} · 清扫灵雇佣费 ${mon(guide.hireCostMon)}</p>`);
    panel.hidden = false;
  }
  const click = (event: MouseEvent) => {
    const t = event.target as HTMLElement;
    const mode = t.closest<HTMLElement>('button[data-mode]')?.dataset.mode as HudViewModel['mode'] | undefined;
    if (mode === 'ledger' || t.closest('.ledger-open')) showPanel(false);
    else if (mode) changeMode(mode);
    if (t.closest('.guide')) {
      const goals = shell.querySelector<HTMLElement>('.goals')!;
      goals.hidden = !goals.hidden;
    }
    if (t.closest('.door')) void dispatch({ type: 'OpenFrontDesk', open: vmPort.getSnapshot().statusText !== '营业中' });
    if (t.closest('.panel-close')) { panel.hidden = true; changeMode('firstPerson'); }
    if (t.closest('.staff-open')) showPanel(true);
    if (t.closest('.hire-cleaner')) void dispatch({ type: 'Hire', roleId: 'cleaner' });
    if (t.closest('.help')) say('用 WASD 跟随标记，变绿后按 F。右键拖动环顾，V 建造，Esc 释放鼠标。');
    if (t.closest('.pause')) say('暂停键已按下。');
    const tool = t.closest<HTMLElement>('[data-tool]')?.dataset.tool;
    if (tool) {
      shell.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('selected', x === t.closest('[data-tool]')));
      window.dispatchEvent(new CustomEvent('onsen:tool', { detail: { tool } }));
    }
  };
  shell.addEventListener('click', click);
  const unsubscribe = vmPort.subscribe(render);
  function render(vm: HudViewModel) { shell.querySelector('.cash')!.textContent = mon(vm.cashMon); shell.querySelector('.status')!.textContent = vm.statusText; shell.querySelector('.volume')!.textContent = String(Math.round(vm.waterL)); shell.querySelector('.quality')!.textContent = String(Math.round(vm.quality)); shell.querySelector('.revenue')!.textContent = mon(Number((vm as unknown as Record<string, number>).revenueMon ?? 0)); shell.querySelector('.clock')!.textContent = `第 1 日 · ${String(8 + Math.floor(vm.tick / 60)).padStart(2, '0')}:${String(vm.tick % 60).padStart(2, '0')}`; shell.querySelector('.door')!.textContent = vm.statusText === '营业中' ? '暂时闭店　→' : '准备开门　→'; shell.querySelector('.move-help')!.textContent = vm.hintText; shell.querySelector('.mode-tabs')!.querySelectorAll<HTMLElement>('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === vm.mode)); const flow = Number((vm as unknown as Record<string, number>).springFlowLPerMinute ?? 0); shell.querySelector('.flow')!.innerHTML = `${flow ? flow.toFixed(0) : '—'} <small>L/min</small>`; shell.querySelector('.backend')!.textContent = String((vm as unknown as Record<string, string>).backend ?? 'WEBGPU').toUpperCase(); const panel=shell.querySelector<HTMLElement>('.ledger-overlay')!; const c=panel.querySelector('.ledger-cash'); if(c)c.textContent=mon(vm.cashMon); const r=panel.querySelector('.ledger-revenue'); if(r)r.textContent=mon(Number((vm as unknown as Record<string,number>).revenueMon??0)); const o=panel.querySelector('.ledger-open-state'); if(o)o.textContent=vm.statusText; }
  render(vmPort.getSnapshot());
  return () => { unsubscribe(); shell.removeEventListener('click', click); clearTimeout(timer); root.replaceChildren(); };
}
