import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User } from '../../entities/user.entity';
import { BulletinCode, canonicalSubject, MIDTERM_MAXIMA, primaryYear } from './bulletin';
import {
  AnalyseInput, Analysis, analyseMarks, emptyAnalysis, InsightMark, StandingBasis,
} from './academic-analytics';
import { ensureOralScoreColumn } from './bulletin-setup';
import { ensureTermReportTables } from './term-tables';
import { termReport } from './term-bulletin';

const SUPERVISORS = ['dean', 'principal', 'super_admin'];
const LEVELS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'];

const COURSE_NAMES: Record<string, string> = {
  MATH: 'Mathematics',
  SRS: 'Social studies',
  KINY: 'Kinyarwanda',
  ENGLISH: 'English',
  SET: 'SET',
  FRANCAIS: 'French',
  ART: 'Creative arts',
  PE: 'Physical education',
};

interface ClassRef {
  id: number;
  label: string;
  teacher_id: number | null;
  p_level_id: number;
  year: number;
  level: string;
}

interface CourseRef {
  key: string;
  name: string;
  subjectIds: number[];
  midtermMax: number | null;
}

interface Bag { obtained: number; possible: number }

interface Bucket {
  pupilId: number;
  pupilName: string;
  classId: number;
  classLabel: string;
  level: string;
  courseKey: string;
  courseName: string;
  termId: number;
  quiz: Bag;
  homework: Bag;
  exam: Bag;
  midterm: Bag;
  termTest: Bag;
  termExam: Bag;
}

const bag = (): Bag => ({ obtained: 0, possible: 0 });

function add(target: Bag, obtained: number, possible: number) {
  if (!(possible > 0) || !Number.isFinite(obtained)) return;
  target.obtained += obtained;
  target.possible += possible;
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function extraOwner(code: string, name: string): 'ART' | 'PE' | null {
  const blob = `${code} ${name}`.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (blob.includes('ART') || blob.includes('DESSIN')) return 'ART';
  if (/\bEPS\b|\bPES\b|\bPE\b|\bSPORT/.test(blob)) return 'PE';
  return null;
}

function levelName(level: string): string {
  return `Primary ${level.slice(1)}`;
}

function coursesFor(
  cls: ClassRef,
  subjects: { id: number; code: string; name: string; report_max: unknown }[],
  assignedIds: Set<number>,
  fullClass: boolean,
): CourseRef[] {
  const map = new Map<string, CourseRef>();
  for (const row of subjects) {
    if (!fullClass && !assignedIds.has(row.id)) continue;
    const owner = canonicalSubject(row.code, row.name) ?? extraOwner(row.code, row.name);
    const key = owner ?? `subject:${row.id}`;
    if (map.has(key)) continue;
    const maxima = MIDTERM_MAXIMA[cls.year];
    const canonMax = owner && maxima && owner in maxima ? maxima[owner as BulletinCode] : null;
    const reportMax = num(row.report_max);
    map.set(key, {
      key,
      name: owner ? COURSE_NAMES[owner] ?? row.name : row.name,
      subjectIds: [row.id],
      midtermMax: canonMax ?? (reportMax && reportMax > 0 ? reportMax : null),
    });
  }
  if (fullClass) {
    let sheet: ReturnType<typeof termReport> | null = null;
    try { sheet = termReport(cls.year); } catch { sheet = null; }
    for (const owner of ['ART', 'PE'] as const) {
      if (map.has(owner)) continue;
      if (!sheet?.subjects.some((subject) => subject.owner === owner)) continue;
      map.set(owner, { key: owner, name: COURSE_NAMES[owner], subjectIds: [], midtermMax: null });
    }
  }
  return [...map.values()];
}

function toMark(row: Bucket): InsightMark | null {
  const endObtained = row.termTest.obtained + row.termExam.obtained;
  const endPossible = row.termTest.possible + row.termExam.possible;
  const workObtained = row.quiz.obtained + row.homework.obtained + row.exam.obtained;
  const workPossible = row.quiz.possible + row.homework.possible + row.exam.possible;
  let standingObtained = 0;
  let standingPossible = 0;
  let basis: StandingBasis | null = null;
  if (endPossible > 0) {
    standingObtained = endObtained;
    standingPossible = endPossible;
    basis = 'end_of_term';
  } else if (row.midterm.possible > 0) {
    standingObtained = row.midterm.obtained;
    standingPossible = row.midterm.possible;
    basis = 'midterm';
  } else if (workPossible > 0) {
    standingObtained = workObtained;
    standingPossible = workPossible;
    basis = 'assessments';
  }
  if (!basis) return null;
  return {
    pupilId: row.pupilId,
    pupilName: row.pupilName,
    classId: row.classId,
    classLabel: row.classLabel,
    level: row.level,
    courseKey: row.courseKey,
    courseName: row.courseName,
    termId: row.termId,
    standingObtained,
    standingPossible,
    basis,
    quizObtained: row.quiz.obtained,
    quizPossible: row.quiz.possible,
    homeworkObtained: row.homework.obtained,
    homeworkPossible: row.homework.possible,
    examObtained: row.exam.obtained,
    examPossible: row.exam.possible,
    midtermObtained: row.midterm.obtained,
    midtermPossible: row.midterm.possible,
    termTestObtained: row.termTest.obtained,
    termTestPossible: row.termTest.possible,
    termExamObtained: row.termExam.obtained,
    termExamPossible: row.termExam.possible,
  };
}

export async function buildAcademicInsights(
  db: DataSource,
  user: User,
  opts: { termId?: number; level?: string; classId?: number },
  bundle?: { marks: InsightMark[]; termId: number | null },
) {
  const supervisor = SUPERVISORS.includes(user.role);
  if (!supervisor && user.role !== 'teacher') {
    throw new ForbiddenException('Analytics are for teachers and the dean');
  }
  const level = !opts.level || opts.level === 'all' ? null : opts.level;
  if (level && !LEVELS.includes(level)) throw new BadRequestException('Level must be P1 to P6');

  const years = await db.query(
    `SELECT id, name FROM academic_years WHERE status = 'active' ORDER BY id DESC LIMIT 1`,
  );
  const year = years[0] ?? null;
  const blank = (focus: string) => ({
    academic_year: year ? { id: year.id, name: year.name } : null,
    term: null,
    terms: [] as { id: number; name: string; sequence: number; status: string }[],
    scope: supervisor ? 'school' as const : 'teacher' as const,
    focus,
    focus_kind: 'school' as const,
    limited: false,
    nursery_note: false,
    options: { levels: [] as { key: string; label: string }[], classes: [] as { id: number; label: string; level: string }[] },
    filters: { level: level ?? 'all', class_id: opts.classId ?? null },
    ...emptyAnalysis(focus),
  });
  if (!year) return blank(supervisor ? 'The whole school' : 'Your classes');

  const terms: { id: number; name: string; sequence: number; status: string }[] = await db.query(
    `SELECT id, name, sequence, status FROM terms WHERE academic_year_id = $1 ORDER BY sequence ASC`,
    [year.id],
  );
  if (opts.termId && !terms.some((term) => term.id === opts.termId)) {
    throw new BadRequestException('That term is not in the open year');
  }
  const term = opts.termId
    ? terms.find((item) => item.id === opts.termId)!
    : terms.find((item) => item.status === 'active') ?? terms[terms.length - 1];
  if (!term) return blank(supervisor ? 'The whole school' : 'Your classes');

  await ensureTermReportTables(db);
  await ensureOralScoreColumn(db);
  const classRows: any[] = await db.query(
    `SELECT c.id, c.name, c.teacher_id, pl.id AS p_level_id, pl.name AS p_level_name
     FROM classes c
     JOIN p_levels pl ON pl.id = c.p_level_id
     WHERE pl.academic_year_id = $1 AND c.status = 'active' AND c.distributed_at IS NOT NULL
     ORDER BY pl.name ASC, c.name ASC`,
    [year.id],
  );
  const classes: ClassRef[] = classRows
    .map((row) => {
      const primary = primaryYear(row.p_level_name);
      if (primary == null) return null;
      return {
        id: row.id,
        label: `${row.p_level_name}${row.name}`,
        teacher_id: row.teacher_id,
        p_level_id: row.p_level_id,
        year: primary,
        level: `P${primary}`,
      };
    })
    .filter((row): row is ClassRef => row != null);

  const classIds = classes.map((cls) => cls.id);
  const assignments: { class_id: number; subject_id: number }[] = !supervisor && classIds.length
    ? await db.query(
        `SELECT class_id, subject_id FROM teaching_assignments
         WHERE teacher_id = $1 AND class_id = ANY($2)`,
        [user.id, classIds],
      )
    : [];
  const visible = classes.filter((cls) => {
    if (supervisor) return true;
    if (cls.teacher_id === user.id) return true;
    return assignments.some((row) => row.class_id === cls.id);
  });
  if (opts.classId && !visible.some((cls) => cls.id === opts.classId)) {
    throw new ForbiddenException('That class is not in your analytics');
  }
  const chosen = opts.classId ? visible.find((cls) => cls.id === opts.classId)! : null;
  if (level && chosen && chosen.level !== level) {
    throw new BadRequestException('That class is not in the selected level');
  }

  let filtered = visible;
  if (level) filtered = filtered.filter((cls) => cls.level === level);
  if (chosen) filtered = filtered.filter((cls) => cls.id === chosen.id);

  const focus = chosen ? chosen.label : level ? levelName(level) : supervisor ? 'The whole school' : 'Your classes';
  const focusKind = chosen ? 'class' as const : level ? 'level' as const : 'school' as const;
  const limited = !supervisor && filtered.some((cls) => cls.teacher_id !== user.id);
  const presentLevels = new Set(visible.map((cls) => cls.level));

  const loaded = await loadMarks(db, user, {
    supervisor,
    classes: filtered,
    assignments,
    termIds: terms.map((item) => item.id),
    input: {
      focus,
      limited,
      terms: terms.map((item) => ({ id: item.id, name: item.name, sequence: item.sequence })),
      selectedTermId: term.id,
      marks: [],
    },
  });
  if (bundle) {
    bundle.marks = loaded.marks;
    bundle.termId = term?.id ?? null;
  }

  return {
    academic_year: { id: year.id, name: year.name },
    term: { id: term.id, name: term.name, sequence: term.sequence, status: term.status },
    terms: terms.map((item) => ({ id: item.id, name: item.name, sequence: item.sequence, status: item.status })),
    scope: supervisor ? 'school' as const : 'teacher' as const,
    focus,
    focus_kind: focusKind,
    limited,
    nursery_note: supervisor && focusKind === 'school',
    options: {
      levels: LEVELS.filter((key) => presentLevels.has(key)).map((key) => ({ key, label: levelName(key) })),
      classes: visible.map((cls) => ({ id: cls.id, label: cls.label, level: cls.level })),
    },
    filters: { level: level ?? 'all', class_id: chosen?.id ?? null },
    ...loaded.analysis,
  };
}

async function loadMarks(
  db: DataSource,
  user: User,
  args: {
    supervisor: boolean;
    classes: ClassRef[];
    assignments: { class_id: number; subject_id: number }[];
    termIds: number[];
    input: AnalyseInput;
  },
): Promise<{ analysis: Analysis; marks: InsightMark[] }> {
  const { classes, termIds } = args;
  if (!classes.length || !termIds.length) return { analysis: analyseMarks(args.input), marks: [] };
  const classIds = classes.map((cls) => cls.id);
  const levelIds = [...new Set(classes.map((cls) => cls.p_level_id))];
  const subjectRows: { id: number; code: string; name: string; report_max: unknown; p_level_id: number }[] = await db.query(
    `SELECT id, code, name, report_max, p_level_id FROM subjects
     WHERE p_level_id = ANY($1) AND status = 'active'
     ORDER BY id ASC`,
    [levelIds],
  );
  const prepared = classes.map((cls) => {
    const fullClass = args.supervisor || cls.teacher_id === user.id;
    const assignedIds = new Set(
      args.assignments.filter((row) => row.class_id === cls.id).map((row) => row.subject_id),
    );
    let defs = new Map<string, { test: number; exam: number; owner: string }>();
    try {
      defs = new Map(termReport(cls.year).subjects.map((subject) => [subject.code, subject]));
    } catch { defs = new Map(); }
    return {
      cls,
      fullClass,
      courses: coursesFor(
        cls,
        subjectRows.filter((row) => row.p_level_id === cls.p_level_id),
        assignedIds,
        fullClass,
      ),
      defs,
    };
  });

  const pupilRows: { id: number; name: string; current_class_id: number }[] = await db.query(
    `SELECT id, name, current_class_id FROM students
     WHERE current_class_id = ANY($1) AND status::text <> 'transferred'
     ORDER BY name ASC`,
    [classIds],
  );
  const pupils = pupilRows.map((row) => ({
    id: Number(row.id),
    name: row.name,
    classId: Number(row.current_class_id),
  }));
  const pupilById = new Map(pupils.map((pupil) => [pupil.id, pupil]));
  const classOf = new Map(prepared.map((row) => [Number(row.cls.id), row]));

  const assessmentRows: any[] = await db.query(
    `SELECT a.term_id, a.class_id, a.subject_id, sc.student_id, ty.category,
            SUM(sc.score)::float AS obtained, SUM(a.max_score)::float AS possible
     FROM assessment_scores sc
     JOIN assessments a ON a.id = sc.assessment_id
     JOIN assessment_types ty ON ty.id = a.assessment_type_id
     WHERE a.term_id = ANY($1) AND a.class_id = ANY($2)
       AND sc.score IS NOT NULL AND sc.is_absent = false
       AND ty.category IN ('quiz', 'homework', 'exam')
     GROUP BY a.term_id, a.class_id, a.subject_id, sc.student_id, ty.category`,
    [termIds, classIds],
  );
  const midRows: any[] = await db.query(
    `SELECT term_id, class_id, subject_id, student_id, score + COALESCE(oral_score, 0) AS score FROM midterm_scores
     WHERE term_id = ANY($1) AND class_id = ANY($2) AND score IS NOT NULL`,
    [termIds, classIds],
  );
  const finalRows: any[] = await db.query(
    `SELECT term_id, class_id, student_id, subject_code, test, exam FROM term_report_marks
     WHERE term_id = ANY($1) AND class_id = ANY($2)`,
    [termIds, classIds],
  );

  const buckets = new Map<string, Bucket>();
  const take = (termId: number, classId: number, pupilId: number, course: CourseRef) => {
    const pupil = pupilById.get(pupilId);
    const cls = classOf.get(classId)?.cls;
    if (!pupil || !cls || pupil.classId !== classId) return null;
    const key = `${termId}:${pupilId}:${course.key}`;
    let row = buckets.get(key);
    if (!row) {
      row = {
        pupilId, pupilName: pupil.name, classId, classLabel: cls.label, level: cls.level,
        courseKey: course.key, courseName: course.name, termId,
        quiz: bag(), homework: bag(), exam: bag(), midterm: bag(), termTest: bag(), termExam: bag(),
      };
      buckets.set(key, row);
    }
    return row;
  };

  for (const row of assessmentRows) {
    const classId = Number(row.class_id);
    const found = classOf.get(classId);
    const course = found?.courses.find((item) => item.subjectIds.includes(Number(row.subject_id)));
    if (!course) continue;
    const target = take(Number(row.term_id), classId, Number(row.student_id), course);
    const obtained = num(row.obtained);
    const possible = num(row.possible);
    if (!target || obtained == null || possible == null) continue;
    const field = row.category === 'quiz' ? target.quiz : row.category === 'homework' ? target.homework : row.category === 'exam' ? target.exam : null;
    if (field) add(field, obtained, possible);
  }
  for (const row of midRows) {
    const classId = Number(row.class_id);
    const found = classOf.get(classId);
    const course = found?.courses.find((item) => item.subjectIds.includes(Number(row.subject_id)));
    const score = num(row.score);
    if (!course || score == null || !course.midtermMax) continue;
    const target = take(Number(row.term_id), classId, Number(row.student_id), course);
    if (target) add(target.midterm, score, course.midtermMax);
  }
  for (const row of finalRows) {
    const classId = Number(row.class_id);
    const found = classOf.get(classId);
    const def = found?.defs.get(row.subject_code);
    const course = def ? found?.courses.find((item) => item.key === def.owner) : undefined;
    if (!def || !course) continue;
    const target = take(Number(row.term_id), classId, Number(row.student_id), course);
    if (!target) continue;
    const test = num(row.test);
    const exam = num(row.exam);
    if (test != null) add(target.termTest, test, def.test);
    if (exam != null) add(target.termExam, exam, def.exam);
  }

  const marks = [...buckets.values()].map(toMark).filter((mark): mark is InsightMark => mark != null);
  return { analysis: analyseMarks({ ...args.input, marks }), marks };
}
