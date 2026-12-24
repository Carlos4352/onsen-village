import { bucketId, GameApp, sourceId, spring, square, starter } from './app';
import type { GameCommand, Tile } from '../ports/types';
import { content } from '../content/load';
import { routeTo } from './frame';

type Action = { label: string; hint: string; command?: GameCommand; destination?: Tile };
export const centerTile = (app: GameApp): Tile => {
  const points = app.pool?.vertices;
  if (!points?.length) return starter;
  return { i: Math.floor(points.reduce((sum,p) => sum + p.x, 0) / points.length),
    j: Math.floor(points.reduce((sum,p) => sum + p.z, 0) / points.length) };
};

export function nextAction(app: GameApp): Action {
  const vm = app.getSnapshot(), sim = app.simulation, pool = app.pool;
  const { water, terrain, guests } = content.balance;
  const dig = (tile: Tile) => ({ type: 'Dig' as const, tile, depthM: terrain.digRateM3PerMinute });
  if (!vm.springFlowLPerMinute) return {
    label: '探挖泉眼', destination: spring, command: dig(spring),
    hint: '沿石圈向下挖 · 已挖 ' + Math.abs(sim.terrain.heightAt(spring) ?? 0).toFixed(2) + ' 米',
  };
  if (!pool) {
    if ((sim.terrain.heightAt(starter) ?? 0) > -water.poolTargetDepthM) {
      return { label: '开挖试浴池', destination: starter, command: dig(starter), hint: '向下挖到半米深，或按 V 自由画池' };
    }
    return { label: '砌好池岸', destination: starter, command: { type: 'CreatePool', vertices: square(starter) }, hint: '一平方米的试浴池 · 可盛 500 升' };
  }
  if (pool.solidWaste || pool.quality < guests.minimumQuality || pool.dirtyLoad >= 1 && !vm.staffCount) return {
    label: pool.solidWaste ? '捞掉污物' : '刷洗池壁', destination: centerTile(app),
    hint: '污物 ' + pool.solidWaste + ' 处 · 水质 ' + pool.quality.toFixed(1),
    command: { type:'Clean', poolId: pool.id, load: content.items.items.find(i => i.id === 'brush')!.cleanLoadPerMinute! },
  };
  if (app.bucketL > 0) return {
    label: '倒入汤池', destination: centerTile(app), hint: '木桶里有 ' + app.bucketL + ' 升温泉水',
    command: { type: 'Pour', poolId: pool.id, bucketId, amountL: app.bucketL },
  };
  if (pool.volumeL < app.minimumL + 1 && !sim.automationReady(pool.id)) return {
    label: '到泉边打水', destination: spring, hint: '每桶 ' + water.bucketCapacityL + ' 升 · 预留少许渗漏余量',
    command: { type: 'FillBucket', sourceId, bucketId, maxL: water.bucketCapacityL },
  };
  if (vm.statusText !== '营业中') return {
    label: '开门迎客', command: { type:'OpenFrontDesk', open: true }, hint: '准备妥当，首位灵客将在开门后 18 分钟抵达',
  };
  if (!vm.staffCount && (vm.revenueMon ?? 0) >= content.staff.roles[0].unlockRevenueMon) return {
    label: '雇用清扫灵', command: { type:'Hire', roleId:'cleaner' }, hint: '雇佣费 ' + content.staff.roles[0].hireCostMon + ' mon',
  };
  if (vm.staffCount && !sim.automationReady(pool.id)) {
    const tiles = routeTo(centerTile(app));
    return { label: '安装泵和管线', destination: centerTile(app), hint: tiles.length + ' 格 · 共 ' + (tiles.length * content.balance.network.pipeBuildCostMonPerTile + content.balance.network.pumpCostMon) + ' mon',
      command: { type:'ConnectPipe', poolId:pool.id, sourceId, tiles } };
  }
  const openedAt = app.actions.reduce((at,a) => a.command.type === 'OpenFrontDesk' ? a.tick : at, 0);
  const wait = Math.max(0, openedAt + guests.firstOrderMinute - vm.tick);
  return { label: '查看营业账本', command: { type:'SetMode', mode:'ledger' },
    hint: wait ? '首位灵客还有 ' + wait + ' 分钟到达' : '正在泡汤 ' + vm.guestCount + ' 位 · 已收入 ' + vm.revenueMon + ' mon' };
}
