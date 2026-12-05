import { MigrationInterface, QueryRunner } from 'typeorm';

export class HalfWayTransport1789700000000 implements MigrationInterface {
  name = 'HalfWayTransport1789700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "enrollments"
      ADD COLUMN IF NOT EXISTS "half_way" boolean NOT NULL DEFAULT false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "enrollments" DROP COLUMN IF EXISTS "half_way"`);
  }
}
