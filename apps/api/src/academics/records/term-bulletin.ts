/**
 * End-of-term report card and the progressive (annual) report.
 *
 * The rows and the maxima follow the school's printed sheets.
 * English and French are the exception the teachers record: a written
 * paper and an oral, on the test and on the exam. The usual split is 80
 * and 20. P2 and P3 English are 70 written and 30 oral.
 * P3 uses the upper-school names, and French stays a core subject there.
 *
 * Test and exam are each out of the same maximum. The subject total is
 * their sum. A blank prints as zero and is flagged.
 */

import { MarkCell } from './bulletin';

export type TermSubjectCode =
  | 'MATH' | 'ENG_ORAL' | 'ENG_GRAM' | 'FR_ORAL' | 'FR_GRAM'
  | 'KINY' | 'SOCIAL' | 'STE' | 'ART' | 'PE';

/** Which teaching assignment may fill this row. Art and PE stay with the class teacher. */
export type TermOwner = 'MATH' | 'SRS' | 'KINY' | 'ENGLISH' | 'SET' | 'FRANCAIS' | 'ART' | 'PE';

export interface TermSubjectDef {
  code: TermSubjectCode;
  name: string;
  test: number;
  exam: number;
  core: boolean;
  owner: TermOwner;
}

export interface TermSheet {
  level: 'LOWER' | 'UPPER';
  option: string;
  subjects: TermSubjectDef[];
}

const row = (
  code: TermSubjectCode, name: string, max: number, core: boolean, owner: TermOwner,
): TermSubjectDef => ({ code, name, test: max, exam: max, core, owner });

const P1: TermSubjectDef[] = [
  row('MATH', 'MATHEMATIQUES', 60, true, 'MATH'),
  row('ENG_ORAL', 'ENGLISH/ORAL', 20, true, 'ENGLISH'),
  row('ENG_GRAM', 'ENGLISH/GRAMMAR', 80, true, 'ENGLISH'),
  row('FR_ORAL', 'FRANCAIS/ORAL', 20, true, 'FRANCAIS'),
  row('FR_GRAM', 'FRANCAIS/GRAMMAR', 80, true, 'FRANCAIS'),
  row('KINY', 'KINYARWANDA', 80, true, 'KINY'),
  row('SOCIAL', 'ESR', 30, true, 'SRS'),
  row('STE', 'STE', 30, true, 'SET'),
  row('ART', 'INIT.ART', 10, false, 'ART'),
  row('PE', 'EPS', 5, false, 'PE'),
];

const P2: TermSubjectDef[] = [
  row('MATH', 'Mathematics', 60, true, 'MATH'),
  row('KINY', 'KINYARWANDA', 60, true, 'KINY'),
  row('ENG_ORAL', 'ENGLISH/ORAL', 30, true, 'ENGLISH'),
  row('ENG_GRAM', 'ENGLISH/GRAMMAR', 70, true, 'ENGLISH'),
  row('FR_ORAL', 'FRANCAIS/ORAL', 20, true, 'FRANCAIS'),
  row('FR_GRAM', 'FRANCAIS/GRAMMAR', 80, true, 'FRANCAIS'),
  row('SOCIAL', 'ETUDES SOCIALES', 50, true, 'SRS'),
  row('STE', 'STE', 30, true, 'SET'),
  row('ART', 'INITIATION ARTISTIQUE', 10, false, 'ART'),
  row('PE', 'EPS', 5, false, 'PE'),
];

const P3: TermSubjectDef[] = [
  row('MATH', 'MATHEMATICS', 100, true, 'MATH'),
  row('ENG_ORAL', 'ENGLISH/ORAL', 30, true, 'ENGLISH'),
  row('ENG_GRAM', 'ENGLISH/GRAMMAR', 70, true, 'ENGLISH'),
  row('SOCIAL', 'SRS', 100, true, 'SRS'),
  row('STE', 'SET', 100, true, 'SET'),
  row('KINY', 'KINYARWANDA', 100, true, 'KINY'),
  row('FR_ORAL', 'FRANCAIS/ORAL', 20, true, 'FRANCAIS'),
  row('FR_GRAM', 'FRANCAIS/GRAMMAR', 80, true, 'FRANCAIS'),
  row('ART', 'CREATIVE ARTS', 10, false, 'ART'),
  row('PE', 'EPS', 5, false, 'PE'),
];

const UPPER: TermSubjectDef[] = [
  row('MATH', 'MATHEMATICS', 100, true, 'MATH'),
  row('ENG_ORAL', 'ENGLISH/ORAL', 20, true, 'ENGLISH'),
  row('ENG_GRAM', 'ENGLISH/GRAMMAR', 80, true, 'ENGLISH'),
  row('SOCIAL', 'SRS', 100, true, 'SRS'),
  row('STE', 'SET', 100, true, 'SET'),
  row('KINY', 'KINYARWANDA', 100, true, 'KINY'),
  row('FR_ORAL', 'FRANCAIS/ORALE', 20, false, 'FRANCAIS'),
  row('FR_GRAM', 'FRANCAIS/GRAMMAIRE', 80, false, 'FRANCAIS'),
  row('ART', 'CREATIVE ARTS', 5, false, 'ART'),
  row('PE', 'PES', 5, false, 'PE'),
];

const SHEETS: Record<number, TermSubjectDef[]> = { 1: P1, 2: P2, 3: P3, 4: UPPER, 5: UPPER, 6: UPPER };

export const CONDUCT_MAX = 40;

export const VERDICTS: { value: string; label: string }[] = [
  { value: 'promoted', label: 'Promoted' },
  { value: 'advised_to_repeat', label: 'Advised to repeat' },
  { value: 'discontinued', label: 'Discontinued' },
  { value: 'proposed_to_resit', label: 'Proposed to resit' },
  { value: 'second_promoted', label: '2nd sitting, promoted' },
  { value: 'second_advised', label: '2nd sitting, advised to repeat' },
];

export const TERM_SCHOOL = {
  country: 'REPUBLIC OF RWANDA',
  ministry: 'MINISTRY OF EDUCATION',
  school: 'JERICHO SCHOOL',
  district: 'NYARUGENGE DISTRICT',
  phone: '0788695562',
  head_teacher: 'MUKARUGWIRO Christine',
};

export function termReport(year: number): TermSheet {
  const subjects = SHEETS[year];
  if (!subjects) throw new Error(`No end-of-term sheet for P${year}`);
  const level = year <= 3 ? 'LOWER' : 'UPPER';
  return { level, option: level === 'LOWER' ? 'LOWER LEVEL' : 'UPPER', subjects };
}

export function termTitle(sequence: number): string {
  if (sequence === 1) return '1st Term';
  if (sequence === 2) return '2nd Term';
  if (sequence === 3) return '3rd Term';
  return `Term ${sequence}`;
}

export function sheetMax(subjects: TermSubjectDef[]): number {
  return subjects.reduce((n, s) => n + s.test + s.exam, 0);
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** One decimal, matching the printed average (89.2%). */
export function percent1(total: number, max: number): number | null {
  if (max <= 0) return null;
  return Math.round((Math.min(100, (total / max) * 100) + Number.EPSILON) * 10) / 10;
}

export interface TermLine {
  code: TermSubjectCode;
  name: string;
  core: boolean;
  test_max: number;
  exam_max: number;
  test: MarkCell;
  exam: MarkCell;
  total: number;
  total_max: number;
  rank: number | null;
}

function marked(name: string, kind: 'test' | 'exam', raw: number | null, max: number): MarkCell {
  if (raw === null || raw === undefined) {
    return { value: 0, max, flags: [{ code: 'missing_mark', message: `No ${kind} mark for ${name}` }] };
  }
  return { value: round2(Math.min(raw, max)), max, flags: [] };
}

export function termLine(
  subject: TermSubjectDef,
  stored: { test: number | null; exam: number | null } | undefined,
): TermLine {
  const test = marked(subject.name, 'test', stored?.test ?? null, subject.test);
  const exam = marked(subject.name, 'exam', stored?.exam ?? null, subject.exam);
  return {
    code: subject.code,
    name: subject.name,
    core: subject.core,
    test_max: subject.test,
    exam_max: subject.exam,
    test,
    exam,
    total: round2((test.value ?? 0) + (exam.value ?? 0)),
    total_max: subject.test + subject.exam,
    rank: null,
  };
}
