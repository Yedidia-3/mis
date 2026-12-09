import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A unified P5 or P6 report ranks the promotion. It is stored beside the
 * ordinary class report, so the same pupil can keep both.
 */
export class ReportCardScope1790100000000 implements MigrationInterface {
  name = 'ReportCardScope1790100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "report_cards" ADD COLUMN IF NOT EXISTS "scope" text NOT NULL DEFAULT 'class'`);
    await queryRunner.query(`ALTER TABLE "report_cards" DROP CONSTRAINT IF EXISTS "chk_report_cards_scope"`);
    await queryRunner.query(`
      ALTER TABLE "report_cards" ADD CONSTRAINT "chk_report_cards_scope"
      CHECK ("scope" IN ('class', 'promotion'))
    `);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_report_cards_student_kind_period"`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_report_cards_student_kind_period"
      ON "report_cards" ("student_id", "kind", "academic_year_id", COALESCE("term_id", 0), "scope")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "report_cards" WHERE "scope" = 'promotion'`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_report_cards_student_kind_period"`);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_report_cards_student_kind_period"
      ON "report_cards" ("student_id", "kind", "academic_year_id", COALESCE("term_id", 0))
    `);
    await queryRunner.query(`ALTER TABLE "report_cards" DROP CONSTRAINT IF EXISTS "chk_report_cards_scope"`);
    await queryRunner.query(`ALTER TABLE "report_cards" DROP COLUMN IF EXISTS "scope"`);
  }
}
