import { BadRequestException } from '@nestjs/common';

export interface FeedingPrices {
  breakfast: number;
  lunch: number;
}

export interface FeedingPaymentCell {
  paid_on: string;
  months: number;
  expires_on?: string;
  kind?: 'full' | 'partial';
  unit_price?: number;
  full_amount?: number;
  amount_paid?: number;
  balance?: number;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const FEEDING_MONTH = /^(?:[1-4]|\d{4}-\d{2})[BL]$/;
const TRANSPORT_MONTH = /^(?:[1-4]|\d{4}-\d{2})$/;

export type FeedingPlan = 'both' | 'breakfast' | 'lunch';

/** Nursery levels are N1–N3, or a name that starts with Nursery, KG, Baby, Middle, or Top. */
export function isNurseryLevel(name: string | null | undefined): boolean {
  const compact = String(name ?? '').toUpperCase().replace(/\s+/g, '');
  return /^(N\d|NURSERY|KG|BABY|MIDDLE|TOP)/.test(compact);
}

/** P1 is the nursery-to-primary first grade. Names in the school are "P1". */
export function isP1Level(name: string | null | undefined): boolean {
  const compact = String(name ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  return compact === 'P1' || compact === 'PRIMARY 1' || compact === 'PRIMARY1';
}

/**
 * Which meals this pupil takes.
 * Nursery never takes lunch. P1 always takes breakfast, and lunch only when chosen.
 * Anyone else with no recorded choice takes both, which is how the grid worked before.
 */
export function feedingPlanFor(levelName: string | null | undefined, stored: string | null | undefined): FeedingPlan {
  if (isNurseryLevel(levelName)) return 'breakfast';
  if (stored === 'breakfast' || stored === 'lunch' || stored === 'both') {
    if (isP1Level(levelName) && stored === 'lunch') return 'breakfast';
    return stored;
  }
  if (isP1Level(levelName)) return 'breakfast';
  return 'both';
}

export function planAllowsMeal(plan: FeedingPlan, meal: 'breakfast' | 'lunch'): boolean {
  if (meal === 'breakfast') return plan !== 'lunch';
  return plan !== 'breakfast';
}

const MONTH_NAMES = ['', '1st', '2nd', '3rd', '4th'];

/** Months a recorded tick still covers, counting forward from the month that was ticked. */
export function coveredTermMonths(
  payments: Record<string, any> | null | undefined,
  meal: 'B' | 'L',
  today: string,
): number[] {
  const covered = new Set<number>();
  for (let month = 1; month <= 4; month++) {
    const cell = payments?.[`${month}${meal}`];
    if (!cell?.expires_on || String(cell.expires_on) < today) continue;
    const span = Math.min(4, Math.max(1, Number(cell.months) || 1));
    for (let step = 0; step < span && month + step <= 4; step++) covered.add(month + step);
  }
  return [...covered].sort((a, b) => a - b);
}

/** Term months of this meal that are not covered today. */
export function dueTermMonths(
  payments: Record<string, any> | null | undefined,
  meal: 'B' | 'L',
  today: string,
): number[] {
  const covered = new Set(coveredTermMonths(payments, meal, today));
  const due: number[] = [];
  for (let month = 1; month <= 4; month++) if (!covered.has(month)) due.push(month);
  return due;
}

/** The term months a single expiring tick was paying for. */
export function monthsOnCell(key: string, months: number): number[] {
  const start = Number(String(key).replace(/[BL]$/, ''));
  if (!(start >= 1 && start <= 4)) return [];
  const span = Math.min(4, Math.max(1, Number(months) || 1));
  const out: number[] = [];
  for (let step = 0; step < span && start + step <= 4; step++) out.push(start + step);
  return out;
}

export function describeDueMonths(months: number[]): { months_due: number; months_label: string } {
  const unique = [...new Set(months.filter((n) => n >= 1 && n <= 4))].sort((a, b) => a - b);
  const count = unique.length;
  if (!count) return { months_due: 0, months_label: 'No months due' };
  const names = unique.map((n) => MONTH_NAMES[n]);
  const list = names.length === 1
    ? `${names[0]} month`
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} month`;
  return {
    months_due: count,
    months_label: `${count} month${count === 1 ? '' : 's'} · ${list}`,
  };
}

/** Breakfast counts as paid while any breakfast month still covers today. Lunch is separate. */
export function breakfastCoversToday(payments: Record<string, any> | null | undefined, today: string): boolean {
  return Object.entries(payments ?? {}).some(([key, cell]) => {
    if (!/^(?:[1-4]|\d{4}-\d{2})B$/.test(key)) return false;
    const expires = cell?.expires_on;
    return typeof expires === 'string' && expires >= today;
  });
}

function pickCells(bucket: unknown, pattern: RegExp): Record<string, any> {
  if (!bucket || typeof bucket !== 'object') return {};
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(bucket as Record<string, any>)) {
    if (pattern.test(key) && value && typeof value === 'object') out[key] = value;
  }
  return out;
}

function monthCells(bucket: unknown): Record<string, any> {
  return pickCells(bucket, FEEDING_MONTH);
}

/**
 * Feeding months are kept per term. The grid the accountant sees is only the
 * term that is open now. Ticks from a closed term stay in `payments.terms`
 * and are not copied forward. Untied ticks from before terms were stored
 * belong to the open term until the next save files them there.
 */
export function feedingCellsForTerm(raw: unknown, termId: number | null): Record<string, any> {
  if (termId == null) return {};
  const payments = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const nested = payments.terms && typeof payments.terms === 'object'
    ? (payments.terms as Record<string, any>)
    : null;
  const filed = nested ? monthCells(nested[String(termId)]) : {};
  if (Object.keys(filed).length) return filed;
  if (nested && Object.keys(nested).length) return {};
  return monthCells(payments);
}

/** Transport months follow the same term filing as feeding. Old flat keys belong to the open term. */
export function transportCellsForTerm(raw: unknown, termId: number | null): Record<string, any> {
  if (termId == null) return {};
  const payments = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const nested = payments.terms && typeof payments.terms === 'object'
    ? (payments.terms as Record<string, any>)
    : null;
  const filed = nested ? pickCells(nested[String(termId)], TRANSPORT_MONTH) : {};
  if (Object.keys(filed).length) return filed;
  if (nested && Object.keys(nested).length) return {};
  return pickCells(payments, TRANSPORT_MONTH);
}

/** Keep every term's grid and replace only the open term with the cells just saved. */
export function withFeedingTerm(existing: unknown, termId: number, cells: Record<string, any>): { terms: Record<string, any> } {
  const payments = existing && typeof existing === 'object' ? (existing as Record<string, any>) : {};
  const previous = payments.terms && typeof payments.terms === 'object' ? payments.terms : {};
  return { terms: { ...previous, [String(termId)]: cells } };
}

function mealOf(key: string): 'breakfast' | 'lunch' {
  return key.endsWith('B') ? 'breakfast' : 'lunch';
}

/**
 * Turn one feeding grid cell into the shape we store.
 *
 * A cell that already carries unit_price keeps that snapshot, so changing the
 * school price later does not rewrite payments already recorded. A new tick
 * (no snapshot) loads the current breakfast or lunch price times the months.
 * Legacy ticks from before money existed are left as date-only cells.
 */
export function normalizeFeedingCell(
  key: string,
  raw: any,
  prices: FeedingPrices,
): FeedingPaymentCell {
  if (!raw || typeof raw !== 'object' || !raw.paid_on) {
    throw new BadRequestException('Each feeding payment needs a date.');
  }

  const months = Number(raw.months ?? 1);
  if (!Number.isInteger(months) || months < 1 || months > 4) {
    throw new BadRequestException('Duration must be between 1 and 4 months.');
  }

  const base: FeedingPaymentCell = {
    paid_on: String(raw.paid_on),
    months,
    expires_on: raw.expires_on ? String(raw.expires_on) : undefined,
  };

  const legacy = raw.kind !== 'full' && raw.kind !== 'partial';
  if (legacy) return base;

  const meal = mealOf(key);
  let unit: number;
  let full: number;
  const hasSnapshot = raw.unit_price != null && raw.full_amount != null;

  if (hasSnapshot) {
    unit = roundMoney(Number(raw.unit_price));
    full = roundMoney(Number(raw.full_amount));
    if (!(unit > 0) || full !== roundMoney(unit * months)) {
      throw new BadRequestException('This payment does not match its meal price.');
    }
  } else {
    unit = roundMoney(Number(meal === 'breakfast' ? prices.breakfast : prices.lunch));
    if (!(unit > 0)) {
      throw new BadRequestException(`Set the ${meal} price before recording a payment.`);
    }
    full = roundMoney(unit * months);
  }

  if (raw.kind === 'full') {
    return {
      ...base,
      kind: 'full',
      unit_price: unit,
      full_amount: full,
      amount_paid: full,
      balance: 0,
    };
  }

  const paid = roundMoney(Number(raw.amount_paid));
  if (!Number.isFinite(paid) || paid <= 0) {
    throw new BadRequestException('Enter the amount paid.');
  }
  if (paid > full) {
    throw new BadRequestException(`Amount paid cannot exceed the full payment of ${full}.`);
  }

  if (paid === full) {
    return {
      ...base,
      kind: 'full',
      unit_price: unit,
      full_amount: full,
      amount_paid: full,
      balance: 0,
    };
  }

  return {
    ...base,
    kind: 'partial',
    unit_price: unit,
    full_amount: full,
    amount_paid: paid,
    balance: roundMoney(full - paid),
  };
}
