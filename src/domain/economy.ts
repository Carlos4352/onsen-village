import type { EconomySnapshot, Result } from '../ports/types';
import { err, ok } from './types';

export type EconomyError = 'INSUFFICIENT_CASH' | 'INVALID_AMOUNT' | 'LOCKED' | 'UNKNOWN_ROLE';
export interface StaffRole { id: string; hireCostMon: number; wageMonPerMinute: number; unlockRevenueMon: number; cleanLoadPerMinute?: number }
export class Economy {
  private cash: number;
  private revenue = 0;
  private expenses = 0;
  private readonly staff: { id: string; roleId: string; active: boolean }[] = [];
  private nextStaff = 1;
  private readonly unlocked = new Set<string>(['dig', 'first_guest']);
  constructor(openingCash: number, private readonly roles: readonly StaffRole[], private readonly stageGates: readonly { id: string; revenueGateMon: number }[], private readonly maxDebtMon = 0) { this.cash = openingCash; }
  transact(deltaMon: number, _reason: string): Result<EconomySnapshot, EconomyError> {
    if (!Number.isFinite(deltaMon) || deltaMon === 0) return err('INVALID_AMOUNT');
    if (deltaMon < 0 && this.cash + deltaMon < -this.maxDebtMon) return err('INSUFFICIENT_CASH');
    this.cash += deltaMon;
    if (deltaMon > 0) this.revenue += deltaMon; else this.expenses -= deltaMon;
    for (const stage of this.stageGates) if (this.revenue >= stage.revenueGateMon) this.unlocked.add(stage.id);
    return ok(this.snapshot());
  }
  hire(roleId: string): Result<{ staffId: string }, EconomyError> {
    const role = this.roles.find(r => r.id === roleId);
    if (!role) return err('UNKNOWN_ROLE');
    if (this.revenue < role.unlockRevenueMon) return err('LOCKED');
    if (this.cash < role.hireCostMon) return err('INSUFFICIENT_CASH');
    this.cash -= role.hireCostMon; this.expenses += role.hireCostMon;
    const staffId = `staff_${this.nextStaff++}`;
    this.staff.push({ id: staffId, roleId, active: true });
    return ok({ staffId });
  }
  chargeWages(minutes: number): void {
    for (const member of this.staff) {
      const role = this.roles.find(r => r.id === member.roleId)!;
      if (!member.active || minutes <= 0) continue;
      const wage = role.wageMonPerMinute * minutes;
      if (this.cash + this.maxDebtMon + 1e-9 >= wage) { this.cash -= wage; this.expenses += wage; }
      else member.active = false;
    }
  }
  snapshot(): EconomySnapshot { return { schemaVersion: 1, cashMon: this.cash, cumulativeRevenueMon: this.revenue, }; }
  detailedSnapshot() { return { schemaVersion: 1 as const, cashMon: this.cash, lifetimeRevenueMon: this.revenue, expensesMon: this.expenses, unlocked: [...this.unlocked].sort(), staff: this.staff.map(s => ({ ...s })) }; }
}
