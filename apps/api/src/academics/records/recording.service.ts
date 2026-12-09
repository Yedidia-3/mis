import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { User } from '../../entities/user.entity';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  BULLETIN_ORDER, BulletinCode, canonicalSubject, languageParts,
  midtermCopy, nurseryClassTitle, NURSERY_AREAS, NURSERY_CODES,
  NURSERY_DECISIONS, NURSERY_RATINGS, NurseryDecision, NurseryRating, primaryYear,
} from './bulletin';
import { ensureBulletinSubjects, ensureOralScoreColumn } from './bulletin-setup';
import { languageGroup, splitLanguageMark, suggestedTermTest } from './language-marks';
import { bandOf } from './school-band';
import { CONDUCT_MAX, termReport, TermOwner, VERDICTS } from './term-bulletin';
import { ensureTermReportTables } from './term-tables';

const SUPERVISORS = ['dean', 'principal', 'super_admin'];

export interface RecordingScoreInput {
  student_id: number;
  subject_id: number;
  score?: number | null;
  oral?: number | null;
}
export interface RecordingRatingInput { student_id: number; subject_code: string; rating?: NurseryRating | null }
export interface RecordingTextInput { student_id: number; observation?: string | null }
export interface RecordingDecisionInput { student_id: number; decision?: NurseryDecision | null }

export interface RecordingTermMarkInput {
  student_id: number;
  subject_code: string;
  test?: number | null;
  exam?: number | null;
}
export interface RecordingConductInput {
  student_id: number;
  conduct?: number | null;
  observation?: string | null;
}
export interface RecordingVerdictInput {
  student_id: number;
  verdict?: string | null;
}

export interface SaveRecordingInput {
  class_id: number;
  term_id: number;
  paper?: 'midterm' | 'end_of_term';
  term_marks?: RecordingTermMarkInput[];
  conducts?: RecordingConductInput[];
  verdicts?: RecordingVerdictInput[];
  scores?: RecordingScoreInput[];
  ratings?: RecordingRatingInput[];
  observations?: RecordingTextInput[];
  decisions?: RecordingDecisionInput[];
}

@Injectable()
export class RecordingService {
  private readonly logger = new Logger(RecordingService.name);

  constructor(
    @InjectDataSource() private db: DataSource,
    private notifications: NotificationsService,
  ) {}

  async sheet(user: User, classId?: number, termId?: number, paper?: string) {
    await this.ensureSubmissionTable();
    const year = await this.activeYear();
    if (!year) return { academic_year: null, current_term_id: null, classes: [], terms: [], sheet: null };

    const terms = await this.db.query(
      `SELECT id, name, sequence, status, start_date::text AS start_date, end_date::text AS end_date
       FROM terms WHERE academic_year_id = $1 ORDER BY sequence ASC`,
      [year.id],
    );
    const classes = await this.classesFor(user, year.id);
    const current = terms.find((t: any) => t.status === 'active') ?? null;
    const chosenTerm = termId ? terms.find((t: any) => t.id === termId) : current;

    let sheet = null;
    if (classId) {
      const cls = classes.find((c) => c.id === classId);
      if (!cls) throw new ForbiddenException('You do not record marks for this class');
      if (termId && !terms.some((t: any) => t.id === termId)) {
        throw new BadRequestException('That term belongs to a different academic year');
      }
      if (chosenTerm) {
        if (paper === 'end_of_term') {
          if (cls.mode === 'nursery') {
            throw new BadRequestException('Nursery classes use the nursery bulletin, not the end-of-term report');
          }
          sheet = await this.endTermSheet(user, cls, chosenTerm, year.id);
        } else {
          sheet = cls.mode === 'nursery'
            ? await this.nurserySheet(cls, chosenTerm, year.id)
            : await this.midtermSheet(user, cls, chosenTerm);
        }
      }
    }

    return {
      academic_year: year,
      current_term_id: current?.id ?? null,
      classes,
      terms,
      sheet,
    };
  }

  async save(user: User, dto: SaveRecordingInput) {
    if (dto.paper === 'end_of_term') {
      const loaded = await this.sheet(user, dto.class_id, dto.term_id, 'end_of_term');
      const sheet = loaded.sheet;
      if (!sheet || sheet.mode !== 'endterm') {
        throw new BadRequestException('Choose the end-of-term sheet for this class');
      }
      await this.saveEndTerm(user, dto, sheet, loaded.academic_year?.id);
      return this.sheet(user, dto.class_id, dto.term_id, 'end_of_term');
    }
    const loaded = await this.sheet(user, dto.class_id, dto.term_id);
    const sheet = loaded.sheet;
    if (!sheet) throw new BadRequestException('Choose a class');
    const term = sheet.term;
    const touchingMarks = !!(dto.scores?.length || dto.ratings?.length || dto.observations?.length);
    if (touchingMarks && term.status !== 'active') {
      throw new BadRequestException(
        term.status === 'closed'
          ? `${term.name} is closed. Its marks stay as they were recorded.`
          : `${term.name} is not open yet. The dean opens the term before marks are recorded.`,
      );
    }

    const roster = new Set(sheet.students.map((s: any) => s.id));
    const onRoster = (id: number) => {
      if (!roster.has(id)) throw new BadRequestException('One of these pupils is not in this class');
    };

    await this.db.transaction(async (manager) => {
      if (sheet.mode === 'midterm') {
        const allowed = new Map<number, { max: number; written: number | null; oral: number | null }>(
          sheet.subjects.map((s: { id: number; max: number; written_max?: number | null; oral_max?: number | null }) => [
            s.id,
            { max: Number(s.max), written: s.written_max ?? null, oral: s.oral_max ?? null },
          ]),
        );
        const submitted = new Set(
          ((sheet as any).submissions ?? [])
            .filter((row: any) => row.status === 'submitted')
            .map((row: any) => Number(row.subject_id)),
        );
        for (const entry of dto.scores ?? []) {
          onRoster(entry.student_id);
          const limits = allowed.get(entry.subject_id);
          if (!limits) throw new ForbiddenException('That subject is not yours to record in this class');
          if (submitted.has(entry.subject_id)) {
            throw new BadRequestException('Those marks were submitted to the dean. Reopen the lesson before changing them.');
          }
          const writtenMax = limits.written ?? limits.max;
          const score = this.boundMark(entry.score, writtenMax, limits.written ? 'Written' : 'A mark');
          const oral = limits.oral ? this.boundMark(entry.oral, limits.oral, 'Oral') : null;
          if (score === null && oral !== null) {
            throw new BadRequestException('Enter the written mark as well as the oral');
          }
          if (score === null && oral === null) {
            await manager.query(
              `DELETE FROM midterm_scores WHERE term_id = $1 AND student_id = $2 AND subject_id = $3`,
              [term.id, entry.student_id, entry.subject_id],
            );
            continue;
          }
          await manager.query(
            `INSERT INTO midterm_scores
               (class_id, subject_id, term_id, student_id, score, oral_score, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, now())
             ON CONFLICT (term_id, student_id, subject_id)
             DO UPDATE SET score = EXCLUDED.score, oral_score = EXCLUDED.oral_score, class_id = EXCLUDED.class_id,
               updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [dto.class_id, entry.subject_id, term.id, entry.student_id, score, oral, user.id],
          );
        }
      } else {
        for (const entry of dto.ratings ?? []) {
          onRoster(entry.student_id);
          if (!NURSERY_CODES.includes(entry.subject_code)) {
            throw new BadRequestException('That activity is not on the nursery bulletin');
          }
          if (entry.rating === null || entry.rating === undefined) {
            await manager.query(
              `DELETE FROM nursery_ratings WHERE term_id = $1 AND student_id = $2 AND subject_code = $3`,
              [term.id, entry.student_id, entry.subject_code],
            );
            continue;
          }
          if (!NURSERY_RATINGS.includes(entry.rating)) {
            throw new BadRequestException('Choose one of the four colours on the bulletin');
          }
          await manager.query(
            `INSERT INTO nursery_ratings (class_id, term_id, student_id, subject_code, rating, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, now())
             ON CONFLICT (term_id, student_id, subject_code)
             DO UPDATE SET rating = EXCLUDED.rating, class_id = EXCLUDED.class_id,
               updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [dto.class_id, term.id, entry.student_id, entry.subject_code, entry.rating, user.id],
          );
        }
        for (const entry of dto.observations ?? []) {
          onRoster(entry.student_id);
          const text = (entry.observation ?? '').trim();
          if (!text) {
            await manager.query(
              `DELETE FROM nursery_observations WHERE term_id = $1 AND student_id = $2`,
              [term.id, entry.student_id],
            );
            continue;
          }
          if (text.length > 100) throw new BadRequestException('An observation can be at most 100 characters');
          await manager.query(
            `INSERT INTO nursery_observations (term_id, student_id, observation, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (term_id, student_id)
             DO UPDATE SET observation = EXCLUDED.observation, updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [term.id, entry.student_id, text, user.id],
          );
        }
        const yearId = loaded.academic_year?.id;
        for (const entry of dto.decisions ?? []) {
          onRoster(entry.student_id);
          if (entry.decision && !NURSERY_DECISIONS.some((d) => d.value === entry.decision)) {
            throw new BadRequestException('The deliberation must be promu, redoublement or renvoyé');
          }
          if (!entry.decision) {
            await manager.query(
              `DELETE FROM nursery_decisions WHERE academic_year_id = $1 AND student_id = $2`,
              [yearId, entry.student_id],
            );
            continue;
          }
          await manager.query(
            `INSERT INTO nursery_decisions (academic_year_id, student_id, decision, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (academic_year_id, student_id)
             DO UPDATE SET decision = EXCLUDED.decision, updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [yearId, entry.student_id, entry.decision, user.id],
          );
        }
      }
    });

    return this.sheet(user, dto.class_id, dto.term_id);
  }

  /** Submit one mid-term lesson sheet to the dean. Every pupil must have a mark. */
  async submitMidterm(user: User, classId: number, termId: number, subjectId: number) {
    await this.ensureSubmissionTable();
    const loaded = await this.sheet(user, classId, termId);
    const sheet = loaded.sheet;
    if (!sheet || sheet.mode !== 'midterm') {
      throw new BadRequestException('Choose a primary class for the mid-term');
    }
    if (sheet.term.status !== 'active') {
      throw new BadRequestException(`${sheet.term.name} is not open for submission`);
    }
    const subject = sheet.subjects.find((s: any) => s.id === subjectId);
    if (!subject) throw new ForbiddenException('That lesson is not yours to submit in this class');

    const existing = ((sheet as any).submissions ?? []).find((row: any) => Number(row.subject_id) === subjectId);
    if (existing?.status === 'submitted') {
      throw new BadRequestException('This lesson was already submitted to the dean');
    }

    const scores = new Map<number, { score: number | null; oral: number | null }>(
      (sheet.scores ?? [])
        .filter((row: any) => row.subject_id === subjectId)
        .map((row: any) => [row.student_id, {
          score: row.score === null || row.score === undefined ? null : Number(row.score),
          oral: row.oral === null || row.oral === undefined ? null : Number(row.oral),
        }]),
    );
    const needsOral = subject.oral_max != null;
    const missing = sheet.students.filter((student: any) => {
      const row = scores.get(student.id);
      if (!row || row.score === null || row.score === undefined) return true;
      return needsOral && (row.oral === null || row.oral === undefined);
    });
    if (missing.length) {
      const names = missing.slice(0, 5).map((s: any) => s.name).join(', ');
      const what = needsOral ? 'no written mark or oral' : 'no mark';
      throw new BadRequestException(
        `${missing.length} pupil${missing.length === 1 ? ' has' : 's have'} ${what} yet (${names}${missing.length > 5 ? ', …' : ''}). Enter every mark before submitting.`,
      );
    }

    await this.db.query(
      `INSERT INTO midterm_submissions (class_id, subject_id, term_id, submitted_by, submitted_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (class_id, subject_id, term_id)
       DO UPDATE SET submitted_by = EXCLUDED.submitted_by, submitted_at = now()`,
      [classId, subjectId, termId, user.id],
    );

    await this.notifyDean(user, sheet.label, subject.name, sheet.term.name, 'submitted', 'mid-term');
    return this.sheet(user, classId, termId);
  }

  /** Submit one end-of-term subject. Every pupil needs both a test and an exam. */
  async submitEndTerm(user: User, classId: number, termId: number, subjectCode: string) {
    const loaded = await this.sheet(user, classId, termId, 'end_of_term');
    const sheet = loaded.sheet;
    if (!sheet || sheet.mode !== 'endterm') {
      throw new BadRequestException('Choose a primary class for the end of term');
    }
    if (sheet.term.status !== 'active') {
      throw new BadRequestException(`${sheet.term.name} is not open for submission`);
    }
    const codes = languageGroup(subjectCode).filter((code) => sheet.subjects.some((s: any) => s.code === code));
    const subject = sheet.subjects.find((s: any) => s.code === codes[0]);
    if (!subject) throw new ForbiddenException('That subject is not yours to submit on this report');
    if (codes.every((code) => sheet.subjects.find((s: any) => s.code === code)?.submitted)) {
      throw new BadRequestException('This subject was already submitted to the dean');
    }
    for (const code of codes) {
      const entered = new Map<number, { test: number | null; exam: number | null }>();
      for (const row of sheet.marks ?? []) {
        if (row.subject_code !== code || row.from_midterm) continue;
        entered.set(row.student_id, { test: row.test, exam: row.exam });
      }
      const missing = sheet.students.filter((student: { id: number; name: string }) => {
        const row = entered.get(student.id);
        return !row || row.test === null || row.exam === null;
      });
      if (missing.length) {
        const names = missing.slice(0, 5).map((s: any) => s.name).join(', ');
        throw new BadRequestException(
          `${missing.length} pupil${missing.length === 1 ? ' has' : 's have'} a blank mark (${names}${missing.length > 5 ? ', …' : ''}). Save the sheet before submitting.`,
        );
      }
    }
    for (const code of codes) {
      await this.db.query(
        `INSERT INTO term_report_submissions (class_id, term_id, subject_code, submitted_by, submitted_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (class_id, term_id, subject_code)
         DO UPDATE SET submitted_by = EXCLUDED.submitted_by, submitted_at = now()`,
        [classId, termId, code, user.id],
      );
    }
    await this.notifyDean(user, sheet.label, subject.name, sheet.term.name, 'submitted', 'end-of-term');
    return this.sheet(user, classId, termId, 'end_of_term');
  }

  async reopenEndTerm(user: User, classId: number, termId: number, subjectCode: string) {
    const loaded = await this.sheet(user, classId, termId, 'end_of_term');
    const sheet = loaded.sheet;
    if (!sheet || sheet.mode !== 'endterm') {
      throw new BadRequestException('Choose a primary class for the end of term');
    }
    if (sheet.term.status !== 'active') {
      throw new BadRequestException(`${sheet.term.name} is not open`);
    }
    const codes = languageGroup(subjectCode).filter((code) => sheet.subjects.some((s: any) => s.code === code));
    const subject = sheet.subjects.find((s: any) => s.code === codes[0]);
    if (!subject) throw new ForbiddenException('That subject is not yours on this report');
    const result = await this.db.query(
      `DELETE FROM term_report_submissions
       WHERE class_id = $1 AND term_id = $2 AND subject_code = ANY($3)
       RETURNING id`,
      [classId, termId, codes],
    );
    if (!result.length) throw new BadRequestException('Only a submitted subject can be reopened');
    await this.notifyDean(user, sheet.label, subject.name, sheet.term.name, 'reopened', 'end-of-term');
    return this.sheet(user, classId, termId, 'end_of_term');
  }

  /**
   * Read-only recordings for any term, including one the dean has closed.
   * Every account can open this. Writes still require the term to be open.
   */
  async archive(termId: number, classId?: number) {
    const year = await this.activeYear();
    if (!year) throw new BadRequestException('No active academic year');
    const terms = await this.db.query(
      `SELECT id, name, sequence, status, start_date::text AS start_date, end_date::text AS end_date
       FROM terms WHERE academic_year_id = $1 ORDER BY sequence ASC`,
      [year.id],
    );
    const term = terms.find((t: any) => t.id === termId);
    if (!term) throw new NotFoundException('Term not found');

    const classes = await this.allClasses(year.id);
    const markCounts: { class_id: number; n: string }[] = await this.db.query(
      `SELECT class_id, COUNT(*)::text AS n FROM midterm_scores WHERE term_id = $1 GROUP BY class_id`,
      [termId],
    );
    const ratingCounts: { class_id: number; n: string }[] = await this.db.query(
      `SELECT class_id, COUNT(*)::text AS n FROM nursery_ratings WHERE term_id = $1 GROUP BY class_id`,
      [termId],
    );
    const counted = new Map<number, number>();
    for (const row of [...markCounts, ...ratingCounts]) {
      counted.set(row.class_id, (counted.get(row.class_id) ?? 0) + Number(row.n));
    }

    let sheet = null;
    if (classId) {
      const cls = classes.find((c) => c.id === classId);
      if (!cls) throw new BadRequestException('That class is not in this academic year');
      const reader = { role: 'dean', id: 0 } as User;
      sheet = cls.mode === 'nursery'
        ? await this.nurserySheet(cls, term, year.id)
        : await this.midtermSheet(reader, cls, term);
      if (sheet) sheet = { ...sheet, locked: true };
    }

    return {
      academic_year: year,
      term,
      read_only: true,
      classes: classes.map((c) => ({
        id: c.id,
        label: c.label,
        mode: c.mode,
        recorded: counted.get(c.id) ?? 0,
      })),
      sheet,
    };
  }

  /** Return a submitted lesson to draft so the teacher can correct marks. */
  async reopenMidterm(user: User, classId: number, termId: number, subjectId: number) {
    await this.ensureSubmissionTable();
    const loaded = await this.sheet(user, classId, termId);
    const sheet = loaded.sheet;
    if (!sheet || sheet.mode !== 'midterm') {
      throw new BadRequestException('Choose a primary class for the mid-term');
    }
    if (sheet.term.status !== 'active') {
      throw new BadRequestException(`${sheet.term.name} is not open`);
    }
    const subject = sheet.subjects.find((s: any) => s.id === subjectId);
    if (!subject) throw new ForbiddenException('That lesson is not yours in this class');

    const result = await this.db.query(
      `DELETE FROM midterm_submissions
       WHERE class_id = $1 AND subject_id = $2 AND term_id = $3
       RETURNING id`,
      [classId, subjectId, termId],
    );
    if (!result.length) {
      throw new BadRequestException('Only a submitted lesson can be reopened');
    }

    await this.notifyDean(user, sheet.label, subject.name, sheet.term.name, 'reopened', 'mid-term');
    return this.sheet(user, classId, termId);
  }

  private async notifyDean(
    teacher: User,
    classLabel: string,
    subjectName: string,
    termName: string,
    action: 'submitted' | 'reopened',
    paper: 'mid-term' | 'end-of-term' = 'mid-term',
  ) {
    const named = await this.db.query(`SELECT name FROM users WHERE id = $1`, [teacher.id]);
    const teacherName = named[0]?.name ?? teacher.email ?? 'A teacher';
    const message = action === 'submitted'
      ? `${teacherName} submitted ${paper} ${subjectName} for ${classLabel} (${termName}).`
      : `${teacherName} reopened ${paper} ${subjectName} for ${classLabel} (${termName}) to correct the marks.`;
    try {
      await this.notifications.notifyRoles(
        ['dean'],
        message,
        action === 'submitted' ? 'info' : 'warning',
        '/dean/academic-records',
      );
    } catch (error) {
      this.logger.error(
        `Mid-term ${action} for ${classLabel} ${subjectName}, but the dean could not be notified`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async allClasses(yearId: number) {
    const rows: any[] = await this.db.query(
      `SELECT c.id, c.name, c.teacher_id, pl.id AS p_level_id, pl.name AS p_level_name
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       WHERE pl.academic_year_id = $1 AND c.status = 'active' AND c.distributed_at IS NOT NULL
       ORDER BY pl.name ASC, c.name ASC`,
      [yearId],
    );
    return rows.map((c) => ({
      id: c.id,
      label: `${c.p_level_name}${c.name}`,
      p_level_id: c.p_level_id,
      p_level_name: c.p_level_name,
      class_name: c.name,
      teacher_id: c.teacher_id,
      mode: bandOf(c.p_level_name) === 'nursery' ? 'nursery' as const : 'midterm' as const,
    }));
  }

  private async classesFor(user: User, yearId: number) {
    const supervisor = SUPERVISORS.includes(user.role);
    const rows: any[] = await this.db.query(
      `SELECT DISTINCT c.id, c.name, c.teacher_id, pl.id AS p_level_id, pl.name AS p_level_name
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       LEFT JOIN teaching_assignments ta ON ta.class_id = c.id AND ta.teacher_id = $1
       WHERE pl.academic_year_id = $2
         AND c.status = 'active' AND c.distributed_at IS NOT NULL
         AND ($3::boolean OR ta.id IS NOT NULL)
       ORDER BY pl.name ASC, c.name ASC`,
      [user.id, yearId, supervisor],
    );
    return rows.map((c) => ({
      id: c.id,
      label: `${c.p_level_name}${c.name}`,
      p_level_id: c.p_level_id,
      p_level_name: c.p_level_name,
      class_name: c.name,
      teacher_id: c.teacher_id,
      mode: bandOf(c.p_level_name) === 'nursery' ? 'nursery' as const : 'midterm' as const,
      role: c.teacher_id === user.id ? 'class_teacher' as const : 'teacher' as const,
    }));
  }

  private async roster(classId: number) {
    return this.db.query(
      `SELECT id, name, student_id_number FROM students
       WHERE current_class_id = $1 AND status::text <> 'transferred'
       ORDER BY name ASC`,
      [classId],
    );
  }

  private async endTermSheet(user: User, cls: any, term: any, yearId: number) {
    await ensureTermReportTables(this.db);
    await ensureOralScoreColumn(this.db);
    const year = primaryYear(cls.p_level_name);
    if (!year) throw new BadRequestException('This class does not have an end-of-term report');
    const copy = termReport(year);
    const supervisor = SUPERVISORS.includes(user.role);
    const classTeacher = cls.teacher_id === user.id || supervisor;
    let subjects = copy.subjects;
    if (!classTeacher) {
      const assigned: { code: string; name: string }[] = await this.db.query(
        `SELECT s.code, s.name FROM teaching_assignments ta
         JOIN subjects s ON s.id = ta.subject_id
         WHERE ta.teacher_id = $1 AND ta.class_id = $2`,
        [user.id, cls.id],
      );
      const owners = new Set<TermOwner>();
      for (const row of assigned) {
        const code = canonicalSubject(row.code, row.name);
        if (code) owners.add(code);
        const blob = `${row.code} ${row.name}`.toUpperCase();
        if (blob.includes('ESR')) owners.add('SRS');
      }
      subjects = subjects.filter((s) => owners.has(s.owner));
    }
    const students = await this.roster(cls.id);
    const ids = students.map((s: any) => s.id);
    const codes = subjects.map((s) => s.code);
    const marks: any[] = ids.length && codes.length
      ? await this.db.query(
          `SELECT student_id, subject_code, test, exam FROM term_report_marks
           WHERE term_id = $1 AND student_id = ANY($2) AND subject_code = ANY($3)`,
          [term.id, ids, codes],
        )
      : [];
    const midtermRows: any[] = ids.length
      ? await this.db.query(
          `SELECT m.student_id, m.score, m.oral_score, s.code, s.name
           FROM midterm_scores m
           JOIN subjects s ON s.id = m.subject_id
           WHERE m.term_id = $1 AND m.student_id = ANY($2)`,
          [term.id, ids],
        )
      : [];
    const midterm = new Map<string, { score: number | null; oral: number | null }>();
    for (const row of midtermRows) {
      const owner = canonicalSubject(row.code, row.name);
      if (!owner) continue;
      midterm.set(`${row.student_id}:${owner}`, {
        score: row.score === null || row.score === undefined ? null : Number(row.score),
        oral: row.oral_score === null || row.oral_score === undefined ? null : Number(row.oral_score),
      });
    }
    const notes: any[] = classTeacher && ids.length
      ? await this.db.query(
          `SELECT student_id, conduct, observation FROM term_report_notes
           WHERE term_id = $1 AND student_id = ANY($2)`,
          [term.id, ids],
        )
      : [];
    const verdicts: any[] = classTeacher && ids.length
      ? await this.db.query(
          `SELECT student_id, verdict FROM term_report_verdicts
           WHERE academic_year_id = $1 AND student_id = ANY($2)`,
          [yearId, ids],
        )
      : [];
    const submissions: any[] = codes.length
      ? await this.db.query(
          `SELECT subject_code, submitted_at, submitted_by FROM term_report_submissions
           WHERE class_id = $1 AND term_id = $2 AND subject_code = ANY($3)`,
          [cls.id, term.id, codes],
        )
      : [];
    const submittedCodes = new Set(submissions.map((row) => row.subject_code));
    const num = (v: any) => (v === null || v === undefined ? null : Number(v));
    const stored = new Map<string, { test: number | null; exam: number | null }>();
    for (const row of marks) {
      stored.set(`${row.student_id}:${row.subject_code}`, { test: num(row.test), exam: num(row.exam) });
    }
    const seeded: { student_id: number; subject_code: string; test: number | null; exam: number | null; from_midterm: boolean }[] = [];
    for (const student of students) {
      for (const subject of subjects) {
        const found = stored.get(`${student.id}:${subject.code}`);
        const open = term.status === 'active' && !submittedCodes.has(subject.code);
        let test = found?.test ?? null;
        let fromMidterm = false;
        if (test === null && open) {
          const suggestion = suggestedTermTest(
          subject.code,
          subject.test,
          midterm.get(`${student.id}:${subject.owner}`),
          languageParts(year, subject.owner),
        );
          if (suggestion !== null) {
            test = suggestion;
            fromMidterm = true;
          }
        }
        if (found || fromMidterm) {
          seeded.push({
            student_id: student.id,
            subject_code: subject.code,
            test,
            exam: found?.exam ?? null,
            from_midterm: fromMidterm,
          });
        }
      }
    }
    const roleOf = (code: string) => (code.endsWith('_GRAM') ? 'written' : code.endsWith('_ORAL') ? 'oral' : null);
    return {
      mode: 'endterm' as const,
      class_id: cls.id,
      label: cls.label,
      term,
      locked: term.status !== 'active',
      class_teacher: classTeacher,
      level: copy.level,
      students,
      subjects: subjects.map((s) => ({
        code: s.code, name: s.name, test_max: s.test, exam_max: s.exam, core: s.core,
        role: roleOf(s.code),
        submitted: submittedCodes.has(s.code),
      })),
      submissions: submissions.map((row) => ({
        subject_code: row.subject_code,
        status: 'submitted' as const,
        submitted_at: row.submitted_at,
        submitted_by: row.submitted_by,
      })),
      marks: seeded,
      conducts: notes.map((r) => ({
        student_id: r.student_id,
        conduct: num(r.conduct),
        observation: r.observation ?? '',
      })),
      verdicts: verdicts.map((r) => ({ student_id: r.student_id, verdict: r.verdict })),
      verdict_options: VERDICTS,
    };
  }

  private async saveEndTerm(user: User, dto: SaveRecordingInput, sheet: any, yearId?: number) {
    const term = sheet.term;
    const touchingMarks = !!(dto.term_marks?.length || dto.conducts?.length);
    if (touchingMarks && term.status !== 'active') {
      throw new BadRequestException(
        term.status === 'closed'
          ? `${term.name} is closed. Its marks stay as they were recorded.`
          : `${term.name} is not open yet. The dean opens the term before marks are recorded.`,
      );
    }
    const roster = new Set(sheet.students.map((s: any) => s.id));
    const onRoster = (id: number) => {
      if (!roster.has(id)) throw new BadRequestException('One of these pupils is not in this class');
    };
    const allowed = new Map<string, { test: number; exam: number }>(
      sheet.subjects.map((s: { code: string; test_max: number; exam_max: number }) => [s.code, { test: s.test_max, exam: s.exam_max }]),
    );
    const verdicts = new Set(VERDICTS.map((v) => v.value));
    const submitted = new Set(
      (sheet.submissions ?? [])
        .filter((row: any) => row.status === 'submitted')
        .map((row: any) => row.subject_code),
    );
    await this.db.transaction(async (manager) => {
      for (const entry of dto.term_marks ?? []) {
        onRoster(entry.student_id);
        if (submitted.has(entry.subject_code)) {
          throw new BadRequestException('Those marks were submitted to the dean. Reopen the lesson before changing them.');
        }
        const max = allowed.get(entry.subject_code);
        if (!max) throw new ForbiddenException('That subject is not yours to record on this report');
        const test = this.boundMark(entry.test, max.test, 'Test');
        const exam = this.boundMark(entry.exam, max.exam, 'Exam');
        if (test === null && exam === null) {
          await manager.query(
            `DELETE FROM term_report_marks WHERE term_id = $1 AND student_id = $2 AND subject_code = $3`,
            [term.id, entry.student_id, entry.subject_code],
          );
          continue;
        }
        await manager.query(
          `INSERT INTO term_report_marks
             (class_id, term_id, student_id, subject_code, test, exam, updated_by, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now())
           ON CONFLICT (term_id, student_id, subject_code)
           DO UPDATE SET test = EXCLUDED.test, exam = EXCLUDED.exam, class_id = EXCLUDED.class_id,
             updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [dto.class_id, term.id, entry.student_id, entry.subject_code, test, exam, user.id],
        );
      }
      if (sheet.class_teacher) {
        for (const entry of dto.conducts ?? []) {
          onRoster(entry.student_id);
          const conduct = this.boundMark(entry.conduct, CONDUCT_MAX, 'Conduct');
          const text = (entry.observation ?? '').replace(/\s+/g, ' ').trim();
          if (text.length > 120) throw new BadRequestException('An observation can be at most 120 characters');
          if (conduct === null && !text) {
            await manager.query(
              `DELETE FROM term_report_notes WHERE term_id = $1 AND student_id = $2`,
              [term.id, entry.student_id],
            );
            continue;
          }
          await manager.query(
            `INSERT INTO term_report_notes (term_id, student_id, conduct, observation, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, $5, now())
             ON CONFLICT (term_id, student_id)
             DO UPDATE SET conduct = EXCLUDED.conduct, observation = EXCLUDED.observation,
               updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [term.id, entry.student_id, conduct, text || null, user.id],
          );
        }
        for (const entry of dto.verdicts ?? []) {
          onRoster(entry.student_id);
          if (entry.verdict && !verdicts.has(entry.verdict)) {
            throw new BadRequestException('Choose one verdict of the jury');
          }
          if (!entry.verdict) {
            await manager.query(
              `DELETE FROM term_report_verdicts WHERE academic_year_id = $1 AND student_id = $2`,
              [yearId, entry.student_id],
            );
            continue;
          }
          await manager.query(
            `INSERT INTO term_report_verdicts (academic_year_id, student_id, verdict, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (academic_year_id, student_id)
             DO UPDATE SET verdict = EXCLUDED.verdict, updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [yearId, entry.student_id, entry.verdict, user.id],
          );
        }
      }
    });
  }

  private boundMark(value: number | null | undefined, max: number, label: string): number | null {
    if (value === null || value === undefined) return null;
    if (value < 0 || value > max) throw new BadRequestException(`${label} must be between 0 and ${max}`);
    return Math.round(value * 100) / 100;
  }

  private async midtermSheet(user: User, cls: any, term: any) {
    await ensureBulletinSubjects(this.db);
    const year = primaryYear(cls.p_level_name);
    if (!year) throw new BadRequestException('This class does not have a mid-term bulletin');
    const copy = midtermCopy(year);
    const supervisor = SUPERVISORS.includes(user.role);

    const subjects: any[] = await this.db.query(
      `SELECT id, name, code, report_max FROM subjects
       WHERE p_level_id = $1 AND status = 'active' AND report_max IS NOT NULL
       ORDER BY display_order ASC, name ASC`,
      [cls.p_level_id],
    );
    let mine = subjects
      .map((s) => {
        const code = canonicalSubject(s.code, s.name);
        return code ? { ...s, canon: code, max: Number(s.report_max ?? copy.subjects.find((x) => x.code === code)?.max) } : null;
      })
      .filter(Boolean) as { id: number; canon: BulletinCode; max: number }[];

    if (!supervisor) {
      const assigned: { subject_id: number }[] = await this.db.query(
        `SELECT subject_id FROM teaching_assignments WHERE teacher_id = $1 AND class_id = $2`,
        [user.id, cls.id],
      );
      const ids = new Set(assigned.map((a) => a.subject_id));
      mine = mine.filter((s) => ids.has(s.id));
    }

    mine.sort((a, b) => BULLETIN_ORDER.indexOf(a.canon) - BULLETIN_ORDER.indexOf(b.canon));
    const students = await this.roster(cls.id);
    const scores: any[] = mine.length && students.length
      ? await this.db.query(
          `SELECT student_id, subject_id, score, oral_score FROM midterm_scores
           WHERE class_id = $1 AND term_id = $2 AND subject_id = ANY($3)`,
          [cls.id, term.id, mine.map((s) => s.id)],
        )
      : [];
    const submissions: any[] = mine.length
      ? await this.db.query(
          `SELECT subject_id, submitted_at, submitted_by
           FROM midterm_submissions
           WHERE class_id = $1 AND term_id = $2 AND subject_id = ANY($3)`,
          [cls.id, term.id, mine.map((s) => s.id)],
        )
      : [];
    const submittedIds = new Set(submissions.map((row) => Number(row.subject_id)));

    return {
      mode: 'midterm' as const,
      class_id: cls.id,
      label: cls.label,
      term,
      locked: term.status !== 'active',
      students,
      subjects: mine.map((s) => {
        const parts = languageParts(year, s.canon);
        return {
          id: s.id,
          code: s.canon,
          name: copy.subjects.find((x) => x.code === s.canon)?.name ?? s.canon,
          max: Number(copy.subjects.find((x) => x.code === s.canon)?.max ?? s.max),
          written_max: parts?.written ?? null,
          oral_max: parts?.oral ?? null,
          submitted: submittedIds.has(s.id),
        };
      }),
      scores: scores.map((r) => {
        const subject = mine.find((s) => s.id === r.subject_id);
        const parts = languageParts(year, subject?.canon);
        const split = parts
          ? splitLanguageMark(
            r.score === null || r.score === undefined ? null : Number(r.score),
            r.oral_score === null || r.oral_score === undefined ? null : Number(r.oral_score),
            parts.written,
            parts.oral,
          )
          : { written: Number(r.score), oral: null as number | null };
        return {
          student_id: r.student_id,
          subject_id: r.subject_id,
          score: split.written,
          oral: split.oral,
        };
      }),
      submissions: submissions.map((row) => ({
        subject_id: Number(row.subject_id),
        status: 'submitted' as const,
        submitted_at: row.submitted_at,
        submitted_by: row.submitted_by,
      })),
    };
  }

  private async nurserySheet(cls: any, term: any, yearId: number) {
    const students = await this.roster(cls.id);
    const ids = students.map((s: any) => s.id);
    const ratings: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, subject_code, rating FROM nursery_ratings
           WHERE class_id = $1 AND term_id = $2 AND student_id = ANY($3)`,
          [cls.id, term.id, ids],
        )
      : [];
    const observations: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, observation FROM nursery_observations
           WHERE term_id = $1 AND student_id = ANY($2)`,
          [term.id, ids],
        )
      : [];
    const decisions: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, decision FROM nursery_decisions
           WHERE academic_year_id = $1 AND student_id = ANY($2)`,
          [yearId, ids],
        )
      : [];
    return {
      mode: 'nursery' as const,
      class_id: cls.id,
      label: cls.label,
      class_title: nurseryClassTitle(cls.p_level_name, cls.class_name),
      term,
      locked: term.status !== 'active',
      students,
      areas: NURSERY_AREAS,
      ratings,
      observations,
      decisions,
    };
  }

  private async ensureSubmissionTable() {
    await this.db.query(`
      CREATE TABLE IF NOT EXISTS midterm_submissions (
        id SERIAL PRIMARY KEY,
        class_id integer NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        subject_id integer NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        term_id integer NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
        submitted_by integer REFERENCES users(id) ON DELETE SET NULL,
        submitted_at TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT uq_midterm_submissions UNIQUE (class_id, subject_id, term_id)
      )
    `);
  }

  private async activeYear(): Promise<{ id: number; name: string } | null> {
    const rows = await this.db.query(
      `SELECT id, name FROM academic_years WHERE status = 'active' ORDER BY id DESC LIMIT 1`,
    );
    return rows[0] ?? null;
  }
}
