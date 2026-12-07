import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { User } from '../../entities/user.entity';
import {
  BULLETIN_ORDER, BulletinCode, canonicalSubject, midtermCopy, primaryYear,
} from './bulletin';
import { ensureBulletinSubjects } from './bulletin-setup';
import { buildPerformanceCompare, COMPARE_SCALES } from './performance-compare';
import { bandOf } from './school-band';

const SUPERVISORS = ['dean', 'principal', 'super_admin'];

export const PERFORMANCE_BANDS = [
  { key: 'below_50', label: 'Below 50%', min: 0, max: 49.999 },
  { key: 'b50_59', label: '50–59.99%', min: 50, max: 59.999 },
  { key: 'b60_69', label: '60–69.99%', min: 60, max: 69.999 },
  { key: 'b70_79', label: '70–79.99%', min: 70, max: 79.999 },
  { key: 'b80_89', label: '80–89.99%', min: 80, max: 89.999 },
  { key: 'b90_100', label: '90–100%', min: 90, max: 100 },
] as const;

@Injectable()
export class SummaryService {
  private readonly logger = new Logger(SummaryService.name);

  constructor(@InjectDataSource() private db: DataSource) {}

  /** School-wide mid-term summary for the dean, shaped like the reference sheet. */
  async school(user: User, termId?: number) {
    this.assertDean(user);
    const ctx = await this.context(termId);
    if (!ctx) {
      return {
        academic_year: null, term: null, bands: PERFORMANCE_BANDS,
        by_grade: [], classes: [], grades: [], whole_school: null,
        subject_performance: { by_grade: [], school: [], weakest: null, strongest: null },
      };
    }

    const classes = await this.primaryClasses(ctx.year.id);
    const built = await Promise.all(classes.map((cls) => this.buildClass(cls, ctx.term.id)));
    return this.packSchool(ctx, built);
  }

  /** What one teacher may see: their lessons, and read-only class sheets when they are class teacher. */
  async mine(user: User, termId?: number) {
    if (user.role !== 'teacher' && !SUPERVISORS.includes(user.role)) {
      throw new ForbiddenException('Analytics are for teachers and the dean');
    }
    const ctx = await this.context(termId);
    if (!ctx) {
      return {
        academic_year: null, term: null, terms: [], lessons: [], class_teacher_classes: [],
        subject_performance: { subjects: [], weakest: null, strongest: null },
      };
    }

    const classes = await this.primaryClasses(ctx.year.id);
    const assignments: { class_id: number; subject_id: number; code: string; name: string }[] =
      user.role === 'teacher'
        ? await this.db.query(
            `SELECT ta.class_id, ta.subject_id, s.code, s.name
             FROM teaching_assignments ta
             JOIN subjects s ON s.id = ta.subject_id
             WHERE ta.teacher_id = $1 AND s.status = 'active'`,
            [user.id],
          )
        : [];

    const lessons = [];
    const classTeacherClasses = [];

    for (const cls of classes) {
      const built = await this.buildClass(cls, ctx.term.id);
      const isClassTeacher = cls.teacher_id === user.id || SUPERVISORS.includes(user.role);
      if (isClassTeacher) {
        classTeacherClasses.push({
          class_id: cls.id,
          label: cls.label,
          learners: built.learners,
          average: built.average,
          bands: built.bands,
          subjects: built.subjects,
          read_only: true,
        });
      }

      const mineSubjects = SUPERVISORS.includes(user.role)
        ? built.subjects
        : built.subjects.filter((subject) =>
            assignments.some((a) => a.class_id === cls.id && a.subject_id === subject.subject_id),
          );
      for (const subject of mineSubjects) {
        lessons.push({
          class_id: cls.id,
          label: cls.label,
          subject,
          learners: built.learners,
          average: built.average,
        });
      }
    }

    return {
      academic_year: ctx.year,
      term: ctx.term,
      terms: ctx.terms,
      bands: PERFORMANCE_BANDS,
      lessons,
      class_teacher_classes: classTeacherClasses,
      subject_performance: this.packTeacherSubjects(lessons),
    };
  }

  /** Quiz, homework, exam, mid-term, and final exam, scoped to what this person teaches. */
  async compare(user: User, termId?: number, classId?: number) {
    if (user.role !== 'teacher' && !SUPERVISORS.includes(user.role)) {
      throw new ForbiddenException('Analytics are for teachers and the dean');
    }
    const ctx = await this.context(termId);
    if (!ctx) {
      return { academic_year: null, term: null, terms: [], scope: 'teacher' as const, scales: COMPARE_SCALES, classes: [] };
    }
    return buildPerformanceCompare(this.db, user, ctx, classId);
  }

  async classSummary(user: User, classId: number, termId?: number) {
    const ctx = await this.context(termId);
    if (!ctx) throw new BadRequestException('No active academic year');
    const classes = await this.primaryClasses(ctx.year.id);
    const cls = classes.find((c) => c.id === classId);
    if (!cls) throw new BadRequestException('That class is not on the mid-term analytics');

    if (!SUPERVISORS.includes(user.role)) {
      if (user.role !== 'teacher') throw new ForbiddenException();
      const allowed = cls.teacher_id === user.id
        || (await this.db.query(
          `SELECT 1 FROM teaching_assignments WHERE teacher_id = $1 AND class_id = $2 LIMIT 1`,
          [user.id, classId],
        )).length;
      if (!allowed) throw new ForbiddenException('You can only open analytics for classes you teach');
    }

    const built = await this.buildClass(cls, ctx.term.id);
    const readOnly = SUPERVISORS.includes(user.role) || cls.teacher_id === user.id;
    return {
      academic_year: ctx.year,
      term: ctx.term,
      bands: PERFORMANCE_BANDS,
      class: {
        class_id: cls.id,
        label: cls.label,
        learners: built.learners,
        average: built.average,
        bands: built.bands,
        subjects: built.subjects,
        read_only: readOnly,
      },
    };
  }

  /**
   * Small questions about the mid-term summary. Uses NVIDIA_API_KEY when set on
   * the API host (NVIDIA Integrate / NIM, OpenAI-compatible); otherwise answers
   * from the same numbers the tables show.
   */
  async ask(user: User, question: string, termId?: number) {
    const q = (question ?? '').trim();
    if (q.length < 3) throw new BadRequestException('Ask a short question about the mid-term analytics');
    if (q.length > 400) throw new BadRequestException('Keep the question under 400 characters');

    const summary = SUPERVISORS.includes(user.role)
      ? await this.school(user, termId)
      : await this.mine(user, termId);

    const facts = this.factsForAsk(summary);
    const key = this.nvidiaApiKey();
    if (key) {
      try {
        const answer = await this.askNvidia(key, q, facts);
        return { answer, source: 'ai' as const, term: summary.term, academic_year: summary.academic_year };
      } catch (error) {
        this.logger.warn(`NVIDIA summary ask failed; using local answer. ${error instanceof Error ? error.message : error}`);
      }
    }
    return {
      answer: this.localAnswer(q, facts),
      source: key ? 'fallback' as const : 'local' as const,
      term: summary.term,
      academic_year: summary.academic_year,
    };
  }

  private assertDean(user: User) {
    if (!SUPERVISORS.includes(user.role)) {
      throw new ForbiddenException('Only the dean can open the school analytics');
    }
  }

  private async context(termId?: number) {
    const years = await this.db.query(
      `SELECT id, name FROM academic_years WHERE status = 'active' ORDER BY id DESC LIMIT 1`,
    );
    const year = years[0];
    if (!year) return null;
    const terms = await this.db.query(
      `SELECT id, name, sequence, status FROM terms WHERE academic_year_id = $1 ORDER BY sequence ASC`,
      [year.id],
    );
    const term = termId
      ? terms.find((t: any) => t.id === termId)
      : terms.find((t: any) => t.status === 'active') ?? terms[terms.length - 1];
    if (!term) return null;
    return { year, term, terms };
  }

  private async primaryClasses(yearId: number) {
    await ensureBulletinSubjects(this.db);
    const rows: any[] = await this.db.query(
      `SELECT c.id, c.name, c.teacher_id, pl.id AS p_level_id, pl.name AS p_level_name
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       WHERE pl.academic_year_id = $1 AND c.status = 'active' AND c.distributed_at IS NOT NULL
       ORDER BY pl.name ASC, c.name ASC`,
      [yearId],
    );
    return rows
      .map((r) => ({
        ...r,
        label: `${r.p_level_name}${r.name}`,
        year: primaryYear(r.p_level_name),
        band: bandOf(r.p_level_name),
      }))
      .filter((r) => r.year != null);
  }

  private async buildClass(cls: any, termId: number) {
    const copy = midtermCopy(cls.year);
    const dbSubjects: any[] = await this.db.query(
      `SELECT id, name, code, report_max FROM subjects
       WHERE p_level_id = $1 AND status = 'active'`,
      [cls.p_level_id],
    );
    const byCanon = new Map<BulletinCode, any>();
    for (const row of dbSubjects) {
      const code = canonicalSubject(row.code, row.name);
      if (code && !byCanon.has(code)) byCanon.set(code, row);
    }
    const subjects = BULLETIN_ORDER.map((code) => {
      const meta = copy.subjects.find((s) => s.code === code)!;
      const row = byCanon.get(code);
      return row ? { id: row.id, code, name: meta.name, max: meta.max } : null;
    }).filter(Boolean) as { id: number; code: BulletinCode; name: string; max: number }[];

    const roster: any[] = await this.db.query(
      `SELECT id, name FROM students
       WHERE current_class_id = $1 AND status::text <> 'transferred'
       ORDER BY name ASC`,
      [cls.id],
    );
    const learners = roster.length;
    const scores: any[] = subjects.length
      ? await this.db.query(
          `SELECT student_id, subject_id, score FROM midterm_scores
           WHERE class_id = $1 AND term_id = $2 AND subject_id = ANY($3)`,
          [cls.id, termId, subjects.map((s) => s.id)],
        )
      : [];
    const scoreMap = new Map<string, number>(
      scores.map((r) => [`${r.student_id}:${r.subject_id}`, Number(r.score)]),
    );

    const pupilPercents: number[] = [];
    const bandCounts = Object.fromEntries(PERFORMANCE_BANDS.map((b) => [b.key, 0])) as Record<string, number>;

    for (const pupil of roster) {
      let total = 0;
      let max = 0;
      let any = false;
      for (const subject of subjects) {
        max += subject.max;
        const value = scoreMap.get(`${pupil.id}:${subject.id}`);
        if (value !== undefined) {
          total += value;
          any = true;
        }
      }
      if (!any || max <= 0) continue;
      const percentage = Math.min(100, Math.round((total / max) * 10000) / 100);
      pupilPercents.push(percentage);
      const band = PERFORMANCE_BANDS.find((b) => percentage >= b.min && percentage <= b.max) ?? PERFORMANCE_BANDS[0];
      bandCounts[band.key] += 1;
    }

    const subjectRows = subjects.map((subject) => {
      let obtained = 0;
      for (const pupil of roster) {
        obtained += scoreMap.get(`${pupil.id}:${subject.id}`) ?? 0;
      }
      const possible = learners * subject.max;
      const performance = possible > 0 ? Math.round((obtained / possible) * 10000) / 100 : null;
      return {
        subject_id: subject.id,
        code: subject.code,
        name: subject.name,
        max: subject.max,
        marks_obtained: Math.round(obtained * 100) / 100,
        possible_marks: possible,
        performance,
      };
    });

    const average = pupilPercents.length
      ? Math.round((pupilPercents.reduce((a, b) => a + b, 0) / pupilPercents.length) * 100) / 100
      : null;

    return {
      class_id: cls.id,
      label: cls.label,
      p_level_name: cls.p_level_name,
      year: cls.year as number,
      learners,
      recorded_learners: pupilPercents.length,
      average,
      bands: bandCounts,
      subjects: subjectRows,
    };
  }

  private packSchool(ctx: { year: any; term: any; terms: any[] }, built: Awaited<ReturnType<SummaryService['buildClass']>>[]) {
    const gradeYears = [...new Set(built.map((c) => c.year))].sort((a, b) => a - b);
    const byGrade = gradeYears.map((year) => {
      const classes = built.filter((c) => c.year === year);
      const bands = Object.fromEntries(PERFORMANCE_BANDS.map((b) => [b.key, 0])) as Record<string, number>;
      let learners = 0;
      for (const cls of classes) {
        learners += cls.learners;
        for (const band of PERFORMANCE_BANDS) bands[band.key] += cls.bands[band.key] ?? 0;
      }
      return {
        grade: `P${year}`,
        grade_label: year === 1 ? 'Primary One' : year === 2 ? 'Primary Two' : year === 3 ? 'Primary Three'
          : year === 4 ? 'Primary Four' : year === 5 ? 'Primary Five' : `Primary ${year}`,
        year,
        learners,
        bands,
        total: Object.values(bands).reduce((a, b) => a + b, 0),
      };
    });

    const grades = gradeYears.map((year) => {
      const classes = built.filter((c) => c.year === year);
      const learners = classes.reduce((n, c) => n + c.learners, 0);
      const weighted = classes.reduce((n, c) => n + (c.average == null ? 0 : c.average * c.learners), 0);
      const counted = classes.reduce((n, c) => n + (c.average == null ? 0 : c.learners), 0);
      return {
        grade: `P${year}`,
        grade_label: byGrade.find((g) => g.year === year)?.grade_label ?? `P${year}`,
        year,
        learners,
        average: counted ? Math.round((weighted / counted) * 100) / 100 : null,
      };
    });

    const wholeLearners = grades.reduce((n, g) => n + g.learners, 0);
    const wholeWeighted = grades.reduce((n, g) => n + (g.average == null ? 0 : g.average * g.learners), 0);
    const wholeCounted = grades.reduce((n, g) => n + (g.average == null ? 0 : g.learners), 0);
    const subjectPerformance = this.packSchoolSubjects(built, byGrade);

    return {
      academic_year: ctx.year,
      term: ctx.term,
      terms: ctx.terms,
      bands: PERFORMANCE_BANDS,
      by_grade: byGrade,
      classes: built.map((c) => ({
        class_id: c.class_id,
        label: c.label,
        year: c.year,
        learners: c.learners,
        average: c.average,
        subjects: c.subjects,
        bands: c.bands,
      })),
      grades,
      whole_school: {
        learners: wholeLearners,
        average: wholeCounted ? Math.round((wholeWeighted / wholeCounted) * 100) / 100 : null,
      },
      subject_performance: subjectPerformance,
    };
  }

  /** Mid-term subject totals by grade and for the whole school. */
  private packSchoolSubjects(
    built: Awaited<ReturnType<SummaryService['buildClass']>>[],
    byGrade: { year: number; grade: string; grade_label: string }[],
  ) {
    const byGradeSubjects = byGrade.map((grade) => {
      const classes = built.filter((c) => c.year === grade.year);
      const bag = new Map<string, {
        code: string; name: string; marks_obtained: number; possible_marks: number; classes: number;
      }>();
      for (const cls of classes) {
        for (const subject of cls.subjects) {
          const key = subject.code || subject.name;
          const row = bag.get(key) ?? {
            code: subject.code,
            name: subject.name,
            marks_obtained: 0,
            possible_marks: 0,
            classes: 0,
          };
          row.marks_obtained += Number(subject.marks_obtained) || 0;
          row.possible_marks += Number(subject.possible_marks) || 0;
          row.classes += 1;
          bag.set(key, row);
        }
      }
      const subjects = [...bag.values()]
        .map((row) => ({
          code: row.code,
          name: row.name,
          marks_obtained: Math.round(row.marks_obtained * 100) / 100,
          possible_marks: row.possible_marks,
          performance: row.possible_marks > 0
            ? Math.round((row.marks_obtained / row.possible_marks) * 10000) / 100
            : null,
          classes: row.classes,
        }))
        .sort((a, b) => (a.performance ?? -1) - (b.performance ?? -1));
      const ranked = subjects.filter((s) => s.performance != null);
      return {
        grade: grade.grade,
        grade_label: grade.grade_label,
        year: grade.year,
        subjects,
        weakest: ranked[0] ?? null,
        strongest: ranked.length ? ranked[ranked.length - 1] : null,
      };
    });

    const schoolBag = new Map<string, {
      code: string; name: string; marks_obtained: number; possible_marks: number; classes: number;
    }>();
    for (const grade of byGradeSubjects) {
      for (const subject of grade.subjects) {
        const key = subject.code || subject.name;
        const row = schoolBag.get(key) ?? {
          code: subject.code,
          name: subject.name,
          marks_obtained: 0,
          possible_marks: 0,
          classes: 0,
        };
        row.marks_obtained += subject.marks_obtained;
        row.possible_marks += subject.possible_marks;
        row.classes += subject.classes;
        schoolBag.set(key, row);
      }
    }
    const school = [...schoolBag.values()]
      .map((row) => ({
        code: row.code,
        name: row.name,
        marks_obtained: Math.round(row.marks_obtained * 100) / 100,
        possible_marks: row.possible_marks,
        performance: row.possible_marks > 0
          ? Math.round((row.marks_obtained / row.possible_marks) * 10000) / 100
          : null,
        classes: row.classes,
      }))
      .sort((a, b) => (a.performance ?? -1) - (b.performance ?? -1));
    const ranked = school.filter((s) => s.performance != null);

    return {
      by_grade: byGradeSubjects,
      school,
      weakest: ranked[0] ?? null,
      strongest: ranked.length ? ranked[ranked.length - 1] : null,
    };
  }

  /** Aggregate one teacher's recorded courses into subject performance. */
  private packTeacherSubjects(lessons: {
    class_id: number;
    label: string;
    learners: number;
    subject: {
      subject_id: number; code?: string; name: string;
      marks_obtained: number; possible_marks: number; performance: number | null;
    };
  }[]) {
    const bag = new Map<string, {
      code: string; name: string; marks_obtained: number; possible_marks: number;
      classes: number; class_labels: string[];
    }>();
    for (const lesson of lessons) {
      const subject = lesson.subject;
      const key = subject.code || String(subject.subject_id) || subject.name;
      const row = bag.get(key) ?? {
        code: subject.code ?? '',
        name: subject.name,
        marks_obtained: 0,
        possible_marks: 0,
        classes: 0,
        class_labels: [],
      };
      row.marks_obtained += Number(subject.marks_obtained) || 0;
      row.possible_marks += Number(subject.possible_marks) || 0;
      row.classes += 1;
      if (!row.class_labels.includes(lesson.label)) row.class_labels.push(lesson.label);
      bag.set(key, row);
    }
    const subjects = [...bag.values()]
      .map((row) => ({
        code: row.code,
        name: row.name,
        marks_obtained: Math.round(row.marks_obtained * 100) / 100,
        possible_marks: row.possible_marks,
        performance: row.possible_marks > 0
          ? Math.round((row.marks_obtained / row.possible_marks) * 10000) / 100
          : null,
        classes: row.classes,
        class_labels: row.class_labels,
      }))
      .sort((a, b) => (a.performance ?? -1) - (b.performance ?? -1));
    const ranked = subjects.filter((s) => s.performance != null);
    return {
      subjects,
      weakest: ranked[0] ?? null,
      strongest: ranked.length ? ranked[ranked.length - 1] : null,
    };
  }

  private factsForAsk(summary: any): string {
    if (!summary?.term) return 'No active term is open yet.';
    if (summary.whole_school) {
      const sp = summary.subject_performance;
      const lines = [
        `Academic year ${summary.academic_year?.name}, ${summary.term?.name}. Mid-term only.`,
        `Whole school: ${summary.whole_school.learners} learners, average ${summary.whole_school.average ?? 'n/a'}%.`,
        ...((summary.grades ?? []).map((g: any) => `${g.grade_label}: ${g.learners} learners, average ${g.average ?? 'n/a'}%.`)),
        ...((summary.classes ?? []).slice(0, 40).map((c: any) => `${c.label}: ${c.learners} learners, average ${c.average ?? 'n/a'}%.`)),
        ...(sp?.school ?? []).map((s: any) =>
          `Subject ${s.name}: ${s.performance ?? 'n/a'}% (${s.marks_obtained}/${s.possible_marks}).`),
        sp?.weakest ? `Weakest subject overall: ${sp.weakest.name} at ${sp.weakest.performance}%.` : '',
        sp?.strongest ? `Strongest subject overall: ${sp.strongest.name} at ${sp.strongest.performance}%.` : '',
      ].filter(Boolean);
      return lines.join('\n');
    }
    const sp = summary.subject_performance;
    const lines = [
      `Academic year ${summary.academic_year?.name}, ${summary.term?.name}. Mid-term only.`,
      ...((summary.lessons ?? []).map((l: any) =>
        `${l.label} ${l.subject.name}: obtained ${l.subject.marks_obtained} / ${l.subject.possible_marks} = ${l.subject.performance ?? 'n/a'}%.`)),
      ...((summary.class_teacher_classes ?? []).map((c: any) =>
        `Class teacher view ${c.label}: ${c.learners} learners, average ${c.average ?? 'n/a'}%.`)),
      ...(sp?.subjects ?? []).map((s: any) =>
        `Your subject ${s.name}: ${s.performance ?? 'n/a'}% across ${s.classes} class(es).`),
      sp?.weakest ? `Your weakest subject: ${sp.weakest.name} at ${sp.weakest.performance}%.` : '',
      sp?.strongest ? `Your strongest subject: ${sp.strongest.name} at ${sp.strongest.performance}%.` : '',
    ].filter(Boolean);
    return lines.join('\n') || 'No mid-term marks have been recorded for you yet.';
  }

  private localAnswer(question: string, facts: string): string {
    const q = question.toLowerCase();
    const lines = facts.split('\n').filter(Boolean);
    if (/whole school|overall|school average/.test(q)) {
      const hit = lines.find((l) => /Whole school/i.test(l));
      if (hit) return hit;
    }
    for (const line of lines) {
      const key = line.split(':')[0]?.toLowerCase() ?? '';
      if (key && q.includes(key.replace(/\s+/g, ' ').trim().slice(0, 12))) return line;
    }
    return `From the mid-term analytics:\n${lines.slice(0, 8).join('\n')}`;
  }

  private nvidiaApiKey(): string {
    const fromEnv = (process.env.NVIDIA_API_KEY ?? '').trim();
    if (fromEnv) return fromEnv;
    for (const file of [join(process.cwd(), '.nvidia_api_key'), join(process.cwd(), 'nvidia.secret')]) {
      try {
        if (!existsSync(file)) continue;
        const value = readFileSync(file, 'utf8').trim();
        if (value) return value;
      } catch {
        /* ignore missing optional secret file */
      }
    }
    return '';
  }

  private async askNvidia(apiKey: string, question: string, facts: string): Promise<string> {
    const base = (process.env.NVIDIA_API_BASE ?? 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
    const model = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-bolt-e4b';
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 400,
        messages: [
          {
            role: 'system',
            content:
              'You answer short questions about Jericho School mid-term analytics. Use only the facts given. If the facts do not say, say you do not know. Keep answers under 80 words.',
          },
          { role: 'user', content: `Facts:\n${facts}\n\nQuestion: ${question}` },
        ],
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`NVIDIA ${res.status}: ${text.slice(0, 200)}`);
    }
    const body: any = await res.json();
    const answer = body?.choices?.[0]?.message?.content?.trim();
    if (!answer) throw new Error('Empty AI answer');
    return answer;
  }
}
