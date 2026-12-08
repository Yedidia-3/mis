import { DataSource } from 'typeorm';
import { ForbiddenException } from '@nestjs/common';
import { User } from '../../entities/user.entity';
import {
  BulletinCode, canonicalSubject, MIDTERM_MAXIMA, primaryYear,
} from './bulletin';
import { ensureOralScoreColumn } from './bulletin-setup';
import { ensureTermReportTables } from './term-tables';
import { termReport, TermOwner, TermSubjectDef } from './term-bulletin';

const SUPERVISORS = ['dean', 'principal', 'super_admin'];

export const COMPARE_SCALES = [
  { key: 'quiz', label: 'Quiz' },
  { key: 'homework', label: 'Homework' },
  { key: 'exam', label: 'Exam' },
  { key: 'midterm', label: 'Mid-term' },
  { key: 'final', label: 'Final exam' },
] as const;

export type CompareScale = (typeof COMPARE_SCALES)[number]['key'];

const SCALE_KEYS: CompareScale[] = COMPARE_SCALES.map((s) => s.key);

export interface CompareScores {
  quiz: number | null;
  homework: number | null;
  exam: number | null;
  midterm: number | null;
  final: number | null;
}

const emptyScores = (): CompareScores => ({
  quiz: null, homework: null, exam: null, midterm: null, final: null,
});

const percent = (obtained: number, possible: number): number | null => {
  if (!(possible > 0)) return null;
  return Math.round(Math.min(100, (obtained / possible) * 100) * 10) / 10;
};

const average = (values: (number | null)[]): number | null => {
  const nums = values.filter((v): v is number => v != null);
  if (!nums.length) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
};

/** Art and PE are not bulletin subjects. They still have an end-of-term row. */
function extraOwner(code: string, name: string): 'ART' | 'PE' | null {
  const blob = `${code} ${name}`.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (blob.includes('ART') || blob.includes('DESSIN')) return 'ART';
  if (/\bEPS\b|\bPES\b|\bPE\b|\bSPORT/.test(blob)) return 'PE';
  return null;
}

function ownerOf(code: string, name: string): TermOwner | null {
  const canon = canonicalSubject(code, name);
  if (canon) return canon;
  return extraOwner(code, name);
}

interface ClassRef {
  id: number;
  label: string;
  teacher_id: number | null;
  p_level_id: number;
  p_level_name: string;
  year: number;
}

interface SubjectRef {
  id: number | null;
  code: string;
  name: string;
  owner: TermOwner | null;
}

/**
 * Quiz, homework, class exam, mid-term, and end-of-term final, as percentages.
 * A subject teacher sees the courses they teach. A class teacher sees every
 * subject in that class. The dean sees every primary class.
 */
export async function buildPerformanceCompare(
  db: DataSource,
  user: User,
  ctx: { year: { id: number; name: string }; term: any; terms: any[] },
  classId?: number,
) {
  const supervisor = SUPERVISORS.includes(user.role);
  await ensureTermReportTables(db);
  await ensureOralScoreColumn(db);

  const classRows: any[] = await db.query(
    `SELECT c.id, c.name, c.teacher_id, pl.id AS p_level_id, pl.name AS p_level_name
     FROM classes c
     JOIN p_levels pl ON pl.id = c.p_level_id
     WHERE pl.academic_year_id = $1 AND c.status = 'active' AND c.distributed_at IS NOT NULL
     ORDER BY pl.name ASC, c.name ASC`,
    [ctx.year.id],
  );
  const classes: ClassRef[] = classRows
    .map((r) => ({
      id: r.id,
      label: `${r.p_level_name}${r.name}`,
      teacher_id: r.teacher_id,
      p_level_id: r.p_level_id,
      p_level_name: r.p_level_name,
      year: primaryYear(r.p_level_name) as number,
    }))
    .filter((r) => r.year != null);

  const assignments: { class_id: number; subject_id: number; teacher_id: number }[] = classes.length
    ? await db.query(
        `SELECT class_id, subject_id, teacher_id FROM teaching_assignments
         WHERE class_id = ANY($1)`,
        [classes.map((c) => c.id)],
      )
    : [];

  const visible = classes.filter((cls) => {
    if (supervisor) return true;
    if (cls.teacher_id === user.id) return true;
    return assignments.some((a) => a.class_id === cls.id && a.teacher_id === user.id);
  });

  if (classId && !visible.some((c) => c.id === classId)) {
    throw new ForbiddenException('That class is not in your analytics');
  }

  const levelIds = [...new Set(visible.map((c) => c.p_level_id))];
  const subjectRows: any[] = levelIds.length
    ? await db.query(
        `SELECT id, code, name, p_level_id FROM subjects
         WHERE p_level_id = ANY($1) AND status = 'active'
         ORDER BY name ASC`,
        [levelIds],
      )
    : [];

  const classIds = visible.map((c) => c.id);
  const pupilRows: any[] = classIds.length
    ? await db.query(
        `SELECT id, name, current_class_id FROM students
         WHERE current_class_id = ANY($1) AND status::text <> 'transferred'
         ORDER BY name ASC`,
        [classIds],
      )
    : [];

  const assessmentRows: any[] = classIds.length
    ? await db.query(
        `SELECT a.class_id, a.subject_id, sc.student_id, ty.category,
                SUM(sc.score)::float AS obtained, SUM(a.max_score)::float AS possible
         FROM assessment_scores sc
         JOIN assessments a ON a.id = sc.assessment_id
         JOIN assessment_types ty ON ty.id = a.assessment_type_id
         WHERE a.term_id = $1 AND a.class_id = ANY($2)
           AND sc.score IS NOT NULL AND sc.is_absent = false
           AND ty.category IN ('quiz', 'homework', 'exam')
         GROUP BY a.class_id, a.subject_id, sc.student_id, ty.category`,
        [ctx.term.id, classIds],
      )
    : [];

  const midRows: any[] = classIds.length
    ? await db.query(
        `SELECT class_id, subject_id, student_id, score + COALESCE(oral_score, 0) AS score FROM midterm_scores
         WHERE term_id = $1 AND class_id = ANY($2) AND score IS NOT NULL`,
        [ctx.term.id, classIds],
      )
    : [];

  const finalRows: any[] = classIds.length
    ? await db.query(
        `SELECT class_id, student_id, subject_code, test, exam FROM term_report_marks
         WHERE term_id = $1 AND class_id = ANY($2)`,
        [ctx.term.id, classIds],
      )
    : [];

  const assessmentOf = new Map<string, { obtained: number; possible: number }>();
  for (const row of assessmentRows) {
    assessmentOf.set(`${row.class_id}:${row.subject_id}:${row.student_id}:${row.category}`, {
      obtained: Number(row.obtained),
      possible: Number(row.possible),
    });
  }
  const midOf = new Map<string, number>();
  for (const row of midRows) midOf.set(`${row.class_id}:${row.subject_id}:${row.student_id}`, Number(row.score));

  const finalOf = new Map<string, { obtained: number; possible: number }>();
  for (const cls of visible) {
    let sheet;
    try { sheet = termReport(cls.year); } catch { continue; }
    const defs = new Map<string, TermSubjectDef>(sheet.subjects.map((s) => [s.code, s]));
    for (const row of finalRows.filter((r) => r.class_id === cls.id)) {
      const def = defs.get(row.subject_code);
      if (!def) continue;
      let obtained = 0;
      let possible = 0;
      if (row.test != null && row.test !== '') { obtained += Number(row.test); possible += def.test; }
      if (row.exam != null && row.exam !== '') { obtained += Number(row.exam); possible += def.exam; }
      if (possible <= 0) continue;
      const key = `${cls.id}:${def.owner}:${row.student_id}`;
      const prev = finalOf.get(key) ?? { obtained: 0, possible: 0 };
      prev.obtained += obtained;
      prev.possible += possible;
      finalOf.set(key, prev);
    }
  }

  const built = visible.map((cls) => {
    const isClassTeacher = supervisor || cls.teacher_id === user.id;
    const mineIds = new Set(
      assignments
        .filter((a) => a.class_id === cls.id && (supervisor || a.teacher_id === user.id))
        .map((a) => a.subject_id),
    );
    const levelSubjects = subjectRows.filter((s) => s.p_level_id === cls.p_level_id);
    const pool = isClassTeacher ? levelSubjects : levelSubjects.filter((s) => mineIds.has(s.id));
    const picked = new Map<string, SubjectRef>();
    for (const row of pool) {
      const owner = ownerOf(row.code, row.name);
      const key = owner ?? `id:${row.id}`;
      const prev = picked.get(key);
      if (!prev || mineIds.has(row.id)) {
        picked.set(key, { id: row.id, code: row.code, name: row.name, owner });
      }
    }
    if (isClassTeacher) {
      let sheet;
      try { sheet = termReport(cls.year); } catch { sheet = null; }
      for (const owner of ['ART', 'PE'] as const) {
        if ([...picked.values()].some((s) => s.owner === owner)) continue;
        const def = sheet?.subjects.find((s) => s.owner === owner);
        if (!def) continue;
        picked.set(owner, { id: null, code: owner, name: def.name, owner });
      }
    }

    const pupils = pupilRows.filter((p) => p.current_class_id === cls.id);
    const includePupils = classId === cls.id;
    const maxima = MIDTERM_MAXIMA[cls.year];

    const subjects = [...picked.values()].map((subject) => {
      const canon = subject.owner && subject.owner !== 'ART' && subject.owner !== 'PE'
        ? subject.owner as BulletinCode
        : null;
      const midMax = canon && maxima ? maxima[canon] : null;
      const scores = pupils.map((pupil) => {
        const out = emptyScores();
        if (subject.id != null) {
          for (const scale of ['quiz', 'homework', 'exam'] as const) {
            const bag = assessmentOf.get(`${cls.id}:${subject.id}:${pupil.id}:${scale}`);
            out[scale] = bag ? percent(bag.obtained, bag.possible) : null;
          }
          const mid = midOf.get(`${cls.id}:${subject.id}:${pupil.id}`);
          out.midterm = mid != null && midMax ? percent(mid, midMax) : null;
        }
        if (subject.owner) {
          const fin = finalOf.get(`${cls.id}:${subject.owner}:${pupil.id}`);
          out.final = fin ? percent(fin.obtained, fin.possible) : null;
        }
        return { student_id: pupil.id as number, name: pupil.name as string, scores: out };
      });
      const averages = emptyScores();
      for (const key of SCALE_KEYS) averages[key] = average(scores.map((s) => s.scores[key]));
      return {
        subject_id: subject.id,
        code: subject.code,
        name: subject.name,
        averages,
        pupils: includePupils ? scores : [],
      };
    });

    return {
      class_id: cls.id,
      label: cls.label,
      class_teacher: isClassTeacher,
      learners: pupils.length,
      subjects,
    };
  });

  return {
    academic_year: ctx.year,
    term: ctx.term,
    terms: ctx.terms,
    scope: supervisor ? 'school' as const : 'teacher' as const,
    scales: COMPARE_SCALES,
    classes: built,
  };
}
