import coast from '../../data/coast.json';
import balance from '../../data/balance.json';

// Square-specific tables. Editing the original island must not change replay here.
export const coastConfig = { coast, balance, layout: 'square' } as const;

export function validateContent(): void {
  if (coast.schemaVersion !== 1 || balance.schemaVersion !== 1) throw Error('叠翠岛数据版本不匹配');
  if (!Number.isFinite(balance.player.interactionRangeM) || balance.player.interactionRangeM <= 0)
    throw Error('现场操作距离必须大于零');
  if (!(balance.simulation.realSecondsPerGameMinute > 0) || balance.simulation.tickMinutes !== 1)
    throw Error('模拟时间设置无效');
  if (!Number.isSafeInteger(coast.bucketStepL) || coast.bucketStepL <= 0)
    throw Error('方格木桶容量步长无效');
}
