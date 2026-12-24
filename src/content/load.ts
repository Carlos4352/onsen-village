import balance from '../../data/balance.json';
import items from '../../data/items.json';
import scenario from '../../data/scenario.json';
import staff from '../../data/staff.json';

export const content = { balance, items, scenario, staff } as const;

export function validateContent(): void {
  if (balance.schemaVersion !== 1 || items.schemaVersion !== 1 || scenario.schemaVersion !== 1 || staff.schemaVersion !== 1) {
    throw new Error('策划数据版本不匹配');
  }
  if (balance.water.bucketCapacityL !== items.items.find((item) => item.id === 'bucket')?.capacityL) {
    throw new Error('木桶容量与平衡表不一致');
  }
  if (balance.network.pipeMaxFlowLPerMinute !== items.items.find((item) => item.id === 'pipe')?.maxFlowLPerMinute) {
    throw new Error('管线流量与平衡表不一致');
  }
}
