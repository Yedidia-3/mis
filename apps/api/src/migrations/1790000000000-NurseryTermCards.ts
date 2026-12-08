import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A nursery bulletin is printed for one term, so the stored card may carry
 * that term. Cards generated before this change have no term and stay valid.
 */
export class NurseryTermCards1790000000000 implements MigrationInterface {
  name = 'NurseryTermCards1790000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "report_cards" DROP CONSTRAINT IF EXISTS "chk_report_cards_term"`);
    await queryRunner.query(`
      ALTER TABLE "report_cards" ADD CONSTRAINT "chk_report_cards_term" CHECK (
        (kind = 'end_of_year' AND term_id IS NULL)
        OR (kind = 'nursery')
        OR (kind IN ('mid_term', 'end_of_term') AND term_id IS NOT NULL)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "report_cards" WHERE "kind" = 'nursery' AND "term_id" IS NOT NULL
    `);
    await queryRunner.query(`ALTER TABLE "report_cards" DROP CONSTRAINT IF EXISTS "chk_report_cards_term"`);
    await queryRunner.query(`
      ALTER TABLE "report_cards" ADD CONSTRAINT "chk_report_cards_term" CHECK (
        (("kind" IN ('end_of_year', 'nursery')) AND "term_id" IS NULL)
        OR (("kind" IN ('mid_term', 'end_of_term')) AND "term_id" IS NOT NULL)
      )
    `);
  }
}
