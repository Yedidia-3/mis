import { DataSource } from 'typeorm';

/** The end-of-term marks. Created on boot as well as by migration, because cPanel does not run migrations. */
export async function ensureTermReportTables(db: DataSource): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS term_report_marks (
      id SERIAL PRIMARY KEY,
      class_id integer NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      term_id integer NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_code character varying(16) NOT NULL,
      test numeric(6,2),
      exam numeric(6,2),
      updated_by integer REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT uq_term_report_marks UNIQUE (term_id, student_id, subject_code)
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_term_report_marks_class_term
      ON term_report_marks (class_id, term_id)
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS term_report_notes (
      id SERIAL PRIMARY KEY,
      term_id integer NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      conduct numeric(4,1),
      observation character varying(120),
      updated_by integer REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT uq_term_report_notes UNIQUE (term_id, student_id),
      CONSTRAINT chk_term_report_conduct CHECK (conduct IS NULL OR (conduct >= 0 AND conduct <= 40))
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS term_report_verdicts (
      id SERIAL PRIMARY KEY,
      academic_year_id integer NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      student_id integer NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      verdict character varying(32) NOT NULL,
      updated_by integer REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT uq_term_report_verdicts UNIQUE (academic_year_id, student_id)
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS term_report_submissions (
      id SERIAL PRIMARY KEY,
      class_id integer NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      term_id integer NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
      subject_code character varying(16) NOT NULL,
      submitted_by integer REFERENCES users(id) ON DELETE SET NULL,
      submitted_at TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT uq_term_report_submissions UNIQUE (class_id, term_id, subject_code)
    )
  `);
}
