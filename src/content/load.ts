import { scenarioIssues } from '../domain/scenario';
import coast from '../../data/coast.json';
import balance from '../../data/balance.json';
import maintenance from '../../data/maintenance.json';
import items from '../../data/items.json';
import scenario from '../../data/scenario.json';
import staff from '../../data/staff.json';

export const coastConfig = {coast, balance} as const;
/** Both the playable island and the independent survey use this parcel layout. */
export const terraceConfig = {coast:{...coast,grid:{...coast.grid,quality:'pole-aware-v1'}},balance,careUpgrade:maintenance} as const;
/** High-relief playtest rules. Other scenarios retain their v3 journal semantics. */
export const maintenanceConfig={...terraceConfig,maintenance} as const;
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
  const issues = scenarioIssues(content);
  if (issues.length) throw new Error('策划数据不一致 — ' + issues.join('，'));
  if (!(balance.simulation.realSecondsPerGameMinute > 0) || balance.simulation.tickMinutes !== 1) {
    throw new Error('模拟时间设置无效');
  }
}
