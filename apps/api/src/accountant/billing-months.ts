/**
 * Billing months follow the term the dean opened. A term that runs
 * 8 September–7 December contains September, October, November and December.
 * The accountant opens only the months pupils are still taking. A month left
 * closed, such as December when classes stop on the 7th, is not charged.
 */

export interface CalendarMonth {
  year: number;
  month: number;
  key: string;
  name: string;
}

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function monthName(month: number): string {
  return MONTH_NAMES[month] ?? '';
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function asDateOnly(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

/** Every calendar month that overlaps the term, inclusive of the start and end months. */
export function monthsInTerm(startDate: unknown, endDate: unknown): CalendarMonth[] {
  const start = asDateOnly(startDate);
  const end = asDateOnly(endDate);
  if (!start || !end || end < start) return [];
  const startYear = Number(start.slice(0, 4));
  const startMonth = Number(start.slice(5, 7));
  const endYear = Number(end.slice(0, 4));
  const endMonth = Number(end.slice(5, 7));
  const out: CalendarMonth[] = [];
  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    out.push({ year, month, key: monthKey(year, month), name: monthName(month) });
    month += 1;
    if (month === 13) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

function isFeedingLegacy(key: string): boolean {
  return /^[1-4][BL]$/.test(key);
}

function isFeedingCalendar(key: string): boolean {
  return /^\d{4}-\d{2}[BL]$/.test(key);
}

function isTransportLegacy(key: string): boolean {
  return /^[1-4]$/.test(key);
}

function isTransportCalendar(key: string): boolean {
  return /^\d{4}-\d{2}$/.test(key);
}

/** Map a stored key onto YYYY-MM plus its meal suffix, using the term's month order for old 1–4 ticks. */
export function canonicalKey(
  key: string,
  calendar: CalendarMonth[],
  kind: 'feeding' | 'transport',
): string | null {
  const known = new Set(calendar.map((item) => item.key));
  if (kind === 'feeding') {
    if (isFeedingCalendar(key) && known.has(key.slice(0, 7))) return key;
    if (!isFeedingLegacy(key)) return null;
    const slot = calendar[Number(key[0]) - 1];
    return slot ? `${slot.key}${key[1]}` : null;
  }
  if (isTransportCalendar(key) && known.has(key)) return key;
  if (!isTransportLegacy(key)) return null;
  const slot = calendar[Number(key) - 1];
  return slot ? slot.key : null;
}

/** Show old "month 1" ticks on the first month of this term, without dropping a real calendar key. */
export function remapToCalendar(
  cells: Record<string, any> | null | undefined,
  calendar: CalendarMonth[],
  kind: 'feeding' | 'transport',
): Record<string, any> {
  const out: Record<string, any> = {};
  const entries = Object.entries(cells ?? {});
  for (const [key, value] of entries) {
    const legacy = kind === 'feeding' ? isFeedingLegacy(key) : isTransportLegacy(key);
    if (!legacy || !value || typeof value !== 'object') continue;
    const mapped = canonicalKey(key, calendar, kind);
    if (mapped && !out[mapped]) out[mapped] = value;
  }
  for (const [key, value] of entries) {
    const modern = kind === 'feeding' ? isFeedingCalendar(key) : isTransportCalendar(key);
    if (!modern || !value || typeof value !== 'object') continue;
    const mapped = canonicalKey(key, calendar, kind);
    if (mapped) out[mapped] = value;
  }
  return out;
}

/**
 * Grid for the months the accountant has opened.
 * A payment that already covers several months still fills those later months,
 * marked covered_by, so they are not charged again. New ticks are one month.
 * A tick stays on its months after the old expiry date. That date used to
 * send the same pupil back to the communiqué.
 */
export function presentForGrid(
  cells: Record<string, any> | null | undefined,
  calendar: CalendarMonth[],
  opened: CalendarMonth[],
  kind: 'feeding' | 'transport',
  _today: string,
): Record<string, any> {
  const remapped = remapToCalendar(cells, calendar, kind);
  const openedSet = new Set(opened.map((item) => item.key));
  const indexOf = new Map(calendar.map((item, index) => [item.key, index]));
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(remapped)) {
    const monthKey = key.replace(/[BL]$/, '');
    if (openedSet.has(monthKey)) out[key] = value;
  }
  for (const [key, value] of Object.entries(remapped)) {
    if (!value || typeof value !== 'object' || value.covered_by) continue;
    const span = Math.max(1, Number(value.months) || 1);
    if (span <= 1) continue;
    const monthKey = key.replace(/[BL]$/, '');
    const suffix = key.slice(monthKey.length);
    const start = indexOf.get(monthKey);
    if (start == null) continue;
    for (let step = 1; step < span && start + step < calendar.length; step++) {
      const target = calendar[start + step];
      if (!openedSet.has(target.key)) continue;
      const targetKey = `${target.key}${suffix}`;
      if (out[targetKey]) continue;
      out[targetKey] = { ...value, covered_by: calendar[start].name };
    }
  }
  return out;
}

function coveredIndexes(
  remapped: Record<string, any>,
  calendar: CalendarMonth[],
  suffix: string,
): Set<number> {
  const covered = new Set<number>();
  calendar.forEach((item, index) => {
    const cell = remapped[`${item.key}${suffix}`];
    // A tick is the payment. It covers the months it was recorded for even
    // after expires_on, which used to flag the pupil on the communiqué again.
    if (!cell || cell.covered_by) return;
    if (!cell.paid_on && !cell.expires_on && !cell.kind) return;
    const span = Math.max(1, Number(cell.months) || 1);
    for (let step = 0; step < span && index + step < calendar.length; step++) covered.add(index + step);
  });
  return covered;
}

/** Opened months of this service that have no tick. A ticked month stays paid. */
export function unpaidOpenedMonths(
  cells: Record<string, any> | null | undefined,
  calendar: CalendarMonth[],
  opened: CalendarMonth[],
  suffix: '' | 'B' | 'L',
  _today: string,
): CalendarMonth[] {
  const remapped = remapToCalendar(cells, calendar, suffix ? 'feeding' : 'transport');
  const covered = coveredIndexes(remapped, calendar, suffix);
  const indexOf = new Map(calendar.map((item, index) => [item.key, index]));
  return opened.filter((item) => {
    const index = indexOf.get(item.key);
    return index != null && !covered.has(index);
  });
}

export function spanMonthNames(calendar: CalendarMonth[], monthKey: string, months: number): string[] {
  const start = calendar.findIndex((item) => item.key === monthKey);
  if (start < 0) return [];
  const span = Math.max(1, Number(months) || 1);
  return calendar.slice(start, start + span).map((item) => item.name);
}

/** School payments are recorded on the 7th of the month being paid. */
export function seventhDate(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-07`;
}

export function addCalendarMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1 + months, d ?? 1);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function monthFromPaymentKey(
  key: string,
  calendar: CalendarMonth[],
  kind: 'feeding' | 'transport',
): { year: number; month: number } | null {
  const mapped = canonicalKey(key, calendar, kind);
  const source = mapped
    ?? (kind === 'feeding' && /^\d{4}-\d{2}[BL]$/.test(key) ? key : null)
    ?? (kind === 'transport' && /^\d{4}-\d{2}$/.test(key) ? key : null);
  if (!source) return null;
  const match = /^(\d{4})-(\d{2})/.exec(source);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) };
}

/** Move one tick onto the 7th of its own month. The same object comes back when it is already there. */
export function snapCellToSeventh(
  key: string,
  cell: Record<string, any>,
  calendar: CalendarMonth[],
  kind: 'feeding' | 'transport',
): Record<string, any> {
  if (!cell || cell.covered_by) return cell;
  const found = monthFromPaymentKey(key, calendar, kind);
  if (!found) return cell;
  const months = Math.max(1, Number(cell.months) || 1);
  const paid = seventhDate(found.year, found.month);
  const expires = addCalendarMonths(paid, months);
  if (cell.paid_on === paid && cell.expires_on === expires && Number(cell.months) === months) return cell;
  return { ...cell, paid_on: paid, months, expires_on: expires };
}

function snapBucket(
  bucket: Record<string, any>,
  calendar: CalendarMonth[],
  kind: 'feeding' | 'transport',
): { bucket: Record<string, any>; changed: boolean } {
  let changed = false;
  const out: Record<string, any> = { ...bucket };
  for (const [key, value] of Object.entries(bucket)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    if (!value.paid_on && !value.expires_on && !value.kind) continue;
    const snapped = snapCellToSeventh(key, value, calendar, kind);
    if (snapped !== value) {
      out[key] = snapped;
      changed = true;
    }
  }
  return { bucket: out, changed };
}

/** Every stored tick, including ticks filed under an earlier term, sits on the 7th. */
export function snapPaymentsToSeventh(
  payments: unknown,
  calendar: CalendarMonth[],
  kind: 'feeding' | 'transport',
): { payments: Record<string, any>; changed: boolean } {
  let source: unknown = payments;
  if (typeof source === 'string') {
    try { source = JSON.parse(source); } catch { return { payments: {}, changed: false }; }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return { payments: {}, changed: false };
  const record = source as Record<string, any>;
  let changed = false;
  const loose = { ...record };
  delete loose.terms;
  const snappedLoose = snapBucket(loose, calendar, kind);
  if (snappedLoose.changed) changed = true;
  const next: Record<string, any> = snappedLoose.bucket;
  if (record.terms && typeof record.terms === 'object') {
    const terms: Record<string, any> = {};
    for (const [termId, bucket] of Object.entries(record.terms as Record<string, any>)) {
      if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) {
        terms[termId] = bucket;
        continue;
      }
      // A stored YYYY-MM key already names its month. Old 1–4 keys inside a
      // past term are left alone, because this calendar is the open term.
      const snapped = snapBucket(bucket, [], kind);
      terms[termId] = snapped.bucket;
      if (snapped.changed) changed = true;
    }
    next.terms = terms;
  }
  return { payments: next, changed };
}

export function describeDueMonths(names: string[]): { months_due: number; months_label: string } {
  const unique = names.filter(Boolean);
  const count = unique.length;
  if (!count) return { months_due: 0, months_label: 'No months due' };
  const list = unique.length === 1
    ? unique[0]
    : `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`;
  return {
    months_due: count,
    months_label: `${count} month${count === 1 ? '' : 's'} · ${list}`,
  };
}

/**
 * Replace opened months with what the accountant just saved, and keep payments
 * on months that are still closed. Old 1–4 keys for an opened month are retired
 * in favour of the calendar key.
 */
export function mergeTermCells(
  existing: Record<string, any> | null | undefined,
  incoming: Record<string, any>,
  calendar: CalendarMonth[],
  openedKeys: Set<string>,
  kind: 'feeding' | 'transport',
): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(existing ?? {})) {
    if (!value || typeof value !== 'object') continue;
    const mapped = canonicalKey(key, calendar, kind);
    const owned = mapped ? mapped.replace(/[BL]$/, '') : '';
    if (owned && openedKeys.has(owned)) continue;
    result[key] = value;
  }
  for (const [key, value] of Object.entries(incoming)) {
    if (!value || typeof value !== 'object' || value.covered_by) continue;
    result[key] = value;
  }
  return result;
}
