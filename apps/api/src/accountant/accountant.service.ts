import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Enrollment } from '../entities/enrollment.entity';
import { FeedingPrice } from '../entities/feeding-price.entity';
import { Zone } from '../entities/zone.entity';
import { Student } from '../entities/student.entity';
import { BulkEnrollDto } from './enrollments/dto/bulk-enroll.dto';
import { CreateEnrollmentDto } from './enrollments/dto/create-enrollment.dto';
import { CalendarMonth, asDateOnly, canonicalKey, describeDueMonths, mergeTermCells, monthsInTerm, presentForGrid, spanMonthNames, unpaidOpenedMonths } from './billing-months';
import { FeedingPrices, feedingCellsForTerm, feedingPlanFor, isNurseryLevel, isP1Level, normalizeFeedingCell, planAllowsMeal, roundMoney, transportCellsForTerm, withFeedingTerm } from './feeding-payment';
import { isHalfWay, normalizeTransportCell, transportCharge } from './transport-payment';
import { CreateZoneDto } from './zones/dto/create-zone.dto';

/** A class-list column named like a photo, when the cell is an image address. */
function photoFromSheet(sheet: unknown): string | null {
  let record = sheet;
  if (typeof record === 'string') {
    try { record = JSON.parse(record); } catch { return null; }
  }
  if (!record || typeof record !== 'object') return null;
  for (const [key, value] of Object.entries(record as Record<string, unknown>)) {
    if (!/photo|picture|image|passport|avatar/i.test(key)) continue;
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (/^(https?:\/\/|data:image\/|\/)/i.test(trimmed)) return trimmed;
  }
  return null;
}


@Injectable()
export class AccountantService implements OnModuleInit {
  constructor(
    @InjectRepository(Zone) private zoneRepo: Repository<Zone>,
    @InjectRepository(Enrollment) private enrollmentRepo: Repository<Enrollment>,
    @InjectRepository(Student) private studentRepo: Repository<Student>,
    @InjectRepository(FeedingPrice) private priceRepo: Repository<FeedingPrice>,
    private dataSource: DataSource,
  ) {}

  async onModuleInit() {
    try {
      // 1. Clean up any duplicate active enrollments (keep latest)
      await this.enrollmentRepo.query(`
        UPDATE enrollments
        SET status = 'archived'
        WHERE id NOT IN (
          SELECT MAX(id)
          FROM enrollments
          WHERE status = 'active'
          GROUP BY student_id, type
        ) AND status = 'active'
      `);

      // 2. Enforce database-level unique constraint on (student_id, type) where status = 'active'
      await this.enrollmentRepo.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_student_enrollment 
        ON enrollments (student_id, type) 
        WHERE status = 'active'
      `);
      await this.enrollmentRepo.query(`
        CREATE TABLE IF NOT EXISTS term_billing_months (
          id SERIAL PRIMARY KEY,
          term_id integer NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
          year integer NOT NULL,
          month integer NOT NULL,
          opened_at TIMESTAMP NOT NULL DEFAULT now(),
          CONSTRAINT uq_term_billing_months UNIQUE (term_id, year, month)
        )
      `);
    } catch {
      // Index or table might already exist, or the database is not ready yet.
    }
    try {
      await this.enrollmentRepo.query(`
        ALTER TABLE enrollments
        ADD COLUMN IF NOT EXISTS half_way boolean NOT NULL DEFAULT false
      `);
    } catch {
      // The column is already there, or the database is not ready yet.
    }
  }

  // ─── Active-year helper ───────────────────────────────────────────────────
  // Everything the accountant sees is scoped to the active academic year, so
  // starting a new year cleans enrollments and zones automatically.
  private async activeYearId(): Promise<number | null> {
    const r = await this.zoneRepo.query(
      `SELECT id FROM academic_years WHERE status = 'active' ORDER BY created_at DESC LIMIT 1`,
    );
    return r[0]?.id ?? null;
  }

  // ─── Zones ──────────────────────────────────────────────────────────────────

  async listZones() {
    const yid = await this.activeYearId();
    return this.zoneRepo.find({
      where: { status: 'active', academic_year_id: yid ?? -1 },
      order: { name: 'ASC' },
    });
  }

  async createZone(dto: CreateZoneDto) {
    const yid = await this.activeYearId();
    const cleanName = dto.name.trim();
    const existing = await this.zoneRepo.findOne({
      where: { name: cleanName, status: 'active', academic_year_id: yid ?? undefined },
    });
    if (existing) {
      throw new BadRequestException(`A zone named "${cleanName}" already exists.`);
    }
    const zone = this.zoneRepo.create({ ...dto, name: cleanName, academic_year_id: yid ?? null });
    return this.zoneRepo.save(zone);
  }

  async updateZone(id: number, dto: Partial<CreateZoneDto>) {
    const zone = await this.zoneRepo.findOne({ where: { id } });
    if (!zone) throw new NotFoundException('Zone not found');
    Object.assign(zone, dto);
    return this.zoneRepo.save(zone);
  }

  async deleteZone(id: number) {
    const zone = await this.zoneRepo.findOne({ where: { id } });
    if (!zone) throw new NotFoundException('Zone not found');
    const inUse = await this.enrollmentRepo.count({ where: { zone_id: id, status: 'active' } });
    if (inUse > 0) throw new BadRequestException(`Zone is assigned to ${inUse} active enrollment(s). Reassign first.`);
    zone.status = 'inactive';
    await this.zoneRepo.save(zone);
    return { message: 'Zone removed' };
  }

  // ─── Enrollments ─────────────────────────────────────────────────────────────

  // Shared raw query — nested TypeORM relations load unreliably on this schema.
  private async rawEnrollments(typeClause = '', params: any[] = []) {
    return this.enrollmentRepo.query(
      `SELECT e.id, e.student_id, e.type, e.meal_type, e.zone_id, e.half_way, e.payments,
              e.payment_date::text  AS payment_date,
              e.duration_days,
              e.expiry_date::text   AS expiry_date,
              e.status,
              s.name AS student_name,
              s.student_id_number,
              s.sheet AS student_sheet,
              c.id   AS class_id,   c.name AS class_name,
              pl.id  AS p_level_id, pl.name AS p_level_name,
              z.id   AS zone_pk,    z.name AS zone_name, z.price AS zone_price
       FROM enrollments e
       JOIN students s        ON s.id  = e.student_id
       LEFT JOIN classes c    ON c.id  = s.current_class_id
       LEFT JOIN p_levels pl  ON pl.id = c.p_level_id
       LEFT JOIN zones z      ON z.id  = e.zone_id
       WHERE e.status = 'active' ${typeClause}
         AND s.academic_year_id = (SELECT id FROM academic_years WHERE status = 'active' ORDER BY created_at DESC LIMIT 1)
       ORDER BY e.created_at DESC`,
      params,
    );
  }

  async listEnrollments(type?: 'feeding' | 'transport') {
    if (!type || type === 'feeding') {
      await this.ensureP1Breakfast();
      await this.ensureFeedingPlans();
    }
    const params: any[] = [];
    let typeClause = '';
    if (type) { params.push(type); typeClause = `AND e.type = $${params.length}`; }
    const [rows, billing] = await Promise.all([
      this.rawEnrollments(typeClause, params),
      this.billingContext(),
    ]);
    return rows.map((r: any) => this.presentEnrollment(r, billing));
  }

  /**
   * Every P1 pupil takes breakfast at school. Lunch stays optional, so this
   * only makes sure each P1 pupil has an active feeding enrollment.
   */
  private async ensureP1Breakfast(): Promise<void> {
    const p1 = `
      SELECT s.id AS student_id
      FROM students s
      JOIN classes c ON c.id = s.current_class_id
      JOIN p_levels pl ON pl.id = c.p_level_id
      JOIN academic_years ay ON ay.id = s.academic_year_id AND ay.id = pl.academic_year_id
      WHERE ay.status = 'active'
        AND c.status = 'active'
        AND pl.status = 'active'
        AND s.status::text <> 'transferred'
        AND UPPER(TRIM(pl.name)) IN ('P1', 'PRIMARY 1', 'PRIMARY1')
    `;
    await this.enrollmentRepo.query(`
      WITH p1 AS (${p1}),
      missing AS (
        SELECT student_id FROM p1
        WHERE NOT EXISTS (
          SELECT 1 FROM enrollments e
          WHERE e.student_id = p1.student_id AND e.type = 'feeding' AND e.status = 'active'
        )
      ),
      latest AS (
        SELECT DISTINCT ON (e.student_id) e.id
        FROM enrollments e
        JOIN missing m ON m.student_id = e.student_id
        WHERE e.type = 'feeding' AND e.status = 'archived'
        ORDER BY e.student_id, e.id DESC
      )
      UPDATE enrollments
      SET status = 'active',
          meal_type = COALESCE(meal_type, 'breakfast'),
          updated_at = NOW()
      WHERE id IN (SELECT id FROM latest)
    `);
    await this.enrollmentRepo.query(`
      INSERT INTO enrollments (student_id, type, meal_type, payments, status)
      SELECT p1.student_id, 'feeding', 'breakfast', '{}'::jsonb, 'active'
      FROM (${p1}) p1
      WHERE NOT EXISTS (
        SELECT 1 FROM enrollments e
        WHERE e.student_id = p1.student_id AND e.type = 'feeding' AND e.status = 'active'
      )
    `);
  }

  private async studentIsP1(studentId: number): Promise<boolean> {
    const rows = await this.enrollmentRepo.query(
      `SELECT pl.name
       FROM students s
       JOIN classes c ON c.id = s.current_class_id
       JOIN p_levels pl ON pl.id = c.p_level_id
       WHERE s.id = $1`,
      [studentId],
    );
    return isP1Level(rows[0]?.name);
  }

  /** The term the dean currently has open, if any. Billing months belong to it. */
  private async currentTerm(): Promise<{ id: number; name: string; status: string; start_date: string; end_date: string } | null> {
    const rows = await this.enrollmentRepo.query(
      `SELECT t.id, t.name, t.status, t.start_date, t.end_date
       FROM terms t
       JOIN academic_years ay ON ay.id = t.academic_year_id
       WHERE ay.status = 'active' AND t.status = 'active'
       ORDER BY t.sequence ASC
       LIMIT 1`,
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      name: row.name,
      status: row.status,
      start_date: asDateOnly(row.start_date),
      end_date: asDateOnly(row.end_date),
    };
  }

  private async billingContext(today = new Date().toISOString().split('T')[0]) {
    const term = await this.currentTerm();
    const calendar = term ? monthsInTerm(term.start_date, term.end_date) : [];
    const opened = term ? await this.openedMonths(term.id, calendar) : [];
    return { term, calendar, opened, today };
  }

  private async openedMonths(termId: number, calendar: CalendarMonth[]): Promise<CalendarMonth[]> {
    const rows = await this.enrollmentRepo.query(
      `SELECT year, month FROM term_billing_months WHERE term_id = $1`,
      [termId],
    );
    const open = new Set(rows.map((row: { year: number; month: number }) => `${Number(row.year)}-${Number(row.month)}`));
    return calendar.filter((item) => open.has(`${item.year}-${item.month}`));
  }

  async listBillingMonths() {
    const { term, calendar, opened } = await this.billingContext();
    const open = new Set(opened.map((item) => item.key));
    return {
      term: term ? { id: term.id, name: term.name, status: term.status, start_date: term.start_date, end_date: term.end_date } : null,
      months: calendar.map((item) => ({ ...item, opened: open.has(item.key) })),
    };
  }

  async openBillingMonth(year: number, month: number) {
    const term = await this.currentTerm();
    if (!term) throw new BadRequestException('The dean has not opened a term, so no month can be opened.');
    const match = monthsInTerm(term.start_date, term.end_date).find((item) => item.year === year && item.month === month);
    if (!match) throw new BadRequestException('That month is outside the dates of the open term.');
    await this.enrollmentRepo.query(
      `INSERT INTO term_billing_months (term_id, year, month)
       VALUES ($1, $2, $3)
       ON CONFLICT (term_id, year, month) DO NOTHING`,
      [term.id, year, month],
    );
    return this.listBillingMonths();
  }

  async closeBillingMonth(year: number, month: number) {
    const term = await this.currentTerm();
    if (!term) throw new BadRequestException('The dean has not opened a term.');
    await this.enrollmentRepo.query(
      `DELETE FROM term_billing_months WHERE term_id = $1 AND year = $2 AND month = $3`,
      [term.id, year, month],
    );
    return this.listBillingMonths();
  }

  private presentEnrollment(r: any, billing: { term: { id: number; name: string; status: string } | null; calendar: CalendarMonth[]; opened: CalendarMonth[]; today: string }) {
    const mapped = this.mapEnrollmentRow(r);
    const kind = r.type === 'transport' ? 'transport' : 'feeding';
    const stored = kind === 'feeding'
      ? feedingCellsForTerm(r.payments, billing.term?.id ?? null)
      : transportCellsForTerm(r.payments, billing.term?.id ?? null);
    return {
      ...mapped,
      payments: presentForGrid(stored, billing.calendar, billing.opened, kind, billing.today),
      ...(kind === 'feeding' ? { meal_type: feedingPlanFor(r.p_level_name, r.meal_type) } : {}),
      term: billing.term,
    };
  }

  /** Nursery never takes lunch. A blank choice becomes the level's default. */
  private async ensureFeedingPlans(): Promise<void> {
    const nursery = `UPPER(REPLACE(pl.name, ' ', '')) ~ '^(N[0-9]|NURSERY|KG|BABY|MIDDLE|TOP)'`;
    const p1 = `UPPER(TRIM(pl.name)) IN ('P1', 'PRIMARY 1', 'PRIMARY1')`;
    const fromLevel = `
      FROM students s
      JOIN classes c ON c.id = s.current_class_id
      JOIN p_levels pl ON pl.id = c.p_level_id
      WHERE e.student_id = s.id
        AND e.type = 'feeding' AND e.status = 'active'
    `;
    await this.enrollmentRepo.query(`
      UPDATE enrollments e
      SET meal_type = 'breakfast', updated_at = NOW()
      ${fromLevel}
        AND (
          ${nursery}
          OR (${p1} AND (e.meal_type IS NULL OR e.meal_type = 'lunch'))
        )
        AND e.meal_type IS DISTINCT FROM 'breakfast'
    `);
    await this.enrollmentRepo.query(`
      UPDATE enrollments e
      SET meal_type = 'both', updated_at = NOW()
      ${fromLevel}
        AND e.meal_type IS NULL
        AND NOT (${nursery})
        AND NOT (${p1})
    `);
  }

  private cellLabel(type: string, key: string, calendar: CalendarMonth[]): string {
    const monthKey = key.replace(/[BL]$/, '');
    const found = calendar.find((item) => item.key === monthKey);
    const name = found?.name ?? monthKey;
    if (type === 'feeding') {
      const meal = key.endsWith('B') ? 'Breakfast' : key.endsWith('L') ? 'Lunch' : '';
      return `${name} ${meal}`.trim();
    }
    return `${name} transport`;
  }

  private mapEnrollmentRow = (r: any) => ({
    id: r.id,
    student_id: r.student_id,
    type: r.type,
    meal_type: r.meal_type,
    zone_id: r.zone_id,
    half_way: isHalfWay(r.half_way),
    payments: r.payments ?? {},
    payment_date: r.payment_date,
    duration_days: r.duration_days,
    expiry_date: r.expiry_date,
    status: r.status,
    student: {
      id: r.student_id,
      name: r.student_name,
      student_id_number: r.student_id_number ?? null,
      photo: photoFromSheet(r.student_sheet),
      current_class: r.class_id
        ? {
            id: r.class_id,
            name: r.class_name,
            p_level: r.p_level_id ? { id: r.p_level_id, name: r.p_level_name } : null,
          }
        : null,
    },
    zone: r.zone_pk ? { id: r.zone_pk, name: r.zone_name, price: Number(r.zone_price) } : null,
  });

  async createEnrollment(dto: CreateEnrollmentDto) {
    const student = await this.studentRepo.findOne({ where: { id: dto.student_id } });
    if (!student) throw new NotFoundException('Student not found');

    const existing = await this.enrollmentRepo.findOne({
      where: { student_id: dto.student_id, type: dto.type, status: 'active' },
    });
    if (existing) {
      throw new BadRequestException(`Student "${student.name}" is already actively enrolled in ${dto.type}.`);
    }

    // Calculate expiry date
    const paymentDate = new Date(dto.payment_date);
    const expiryDate = new Date(paymentDate);
    expiryDate.setDate(expiryDate.getDate() + dto.duration_days);

    const enrollment = this.enrollmentRepo.create({
      ...dto,
      expiry_date: expiryDate.toISOString().split('T')[0],
    });
    return this.enrollmentRepo.save(enrollment);
  }

  async updateEnrollment(id: number, dto: Partial<CreateEnrollmentDto>) {
    const enrollment = await this.enrollmentRepo.findOne({ where: { id } });
    if (!enrollment) throw new NotFoundException('Enrollment not found');

    if (dto.payment_date && dto.duration_days) {
      const paymentDate = new Date(dto.payment_date);
      const expiryDate = new Date(paymentDate);
      expiryDate.setDate(expiryDate.getDate() + dto.duration_days);
      (dto as any).expiry_date = expiryDate.toISOString().split('T')[0];
    }

    Object.assign(enrollment, dto);
    return this.enrollmentRepo.save(enrollment);
  }

  // Import a whole distributed class/p-level into feeding or transport as a
  // MEMBERSHIP (no payment yet). The accountant then ticks the monthly B/L
  // boxes in the Feeding/Transport grid. Already-enrolled students are skipped.
  async bulkEnroll(dto: BulkEnrollDto, userId: number) {
    let created = 0;
    let skipped = 0;

    // Prune any duplicate student IDs from the request batch
    const uniqueStudentIds = Array.from(new Set(dto.student_ids ?? []));
    await this.assertStudentsOnRoster(userId, uniqueStudentIds);

    for (const sid of uniqueStudentIds) {
      const existing = await this.enrollmentRepo.findOne({
        where: { student_id: sid, type: dto.type, status: 'active' },
      });
      if (existing) { skipped++; continue; }

      const enrollment = this.enrollmentRepo.create({
        student_id: sid,
        type: dto.type,
        meal_type: null,
        half_way: false,
        zone_id: dto.type === 'transport' ? (dto.zone_id ?? null) : null,
        payments: {},
      });
      await this.enrollmentRepo.save(enrollment);
      created++;
    }

    return { created, skipped, total: uniqueStudentIds.length };
  }

  // ─── Feeding prices ─────────────────────────────────────────────────────────

  async getFeedingPrices(): Promise<FeedingPrices> {
    const row = await this.ensurePrices();
    return { breakfast: Number(row.breakfast) || 0, lunch: Number(row.lunch) || 0 };
  }

  async setFeedingPrices(breakfast: number, lunch: number): Promise<FeedingPrices> {
    if (!Number.isFinite(breakfast) || breakfast < 0 || !Number.isFinite(lunch) || lunch < 0) {
      throw new BadRequestException('Prices must be zero or a positive amount.');
    }
    const row = await this.ensurePrices();
    row.breakfast = roundMoney(breakfast);
    row.lunch = roundMoney(lunch);
    await this.priceRepo.save(row);
    return { breakfast: Number(row.breakfast), lunch: Number(row.lunch) };
  }

  private async ensurePrices(): Promise<FeedingPrice> {
    let row = await this.priceRepo.findOne({ where: { id: 1 } });
    if (!row) {
      row = await this.priceRepo.save(this.priceRepo.create({ breakfast: 0, lunch: 0 }));
    }
    return row;
  }

  // Replace the monthly payment grid for one enrollment. Each cell value is an
  // object { paid_on, months, expires_on } so we can track expiry per payment.
  // Feeding and transport cells also carry full / partial money (meal prices
  // or the student's zone price).
  async updatePayments(id: number, payments: Record<string, any>) {
    const e = await this.enrollmentRepo.findOne({ where: { id } });
    if (!e) throw new NotFoundException('Enrollment not found');
    const prices = e.type === 'feeding' ? await this.getFeedingPrices() : null;
    let zonePrice: number | null = null;
    if (e.type === 'transport') {
      if (!e.zone_id) {
        throw new BadRequestException('Assign a zone before recording a payment.');
      }
      const zone = await this.zoneRepo.findOne({ where: { id: e.zone_id } });
      if (!zone) throw new BadRequestException('Assign a zone before recording a payment.');
      zonePrice = transportCharge(Number(zone.price) || 0, isHalfWay(e.half_way));
    }
    const billing = await this.billingContext();
    const term = billing.term;
    if (!term) {
      throw new BadRequestException('Open a term before recording a payment.');
    }
    if (!billing.opened.length) {
      throw new BadRequestException('Open a month of this term before recording a payment.');
    }
    const kind = e.type === 'transport' ? 'transport' : 'feeding';
    const openedKeys = new Set(billing.opened.map((item) => item.key));
    const normalized: Record<string, any> = {};
    for (const [k, v] of Object.entries(payments ?? {})) {
      if (!v || typeof v !== 'object' || v.covered_by || k === 'terms') continue;
      const mapped = canonicalKey(k, billing.calendar, kind);
      if (!mapped || !openedKeys.has(mapped.replace(/[BL]$/, ''))) continue;
      const raw = { ...v };
      if (raw.unit_price == null || raw.full_amount == null) raw.months = 1;
      normalized[mapped] = kind === 'feeding'
        ? normalizeFeedingCell(mapped, raw, prices!)
        : normalizeTransportCell(raw, zonePrice);
    }
    if (kind === 'feeding') {
      const level = await this.studentLevelName(e.student_id);
      const plan = feedingPlanFor(level, e.meal_type);
      for (const key of Object.keys(normalized)) {
        const meal = key.endsWith('B') ? 'breakfast' : key.endsWith('L') ? 'lunch' : null;
        if (meal && !planAllowsMeal(plan, meal)) delete normalized[key];
      }
    }
    const existing = kind === 'feeding'
      ? feedingCellsForTerm(e.payments, term.id)
      : transportCellsForTerm(e.payments, term.id);
    const stored = mergeTermCells(existing, normalized, billing.calendar, openedKeys, kind);
    e.payments = withFeedingTerm(e.payments, term.id, stored);
    await this.enrollmentRepo.save(e);
    return {
      id,
      payments: presentForGrid(stored, billing.calendar, billing.opened, kind, billing.today),
      term,
    };
  }

  async setFeedingPlan(id: number, mealType: string) {
    if (mealType !== 'both' && mealType !== 'breakfast' && mealType !== 'lunch') {
      throw new BadRequestException('Choose breakfast and lunch, breakfast only, or lunch only.');
    }
    const enrollment = await this.enrollmentRepo.findOne({ where: { id, type: 'feeding', status: 'active' } });
    if (!enrollment) throw new NotFoundException('Feeding enrollment not found');
    const level = await this.studentLevelName(enrollment.student_id);
    const plan = feedingPlanFor(level, mealType);
    if (plan !== mealType) {
      throw new BadRequestException(
        isNurseryLevel(level)
          ? 'Nursery pupils do not take lunch.'
          : 'P1 breakfast is required. Lunch can be added, but it cannot replace breakfast.',
      );
    }
    enrollment.meal_type = plan;
    const term = await this.currentTerm();
    if (term) {
      const current = feedingCellsForTerm(enrollment.payments, term.id);
      const kept: Record<string, any> = {};
      for (const [key, value] of Object.entries(current)) {
        const meal = key.endsWith('B') ? 'breakfast' : 'lunch';
        if (planAllowsMeal(plan, meal as 'breakfast' | 'lunch')) kept[key] = value;
      }
      enrollment.payments = withFeedingTerm(enrollment.payments, term.id, kept);
    }
    await this.enrollmentRepo.save(enrollment);
    const billing = await this.billingContext();
    return {
      id,
      meal_type: plan,
      payments: presentForGrid(
        term ? feedingCellsForTerm(enrollment.payments, term.id) : {},
        billing.calendar,
        billing.opened,
        'feeding',
        billing.today,
      ),
    };
  }

  private async studentLevelName(studentId: number): Promise<string | null> {
    const rows = await this.enrollmentRepo.query(
      `SELECT pl.name
       FROM students s
       JOIN classes c ON c.id = s.current_class_id
       JOIN p_levels pl ON pl.id = c.p_level_id
       WHERE s.id = $1`,
      [studentId],
    );
    return rows[0]?.name ?? null;
  }

  // Half-way students: parents bring them in the morning, the bus takes them home.
  // Months already recorded keep their price. The next month uses half the zone price.
  async setHalfWay(id: number, halfWay: boolean) {
    const enrollment = await this.enrollmentRepo.findOne({ where: { id, type: 'transport', status: 'active' } });
    if (!enrollment) throw new NotFoundException('Transport enrollment not found');
    enrollment.half_way = !!halfWay;
    await this.enrollmentRepo.save(enrollment);
    return { id, half_way: enrollment.half_way };
  }

  // Set the transport zone for one enrollment.
  async setZone(id: number, zoneId: number | null) {
    const e = await this.enrollmentRepo.findOne({ where: { id } });
    if (!e) throw new NotFoundException('Enrollment not found');
    e.zone_id = zoneId;
    await this.enrollmentRepo.save(e);
    return { id, zone_id: zoneId };
  }

  // Waive (archive) a student's active enrollment of a given type — used by the
  // slide-to-reveal trash action in the Class List module.
  async waiveByStudent(studentId: number, type: 'feeding' | 'transport') {
    if (type === 'feeding' && await this.studentIsP1(studentId)) {
      throw new BadRequestException('P1 breakfast is required, so this pupil stays on school feeding. Lunch can stay unticked.');
    }
    const active = await this.enrollmentRepo.find({
      where: { student_id: studentId, type, status: 'active' },
    });
    for (const e of active) {
      e.status = 'archived';
      await this.enrollmentRepo.save(e);
    }
    return { waived: active.length };
  }

  async archiveEnrollment(id: number) {
    const enrollment = await this.enrollmentRepo.findOne({ where: { id } });
    if (!enrollment) throw new NotFoundException('Enrollment not found');
    if (enrollment.type === 'feeding' && await this.studentIsP1(enrollment.student_id)) {
      throw new BadRequestException('P1 breakfast is required, so this pupil stays on school feeding. Lunch can stay unticked.');
    }
    enrollment.status = 'archived';
    await this.enrollmentRepo.save(enrollment);
    return { message: 'Enrollment archived' };
  }

  async archiveEnrollments(ids: number[]) {
    const unique = [...new Set((ids ?? []).map(Number).filter((id) => Number.isFinite(id)))];
    if (!unique.length) throw new BadRequestException('Select at least one student.');
    let removed = 0;
    let kept = 0;
    for (const id of unique) {
      const enrollment = await this.enrollmentRepo.findOne({ where: { id, status: 'active' } });
      if (!enrollment) continue;
      if (enrollment.type === 'feeding' && await this.studentIsP1(enrollment.student_id)) {
        kept++;
        continue;
      }
      enrollment.status = 'archived';
      await this.enrollmentRepo.save(enrollment);
      removed++;
    }
    return { removed, kept };
  }

  // ─── Accepted class-list copy ────────────────────────────────────────────────

  async listRoster(userId: number) {
    const yearId = await this.activeYearId();
    if (!yearId) {
      return { has_copy: false, needs_accept: false, distributed_class_count: 0, pending_notices: [], students: [] };
    }

    const [rows, pending, distributed] = await Promise.all([
      this.enrollmentRepo.query(
        `SELECT student_id, student_id_number, student_name, class_id, class_name, p_level_id, p_level_name
         FROM accountant_roster_students
         WHERE user_id = $1 AND academic_year_id = $2
         ORDER BY p_level_name ASC, class_name ASC, student_name ASC`,
        [userId, yearId],
      ),
      this.enrollmentRepo.query(
        `SELECT id, message, created_at
         FROM notifications
         WHERE user_id = $1
           AND requires_action = true
           AND action_status = 'pending'
           AND meta->>'kind' = 'distribution'
         ORDER BY created_at ASC`,
        [userId],
      ),
      this.enrollmentRepo.query(
        `SELECT COUNT(*)::int AS count
         FROM classes c
         JOIN p_levels pl ON pl.id = c.p_level_id
         WHERE pl.academic_year_id = $1
           AND pl.status = 'active'
           AND c.status = 'active'
           AND c.distributed_at IS NOT NULL`,
        [yearId],
      ),
    ]);

    const students = rows.map((r: any) => ({
      id: Number(r.student_id),
      student_id: r.student_id_number || String(r.student_id),
      name: r.student_name,
      class_id: r.class_id == null ? null : Number(r.class_id),
      class_name: r.class_name,
      p_level_id: r.p_level_id == null ? null : Number(r.p_level_id),
      p_level_name: r.p_level_name,
      current_class: `${r.p_level_name}${r.class_name}`,
    }));
    const distributedClassCount = Number(distributed[0]?.count ?? 0);
    const pendingNotices = pending.map((n: any) => ({
      id: Number(n.id),
      message: n.message,
      created_at: n.created_at,
    }));

    return {
      has_copy: students.length > 0,
      needs_accept: pendingNotices.length > 0 || (distributedClassCount > 0 && students.length === 0),
      distributed_class_count: distributedClassCount,
      pending_notices: pendingNotices,
      students,
    };
  }

  async acceptRoster(userId: number, notificationId?: number) {
    const yearId = await this.activeYearId();
    if (!yearId) throw new BadRequestException('No active academic year.');

    if (notificationId) {
      const notice = await this.enrollmentRepo.query(
        `SELECT id, action_status, meta FROM notifications
         WHERE id = $1 AND user_id = $2 AND requires_action = true AND meta->>'kind' = 'distribution'`,
        [notificationId, userId],
      );
      if (!notice.length) throw new NotFoundException('Distribution notice not found.');
      if (notice[0].action_status === 'accepted') {
        throw new BadRequestException('This distribution was already accepted.');
      }
    }

    const distributed = await this.enrollmentRepo.query(
      `SELECT COUNT(*)::int AS count
       FROM classes c
       JOIN p_levels pl ON pl.id = c.p_level_id
       WHERE pl.academic_year_id = $1
         AND pl.status = 'active'
         AND c.status = 'active'
         AND c.distributed_at IS NOT NULL`,
      [yearId],
    );
    if (!Number(distributed[0]?.count ?? 0)) {
      throw new BadRequestException('Nothing has been distributed yet.');
    }

    let copied = 0;
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `DELETE FROM accountant_roster_students WHERE user_id = $1 AND academic_year_id = $2`,
        [userId, yearId],
      );
      const inserted = await manager.query(
        `INSERT INTO accountant_roster_students
           (user_id, academic_year_id, student_id, student_id_number, student_name,
            class_id, class_name, p_level_id, p_level_name, accepted_at)
         SELECT $1, $2, s.id, s.student_id_number, s.name,
                c.id, c.name, pl.id, pl.name, NOW()
         FROM students s
         JOIN classes c ON c.id = s.current_class_id
         JOIN p_levels pl ON pl.id = c.p_level_id
         WHERE pl.academic_year_id = $2
           AND pl.status = 'active'
           AND c.status = 'active'
           AND c.distributed_at IS NOT NULL
           AND s.status::text <> 'transferred'
         RETURNING id`,
        [userId, yearId],
      );
      const insertedRows = Array.isArray(inserted) ? inserted : (inserted?.rows ?? []);
      copied = insertedRows.length;
      await manager.query(
        `UPDATE notifications
         SET action_status = 'accepted', is_read = true
         WHERE user_id = $1
           AND requires_action = true
           AND action_status = 'pending'
           AND meta->>'kind' = 'distribution'`,
        [userId],
      );
    });

    return { copied, message: `Received ${copied} student${copied === 1 ? '' : 's'}.` };
  }

  private async assertStudentsOnRoster(userId: number, studentIds: number[]) {
    const yearId = await this.activeYearId();
    if (!yearId || !studentIds.length) {
      throw new BadRequestException('Accept the distributed class list before importing students.');
    }
    const rows = await this.enrollmentRepo.query(
      `SELECT student_id FROM accountant_roster_students
       WHERE user_id = $1 AND academic_year_id = $2 AND student_id = ANY($3::int[])`,
      [userId, yearId, studentIds],
    );
    if (rows.length !== studentIds.length) {
      throw new BadRequestException('You can only import students from your accepted class list.');
    }
  }

  // One row per opened month that is about to expire, plus one row per pupil
  // for the opened months that were never paid. A month the accountant left
  // closed is not due.
  async getExpiringEnrollments(daysAhead = 3) {
    await this.ensureP1Breakfast();
    await this.ensureFeedingPlans();
    const today = new Date();
    const cutoff = new Date();
    cutoff.setDate(today.getDate() + daysAhead);
    const todayStr = today.toISOString().split('T')[0];
    const cutoffStr = cutoff.toISOString().split('T')[0];

    const [rows, billing, prices] = await Promise.all([
      this.rawEnrollments(),
      this.billingContext(todayStr),
      this.getFeedingPrices(),
    ]);
    const openedKeys = new Set(billing.opened.map((item) => item.key));
    const out: any[] = [];
    for (const r of rows) {
      const kind = r.type === 'transport' ? 'transport' : 'feeding';
      const stored = kind === 'feeding'
        ? feedingCellsForTerm(r.payments, billing.term?.id ?? null)
        : transportCellsForTerm(r.payments, billing.term?.id ?? null);
      const plan = kind === 'feeding' ? feedingPlanFor(r.p_level_name, r.meal_type) : null;
      const shown = presentForGrid(stored, billing.calendar, billing.opened, kind, todayStr);
      for (const [key, val] of Object.entries<any>(shown)) {
        if (val?.covered_by || !val?.expires_on) continue;
        if (val.expires_on < todayStr || val.expires_on > cutoffStr) continue;
        const meal = kind === 'feeding' ? (key.endsWith('B') ? 'breakfast' : 'lunch') : null;
        if (meal && plan && !planAllowsMeal(plan, meal)) continue;
        if (!openedKeys.has(key.replace(/[BL]$/, ''))) continue;
        const due = describeDueMonths(spanMonthNames(billing.calendar, key.replace(/[BL]$/, ''), Number(val.months) || 1));
        out.push({
          ...this.presentEnrollment(r, billing),
          ...this.dueFields(r, meal, due, val, prices),
          cell_key: key,
          row_key: `${r.id}:${key}`,
          cell_label: this.cellLabel(r.type, key, billing.calendar),
          meal_type: meal,
          expiry_date: val.expires_on,
          paid_on: val.paid_on,
          unpaid: false,
        });
      }

      const suffixes: { suffix: '' | 'B' | 'L'; meal: 'breakfast' | 'lunch' | null }[] = kind === 'feeding'
        ? [
            { suffix: 'B', meal: 'breakfast' },
            { suffix: 'L', meal: 'lunch' },
          ]
        : [{ suffix: '', meal: null }];
      for (const item of suffixes) {
        if (item.meal && plan && !planAllowsMeal(plan, item.meal)) continue;
        const missing = unpaidOpenedMonths(stored, billing.calendar, billing.opened, item.suffix, todayStr);
        if (!missing.length) continue;
        const due = describeDueMonths(missing.map((month) => month.name));
        const token = item.suffix || 'transport';
        out.push({
          ...this.presentEnrollment(r, billing),
          ...this.dueFields(r, item.meal, due, null, prices),
          cell_key: `unpaid-${token}`,
          row_key: `${r.id}:unpaid-${token}`,
          cell_label: item.meal === 'lunch' ? 'Lunch not paid' : item.meal === 'breakfast' ? 'Breakfast not paid' : 'Transport not paid',
          meal_type: item.meal,
          expiry_date: '',
          paid_on: null,
          unpaid: true,
        });
      }
    }

    out.sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)));
    return out;
  }

  private dueFields(
    row: any,
    meal: 'breakfast' | 'lunch' | null,
    due: { months_due: number; months_label: string },
    cell: any,
    prices: FeedingPrices,
  ) {
    const service = row.type === 'transport'
      ? (row.zone_name ? `Transport – ${row.zone_name}` : 'Transport')
      : meal === 'lunch' ? 'Lunch' : 'Breakfast';
    let unit = 0;
    if (row.type === 'transport') unit = transportCharge(Number(row.zone_price) || 0, isHalfWay(row.half_way));
    else if (meal === 'lunch') unit = Number(prices.lunch) || 0;
    else unit = Number(prices.breakfast) || 0;
    let amount: number | null = null;
    if (cell?.kind === 'partial' && cell.balance != null && Number(cell.balance) > 0) {
      amount = roundMoney(Number(cell.balance));
    } else if (unit > 0 && due.months_due > 0) {
      amount = roundMoney(unit * due.months_due);
    }
    return { service, months_due: due.months_due, months_label: due.months_label, amount_due: amount };
  }

  // ─── Cron helper: fire expiry notifications ──────────────────────────────────

  // Returns one item per payment cell whose expiry is exactly `days` from today.
  async getEnrollmentsExpiringInDays(days: number) {
    const target = new Date();
    target.setDate(target.getDate() + days);
    const targetStr = target.toISOString().split('T')[0];

    const [rows, billing] = await Promise.all([this.rawEnrollments(), this.billingContext(targetStr)]);
    const openedKeys = new Set(billing.opened.map((item) => item.key));
    const out: { studentName: string; type: string; label: string; expires_on: string }[] = [];
    for (const r of rows) {
      const kind = r.type === 'transport' ? 'transport' : 'feeding';
      const payments = kind === 'feeding'
        ? feedingCellsForTerm(r.payments, billing.term?.id ?? null)
        : transportCellsForTerm(r.payments, billing.term?.id ?? null);
      const shown = presentForGrid(payments, billing.calendar, billing.opened, kind, targetStr);
      const plan = kind === 'feeding' ? feedingPlanFor(r.p_level_name, r.meal_type) : null;
      for (const [key, val] of Object.entries<any>(shown)) {
        if (val?.covered_by) continue;
        if (!openedKeys.has(key.replace(/[BL]$/, ''))) continue;
        if (kind === 'feeding') {
          const meal = key.endsWith('B') ? 'breakfast' : key.endsWith('L') ? 'lunch' : null;
          if (meal && plan && !planAllowsMeal(plan, meal)) continue;
        }
        if (val?.expires_on === targetStr) {
          out.push({
            studentName: r.student_name,
            type: r.type,
            label: this.cellLabel(r.type, key, billing.calendar),
            expires_on: val.expires_on,
          });
        }
      }
    }
    return out;
  }
}
