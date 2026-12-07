import { MigrationInterface, QueryRunner } from 'typeorm';

export class TermReportSubmissions1789900000000 implements MigrationInterface {
  name = 'TermReportSubmissions1789900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "term_report_submissions" (
        "id" SERIAL PRIMARY KEY,
        "class_id" integer NOT NULL REFERENCES "classes"("id") ON DELETE CASCADE,
        "term_id" integer NOT NULL REFERENCES "terms"("id") ON DELETE CASCADE,
        "subject_code" character varying(16) NOT NULL,
        "submitted_by" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "submitted_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "uq_term_report_submissions" UNIQUE ("class_id", "term_id", "subject_code")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "term_report_submissions"`);
  }
}
