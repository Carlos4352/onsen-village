import balance from '../../data/balance.json';
import items from '../../data/items.json';
import scenario from '../../data/scenario.json';
import staff from '../../data/staff.json';

export const content = { balance, items, scenario, staff } as const;

export function validateContent(): void {
  if (!Number.isFinite(balance.player.interactionRangeM) || balance.player.interactionRangeM <= 0) {
    throw new Error('现场操作距离必须大于零');
  }
  if (balance.schemaVersion !== 1 || items.schemaVersion !== 1 || scenario.schemaVersion !== 1 || staff.schemaVersion !== 1) {
    throw new Error('策划数据版本不匹配');
  }
  if (balance.water.bucketCapacityL !== items.items.find((item) => item.id === 'bucket')?.capacityL) {
    throw new Error('木桶容量与平衡表不一致');
  }
  if (balance.network.pipeMaxFlowLPerMinute !== items.items.find((item) => item.id === 'pipe')?.maxFlowLPerMinute) {
    throw new Error('管线流量与平衡表不一致');
  }
  const cleaner = staff.roles.find(role => role.id === 'cleaner');
  if (!cleaner || cleaner.hireCostMon !== balance.staff.hireCostMon ||
      cleaner.wageMonPerMinute !== balance.staff.wageMonPerMinute ||
      cleaner.unlockRevenueMon !== scenario.firstAutomation.unlockRevenueMon) {
    throw new Error('清扫灵的价格、工资或解锁收入不一致');
  }
  const { starterPool, firstOrder, firstAutomation } = scenario;
  const purchase = firstAutomation.recommendedPurchase;
  if (starterPool.volumeL !== starterPool.areaM2 * starterPool.depthM * 1000 ||
      firstOrder.priceMon !== balance.guests.basePriceMon ||
      firstOrder.bathDurationMinutes !== balance.guests.bathDurationMinutes ||
      firstOrder.minute !== balance.guests.firstOrderMinute ||
      purchase.totalMon !== balance.network.pumpCostMon + purchase.pipesTiles * balance.network.pipeBuildCostMonPerTile) {
    throw new Error('试浴池、首单或管线采购配置不一致');
  }
  if (!(balance.simulation.realSecondsPerGameMinute > 0) || balance.simulation.tickMinutes !== 1) {
    throw new Error('模拟时间设置无效');
  }
}
