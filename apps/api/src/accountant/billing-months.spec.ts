import { describeDueMonths, mergeTermCells, monthsInTerm, presentForGrid, unpaidOpenedMonths } from './billing-months';

const term = monthsInTerm('2026-09-08', '2026-12-07');

describe('months in the open term', () => {
  it('includes every month the term touches, including a short December', () => {
    expect(term.map((item) => item.name)).toEqual(['September', 'October', 'November', 'December']);
    expect(monthsInTerm('2026-01-06', '2026-03-20').map((item) => item.name)).toEqual(['January', 'February', 'March']);
  });

  it('shows an old first-month payment on September and does not charge a closed December', () => {
    const opened = term.filter((item) => item.name !== 'December');
    const grid = presentForGrid(
      { '1B': { paid_on: '2026-09-07', months: 1, expires_on: '2026-10-07' }, '4B': { paid_on: '2026-12-07', months: 1, expires_on: '2027-01-07' } },
      term,
      opened,
      'feeding',
      '2026-09-20',
    );
    expect(grid['2026-09B']?.paid_on).toBe('2026-09-07');
    expect(grid['2026-12B']).toBeUndefined();
    expect(unpaidOpenedMonths(
      { '1B': { paid_on: '2026-09-07', months: 1, expires_on: '2026-10-07' } },
      term,
      opened,
      'B',
      '2026-09-20',
    ).map((item) => item.name)).toEqual(['October', 'November']);
  });

  it('keeps a payment that already covered later months from being charged again', () => {
    const grid = presentForGrid(
      { '1B': { paid_on: '2026-09-07', months: 3, expires_on: '2026-12-07' } },
      term,
      term.slice(0, 3),
      'feeding',
      '2026-10-01',
    );
    expect(grid['2026-10B']?.covered_by).toBe('September');
    expect(grid['2026-11B']?.covered_by).toBe('September');
    expect(unpaidOpenedMonths(
      { '1B': { paid_on: '2026-09-07', months: 3, expires_on: '2026-12-07' } },
      term,
      term.slice(0, 3),
      'B',
      '2026-10-01',
    )).toEqual([]);
  });

  it('names the opened months that are due and keeps a closed month\'s old payment', () => {
    expect(describeDueMonths(['October', 'November'])).toEqual({
      months_due: 2,
      months_label: '2 months · October and November',
    });
    const merged = mergeTermCells(
      { '4B': { paid_on: '2026-12-01', months: 1 }, '1B': { paid_on: '2026-09-07', months: 1 } },
      { '2026-09B': { paid_on: '2026-09-07', months: 1, expires_on: '2026-10-07' } },
      term,
      new Set(['2026-09', '2026-10', '2026-11']),
      'feeding',
    );
    expect(merged['4B']?.paid_on).toBe('2026-12-01');
    expect(merged['1B']).toBeUndefined();
    expect(merged['2026-09B']?.expires_on).toBe('2026-10-07');
  });
});
