import { primaryYear, rankTotals } from './bulletin';

export interface PromotionIssue {
  level: 'blocking' | 'warning';
  message: string;
}

/** P5 and P6 can be printed as one promotion, across classes A, B and C. */
export function isPromotionLevel(levelName: string | null | undefined): boolean {
  const year = primaryYear(levelName ?? '');
  return year === 5 || year === 6;
}

/** The class name printed on a unified report: the promotion, not a stream. */
export function promotionLabel(levelName: string): string {
  const year = primaryYear(levelName);
  return year === 5 || year === 6 ? `P${year}` : levelName.trim();
}

export interface PromotionSubjectLine {
  code?: string;
  total?: number;
  rank?: number | null;
  terms?: ({ total: number } | null)[] | null;
}

export interface PromotionStudent {
  student_id: number;
  name: string;
  total: number;
  max_total: number;
  class_size: number;
  position: number | null;
  subjects: PromotionSubjectLine[];
  term_positions?: (number | null)[] | null;
  term_percentages?: (number | null)[] | null;
}

/**
 * Place every pupil inside the promotion. Overall place, each end-of-term
 * subject place, and each annual term place are competition ranks on the
 * combined list. Equal totals share a place.
 */
export function applyPromotionRanks(
  students: PromotionStudent[],
  kind: 'mid_term' | 'end_of_term' | 'end_of_year',
) {
  const size = students.length;
  for (const student of students) student.class_size = size;

  if (kind === 'end_of_year') {
    for (let term = 0; term < 3; term++) {
      const totals = students.map((student) => {
        if (student.term_percentages?.[term] == null) return { id: student.student_id, total: null };
        const total = student.subjects.reduce((sum, subject) => sum + (subject.terms?.[term]?.total ?? 0), 0);
        return { id: student.student_id, total };
      });
      const places = rankTotals(totals);
      for (const student of students) {
        if (!student.term_positions) student.term_positions = [null, null, null];
        student.term_positions[term] = places.get(student.student_id) ?? null;
      }
    }
    const annual = rankTotals(students.map((student) => ({
      id: student.student_id,
      total: student.max_total > 0 ? student.total : null,
    })));
    for (const student of students) student.position = annual.get(student.student_id) ?? null;
    return;
  }

  const ranks = rankTotals(students.map((student) => ({ id: student.student_id, total: student.total })));
  for (const student of students) student.position = ranks.get(student.student_id) ?? null;
  if (kind !== 'end_of_term') return;

  const codes = students[0]?.subjects.map((subject) => subject.code).filter((code): code is string => !!code) ?? [];
  for (const code of codes) {
    const places = rankTotals(students.map((student) => {
      const line = student.subjects.find((subject) => subject.code === code);
      return { id: student.student_id, total: line && line.total !== undefined ? line.total : null };
    }));
    for (const student of students) {
      const line = student.subjects.find((subject) => subject.code === code);
      if (line) line.rank = places.get(student.student_id) ?? null;
    }
  }
}

export function sortByPlace<T extends { position: number | null; name: string }>(students: T[]): T[] {
  return [...students].sort((a, b) => {
    const placeA = a.position ?? Number.MAX_SAFE_INTEGER;
    const placeB = b.position ?? Number.MAX_SAFE_INTEGER;
    if (placeA !== placeB) return placeA - placeB;
    return a.name.localeCompare(b.name);
  });
}

/** Keep a level-wide block once. Name the stream on a warning so the dean can see which class is short. */
export function mergePromotionIssues(parts: { label: string; issues: PromotionIssue[]; studentCount: number }[]): PromotionIssue[] {
  if (!parts.some((part) => part.studentCount > 0)) {
    return [{ level: 'blocking', message: 'This promotion has no pupils' }];
  }
  const out: PromotionIssue[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    if (!part.studentCount) continue;
    for (const issue of part.issues) {
      if (issue.message === 'This class has no pupils') continue;
      const message = issue.level === 'warning' ? `${part.label}: ${issue.message}` : issue.message;
      const key = `${issue.level}:${message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ level: issue.level, message });
    }
  }
  return out;
}
