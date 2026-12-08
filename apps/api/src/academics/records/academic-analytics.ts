/**
 * Academic reading of the marks a person is allowed to see.
 *
 * A pupil's percentage uses the end-of-term test and exam when those exist,
 * otherwise the mid-term, otherwise quizzes, homework and the class exam.
 * Pupils are ranked on that percentage. A rise or a fall is reported only
 * when both terms use the same kind of mark.
 */

export type StandingBasis = 'end_of_term' | 'midterm' | 'assessments';

export interface InsightMark {
  pupilId: number;
  pupilName: string;
  classId: number;
  classLabel: string;
  level: string;
  courseKey: string;
  courseName: string;
  termId: number;
  standingObtained: number;
  standingPossible: number;
  basis: StandingBasis;
  quizObtained: number;
  quizPossible: number;
  homeworkObtained: number;
  homeworkPossible: number;
  examObtained: number;
  examPossible: number;
  midtermObtained: number;
  midtermPossible: number;
  termTestObtained: number;
  termTestPossible: number;
  termExamObtained: number;
  termExamPossible: number;
}

export interface AnalyseTerm {
  id: number;
  name: string;
  sequence: number;
}

export interface AnalyseInput {
  focus: string;
  limited: boolean;
  terms: AnalyseTerm[];
  selectedTermId: number;
  marks: InsightMark[];
}

export interface RankedPupil {
  pupil_id: number;
  name: string;
  class_id: number;
  class_label: string;
  level: string;
  percent: number;
  rank: number;
  basis: StandingBasis;
  basis_label: string;
  courses: number;
}

export interface PlaceBand {
  key: '1_5' | '6_10' | '11_last';
  label: string;
  count: number;
  share: number;
  pupils: RankedPupil[];
}

export interface ChangePupil {
  pupil_id: number;
  name: string;
  class_id: number;
  class_label: string;
  level: string;
  previous: number;
  current: number;
  change: number;
}

export interface CoursePoint {
  key: string;
  name: string;
  percent: number;
  pupils: number;
  basis: StandingBasis | 'mixed';
  mixed: boolean;
  below_scope: boolean;
}

export interface AssessmentPoint {
  key: string;
  label: string;
  percent: number;
  pupils: number;
}

export interface CatCourse {
  name: string;
  cat: number;
  exam: number;
  gap: number;
  pupils: number;
}

export interface CatVersusExam {
  cat: number;
  exam: number;
  gap: number;
  exam_kind: 'class_exam' | 'end_of_term_exam';
  exam_label: string;
  courses: CatCourse[];
}

export interface CompareSlice {
  label: string;
  from: number | null;
  to: number | null;
  change: number | null;
  pupils: number;
}

export interface TermsCompared {
  from: { name: string; average: number | null; learners: number; basis_label: string | null };
  to: { name: string; average: number | null; learners: number; basis_label: string | null };
  paired: number;
  change: number | null;
  caution: string | null;
  by_class: CompareSlice[];
  by_level: CompareSlice[];
  by_course: CompareSlice[];
}

export interface YearPoint {
  name: string;
  average: number;
  learners: number;
}

/** The pass line used on the school's Term 1 and Term 2 mark book. */
export const PASS_MARK = 60;

export type Movement = 'Improved' | 'Declined' | 'No change';
export type Verdict = 'Pass' | 'Fail';

export interface PassPicture {
  pupils: number;
  passed: number;
  failed: number;
  pass_rate: number | null;
}

export interface VerdictSubject {
  key: string;
  name: string;
  previous: number | null;
  current: number | null;
  change: number | null;
}

export interface VerdictRow {
  pupil_id: number;
  name: string;
  class_label: string;
  level: string;
  previous: number | null;
  current: number;
  previous_verdict: Verdict | null;
  verdict: Verdict;
  change: number | null;
  movement: Movement | null;
  subjects: VerdictSubject[];
}

export interface SubjectSheetRow {
  key: string;
  name: string;
  from_average: number | null;
  to_average: number | null;
  average_change: number | null;
  movement: Movement | null;
  from_pass_rate: number | null;
  to_pass_rate: number | null;
  pass_rate_change: number | null;
  to_passed: number;
  to_pupils: number;
}

export interface LevelSheetRow {
  level: string;
  label: string;
  from_average: number | null;
  to_average: number | null;
  average_change: number | null;
  movement: Movement | null;
  from_passed: number | null;
  to_passed: number;
  to_failed: number;
  from_pupils: number;
  to_pupils: number;
  from_pass_rate: number | null;
  to_pass_rate: number | null;
  pass_rate_change: number | null;
}

export interface ClassSubjectCell {
  key: string;
  name: string;
  from: number | null;
  to: number | null;
  change: number | null;
}

export interface ClassSheetRow {
  class_id: number;
  label: string;
  level: string;
  from_average: number | null;
  to_average: number | null;
  average_change: number | null;
  movement: Movement | null;
  to_pass_rate: number | null;
  to_passed: number;
  to_pupils: number;
  subjects: ClassSubjectCell[];
}

export interface MarkBook {
  pass_mark: number;
  current: PassPicture;
  previous: PassPicture | null;
  previous_name: string | null;
  current_name: string;
  pass_rate_change: number | null;
  newly_passed: number;
  newly_failed: number;
  rising: VerdictRow[];
  falling: VerdictRow[];
  subjects: SubjectSheetRow[];
  levels: LevelSheetRow[];
  classes: ClassSheetRow[];
  roster: VerdictRow[];
}

export interface Headline {
  learners: number;
  average: number | null;
  basis: StandingBasis | null;
  basis_label: string | null;
  previous_average: number | null;
  change: number | null;
  paired: number;
}

export interface Analysis {
  reading: string;
  headline: Headline;
  best: RankedPupil[];
  places: PlaceBand[];
  improved: ChangePupil[];
  slipping: ChangePupil[];
  courses: CoursePoint[];
  assessments: AssessmentPoint[];
  cat_vs_exam: CatVersusExam | null;
  terms_compared: TermsCompared | null;
  year: YearPoint[];
  mark_book: MarkBook;
}

const PLACE_BANDS: { key: PlaceBand['key']; label: string; from: number; to: number }[] = [
  { key: '1_5', label: '1–5', from: 1, to: 5 },
  { key: '6_10', label: '6–10', from: 6, to: 10 },
  { key: '11_last', label: '11 to last', from: 11, to: Number.POSITIVE_INFINITY },
];

const ASSESSMENT_FIELDS: { key: string; label: string; obtained: keyof InsightMark; possible: keyof InsightMark }[] = [
  { key: 'quiz', label: 'Quiz', obtained: 'quizObtained', possible: 'quizPossible' },
  { key: 'homework', label: 'Homework', obtained: 'homeworkObtained', possible: 'homeworkPossible' },
  { key: 'exam', label: 'Class exam', obtained: 'examObtained', possible: 'examPossible' },
  { key: 'midterm', label: 'Mid-term', obtained: 'midtermObtained', possible: 'midtermPossible' },
  { key: 'term_test', label: 'End-of-term test', obtained: 'termTestObtained', possible: 'termTestPossible' },
  { key: 'term_exam', label: 'End-of-term exam', obtained: 'termExamObtained', possible: 'termExamPossible' },
];

export function basisLabel(basis: StandingBasis | null): string | null {
  if (basis === 'end_of_term') return 'End of term';
  if (basis === 'midterm') return 'Mid-term';
  if (basis === 'assessments') return 'Quizzes, homework and the class exam';
  return null;
}

export function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function weightedPercent(obtained: number, possible: number): number | null {
  if (!(possible > 0)) return null;
  return round1(Math.min(100, (obtained / possible) * 100));
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return round1(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function pickBasis(bases: StandingBasis[]): StandingBasis {
  if (bases.includes('end_of_term')) return 'end_of_term';
  if (bases.includes('midterm')) return 'midterm';
  return 'assessments';
}

function majorityBasis(pupils: { basis: StandingBasis }[]): StandingBasis | null {
  if (!pupils.length) return null;
  const counts: Record<StandingBasis, number> = { end_of_term: 0, midterm: 0, assessments: 0 };
  for (const pupil of pupils) counts[pupil.basis] += 1;
  return (Object.entries(counts) as [StandingBasis, number][]).sort((a, b) => b[1] - a[1])[0][0];
}

function levelLabel(level: string): string {
  const year = Number(level.replace(/^P/i, ''));
  return year ? `Primary ${year}` : level;
}

const COURSE_ORDER = ['MATH', 'SRS', 'KINY', 'ENGLISH', 'SET', 'FRANCAIS', 'ART', 'PE'];

function courseSort(a: string, b: string): number {
  const left = COURSE_ORDER.indexOf(a);
  const right = COURSE_ORDER.indexOf(b);
  if (left === -1 && right === -1) return a.localeCompare(b);
  if (left === -1) return 1;
  if (right === -1) return -1;
  return left - right;
}

export function movementOf(change: number | null): Movement | null {
  if (change == null) return null;
  if (change > 0) return 'Improved';
  if (change < 0) return 'Declined';
  return 'No change';
}

export function verdictOf(percent: number): Verdict {
  return percent >= PASS_MARK ? 'Pass' : 'Fail';
}

export function passPicture(percents: number[]): PassPicture {
  const passed = percents.filter((percent) => percent >= PASS_MARK).length;
  return {
    pupils: percents.length,
    passed,
    failed: percents.length - passed,
    pass_rate: percents.length ? round1((passed / percents.length) * 100) : null,
  };
}

interface CourseGroup {
  key: string;
  name: string;
  average: number | null;
  basis: StandingBasis | 'mixed';
  pupils: { id: number; name: string; classId: number; classLabel: string; level: string; percent: number }[];
}

function courseGroups(marks: InsightMark[], termId: number): Map<string, CourseGroup> {
  const grouped = new Map<string, InsightMark[]>();
  for (const mark of marks) {
    if (mark.termId !== termId || !(mark.standingPossible > 0)) continue;
    const list = grouped.get(mark.courseKey) ?? [];
    list.push(mark);
    grouped.set(mark.courseKey, list);
  }
  const out = new Map<string, CourseGroup>();
  for (const [key, rows] of grouped) {
    const byPupil = new Map<number, InsightMark[]>();
    for (const row of rows) {
      const list = byPupil.get(row.pupilId) ?? [];
      list.push(row);
      byPupil.set(row.pupilId, list);
    }
    const pupils: CourseGroup['pupils'] = [];
    let obtained = 0;
    let possible = 0;
    const bases = new Set<StandingBasis>();
    for (const [id, pupilMarks] of byPupil) {
      const basis = pickBasis(pupilMarks.map((row) => row.basis));
      const used = pupilMarks.filter((row) => row.basis === basis);
      const got = used.reduce((sum, row) => sum + row.standingObtained, 0);
      const room = used.reduce((sum, row) => sum + row.standingPossible, 0);
      const percent = weightedPercent(got, room);
      if (percent == null) continue;
      bases.add(basis);
      obtained += got;
      possible += room;
      pupils.push({
        id,
        name: used[0].pupilName,
        classId: used[0].classId,
        classLabel: used[0].classLabel,
        level: used[0].level,
        percent,
      });
    }
    out.set(key, {
      key,
      name: rows[0].courseName,
      average: weightedPercent(obtained, possible),
      basis: bases.size > 1 ? 'mixed' : [...bases][0],
      pupils,
    });
  }
  return out;
}

export interface CourseStanding {
  key: string;
  name: string;
  pupils: { id: number; name: string; classLabel: string; level: string; percent: number }[];
}

/** One percentage per pupil in each subject, from the marks already loaded for this account. */
export function courseStandings(marks: InsightMark[], termId: number): CourseStanding[] {
  return [...courseGroups(marks, termId).values()].map((course) => ({
    key: course.key,
    name: course.name,
    pupils: course.pupils.map((pupil) => ({
      id: pupil.id,
      name: pupil.name,
      classLabel: pupil.classLabel,
      level: pupil.level,
      percent: pupil.percent,
    })),
  }));
}

function emptyPass(): PassPicture {
  return { pupils: 0, passed: 0, failed: 0, pass_rate: null };
}

function emptyMarkBook(termName: string): MarkBook {
  return {
    pass_mark: PASS_MARK,
    current: emptyPass(),
    previous: null,
    previous_name: null,
    current_name: termName,
    pass_rate_change: null,
    newly_passed: 0,
    newly_failed: 0,
    rising: [],
    falling: [],
    subjects: [],
    levels: [],
    classes: [],
    roster: [],
  };
}

export function rankPupils(pupils: Omit<RankedPupil, 'rank'>[]): RankedPupil[] {
  const sorted = [...pupils].sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
  let rank = 0;
  let seen = 0;
  let last: number | null = null;
  return sorted.map((pupil) => {
    seen += 1;
    if (last === null || pupil.percent !== last) {
      rank = seen;
      last = pupil.percent;
    }
    return { ...pupil, rank };
  });
}

export function rankTermPupils(marks: InsightMark[], termId: number): RankedPupil[] {
  const grouped = new Map<number, InsightMark[]>();
  for (const mark of marks) {
    if (mark.termId !== termId || !(mark.standingPossible > 0)) continue;
    const list = grouped.get(mark.pupilId) ?? [];
    list.push(mark);
    grouped.set(mark.pupilId, list);
  }
  const raw: Omit<RankedPupil, 'rank'>[] = [];
  for (const [pupilId, rows] of grouped) {
    const basis = pickBasis(rows.map((row) => row.basis));
    const used = rows.filter((row) => row.basis === basis);
    const percent = weightedPercent(
      used.reduce((sum, row) => sum + row.standingObtained, 0),
      used.reduce((sum, row) => sum + row.standingPossible, 0),
    );
    if (percent == null) continue;
    const sample = used[0];
    raw.push({
      pupil_id: pupilId,
      name: sample.pupilName,
      class_id: sample.classId,
      class_label: sample.classLabel,
      level: sample.level,
      percent,
      basis,
      basis_label: basisLabel(basis) ?? '',
      courses: used.length,
    });
  }
  return rankPupils(raw);
}

function coursePoints(marks: InsightMark[], termId: number, scopeAverage: number | null): CoursePoint[] {
  const grouped = new Map<string, InsightMark[]>();
  for (const mark of marks) {
    if (mark.termId !== termId || !(mark.standingPossible > 0)) continue;
    const list = grouped.get(mark.courseKey) ?? [];
    list.push(mark);
    grouped.set(mark.courseKey, list);
  }
  const courses: CoursePoint[] = [];
  for (const [key, rows] of grouped) {
    const percent = weightedPercent(
      rows.reduce((sum, row) => sum + row.standingObtained, 0),
      rows.reduce((sum, row) => sum + row.standingPossible, 0),
    );
    if (percent == null) continue;
    const bases = new Set(rows.map((row) => row.basis));
    courses.push({
      key,
      name: rows[0].courseName,
      percent,
      pupils: new Set(rows.map((row) => row.pupilId)).size,
      basis: bases.size > 1 ? 'mixed' : [...bases][0],
      mixed: bases.size > 1,
      below_scope: percent < 50 || (scopeAverage != null && percent <= round1(scopeAverage - 8)),
    });
  }
  courses.sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));
  return courses;
}

function sumField(rows: InsightMark[], obtained: keyof InsightMark, possible: keyof InsightMark) {
  let got = 0;
  let max = 0;
  const pupils = new Set<number>();
  for (const row of rows) {
    const room = Number(row[possible]);
    if (!(room > 0)) continue;
    got += Number(row[obtained]);
    max += room;
    pupils.add(row.pupilId);
  }
  return { percent: weightedPercent(got, max), pupils: pupils.size, possible: max };
}

function assessmentPoints(rows: InsightMark[]): AssessmentPoint[] {
  const points: AssessmentPoint[] = [];
  for (const field of ASSESSMENT_FIELDS) {
    const summed = sumField(rows, field.obtained, field.possible);
    if (summed.percent == null) continue;
    points.push({ key: field.key, label: field.label, percent: summed.percent, pupils: summed.pupils });
  }
  points.sort((a, b) => a.percent - b.percent || a.label.localeCompare(b.label));
  return points;
}

function catVersusExam(rows: InsightMark[]): CatVersusExam | null {
  const catPercent = weightedPercent(
    rows.reduce((sum, row) => sum + (row.quizPossible > 0 ? row.quizObtained : 0) + (row.homeworkPossible > 0 ? row.homeworkObtained : 0), 0),
    rows.reduce((sum, row) => sum + (row.quizPossible > 0 ? row.quizPossible : 0) + (row.homeworkPossible > 0 ? row.homeworkPossible : 0), 0),
  );
  if (catPercent == null) return null;
  const classExam = sumField(rows, 'examObtained', 'examPossible');
  const endExam = sumField(rows, 'termExamObtained', 'termExamPossible');
  const examKind = classExam.possible > 0 ? 'class_exam' as const : endExam.possible > 0 ? 'end_of_term_exam' as const : null;
  if (!examKind || catPercent == null) return null;
  const examPercent = examKind === 'class_exam' ? classExam.percent : endExam.percent;
  if (examPercent == null) return null;
  const examObtained = examKind === 'class_exam' ? 'examObtained' as const : 'termExamObtained' as const;
  const examPossible = examKind === 'class_exam' ? 'examPossible' as const : 'termExamPossible' as const;
  const byCourse = new Map<string, InsightMark[]>();
  for (const row of rows) {
    const list = byCourse.get(row.courseKey) ?? [];
    list.push(row);
    byCourse.set(row.courseKey, list);
  }
  const courses: CatCourse[] = [];
  for (const group of byCourse.values()) {
    const courseCat = weightedPercent(
      group.reduce((sum, row) => sum + (row.quizPossible > 0 ? row.quizObtained : 0) + (row.homeworkPossible > 0 ? row.homeworkObtained : 0), 0),
      group.reduce((sum, row) => sum + (row.quizPossible > 0 ? row.quizPossible : 0) + (row.homeworkPossible > 0 ? row.homeworkPossible : 0), 0),
    );
    const courseExam = sumField(group, examObtained, examPossible).percent;
    if (courseCat == null || courseExam == null) continue;
    const pupils = new Set(group.filter((row) =>
      (row.quizPossible > 0 || row.homeworkPossible > 0) && Number(row[examPossible]) > 0,
    ).map((row) => row.pupilId)).size;
    courses.push({
      name: group[0].courseName,
      cat: courseCat,
      exam: courseExam,
      gap: round1(courseExam - courseCat),
      pupils,
    });
  }
  courses.sort((a, b) => a.gap - b.gap || a.name.localeCompare(b.name));
  return {
    cat: catPercent,
    exam: examPercent,
    gap: round1(examPercent - catPercent),
    exam_kind: examKind,
    exam_label: examKind === 'class_exam' ? 'Class exam' : 'End-of-term exam',
    courses,
  };
}

function pairPupils(current: RankedPupil[], previous: RankedPupil[]): ChangePupil[] {
  const earlier = new Map(previous.map((pupil) => [pupil.pupil_id, pupil]));
  const pairs: ChangePupil[] = [];
  for (const now of current) {
    const then = earlier.get(now.pupil_id);
    if (!then || then.basis !== now.basis) continue;
    pairs.push({
      pupil_id: now.pupil_id,
      name: now.name,
      class_id: now.class_id,
      class_label: now.class_label,
      level: now.level,
      previous: then.percent,
      current: now.percent,
      change: round1(now.percent - then.percent),
    });
  }
  return pairs;
}

function groupAverage(pupils: RankedPupil[], keyOf: (pupil: RankedPupil) => string, labelOf: (pupil: RankedPupil) => string) {
  const grouped = new Map<string, RankedPupil[]>();
  for (const pupil of pupils) {
    const key = keyOf(pupil);
    const list = grouped.get(key) ?? [];
    list.push(pupil);
    grouped.set(key, list);
  }
  return [...grouped.entries()].map(([key, rows]) => ({
    key,
    label: labelOf(rows[0]),
    average: mean(rows.map((row) => row.percent)),
    learners: rows.length,
  }));
}

function joinSlices(
  from: { key: string; label: string; average: number | null; learners: number }[],
  to: { key: string; label: string; average: number | null; learners: number }[],
  pairs: ChangePupil[],
  pairKey: (pair: ChangePupil) => string,
): CompareSlice[] {
  const keys = new Map<string, string>();
  for (const row of [...from, ...to]) keys.set(row.key, row.label);
  const fromOf = new Map(from.map((row) => [row.key, row.average]));
  const toOf = new Map(to.map((row) => [row.key, row.average]));
  const slices: CompareSlice[] = [];
  for (const [key, label] of keys) {
    const mine = pairs.filter((pair) => pairKey(pair) === key);
    const previous = mean(mine.map((pair) => pair.previous));
    const current = mean(mine.map((pair) => pair.current));
    slices.push({
      label,
      from: fromOf.get(key) ?? null,
      to: toOf.get(key) ?? null,
      change: previous != null && current != null ? round1(current - previous) : null,
      pupils: mine.length,
    });
  }
  slices.sort((a, b) => a.label.localeCompare(b.label));
  return slices;
}

function namesOf(pupils: { name: string }[]): string {
  if (pupils.length === 1) return pupils[0].name;
  if (pupils.length === 2) return `${pupils[0].name} and ${pupils[1].name}`;
  return `${pupils[0].name}, ${pupils[1].name} and ${pupils.length - 2} others`;
}

function buildReading(input: {
  focus: string;
  limited: boolean;
  termName: string;
  headline: Headline;
  best: RankedPupil[];
  courses: CoursePoint[];
  assessments: AssessmentPoint[];
  cat: CatVersusExam | null;
  compared: TermsCompared | null;
  book: MarkBook;
}): string {
  if (!input.headline.learners) {
    const verb = input.focus === 'Your classes' ? 'have' : 'has';
    return `${input.focus} ${verb} no marks for ${input.termName} yet.`;
  }
  const parts: string[] = [];
  const average = input.headline.average == null ? '' : `${input.headline.average}%`;
  const verb = input.focus === 'Your classes' ? 'average' : 'averages';
  parts.push(`${input.focus} ${verb} ${average} across ${input.headline.learners} ${input.headline.learners === 1 ? 'pupil' : 'pupils'} with a mark in ${input.termName}.`);
  if (input.headline.basis === 'end_of_term') parts.push('That percentage is the end-of-term test and exam, with no mid-term mixed in.');
  else if (input.headline.basis === 'midterm') parts.push('That percentage is the mid-term. End-of-term marks are not in yet.');
  else if (input.headline.basis === 'assessments') parts.push('That percentage is quizzes, homework and the class exam.');
  if (input.limited) parts.push('Only the subjects this account teaches are included.');
  if (input.courses.length >= 2) {
    const low = input.courses[0].percent;
    const weakest = input.courses.filter((course) => course.percent === low);
    const title = weakest.length === 1 ? weakest[0].name : weakest.map((course) => course.name).join(' and ');
    parts.push(`${title} ${weakest.length === 1 ? 'is' : 'are'} the weakest ${weakest.length === 1 ? 'course' : 'courses'} at ${low}%.`);
  }
  if (input.assessments.length >= 2) {
    parts.push(`${input.assessments[0].label} is the weakest assessment at ${input.assessments[0].percent}%.`);
  }
  if (input.cat) {
    const gap = input.cat.gap;
    const examName = input.cat.exam_label.toLowerCase();
    if (gap <= -5) parts.push(`The ${examName} sits ${Math.abs(gap)} points under CAT.`);
    else if (gap >= 5) parts.push(`The ${examName} sits ${gap} points above CAT.`);
    else parts.push(`CAT (${input.cat.cat}%) and the ${input.cat.exam_label.toLowerCase()} (${input.cat.exam}%) are close.`);
  }
  if (input.compared) {
    if (input.compared.caution) parts.push(input.compared.caution);
    else if (input.compared.change != null) {
      const n = input.compared.paired;
      const who = `${n} ${n === 1 ? 'pupil' : 'pupils'} marked in both`;
      if (input.compared.change >= 1) parts.push(`For the ${who}, the average is up ${input.compared.change} points since ${input.compared.from.name}.`);
      else if (input.compared.change <= -1) parts.push(`For the ${who}, the average is down ${Math.abs(input.compared.change)} points since ${input.compared.from.name}.`);
      else parts.push(`For the ${who}, the average is steady since ${input.compared.from.name}.`);
    }
  }
  const leaders = input.best.filter((pupil) => pupil.rank === 1);
  if (leaders.length === 1) {
    parts.push(`${leaders[0].name} (${leaders[0].class_label}) is in first place at ${leaders[0].percent}%.`);
  } else if (leaders.length > 1) {
    parts.push(`${namesOf(leaders)} share first place at ${leaders[0].percent}%.`);
  }
  const pass = input.book.current;
  if (pass.pupils) {
    parts.push(`${pass.passed} of ${pass.pupils} reached the ${input.book.pass_mark}% pass mark (${pass.pass_rate}%).`);
    if (input.book.pass_rate_change != null && input.book.previous_name) {
      const shift = input.book.pass_rate_change;
      if (shift > 0) parts.push(`The pass rate is up ${shift} points since ${input.book.previous_name}.`);
      else if (shift < 0) parts.push(`The pass rate is down ${Math.abs(shift)} points since ${input.book.previous_name}.`);
      else parts.push(`The pass rate is unchanged since ${input.book.previous_name}.`);
    }
    if (input.book.newly_passed || input.book.newly_failed) {
      const moves: string[] = [];
      if (input.book.newly_passed) moves.push(`${input.book.newly_passed} crossed onto the pass list`);
      if (input.book.newly_failed) moves.push(`${input.book.newly_failed} dropped below it`);
      parts.push(`${moves.join(', and ')}.`);
    }
    const subjectMoves = input.book.subjects.filter((subject) => subject.average_change != null);
    if (subjectMoves.length) {
      const rose = [...subjectMoves].sort((a, b) => (b.average_change ?? 0) - (a.average_change ?? 0))[0];
      const fell = [...subjectMoves].sort((a, b) => (a.average_change ?? 0) - (b.average_change ?? 0))[0];
      if ((rose.average_change ?? 0) > 0) parts.push(`${rose.name} gained the most, up ${rose.average_change} points.`);
      if (fell !== rose && (fell.average_change ?? 0) < 0) parts.push(`${fell.name} fell the most, down ${Math.abs(fell.average_change ?? 0)} points.`);
      else if (subjectMoves.length === 1 && (fell.average_change ?? 0) < 0 && input.book.previous_name) {
        parts.push(`${fell.name} fell ${Math.abs(fell.average_change ?? 0)} points since ${input.book.previous_name}.`);
      }
    }
  }
  return parts.join(' ');
}

function rateChange(from: number | null, to: number | null, comparable: boolean): number | null {
  if (!comparable || from == null || to == null) return null;
  return round1(to - from);
}

function buildMarkBook(
  marks: InsightMark[],
  currentTermId: number,
  previousTermId: number | null,
  current: RankedPupil[],
  previousPupils: RankedPupil[],
  previousName: string | null,
  currentName: string,
  sameKind: boolean,
): MarkBook {
  const currentPass = passPicture(current.map((pupil) => pupil.percent));
  const previousPass = previousName ? passPicture(previousPupils.map((pupil) => pupil.percent)) : null;
  const earlier = new Map(previousPupils.map((pupil) => [pupil.pupil_id, pupil]));
  const roster: VerdictRow[] = current.map((pupil) => {
    const then = earlier.get(pupil.pupil_id);
    const comparable = Boolean(sameKind && then && then.basis === pupil.basis);
    const change = comparable && then ? round1(pupil.percent - then.percent) : null;
    return {
      pupil_id: pupil.pupil_id,
      name: pupil.name,
      class_label: pupil.class_label,
      level: pupil.level,
      previous: then?.percent ?? null,
      current: pupil.percent,
      previous_verdict: then ? verdictOf(then.percent) : null,
      verdict: verdictOf(pupil.percent),
      change,
      movement: movementOf(change),
      subjects: [],
    };
  });
  const rising = roster
    .filter((row) => row.previous_verdict === 'Fail' && row.verdict === 'Pass')
    .sort((a, b) => (b.change ?? 0) - (a.change ?? 0) || a.name.localeCompare(b.name));
  const falling = roster
    .filter((row) => row.previous_verdict === 'Pass' && row.verdict === 'Fail')
    .sort((a, b) => (a.change ?? 0) - (b.change ?? 0) || a.name.localeCompare(b.name));

  const nowGroups = courseGroups(marks, currentTermId);
  const thenGroups = previousTermId == null ? new Map<string, CourseGroup>() : courseGroups(marks, previousTermId);
  const subjectKeys = [...new Set([...nowGroups.keys(), ...thenGroups.keys()])].sort(courseSort);
  const subjects: SubjectSheetRow[] = subjectKeys.map((key) => {
    const now = nowGroups.get(key);
    const then = thenGroups.get(key);
    const comparable = sameKind && Boolean(now && then && now.basis === then.basis && now.basis !== 'mixed');
    const fromPass = then ? passPicture(then.pupils.map((pupil) => pupil.percent)) : null;
    const toPass = now ? passPicture(now.pupils.map((pupil) => pupil.percent)) : emptyPass();
    return {
      key,
      name: now?.name ?? then?.name ?? key,
      from_average: then?.average ?? null,
      to_average: now?.average ?? null,
      average_change: rateChange(then?.average ?? null, now?.average ?? null, comparable),
      movement: movementOf(rateChange(then?.average ?? null, now?.average ?? null, comparable)),
      from_pass_rate: fromPass?.pass_rate ?? null,
      to_pass_rate: toPass.pass_rate,
      pass_rate_change: rateChange(fromPass?.pass_rate ?? null, toPass.pass_rate, comparable),
      to_passed: toPass.passed,
      to_pupils: toPass.pupils,
    };
  });

  const classIds = new Set<number>();
  for (const pupil of [...current, ...previousPupils]) classIds.add(pupil.class_id);
  if (classIds.size <= 1) {
    for (const row of roster) {
      row.subjects = subjectKeys.map((key) => {
        const nowGroup = nowGroups.get(key);
        const thenGroup = thenGroups.get(key);
        const now = nowGroup?.pupils.find((pupil) => pupil.id === row.pupil_id);
        const then = thenGroup?.pupils.find((pupil) => pupil.id === row.pupil_id);
        const comparable = sameKind && now != null && then != null && nowGroup?.basis === thenGroup?.basis && nowGroup?.basis !== 'mixed';
        return {
          key,
          name: nowGroup?.name ?? thenGroup?.name ?? key,
          previous: then?.percent ?? null,
          current: now?.percent ?? null,
          change: rateChange(then?.percent ?? null, now?.percent ?? null, comparable),
        };
      });
    }
  }
  const levels = levelSheet(current, previousPupils, sameKind);
  const classes = classSheet(current, previousPupils, nowGroups, thenGroups, sameKind);
  return {
    pass_mark: PASS_MARK,
    current: currentPass,
    previous: previousPass,
    previous_name: previousName,
    current_name: currentName,
    pass_rate_change: rateChange(previousPass?.pass_rate ?? null, currentPass.pass_rate, sameKind && previousPass != null),
    newly_passed: rising.length,
    newly_failed: falling.length,
    rising: rising.slice(0, 10),
    falling: falling.slice(0, 10),
    subjects,
    levels: levels.length >= 2 ? levels : [],
    classes: classes.length >= 2 ? classes : [],
    roster,
  };
}

function levelBuckets(pupils: RankedPupil[]) {
  const grouped = new Map<string, RankedPupil[]>();
  for (const pupil of pupils) {
    const list = grouped.get(pupil.level) ?? [];
    list.push(pupil);
    grouped.set(pupil.level, list);
  }
  return grouped;
}

function levelSheet(current: RankedPupil[], previousPupils: RankedPupil[], sameKind: boolean): LevelSheetRow[] {
  const now = levelBuckets(current);
  const then = levelBuckets(previousPupils);
  const keys = [...new Set([...now.keys(), ...then.keys()])].sort();
  return keys.map((level) => {
    const later = now.get(level) ?? [];
    const earlier = then.get(level) ?? [];
    const from = passPicture(earlier.map((pupil) => pupil.percent));
    const to = passPicture(later.map((pupil) => pupil.percent));
    const fromAverage = mean(earlier.map((pupil) => pupil.percent));
    const toAverage = mean(later.map((pupil) => pupil.percent));
    const averageChange = rateChange(fromAverage, toAverage, sameKind && earlier.length > 0 && later.length > 0);
    return {
      level,
      label: levelLabel(level),
      from_average: fromAverage,
      to_average: toAverage,
      average_change: averageChange,
      movement: movementOf(averageChange),
      from_passed: earlier.length ? from.passed : null,
      to_passed: to.passed,
      to_failed: to.failed,
      from_pupils: from.pupils,
      to_pupils: to.pupils,
      from_pass_rate: earlier.length ? from.pass_rate : null,
      to_pass_rate: to.pass_rate,
      pass_rate_change: rateChange(earlier.length ? from.pass_rate : null, to.pass_rate, sameKind && earlier.length > 0 && later.length > 0),
    };
  });
}

function classSheet(
  current: RankedPupil[],
  previousPupils: RankedPupil[],
  nowGroups: Map<string, CourseGroup>,
  thenGroups: Map<string, CourseGroup>,
  sameKind: boolean,
): ClassSheetRow[] {
  const classes = new Map<number, { label: string; level: string }>();
  for (const pupil of [...current, ...previousPupils]) {
    classes.set(pupil.class_id, { label: pupil.class_label, level: pupil.level });
  }
  const subjectKeys = [...new Set([...nowGroups.keys(), ...thenGroups.keys()])].sort(courseSort);
  const rows: ClassSheetRow[] = [];
  for (const [classId, meta] of classes) {
    const later = current.filter((pupil) => pupil.class_id === classId);
    const earlier = previousPupils.filter((pupil) => pupil.class_id === classId);
    const fromAverage = mean(earlier.map((pupil) => pupil.percent));
    const toAverage = mean(later.map((pupil) => pupil.percent));
    const toPass = passPicture(later.map((pupil) => pupil.percent));
    const averageChange = rateChange(fromAverage, toAverage, sameKind && earlier.length > 0 && later.length > 0);
    rows.push({
      class_id: classId,
      label: meta.label,
      level: meta.level,
      from_average: fromAverage,
      to_average: toAverage,
      average_change: averageChange,
      movement: movementOf(averageChange),
      to_pass_rate: toPass.pass_rate,
      to_passed: toPass.passed,
      to_pupils: toPass.pupils,
      subjects: subjectKeys.map((key) => {
        const fromPupils = (thenGroups.get(key)?.pupils ?? []).filter((pupil) => pupil.classId === classId);
        const toPupils = (nowGroups.get(key)?.pupils ?? []).filter((pupil) => pupil.classId === classId);
        const from = mean(fromPupils.map((pupil) => pupil.percent));
        const to = mean(toPupils.map((pupil) => pupil.percent));
        const nowBasis = nowGroups.get(key)?.basis;
        const thenBasis = thenGroups.get(key)?.basis;
        const comparable = sameKind && from != null && to != null && nowBasis === thenBasis && nowBasis !== 'mixed';
        return { key, name: nowGroups.get(key)?.name ?? thenGroups.get(key)?.name ?? key, from, to, change: rateChange(from, to, comparable) };
      }),
    });
  }
  rows.sort((a, b) => a.level.localeCompare(b.level) || a.label.localeCompare(b.label));
  return rows;
}

export function emptyAnalysis(focus = 'This view', termName = 'this term'): Analysis {
  return {
    reading: `${focus} has no marks for ${termName} yet.`,
    headline: {
      learners: 0, average: null, basis: null, basis_label: null,
      previous_average: null, change: null, paired: 0,
    },
    best: [],
    places: PLACE_BANDS.map((band) => ({ key: band.key, label: band.label, count: 0, share: 0, pupils: [] })),
    improved: [],
    slipping: [],
    courses: [],
    assessments: [],
    cat_vs_exam: null,
    terms_compared: null,
    year: [],
    mark_book: emptyMarkBook(termName),
  };
}

export function analyseMarks(input: AnalyseInput): Analysis {
  const selected = input.terms.find((term) => term.id === input.selectedTermId) ?? input.terms[0];
  if (!selected) return emptyAnalysis(input.focus);
  const ranked = rankTermPupils(input.marks, selected.id);
  const average = mean(ranked.map((pupil) => pupil.percent));
  const basis = majorityBasis(ranked);
  const courses = coursePoints(input.marks, selected.id, average);
  const termMarks = input.marks.filter((mark) => mark.termId === selected.id);
  const cat = catVersusExam(termMarks);
  const assessments = assessmentPoints(termMarks);

  const previous = input.terms
    .filter((term) => term.sequence < selected.sequence)
    .sort((a, b) => b.sequence - a.sequence)[0] ?? null;
  const previousPupils = previous ? rankTermPupils(input.marks, previous.id) : [];
  const pairs = previous ? pairPupils(ranked, previousPupils) : [];
  const previousAverage = pairs.length ? mean(pairs.map((pair) => pair.previous)) : null;
  const pairedNow = pairs.length ? mean(pairs.map((pair) => pair.current)) : null;
  const change = previousAverage != null && pairedNow != null ? round1(pairedNow - previousAverage) : null;

  const headline: Headline = {
    learners: ranked.length,
    average,
    basis,
    basis_label: basisLabel(basis),
    previous_average: previousAverage,
    change,
    paired: pairs.length,
  };

  let compared: TermsCompared | null = null;
  if (previous && (previousPupils.length || ranked.length)) {
    const fromBasis = majorityBasis(previousPupils);
    const toBasis = basis;
    let caution: string | null = null;
    if (!pairs.length) {
      if (!previousPupils.length) caution = `${previous.name} has no marks to compare.`;
      else if (fromBasis && toBasis && fromBasis !== toBasis) {
        caution = `${previous.name} is ${basisLabel(fromBasis)?.toLowerCase()} and ${selected.name} is ${basisLabel(toBasis)?.toLowerCase()}, so the rise or fall is not shown.`;
      } else if (ranked.length) {
        caution = `No pupil has the same kind of mark in both ${previous.name} and ${selected.name}.`;
      }
    }
    const fromClasses = groupAverage(previousPupils, (pupil) => String(pupil.class_id), (pupil) => pupil.class_label);
    const toClasses = groupAverage(ranked, (pupil) => String(pupil.class_id), (pupil) => pupil.class_label);
    const fromLevels = groupAverage(previousPupils, (pupil) => pupil.level, (pupil) => levelLabel(pupil.level));
    const toLevels = groupAverage(ranked, (pupil) => pupil.level, (pupil) => levelLabel(pupil.level));
    const fromCourses = coursePoints(input.marks, previous.id, null);
    const toCourses = courses;
    compared = {
      from: {
        name: previous.name,
        average: mean(previousPupils.map((pupil) => pupil.percent)),
        learners: previousPupils.length,
        basis_label: basisLabel(fromBasis),
      },
      to: {
        name: selected.name,
        average,
        learners: ranked.length,
        basis_label: basisLabel(toBasis),
      },
      paired: pairs.length,
      change,
      caution,
      by_class: joinSlices(fromClasses, toClasses, pairs, (pair) => String(pair.class_id)),
      by_level: joinSlices(fromLevels, toLevels, pairs, (pair) => pair.level),
      by_course: joinCourseSlices(fromCourses, toCourses),
    };
  }

  const year = input.terms
    .filter((term) => term.sequence <= selected.sequence)
    .sort((a, b) => a.sequence - b.sequence)
    .map((term) => {
      const pupils = rankTermPupils(input.marks, term.id);
      const termAverage = mean(pupils.map((pupil) => pupil.percent));
      return termAverage == null ? null : { name: term.name, average: termAverage, learners: pupils.length };
    })
    .filter((point): point is YearPoint => point != null);
  const yearPoints = year.length >= 2 ? year : [];

  const best = ranked.filter((pupil) => pupil.rank <= 10).slice(0, 15);
  const places: PlaceBand[] = PLACE_BANDS.map((band) => {
    const pupils = ranked.filter((pupil) => pupil.rank >= band.from && pupil.rank <= band.to);
    return {
      key: band.key,
      label: band.label,
      count: pupils.length,
      share: ranked.length ? round1((pupils.length / ranked.length) * 100) : 0,
      pupils,
    };
  });
  const improved = pairs
    .filter((pair) => pair.change >= 1)
    .sort((a, b) => b.change - a.change || a.name.localeCompare(b.name))
    .slice(0, 8);
  const slipping = pairs
    .filter((pair) => pair.change <= -1)
    .sort((a, b) => a.change - b.change || a.name.localeCompare(b.name))
    .slice(0, 5);

  const fromBasis = previous ? majorityBasis(previousPupils) : null;
  const sameKind = !previous || !ranked.length || !previousPupils.length || fromBasis === basis;
  const book = buildMarkBook(
    input.marks,
    selected.id,
    previous?.id ?? null,
    ranked,
    previousPupils,
    previous?.name ?? null,
    selected.name,
    sameKind,
  );

  const reading = buildReading({
    focus: input.focus,
    limited: input.limited,
    termName: selected.name,
    headline,
    best,
    courses,
    assessments,
    cat,
    compared,
    book,
  });

  return {
    reading, headline, best, places, improved, slipping, courses, assessments,
    cat_vs_exam: cat, terms_compared: compared, year: yearPoints, mark_book: book,
  };
}

function joinCourseSlices(from: CoursePoint[], to: CoursePoint[]): CompareSlice[] {
  const keys = new Map<string, string>();
  for (const row of [...from, ...to]) keys.set(row.key, row.name);
  const fromOf = new Map(from.map((row) => [row.key, row]));
  const toOf = new Map(to.map((row) => [row.key, row]));
  const slices: CompareSlice[] = [];
  for (const [key, label] of keys) {
    const earlier = fromOf.get(key);
    const later = toOf.get(key);
    const sameKind = earlier && later && earlier.basis === later.basis && earlier.basis !== 'mixed';
    slices.push({
      label,
      from: earlier?.percent ?? null,
      to: later?.percent ?? null,
      change: sameKind ? round1(later.percent - earlier.percent) : null,
      pupils: later?.pupils ?? earlier?.pupils ?? 0,
    });
  }
  slices.sort((a, b) => a.label.localeCompare(b.label));
  return slices;
}
