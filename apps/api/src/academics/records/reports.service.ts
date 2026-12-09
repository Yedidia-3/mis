import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ReportKind } from '../../entities/report-card.entity';
import { User } from '../../entities/user.entity';
import { SaveSubjectReportSettingsDto } from './dto/records.dto';
import {
  BulletinCode, canonicalSubject, kigaliToday, MarkCell, midtermCopy, midtermLines, nurseryClassTitle,
  NURSERY_AREAS, NURSERY_SUBJECTS, primaryYear, rankTotals, sumLines,
} from './bulletin';
import { ensureBulletinSubjects } from './bulletin-setup';
import { bandOf, SCHOOL_BANDS } from './school-band';
import {
  CONDUCT_MAX, percent1, sheetMax, TERM_SCHOOL, termLine, termReport, termTitle, VERDICTS,
} from './term-bulletin';
import { ensureTermReportTables } from './term-tables';
import {
  applyPromotionRanks, isPromotionLevel, mergePromotionIssues, promotionLabel, sortByPlace,
} from './promotion';

export const KIND_LABELS: Record<string, string> = {
  mid_term: 'Mid-term',
  nursery: 'Nursery bulletin',
  end_of_term: 'End of term',
  end_of_year: 'Annual report',
};

export interface Issue {
  level: 'blocking' | 'warning';
  message: string;
}

interface TermRow {
  id: number;
  name: string;
  sequence: number;
  status: 'upcoming' | 'active' | 'closed';
  academic_year_id: number;
  end_date?: string;
}

@Injectable()
export class ReportsService {
  private scopeReady: Promise<void> | null = null;

  constructor(@InjectDataSource() private db: DataSource) {}

  /** Ordinary class cards and promotion cards share the table and stay distinct. */
  private ensureReportScope(): Promise<void> {
    if (!this.scopeReady) {
      this.scopeReady = this.installReportScope().catch((error) => {
        this.scopeReady = null;
        throw error;
      });
    }
    return this.scopeReady;
  }

  private async installReportScope() {
    await this.db.query(`ALTER TABLE report_cards ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'class'`);
    await this.db.query(`ALTER TABLE report_cards DROP CONSTRAINT IF EXISTS chk_report_cards_scope`);
    await this.db.query(`
      ALTER TABLE report_cards ADD CONSTRAINT chk_report_cards_scope
      CHECK (scope IN ('class', 'promotion'))
    `);
    await this.db.query(`DROP INDEX IF EXISTS uq_report_cards_student_kind_period`);
    await this.db.query(`
      CREATE UNIQUE INDEX uq_report_cards_student_kind_period
      ON report_cards (student_id, kind, academic_year_id, COALESCE(term_id, 0), scope)
    `);
  }

  private async activeYear(): Promise<{ id: number; name: string } | null> {
    const rows = await this.db.query(
      `SELECT id, name FROM academic_years WHERE status = 'active' ORDER BY id DESC LIMIT 1`,
    );
    return rows[0] ?? null;
  }

  private async loadClass(classId: number) {
    const rows: any[] = await this.db.query(
      `SELECT c.id, c.name, c.teacher_id, c.status, c.distributed_at,
              pl.id AS p_level_id, pl.name AS p_level_name, pl.academic_year_id,
              ay.name AS academic_year_name, u.name AS class_teacher_name
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       JOIN academic_years ay ON ay.id = pl.academic_year_id
       LEFT JOIN users u ON u.id = c.teacher_id
       WHERE c.id = $1`,
      [classId],
    );
    if (!rows.length) throw new NotFoundException('Class not found');
    const c = rows[0];
    return { ...c, label: `${c.p_level_name}${c.name}`, band: bandOf(c.p_level_name) };
  }

  private async loadTerm(termId: number, yearId: number): Promise<TermRow> {
    const rows: TermRow[] = await this.db.query(
      `SELECT id, name, sequence, status, academic_year_id, end_date::text AS end_date
       FROM terms WHERE id = $1`,
      [termId],
    );
    if (!rows.length) throw new NotFoundException('Term not found');
    if (rows[0].academic_year_id !== yearId) {
      throw new BadRequestException('That term belongs to a different academic year');
    }
    return rows[0];
  }

  private async roster(classId: number) {
    return this.db.query(
      `SELECT id, name, student_id_number FROM students
       WHERE current_class_id = $1 AND status::text <> 'transferred'
       ORDER BY name ASC`,
      [classId],
    );
  }

  private assertKind(kind: ReportKind): 'mid_term' | 'nursery' | 'end_of_term' | 'end_of_year' {
    if (kind === 'mid_term' || kind === 'nursery' || kind === 'end_of_term' || kind === 'end_of_year') return kind;
    throw new BadRequestException('Choose the nursery bulletin, the mid-term, the end of term, or the annual report');
  }

  private yearScoped(kind: string): boolean {
    return kind === 'end_of_year';
  }

  /** A nursery bulletin is one term, so it may carry a term id. Older cards may not. */
  private async allowNurseryTermCards() {
    await this.db.query(`ALTER TABLE report_cards DROP CONSTRAINT IF EXISTS chk_report_cards_term`);
    await this.db.query(`
      ALTER TABLE report_cards ADD CONSTRAINT chk_report_cards_term CHECK (
        (kind = 'end_of_year' AND term_id IS NULL)
        OR (kind = 'nursery')
        OR (kind IN ('mid_term', 'end_of_term') AND term_id IS NOT NULL)
      )
    `);
  }

  async buildClass(classId: number, kind: ReportKind, termId?: number) {
    const printed = this.assertKind(kind);
    const cls = await this.loadClass(classId);
    if (printed === 'nursery') return this.buildNursery(cls, termId);
    if (printed === 'end_of_term') return this.buildEndOfTerm(cls, termId);
    if (printed === 'end_of_year') return this.buildAnnual(cls);
    return this.buildMidterm(cls, termId);
  }

  private async buildMidterm(cls: any, termId?: number) {
    if (cls.band === 'nursery') {
      throw new BadRequestException('Nursery classes use the nursery bulletin, not the mid-term');
    }
    if (!termId) throw new BadRequestException('Choose a term');
    await ensureBulletinSubjects(this.db);
    const year = primaryYear(cls.p_level_name);
    const issues: Issue[] = [];
    if (!year) {
      issues.push({ level: 'blocking', message: `${cls.p_level_name} does not have a mid-term bulletin` });
    }
    const copy = year ? midtermCopy(year) : null;
    const term = await this.loadTerm(termId, cls.academic_year_id);
    const roster = await this.roster(cls.id);
    if (!roster.length) issues.push({ level: 'blocking', message: 'This class has no pupils' });

    const dbSubjects: any[] = year
      ? await this.db.query(
          `SELECT id, name, code, report_max FROM subjects
           WHERE p_level_id = $1 AND status = 'active'
           ORDER BY display_order ASC, name ASC`,
          [cls.p_level_id],
        )
      : [];
    const byCanon = new Map<BulletinCode, any>();
    for (const row of dbSubjects) {
      const code = canonicalSubject(row.code, row.name);
      if (code && !byCanon.has(code)) byCanon.set(code, row);
    }
    const subjects = (copy?.subjects ?? []).map((s) => {
      const row = byCanon.get(s.code);
      return row ? { id: row.id, code: s.code, name: s.name, max: s.max } : null;
    });
    const missing = (copy?.subjects ?? []).filter((s) => !byCanon.has(s.code));
    if (missing.length) {
      issues.push({ level: 'blocking', message: `Missing from ${cls.p_level_name}: ${missing.map((s) => s.name).join(', ')}` });
    }

    const ready = subjects.filter((s): s is { id: number; code: BulletinCode; name: string; max: number } => !!s);
    const scoreRows: any[] = ready.length
      ? await this.db.query(
          `SELECT student_id, subject_id, score + COALESCE(oral_score, 0) AS score FROM midterm_scores
           WHERE class_id = $1 AND term_id = $2 AND subject_id = ANY($3)`,
          [cls.id, term.id, ready.map((s) => s.id)],
        )
      : [];
    const scoreKey = new Map<string, number>(scoreRows.map((r) => [`${r.student_id}:${r.subject_id}`, Number(r.score)]));

    for (const subject of ready) {
      const any = scoreRows.some((r) => r.subject_id === subject.id);
      if (!any) issues.push({ level: 'warning', message: `No marks entered for ${subject.name}` });
    }

    const students = roster.map((st: any) => {
      const lines = midtermLines(ready, (subjectId) => {
        const value = scoreKey.get(`${st.id}:${subjectId}`);
        return value === undefined ? null : value;
      });
      const { total, max, percentage } = sumLines(lines);
      const flags = lines.flatMap((l) => l.points.flags.map((f) => f.message));
      return {
        student_id: st.id,
        name: st.name,
        student_id_number: st.student_id_number,
        subjects: lines,
        nursery: null,
        total,
        max_total: max,
        percentage,
        position: null as number | null,
        class_size: roster.length,
        flagged_count: lines.filter((l) => l.points.flags.length).length,
        flags,
      };
    });
    const ranks = rankTotals(students.map((s) => ({ id: s.student_id, total: s.total })));
    for (const s of students) s.position = ranks.get(s.student_id) ?? null;

    const date = term.end_date || kigaliToday();
    return {
      header: {
        ...(copy ?? {}),
        kind: 'mid_term' as const,
        kind_label: KIND_LABELS.mid_term,
        academic_year: cls.academic_year_name,
        date,
        term: { id: term.id, name: term.name, sequence: term.sequence, status: term.status },
        terms: [],
        areas: [],
        class: {
          id: cls.id,
          label: cls.label,
          p_level: cls.p_level_name,
          p_level_id: cls.p_level_id,
          band: cls.band,
        },
        class_teacher: cls.class_teacher_name ?? null,
      },
      issues,
      can_generate: !issues.some((i) => i.level === 'blocking'),
      students,
    };
  }

  private async buildNursery(cls: any, termId?: number) {
    if (cls.band !== 'nursery') {
      throw new BadRequestException('Only a nursery class uses this bulletin');
    }
    if (!termId) throw new BadRequestException('Choose a term');
    const issues: Issue[] = [];
    const roster = await this.roster(cls.id);
    if (!roster.length) issues.push({ level: 'blocking', message: 'This class has no pupils' });

    const term = await this.loadTerm(termId, cls.academic_year_id);
    const yearTerms: TermRow[] = await this.db.query(
      `SELECT id, name, sequence, status, academic_year_id, end_date::text AS end_date
       FROM terms WHERE academic_year_id = $1
       ORDER BY sequence ASC`,
      [cls.academic_year_id],
    );

    const ids = roster.map((s: any) => s.id);
    const ratings: any[] = ids.length
      ? await this.db.query(
          `SELECT term_id, student_id, subject_code, rating FROM nursery_ratings
           WHERE student_id = ANY($1) AND term_id = $2`,
          [ids, term.id],
        )
      : [];
    const observations: any[] = ids.length
      ? await this.db.query(
          `SELECT term_id, student_id, observation FROM nursery_observations
           WHERE student_id = ANY($1) AND term_id = $2`,
          [ids, term.id],
        )
      : [];
    const decisions: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, decision FROM nursery_decisions
           WHERE academic_year_id = $1 AND student_id = ANY($2)`,
          [cls.academic_year_id, ids],
        )
      : [];

    const expected = NURSERY_SUBJECTS.length;
    if (term.status === 'active' || term.status === 'closed') {
      const filled = ratings.length > 0;
      const blankPupils = roster.filter((st: any) => {
        const count = ratings.filter((r) => r.student_id === st.id).length;
        return count < expected;
      });
      if (blankPupils.length && !filled) {
        issues.push({ level: 'warning', message: `No colours recorded in ${term.name}` });
      } else if (blankPupils.length) {
        issues.push({
          level: 'warning',
          message: `${blankPupils.length} pupil${blankPupils.length === 1 ? ' has' : 's have'} a blank colour in ${term.name}`,
        });
      }
    }

    const students = roster.map((st: any) => {
      const mine = ratings.filter((r) => r.student_id === st.id);
      const byCode: Record<string, string | null> = {};
      for (const subject of NURSERY_SUBJECTS) {
        byCode[subject.code] = mine.find((r) => r.subject_code === subject.code)?.rating ?? null;
      }
      const observation = observations.find((o) => o.student_id === st.id)?.observation ?? '';
      const termBlocks = [{
        sequence: term.sequence,
        name: term.name,
        ratings: byCode,
        observation,
      }];
      const blanks = Object.values(byCode).filter((v) => !v).length;
      const recorded = expected - blanks;
      const decision = decisions.find((d) => d.student_id === st.id)?.decision ?? null;
      const flags = blanks ? [`${blanks} colour${blanks === 1 ? '' : 's'} still blank`] : [];
      return {
        student_id: st.id,
        name: st.name,
        student_id_number: st.student_id_number,
        subjects: [] as { points: MarkCell }[],
        nursery: { terms: termBlocks, decision },
        total: recorded,
        max_total: expected,
        percentage: null,
        position: null,
        class_size: roster.length,
        flagged_count: blanks,
        flags,
      };
    });

    return {
      header: {
        layout: 'nursery' as const,
        kind: 'nursery' as const,
        kind_label: KIND_LABELS.nursery,
        country: 'REPUBLIQUE DU RWANDA',
        ministry: "MINISTERE DE L'EDUCATION",
        city: 'VILLE DE KIGALI',
        district: 'DISTRICT DE NYARUGENGE',
        sector: 'SECTEUR DE NYAMIRAMBO',
        school: 'JERICHO SCHOOL',
        phone: '0788695562',
        email: 'jericho.school@yahoo.fr',
        title: 'BULLETIN SCOLAIRE DE LA MATERNELLE',
        academic_year: cls.academic_year_name,
        date: term.end_date || kigaliToday(),
        term: { id: term.id, name: term.name, sequence: term.sequence, status: term.status },
        terms: yearTerms.map((t) => ({ id: t.id, name: t.name, sequence: t.sequence, status: t.status })),
        areas: NURSERY_AREAS,
        class: {
          id: cls.id,
          label: nurseryClassTitle(cls.p_level_name, cls.name),
          p_level: cls.p_level_name,
          p_level_id: cls.p_level_id,
          band: cls.band,
        },
        class_teacher: cls.class_teacher_name ?? null,
      },
      issues,
      can_generate: !issues.some((i) => i.level === 'blocking'),
      students,
    };
  }

  private async buildEndOfTerm(cls: any, termId?: number) {
    if (cls.band === 'nursery') {
      throw new BadRequestException('Nursery classes use the nursery bulletin, not the end-of-term report');
    }
    if (!termId) throw new BadRequestException('Choose a term');
    await ensureTermReportTables(this.db);
    const year = primaryYear(cls.p_level_name);
    const issues: Issue[] = [];
    if (!year) issues.push({ level: 'blocking', message: `${cls.p_level_name} does not have an end-of-term report` });
    const copy = year ? termReport(year) : null;
    const term = await this.loadTerm(termId, cls.academic_year_id);
    const roster = await this.roster(cls.id);
    if (!roster.length) issues.push({ level: 'blocking', message: 'This class has no pupils' });
    const subjects = copy?.subjects ?? [];
    const ids = roster.map((s: any) => s.id);
    const markRows: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, subject_code, test, exam FROM term_report_marks
           WHERE class_id = $1 AND term_id = $2 AND student_id = ANY($3)`,
          [cls.id, term.id, ids],
        )
      : [];
    const notes: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, conduct, observation FROM term_report_notes
           WHERE term_id = $1 AND student_id = ANY($2)`,
          [term.id, ids],
        )
      : [];
    const byMark = new Map<string, { test: number | null; exam: number | null }>();
    for (const row of markRows) {
      byMark.set(`${row.student_id}:${row.subject_code}`, {
        test: row.test === null ? null : Number(row.test),
        exam: row.exam === null ? null : Number(row.exam),
      });
    }
    const byNote = new Map(notes.map((n) => [n.student_id, n]));
    for (const subject of subjects) {
      const any = markRows.some((r) => r.subject_code === subject.code && (r.test !== null || r.exam !== null));
      if (!any) issues.push({ level: 'warning', message: `No marks entered for ${subject.name}` });
    }

    const students = roster.map((st: any) => {
      const lines = subjects.map((subject) => termLine(subject, byMark.get(`${st.id}:${subject.code}`)));
      const total = Math.round((lines.reduce((n, l) => n + l.total, 0) + Number.EPSILON) * 100) / 100;
      const max = sheetMax(subjects);
      const flags = lines.flatMap((l) => [...l.test.flags, ...l.exam.flags].map((f) => f.message));
      const note = byNote.get(st.id);
      const conduct = note?.conduct === null || note?.conduct === undefined ? null : Number(note.conduct);
      if (conduct === null) flags.push('No conduct recorded');
      return {
        student_id: st.id,
        name: st.name,
        student_id_number: st.student_id_number,
        subjects: lines.map((l, index) => ({ subject_id: index + 1, ...l })),
        nursery: null,
        conduct,
        observation: note?.observation ?? '',
        verdict: null,
        term_positions: null,
        term_percentages: null,
        total,
        max_total: max,
        percentage: percent1(total, max),
        position: null as number | null,
        class_size: roster.length,
        flagged_count: lines.filter((l) => l.test.flags.length || l.exam.flags.length).length + (conduct === null ? 1 : 0),
        flags,
      };
    });
    const ranks = rankTotals(students.map((s) => ({ id: s.student_id, total: s.total })));
    for (const s of students) s.position = ranks.get(s.student_id) ?? null;
    for (const subject of subjects) {
      const totals = students.map((s) => {
        const line = s.subjects.find((l) => l.code === subject.code);
        return { id: s.student_id, total: line ? line.total : null };
      });
      const places = rankTotals(totals);
      for (const s of students) {
        const line = s.subjects.find((l) => l.code === subject.code);
        if (line) line.rank = places.get(s.student_id) ?? null;
      }
    }

    return {
      header: {
        ...TERM_SCHOOL,
        layout: 'term_card' as const,
        kind: 'end_of_term' as const,
        kind_label: KIND_LABELS.end_of_term,
        title: 'REPORT CARD',
        option: copy?.option ?? '',
        level_value: copy?.level ?? '',
        term_label: termTitle(term.sequence),
        conduct_max: CONDUCT_MAX,
        academic_year: cls.academic_year_name,
        date: term.end_date || kigaliToday(),
        term: { id: term.id, name: term.name, sequence: term.sequence, status: term.status },
        terms: [],
        areas: [],
        class: { id: cls.id, label: cls.label, p_level: cls.p_level_name, p_level_id: cls.p_level_id, band: cls.band },
        class_teacher: cls.class_teacher_name ?? null,
      },
      issues,
      can_generate: !issues.some((i) => i.level === 'blocking'),
      students,
    };
  }

  private async buildAnnual(cls: any) {
    if (cls.band === 'nursery') {
      throw new BadRequestException('Nursery classes use the nursery bulletin, not the annual report');
    }
    await ensureTermReportTables(this.db);
    const yearNum = primaryYear(cls.p_level_name);
    const issues: Issue[] = [];
    if (!yearNum) issues.push({ level: 'blocking', message: `${cls.p_level_name} does not have an annual report` });
    const copy = yearNum ? termReport(yearNum) : null;
    const subjects = copy?.subjects ?? [];
    const roster = await this.roster(cls.id);
    if (!roster.length) issues.push({ level: 'blocking', message: 'This class has no pupils' });
    const terms: TermRow[] = await this.db.query(
      `SELECT id, name, sequence, status, academic_year_id, end_date::text AS end_date
       FROM terms WHERE academic_year_id = $1 AND sequence BETWEEN 1 AND 3
       ORDER BY sequence ASC`,
      [cls.academic_year_id],
    );
    if (!terms.length) issues.push({ level: 'blocking', message: 'Set up the three terms before printing the annual report' });
    const ids = roster.map((s: any) => s.id);
    const termIds = terms.map((t) => t.id);
    const markRows: any[] = ids.length && termIds.length
      ? await this.db.query(
          `SELECT term_id, student_id, subject_code, test, exam FROM term_report_marks
           WHERE student_id = ANY($1) AND term_id = ANY($2)`,
          [ids, termIds],
        )
      : [];
    const notes: any[] = ids.length && termIds.length
      ? await this.db.query(
          `SELECT term_id, student_id, conduct, observation FROM term_report_notes
           WHERE student_id = ANY($1) AND term_id = ANY($2)`,
          [ids, termIds],
        )
      : [];
    const verdicts: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, verdict FROM term_report_verdicts
           WHERE academic_year_id = $1 AND student_id = ANY($2)`,
          [cls.academic_year_id, ids],
        )
      : [];
    const markKey = new Map<string, { test: number | null; exam: number | null }>();
    for (const row of markRows) {
      markKey.set(`${row.term_id}:${row.student_id}:${row.subject_code}`, {
        test: row.test === null ? null : Number(row.test),
        exam: row.exam === null ? null : Number(row.exam),
      });
    }
    const noteKey = new Map(notes.map((n) => [`${n.term_id}:${n.student_id}`, n]));
    const verdictKey = new Map(verdicts.map((v) => [v.student_id, v.verdict]));
    const slots = [1, 2, 3].map((sequence) => terms.find((t) => t.sequence === sequence) ?? null);
    const fullMax = sheetMax(subjects);

    const students = roster.map((st: any) => {
      const perTerm = slots.map((slot) => {
        if (!slot) return null;
        const lines = subjects.map((subject) => termLine(subject, markKey.get(`${slot.id}:${st.id}:${subject.code}`)));
        const any = lines.some((l) => !l.test.flags.length || !l.exam.flags.length);
        if (!any) return null;
        const total = Math.round((lines.reduce((n, l) => n + l.total, 0) + Number.EPSILON) * 100) / 100;
        return { lines, total, percentage: percent1(total, fullMax) };
      });
      const counted = perTerm.filter((t): t is NonNullable<typeof t> => !!t);
      const annualTotal = Math.round((counted.reduce((n, t) => n + t.total, 0) + Number.EPSILON) * 100) / 100;
      const annualMax = fullMax * counted.length;
      const subjectLines = subjects.map((subject, index) => {
        const termsForSubject = perTerm.map((term) => {
          if (!term) return null;
          const line = term.lines.find((l) => l.code === subject.code)!;
          return { test: line.test.value, exam: line.exam.value, total: line.total };
        });
        const annual = termsForSubject.reduce((n, t) => n + (t?.total ?? 0), 0);
        const present = perTerm.filter(Boolean).length;
        return {
          subject_id: index + 1,
          code: subject.code,
          name: subject.name,
          core: subject.core,
          test_max: subject.test,
          exam_max: subject.exam,
          terms: termsForSubject,
          annual_total: Math.round((annual + Number.EPSILON) * 100) / 100,
          annual_max: (subject.test + subject.exam) * present,
          percentage: present ? percent1(annual, (subject.test + subject.exam) * present) : null,
        };
      });
      const flags: string[] = [];
      const noteLines = slots.map((slot) => {
        if (!slot) return { conduct: null as number | null, observation: '' };
        const note = noteKey.get(`${slot.id}:${st.id}`);
        return {
          conduct: note?.conduct === null || note?.conduct === undefined ? null : Number(note.conduct),
          observation: note?.observation ?? '',
        };
      });
      const verdict = verdictKey.get(st.id) ?? null;
      if (!verdict) flags.push('No verdict of the jury');
      return {
        student_id: st.id,
        name: st.name,
        student_id_number: st.student_id_number,
        subjects: subjectLines,
        nursery: null,
        conduct: null,
        observation: null,
        verdict,
        term_positions: [null, null, null] as (number | null)[],
        term_percentages: perTerm.map((t) => t?.percentage ?? null),
        conducts: noteLines.map((n) => n.conduct),
        observations: noteLines.map((n) => n.observation),
        total: annualTotal,
        max_total: annualMax,
        percentage: percent1(annualTotal, annualMax),
        position: null as number | null,
        class_size: roster.length,
        flagged_count: verdict ? 0 : 1,
        flags,
      };
    });

    for (let i = 0; i < 3; i++) {
      const totals = students.map((s) => {
        if (s.term_percentages[i] === null) return { id: s.student_id, total: null };
        const lineTotal = s.subjects.reduce((n, subject) => n + (subject.terms[i]?.total ?? 0), 0);
        return { id: s.student_id, total: lineTotal };
      });
      const places = rankTotals(totals);
      for (const s of students) s.term_positions[i] = places.get(s.student_id) ?? null;
    }
    const annualRanks = rankTotals(students.map((s) => ({ id: s.student_id, total: s.max_total > 0 ? s.total : null })));
    for (const s of students) s.position = annualRanks.get(s.student_id) ?? null;

    return {
      header: {
        ...TERM_SCHOOL,
        layout: 'annual' as const,
        kind: 'end_of_year' as const,
        kind_label: KIND_LABELS.end_of_year,
        title: 'PROGRESSIVE SCHOOL REPORT',
        option: copy?.option ?? '',
        level_value: copy?.level ?? '',
        conduct_max: CONDUCT_MAX,
        verdicts: VERDICTS,
        academic_year: cls.academic_year_name,
        date: kigaliToday(),
        term: null,
        terms: slots.map((t, i) => t
          ? { id: t.id, name: t.name, sequence: t.sequence, status: t.status }
          : { id: 0, name: termTitle(i + 1), sequence: i + 1, status: 'upcoming' as const }),
        areas: [],
        class: { id: cls.id, label: cls.label, p_level: cls.p_level_name, p_level_id: cls.p_level_id, band: cls.band },
        class_teacher: cls.class_teacher_name ?? null,
      },
      issues,
      can_generate: !issues.some((i) => i.level === 'blocking'),
      students,
    };
  }

  async listClasses(kind: ReportKind, termId?: number) {
    await this.ensureReportScope();
    const printed = this.assertKind(kind);
    const year = await this.activeYear();
    if (!year) return { academic_year: null, terms: [], sections: [] };
    const terms = await this.db.query(
      `SELECT id, name, sequence, status, start_date::text AS start_date, end_date::text AS end_date
       FROM terms WHERE academic_year_id = $1 ORDER BY sequence ASC`,
      [year.id],
    );
    const needsTerm = printed === 'mid_term' || printed === 'end_of_term' || printed === 'nursery';
    if (needsTerm && !termId) {
      return { academic_year: year, terms, sections: [] };
    }
    if (needsTerm && termId && !terms.some((t: any) => t.id === termId)) {
      throw new BadRequestException('That term belongs to a different academic year');
    }

    const classes: any[] = await this.db.query(
      `SELECT c.id, c.name, pl.id AS p_level_id, pl.name AS p_level_name, u.name AS class_teacher_name,
              (SELECT COUNT(*)::int FROM students st
                 WHERE st.current_class_id = c.id AND st.status::text <> 'transferred') AS student_count,
              (SELECT COUNT(*)::int FROM report_cards rc
                 JOIN students st ON st.id = rc.student_id
                 WHERE rc.class_id = c.id AND rc.kind = $2 AND rc.scope = 'class' AND rc.academic_year_id = $1
                   AND rc.term_id IS NOT DISTINCT FROM $3::int
                   AND st.current_class_id = c.id AND st.status::text <> 'transferred') AS generated_count
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       LEFT JOIN users u ON u.id = c.teacher_id
       WHERE pl.academic_year_id = $1 AND c.status = 'active' AND c.distributed_at IS NOT NULL
       ORDER BY pl.name ASC, c.name ASC`,
      [year.id, printed, this.yearScoped(printed) ? null : termId ?? null],
    );

    const bands = SCHOOL_BANDS.filter((b) => (b.key === 'nursery') === (printed === 'nursery'));
    const sections = bands.map((b) => ({
      key: b.key,
      label: b.label,
      classes: classes
        .filter((c) => bandOf(c.p_level_name) === b.key)
        .map((c) => ({
          ...c,
          label: printed === 'nursery' ? nurseryClassTitle(c.p_level_name, c.name) : `${c.p_level_name}${c.name}`,
        })),
    }));
    return { academic_year: year, terms, sections };
  }

  async preview(classId: number, kind: ReportKind, termId?: number) {
    await this.ensureReportScope();
    const printed = this.assertKind(kind);
    const built = await this.buildClass(classId, printed, termId);
    const stored: any[] = await this.db.query(
      `SELECT student_id, generated_at FROM report_cards
       WHERE class_id = $1 AND kind = $2 AND scope = 'class' AND term_id IS NOT DISTINCT FROM $3::int`,
      [classId, printed, this.yearScoped(printed) ? null : termId ?? null],
    );
    const generatedAt = new Map(stored.map((r) => [r.student_id, r.generated_at]));
    return {
      ...built,
      students: built.students.map((s) => ({ ...s, generated_at: generatedAt.get(s.student_id) ?? null })),
    };
  }

  async generate(
    dto: { class_id: number; kind: ReportKind; term_id?: number; student_ids?: number[]; confirm_incomplete: boolean },
    user: User,
  ) {
    await this.ensureReportScope();
    const printed = this.assertKind(dto.kind);
    if (printed === 'nursery') await this.allowNurseryTermCards();
    const termId = this.yearScoped(printed) ? undefined : dto.term_id;
    const built = await this.buildClass(dto.class_id, printed, termId);

    const blocking = built.issues.filter((i) => i.level === 'blocking');
    if (blocking.length) {
      throw new BadRequestException(`Reports cannot be generated: ${blocking.map((i) => i.message).join('; ')}`);
    }

    let chosen = built.students;
    if (dto.student_ids && dto.student_ids.length) {
      const byId = new Map(built.students.map((s) => [s.student_id, s]));
      const outside = dto.student_ids.filter((id) => !byId.has(id));
      if (outside.length) {
        throw new BadRequestException(`${outside.length} selected pupil${outside.length === 1 ? ' is' : 's are'} not in this class`);
      }
      chosen = dto.student_ids.map((id) => byId.get(id)!);
    }
    if (!chosen.length) throw new BadRequestException('Select at least one pupil');

    const flagged = chosen.filter((s) => s.flagged_count > 0).length;
    const warnings = built.issues.filter((i) => i.level === 'warning').length;
    if ((flagged || warnings) && !dto.confirm_incomplete) {
      throw new BadRequestException(
        `${flagged} report${flagged === 1 ? ' has' : 's have'} blank cells and there ${warnings === 1 ? 'is 1 warning' : `are ${warnings} warnings`}. Review them and confirm to generate anyway.`,
      );
    }

    const named = await this.db.query(`SELECT name FROM users WHERE id = $1`, [user.id]);
    const generatedBy = named[0]?.name ?? null;
    const yearRow = await this.db.query(
      `SELECT pl.academic_year_id FROM classes c JOIN p_levels pl ON pl.id = c.p_level_id WHERE c.id = $1`,
      [dto.class_id],
    );
    const yearId: number = yearRow[0].academic_year_id;

    await this.db.transaction(async (manager) => {
      for (const s of chosen) {
        const payload = {
          header: built.header,
          student: { id: s.student_id, name: s.name, student_id_number: s.student_id_number },
          subjects: s.subjects,
          nursery: s.nursery,
          conduct: (s as any).conduct ?? null,
          observation: (s as any).observation ?? null,
          verdict: (s as any).verdict ?? null,
          term_positions: (s as any).term_positions ?? null,
          term_percentages: (s as any).term_percentages ?? null,
          conducts: (s as any).conducts ?? null,
          observations: (s as any).observations ?? null,
          total: s.total,
          max_total: s.max_total,
          percentage: s.percentage,
          position: s.position,
          class_size: s.class_size,
          flagged_count: s.flagged_count,
          flags: s.flags,
          generated_by: generatedBy,
        };
        await manager.query(
          `INSERT INTO report_cards
             (student_id, class_id, academic_year_id, term_id, kind, scope, payload, flagged_count,
              total, max_total, percentage, position, class_size, generated_by, generated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now())
           ON CONFLICT (student_id, kind, academic_year_id, COALESCE(term_id, 0), scope)
           DO UPDATE SET class_id = EXCLUDED.class_id, payload = EXCLUDED.payload,
             flagged_count = EXCLUDED.flagged_count, total = EXCLUDED.total,
             max_total = EXCLUDED.max_total, percentage = EXCLUDED.percentage,
             position = EXCLUDED.position, class_size = EXCLUDED.class_size,
             generated_by = EXCLUDED.generated_by, generated_at = now()`,
          [
            s.student_id, dto.class_id, yearId, termId ?? null, printed, 'class', JSON.stringify(payload),
            s.flagged_count, s.total, s.max_total, s.percentage, s.position, s.class_size, user.id,
          ],
        );
      }
    });

    return {
      generated: chosen.length,
      flagged,
      message: `Generated ${chosen.length} ${KIND_LABELS[printed].toLowerCase()} report${chosen.length === 1 ? '' : 's'} for ${built.header.class.label}`,
    };
  }

  async cards(classId: number, kind: ReportKind, termId?: number) {
    await this.ensureReportScope();
    const printed = this.assertKind(kind);
    const cls = await this.loadClass(classId);
    const rows: any[] = await this.db.query(
      `SELECT rc.id, rc.student_id, rc.payload, rc.generated_at
       FROM report_cards rc
       JOIN students st ON st.id = rc.student_id
       WHERE rc.class_id = $1 AND rc.kind = $2 AND rc.scope = 'class' AND rc.term_id IS NOT DISTINCT FROM $3::int
         AND st.current_class_id = $1 AND st.status::text <> 'transferred'
       ORDER BY st.name ASC`,
      [classId, printed, this.yearScoped(printed) ? null : termId ?? null],
    );
    return {
      class: { id: cls.id, label: cls.label },
      kind: printed,
      cards: rows.map((r) => ({ ...r.payload, id: r.id, generated_at: r.generated_at })),
    };
  }

  async listPromotions(kind: ReportKind, termId?: number) {
    await this.ensureReportScope();
    const printed = this.assertKind(kind);
    if (printed === 'nursery') return { promotions: [] };
    const year = await this.activeYear();
    if (!year) return { promotions: [] };
    const terms = await this.db.query(
      `SELECT id FROM terms WHERE academic_year_id = $1`,
      [year.id],
    );
    const needsTerm = printed === 'mid_term' || printed === 'end_of_term';
    if (needsTerm && !termId) return { promotions: [] };
    if (needsTerm && termId && !terms.some((t: any) => t.id === termId)) {
      throw new BadRequestException('That term belongs to a different academic year');
    }
    const classes: any[] = await this.db.query(
      `SELECT c.id, c.name, pl.id AS p_level_id, pl.name AS p_level_name,
              (SELECT COUNT(*)::int FROM students st
                 WHERE st.current_class_id = c.id AND st.status::text <> 'transferred') AS student_count,
              (SELECT COUNT(*)::int FROM report_cards rc
                 JOIN students st ON st.id = rc.student_id
                 WHERE rc.class_id = c.id AND rc.kind = $2 AND rc.scope = 'promotion' AND rc.academic_year_id = $1
                   AND rc.term_id IS NOT DISTINCT FROM $3::int
                   AND st.current_class_id = c.id AND st.status::text <> 'transferred') AS generated_count
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       WHERE pl.academic_year_id = $1 AND c.status = 'active' AND c.distributed_at IS NOT NULL
       ORDER BY pl.name ASC, c.name ASC`,
      [year.id, printed, this.yearScoped(printed) ? null : termId ?? null],
    );
    const groups = new Map<number, {
      p_level_id: number; label: string; streams: string[]; student_count: number; generated_count: number;
    }>();
    for (const row of classes) {
      if (!isPromotionLevel(row.p_level_name)) continue;
      const current = groups.get(row.p_level_id) ?? {
        p_level_id: row.p_level_id,
        label: promotionLabel(row.p_level_name),
        streams: [],
        student_count: 0,
        generated_count: 0,
      };
      current.streams.push(row.name);
      current.student_count += Number(row.student_count);
      current.generated_count += Number(row.generated_count);
      groups.set(row.p_level_id, current);
    }
    return { promotions: [...groups.values()] };
  }

  async previewPromotion(pLevelId: number, kind: ReportKind, termId?: number) {
    await this.ensureReportScope();
    const printed = this.assertKind(kind);
    if (printed === 'nursery') throw new BadRequestException('Nursery classes are not a unified promotion');
    const built = await this.buildPromotion(pLevelId, printed, termId);
    const ids = built.students.map((s) => s.student_id);
    const stored: any[] = ids.length
      ? await this.db.query(
          `SELECT student_id, generated_at FROM report_cards
           WHERE student_id = ANY($1) AND kind = $2 AND scope = 'promotion' AND term_id IS NOT DISTINCT FROM $3::int`,
          [ids, printed, this.yearScoped(printed) ? null : termId ?? null],
        )
      : [];
    const generatedAt = new Map(stored.map((r) => [r.student_id, r.generated_at]));
    return {
      ...built,
      students: built.students.map((s) => ({ ...s, generated_at: generatedAt.get(s.student_id) ?? null })),
    };
  }

  async cardsPromotion(pLevelId: number, kind: ReportKind, termId?: number) {
    await this.ensureReportScope();
    const printed = this.assertKind(kind);
    const level = await this.loadPromotionLevel(pLevelId);
    const rows: any[] = await this.db.query(
      `SELECT rc.id, rc.student_id, rc.payload, rc.generated_at, rc.position
       FROM report_cards rc
       JOIN students st ON st.id = rc.student_id
       JOIN classes c ON c.id = st.current_class_id
       WHERE c.p_level_id = $1 AND rc.kind = $2 AND rc.scope = 'promotion'
         AND rc.term_id IS NOT DISTINCT FROM $3::int
         AND st.status::text <> 'transferred'
       ORDER BY rc.position ASC NULLS LAST, st.name ASC`,
      [pLevelId, printed, this.yearScoped(printed) ? null : termId ?? null],
    );
    return {
      class: { id: level.id, label: promotionLabel(level.name) },
      kind: printed,
      cards: rows.map((r) => ({ ...r.payload, id: r.id, generated_at: r.generated_at })),
    };
  }

  async generatePromotion(
    dto: { p_level_id: number; kind: ReportKind; term_id?: number; student_ids?: number[]; confirm_incomplete: boolean },
    user: User,
  ) {
    await this.ensureReportScope();
    const printed = this.assertKind(dto.kind);
    if (printed === 'nursery') throw new BadRequestException('Nursery classes are not a unified promotion');
    const termId = this.yearScoped(printed) ? undefined : dto.term_id;
    const built = await this.buildPromotion(dto.p_level_id, printed, termId);
    const blocking = built.issues.filter((i) => i.level === 'blocking');
    if (blocking.length) {
      throw new BadRequestException(`Reports cannot be generated: ${blocking.map((i) => i.message).join('; ')}`);
    }
    let chosen = built.students;
    if (dto.student_ids && dto.student_ids.length) {
      const byId = new Map(built.students.map((s) => [s.student_id, s]));
      const outside = dto.student_ids.filter((id) => !byId.has(id));
      if (outside.length) {
        throw new BadRequestException(`${outside.length} selected pupil${outside.length === 1 ? ' is' : 's are'} not in this promotion`);
      }
      chosen = dto.student_ids.map((id) => byId.get(id)!);
    }
    if (!chosen.length) throw new BadRequestException('Select at least one pupil');
    const flagged = chosen.filter((s) => s.flagged_count > 0).length;
    const warnings = built.issues.filter((i) => i.level === 'warning').length;
    if ((flagged || warnings) && !dto.confirm_incomplete) {
      throw new BadRequestException(
        `${flagged} report${flagged === 1 ? ' has' : 's have'} blank cells and there ${warnings === 1 ? 'is 1 warning' : `are ${warnings} warnings`}. Review them and confirm to generate anyway.`,
      );
    }
    const named = await this.db.query(`SELECT name FROM users WHERE id = $1`, [user.id]);
    const generatedBy = named[0]?.name ?? null;
    const yearId: number = built.header.class.p_level_id
      ? (await this.loadPromotionLevel(dto.p_level_id)).academic_year_id
      : 0;

    await this.db.transaction(async (manager) => {
      for (const s of chosen) {
        const payload = {
          header: built.header,
          student: { id: s.student_id, name: s.name, student_id_number: s.student_id_number },
          subjects: s.subjects,
          nursery: s.nursery,
          conduct: (s as any).conduct ?? null,
          observation: (s as any).observation ?? null,
          verdict: (s as any).verdict ?? null,
          term_positions: (s as any).term_positions ?? null,
          term_percentages: (s as any).term_percentages ?? null,
          conducts: (s as any).conducts ?? null,
          observations: (s as any).observations ?? null,
          total: s.total,
          max_total: s.max_total,
          percentage: s.percentage,
          position: s.position,
          class_size: s.class_size,
          flagged_count: s.flagged_count,
          flags: s.flags,
          generated_by: generatedBy,
        };
        await manager.query(
          `INSERT INTO report_cards
             (student_id, class_id, academic_year_id, term_id, kind, scope, payload, flagged_count,
              total, max_total, percentage, position, class_size, generated_by, generated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, now())
           ON CONFLICT (student_id, kind, academic_year_id, COALESCE(term_id, 0), scope)
           DO UPDATE SET class_id = EXCLUDED.class_id, payload = EXCLUDED.payload,
             flagged_count = EXCLUDED.flagged_count, total = EXCLUDED.total,
             max_total = EXCLUDED.max_total, percentage = EXCLUDED.percentage,
             position = EXCLUDED.position, class_size = EXCLUDED.class_size,
             generated_by = EXCLUDED.generated_by, generated_at = now()`,
          [
            s.student_id, s.class_id, yearId, termId ?? null, printed, 'promotion', JSON.stringify(payload),
            s.flagged_count, s.total, s.max_total, s.percentage, s.position, s.class_size, user.id,
          ],
        );
      }
    });

    return {
      generated: chosen.length,
      flagged,
      message: `Generated ${chosen.length} unified ${KIND_LABELS[printed].toLowerCase()} report${chosen.length === 1 ? '' : 's'} for the ${built.header.class.label} promotion`,
    };
  }

  private async loadPromotionLevel(pLevelId: number) {
    const rows: any[] = await this.db.query(
      `SELECT pl.id, pl.name, pl.academic_year_id, ay.name AS academic_year_name
       FROM p_levels pl
       JOIN academic_years ay ON ay.id = pl.academic_year_id
       WHERE pl.id = $1`,
      [pLevelId],
    );
    if (!rows.length) throw new NotFoundException('Level not found');
    const active = await this.activeYear();
    if (!active || rows[0].academic_year_id !== active.id) {
      throw new BadRequestException('That level is not in the active academic year');
    }
    if (!isPromotionLevel(rows[0].name)) {
      throw new BadRequestException('Unified class is for P5 and P6');
    }
    return rows[0];
  }

  private async buildPromotion(pLevelId: number, kind: 'mid_term' | 'end_of_term' | 'end_of_year', termId?: number) {
    const level = await this.loadPromotionLevel(pLevelId);
    const classes: any[] = await this.db.query(
      `SELECT id, name FROM classes
       WHERE p_level_id = $1 AND status = 'active' AND distributed_at IS NOT NULL
       ORDER BY name ASC`,
      [pLevelId],
    );
    if (!classes.length) throw new BadRequestException('This promotion has no classes yet');
    const parts = [];
    for (const row of classes) {
      const built = await this.buildClass(row.id, kind, termId);
      parts.push({ classId: row.id, stream: row.name, label: built.header.class.label, built });
    }
    const issues = mergePromotionIssues(parts.map((part) => ({
      label: part.label,
      issues: part.built.issues,
      studentCount: part.built.students.length,
    })));
    const students = parts.flatMap((part) => part.built.students.map((student) => ({
      ...student,
      class_id: part.classId,
      home_class: part.label,
    })));
    if (students.length) applyPromotionRanks(students, kind);
    const ranked = sortByPlace(students);
    const sample = parts.find((part) => part.built.students.length)?.built ?? parts[0].built;
    const streams = parts.filter((part) => part.built.students.length).map((part) => part.stream);
    return {
      header: {
        ...sample.header,
        promotion: true,
        streams,
        class: {
          ...sample.header.class,
          id: level.id,
          label: promotionLabel(level.name),
          p_level: level.name,
          p_level_id: level.id,
        },
        class_teacher: null,
      },
      issues,
      can_generate: !issues.some((issue) => issue.level === 'blocking'),
      students: ranked,
    };
  }

  async levelSubjects(pLevelId: number) {
    await ensureBulletinSubjects(this.db);
    const level = await this.db.query(`SELECT id, name FROM p_levels WHERE id = $1`, [pLevelId]);
    if (!level.length) throw new NotFoundException('Level not found');
    const rows: any[] = await this.db.query(
      `SELECT id, name, code, display_order, report_max, report_group FROM subjects
       WHERE p_level_id = $1 AND status = 'active'
       ORDER BY display_order ASC, name ASC`,
      [pLevelId],
    );
    return {
      p_level: level[0],
      subjects: rows.map((r) => ({ ...r, report_max: r.report_max === null ? null : Number(r.report_max) })),
    };
  }

  async saveLevelSubjects(pLevelId: number, dto: SaveSubjectReportSettingsDto) {
    const current = await this.levelSubjects(pLevelId);
    const ids = new Set(current.subjects.map((s: any) => s.id));
    const seen = new Set<number>();
    for (const s of dto.subjects) {
      if (seen.has(s.id)) throw new BadRequestException('A subject appears more than once');
      seen.add(s.id);
      if (!ids.has(s.id)) throw new BadRequestException(`Subject ${s.id} is not taught at ${current.p_level.name}`);
    }
    await this.db.transaction(async (manager) => {
      for (const s of dto.subjects) {
        const sets: string[] = [];
        const params: unknown[] = [];
        if (s.report_max !== undefined) { params.push(s.report_max); sets.push(`report_max = $${params.length}`); }
        if (s.report_group !== undefined) { params.push(s.report_group); sets.push(`report_group = $${params.length}`); }
        if (s.display_order !== undefined) { params.push(s.display_order); sets.push(`display_order = $${params.length}`); }
        if (!sets.length) continue;
        params.push(s.id);
        await manager.query(`UPDATE subjects SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
      }
    });
    return this.levelSubjects(pLevelId);
  }
}
