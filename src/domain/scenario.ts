import type { BalanceConfig, GameConfig } from './types';

export const minimumWaterL = (areaM2: number, balance: BalanceConfig) =>
  areaM2 * balance.water.poolMinimumGuestDepthM * 1000;

/** Round up the unlined pool's losses until the first arrival. Opening itself needs no reserve. */
export function suggestedWaterL(areaM2: number, balance: BalanceConfig) {
  const seepage = balance.terrain.wallLeakBaseLPerM2PerMinute * balance.terrain.unlinedLeakMultiplier;
  const loss = areaM2 * (seepage + balance.water.evaporationLPerM2PerMinute);
  return minimumWaterL(areaM2, balance) + Math.ceil(loss * balance.guests.firstOrderMinute);
}

/** Check the default single-pool route only. A player may draw a pool anywhere. */
export function scenarioIssues({ balance, scenario, staff, items }: GameConfig): string[] {
  const issues: string[] = [];
  const { springTile, starterPool: pool, firstOrder: order, firstAutomation: automation, reproducibleRun: run } = scenario;
  const { terrain, guests, network, water } = balance;
  const { expected, steps } = run;
  const check = (field: string, actual: unknown, target: unknown) => {
    if (actual !== target) issues.push(field + ' ' + actual + ' ≠ ' + target);
  };
  const minimum = minimumWaterL(pool.areaM2, balance);
  check('starterPool.areaM2', pool.areaM2, terrain.tileSizeM ** 2);
  check('starterPool.depthM', pool.depthM, water.poolTargetDepthM);
  check('starterPool.volumeL', pool.volumeL, pool.areaM2 * pool.depthM * 1000);
  check('firstOrder.poolVolumeL', order.requires.poolVolumeL, minimum);
  check('firstOrder.waterQualityAtLeast', order.requires.waterQualityAtLeast, guests.minimumQuality);
  check('firstOrder.frontDeskOpen', order.requires.frontDeskOpen, true);
  check('starterPool.minimumBucketsWithoutLoss', pool.minimumBucketsWithoutLoss, Math.ceil(minimum / water.bucketCapacityL));
  check('starterPool.recommendedBuckets', pool.recommendedBuckets, Math.ceil(suggestedWaterL(pool.areaM2, balance) / water.bucketCapacityL));
  check('firstOrder.minute', order.minute, guests.firstOrderMinute);
  check('firstOrder.priceMon', order.priceMon, guests.basePriceMon);
  check('firstOrder.bathDurationMinutes', order.bathDurationMinutes, guests.bathDurationMinutes);
  check('firstOrder.arrivalIntervalMinutes', order.arrivalIntervalMinutes, guests.arrivalIntervalMinutes);

  const dx = Math.abs(springTile.i - pool.tile.i), dz = Math.abs(springTile.j - pool.tile.j);
  const nearestBankM = Math.hypot(Math.max(dx - .5, 0), Math.max(dz - .5, 0)) * terrain.tileSizeM;
  if (![springTile.i, springTile.j, pool.tile.i, pool.tile.j].every(Number.isInteger) ||
      nearestBankM <= 2 * balance.player.interactionRangeM) issues.push('starterPool.tile 操作范围相交或格坐标无效');
  const purchase = automation.recommendedPurchase, role = automation.recommendedStaff;
  const tiles = dx + dz + 1;
  const pipesMon = tiles * network.pipeBuildCostMonPerTile, totalMon = pipesMon + network.pumpCostMon;
  check('purchase.pipesTiles', purchase.pipesTiles, tiles);
  check('purchase.pipeCostMon', purchase.pipeCostMon, pipesMon);
  check('purchase.costMon', purchase.costMon, network.pumpCostMon);
  check('purchase.totalMon', purchase.totalMon, totalMon);
  check('items.pump.costMon', items.items.find(i => i.id === purchase.item)?.costMon, network.pumpCostMon);
  check('items.pipe.costMon', items.items.find(i => i.id === 'pipe')?.costMon, network.pipeBuildCostMonPerTile);
  const cleaner = staff.roles.find(r => r.id === role.role);
  check('cleaner.hireCostMon', role.hireCostMon, balance.staff.hireCostMon);
  check('cleaner.wageMonPerMinute', role.wageMonPerMinute, balance.staff.wageMonPerMinute);
  check('staff.hireCostMon', cleaner?.hireCostMon, role.hireCostMon);
  check('staff.wageMonPerMinute', cleaner?.wageMonPerMinute, role.wageMonPerMinute);
  check('staff.cleanLoadPerMinute', cleaner?.cleanLoadPerMinute, balance.staff.cleanerCleanLoadPerMinute);
  const gate = balance.staff.unlockRevenueMon;
  check('staff.unlockRevenueMon', cleaner?.unlockRevenueMon, gate);
  check('firstAutomation.unlockRevenueMon', automation.unlockRevenueMon, gate);
  for (const id of ['hire_cleaner', 'pipe_network']) {
    check(id + '.revenueGateMon', balance.progression.stages.find(s => s.id === id)?.revenueGateMon, gate);
  }

  const firstPaid = guests.firstOrderMinute + guests.bathDurationMinutes;
  const count = Math.ceil(gate / guests.basePriceMon);
  const unlocked = firstPaid + (count - 1) * guests.arrivalIntervalMinutes;
  const delivery = unlocked + balance.simulation.tickMinutes;
  const cash = balance.simulation.openingCash + count * guests.basePriceMon - role.hireCostMon - totalMon;
  if (cash < 0) issues.push('首轮累计收入不足以雇工和接管');
  check('clockOrigin', run.clockOrigin, 'frontDeskOpened');
  check('firstAutomation.targetMinute', automation.targetMinute, unlocked);
  check('expected.firstOrderMinute', expected.firstOrderMinute, guests.firstOrderMinute);
  check('expected.firstPaidCompletionMinute', expected.firstPaidCompletionMinute, firstPaid);
  check('expected.revenueGateMinute', expected.revenueGateMinute, unlocked);
  check('expected.firstAutomationMinute', expected.firstAutomationMinute, unlocked);
  check('expected.firstDeliveryMinute', expected.firstDeliveryMinute, delivery);
  check('expected.minCashToBuyPumpAndPipeMon', expected.minCashToBuyPumpAndPipeMon, totalMon);
  check('expected.cashAfterInstallationMon', expected.cashAfterInstallationMon, cash);
  const payments = steps.filter(step => step.action === 'payment');
  check('steps.payment.count', payments.length, count);
  payments.forEach((step, i) => {
    check('payment.atMinute', step.atMinute, firstPaid + i * guests.arrivalIntervalMinutes);
    check('payment.revenueMon', step.revenueMon, (i + 1) * guests.basePriceMon);
  });
  for (const [action, minute] of Object.entries({open: 0, firstArrival: guests.firstOrderMinute,
    cleanHireAndConnect: unlocked, firstDelivery: delivery})) {
    check('steps.' + action, steps.find(s => s.action === action)?.atMinute, minute);
  }
  return issues;
}
