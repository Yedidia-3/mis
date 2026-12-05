import { BadRequestException } from '@nestjs/common';
import { breakfastCoversToday, describeDueMonths, dueTermMonths, feedingCellsForTerm, feedingPlanFor, isNurseryLevel, isP1Level, monthsOnCell, normalizeFeedingCell, planAllowsMeal, withFeedingTerm } from './feeding-payment';

const prices = { breakfast: 15000, lunch: 20000 };

describe('normalizeFeedingCell', () => {
  const dated = { paid_on: '2026-10-11', expires_on: '2026-11-11' };

  it('loads the breakfast price for a full B tick', () => {
    expect(normalizeFeedingCell('1B', { ...dated, months: 1, kind: 'full' }, prices)).toEqual({
      paid_on: '2026-10-11',
      months: 1,
      expires_on: '2026-11-11',
      kind: 'full',
      unit_price: 15000,
      full_amount: 15000,
      amount_paid: 15000,
      balance: 0,
    });
  });

  it('loads the lunch price times the selected months', () => {
    const cell = normalizeFeedingCell('2L', { ...dated, months: 2, kind: 'full' }, prices);
    expect(cell.unit_price).toBe(20000);
    expect(cell.full_amount).toBe(40000);
    expect(cell.amount_paid).toBe(40000);
    expect(cell.balance).toBe(0);
  });

  it('records a partial payment and the amount left', () => {
    const cell = normalizeFeedingCell('1B', { ...dated, months: 1, kind: 'partial', amount_paid: 6000 }, prices);
    expect(cell.kind).toBe('partial');
    expect(cell.amount_paid).toBe(6000);
    expect(cell.balance).toBe(9000);
  });

  it('rejects an amount above the full payment', () => {
    expect(() =>
      normalizeFeedingCell('1L', { ...dated, months: 1, kind: 'partial', amount_paid: 20001 }, prices),
    ).toThrow(BadRequestException);
  });

  it('treats a partial that covers the full amount as full', () => {
    const cell = normalizeFeedingCell('1L', { ...dated, months: 1, kind: 'partial', amount_paid: 20000 }, prices);
    expect(cell.kind).toBe('full');
    expect(cell.balance).toBe(0);
  });

  it('refuses a new tick when that meal has no price', () => {
    expect(() =>
      normalizeFeedingCell('1B', { ...dated, months: 1, kind: 'full' }, { breakfast: 0, lunch: 20000 }),
    ).toThrow(/breakfast price/);
  });

  it('keeps a recorded snapshot when the school price later changes', () => {
    const cell = normalizeFeedingCell(
      '1B',
      { ...dated, months: 1, kind: 'partial', amount_paid: 4000, unit_price: 10000, full_amount: 10000 },
      prices,
    );
    expect(cell.full_amount).toBe(10000);
    expect(cell.balance).toBe(6000);
  });

  it('shows untied ticks only while this term is the first one filed', () => {
    const legacy = { '1B': { paid_on: '2026-10-07', months: 1, expires_on: '2026-11-07' } };
    expect(feedingCellsForTerm(legacy, 4)).toEqual(legacy);
    expect(feedingCellsForTerm(legacy, null)).toEqual({});
  });

  it('returns only the open term once any term has been filed', () => {
    const stored = withFeedingTerm({ '1B': { paid_on: '2026-01-07' } }, 4, {
      '2L': { paid_on: '2026-10-07', months: 1 },
    });
    expect(feedingCellsForTerm(stored, 4)).toEqual({ '2L': { paid_on: '2026-10-07', months: 1 } });
    expect(feedingCellsForTerm(stored, 5)).toEqual({});
    expect(feedingCellsForTerm(withFeedingTerm(stored, 5, { '1B': { paid_on: '2027-01-07', months: 1 } }), 4)['2L']).toBeTruthy();
  });

  it('keeps nursery on breakfast only and lets other pupils record one meal or both', () => {
    expect(isNurseryLevel('N1')).toBe(true);
    expect(isNurseryLevel('Nursery')).toBe(true);
    expect(isNurseryLevel('Top')).toBe(true);
    expect(feedingPlanFor('N2', 'both')).toBe('breakfast');
    expect(feedingPlanFor('P1', null)).toBe('breakfast');
    expect(feedingPlanFor('P1', 'lunch')).toBe('breakfast');
    expect(feedingPlanFor('P1', 'both')).toBe('both');
    expect(feedingPlanFor('P4', null)).toBe('both');
    expect(feedingPlanFor('P4', 'lunch')).toBe('lunch');
    expect(planAllowsMeal('breakfast', 'lunch')).toBe(false);
    expect(planAllowsMeal('lunch', 'breakfast')).toBe(false);
    expect(planAllowsMeal('both', 'lunch')).toBe(true);
  });

  it('names the months and the count that are still due', () => {
    expect(monthsOnCell('1B', 3)).toEqual([1, 2, 3]);
    expect(describeDueMonths([1, 2, 3])).toEqual({
      months_due: 3,
      months_label: '3 months · 1st, 2nd and 3rd month',
    });
    const today = '2026-12-05';
    expect(dueTermMonths({ '1B': { expires_on: '2026-12-20', months: 2 } }, 'B', today)).toEqual([3, 4]);
    expect(dueTermMonths({}, 'L', today)).toEqual([1, 2, 3, 4]);
  });

  it('treats P1 breakfast as paid only while a breakfast month still covers today', () => {
    expect(isP1Level('P1')).toBe(true);
    expect(isP1Level('p1')).toBe(true);
    expect(isP1Level('P2')).toBe(false);
    const today = '2026-12-05';
    expect(breakfastCoversToday({ '1B': { expires_on: '2026-12-05' } }, today)).toBe(true);
    expect(breakfastCoversToday({ '2L': { expires_on: '2027-01-05' } }, today)).toBe(false);
    expect(breakfastCoversToday({ '1B': { expires_on: '2026-12-04' } }, today)).toBe(false);
  });

  it('leaves older ticks that have no payment kind unchanged', () => {
    expect(normalizeFeedingCell('3B', { ...dated, months: 1 }, prices)).toEqual({
      paid_on: '2026-10-11',
      months: 1,
      expires_on: '2026-11-11',
    });
  });
});
