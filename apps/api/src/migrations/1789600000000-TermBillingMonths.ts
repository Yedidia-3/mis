import { MigrationInterface, QueryRunner } from 'typeorm';

export class TermBillingMonths1789600000000 implements MigrationInterface {
  name = 'TermBillingMonths1789600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "term_billing_months" (
        "id" SERIAL PRIMARY KEY,
        "term_id" integer NOT NULL REFERENCES "terms"("id") ON DELETE CASCADE,
        "year" integer NOT NULL,
        "month" integer NOT NULL,
        "opened_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "uq_term_billing_months" UNIQUE ("term_id", "year", "month")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_term_billing_months_term"
      ON "term_billing_months" ("term_id")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "term_billing_months"`);
  }
}
