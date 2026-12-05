import { Column, CreateDateColumn, Entity, Index, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Student } from './student.entity';
import { Zone } from './zone.entity';

@Entity('enrollments')
export class Enrollment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  student_id: number;

  @Column({ type: 'enum', enum: ['feeding', 'transport'] })
  type: 'feeding' | 'transport';

  @Column({ type: 'enum', enum: ['breakfast', 'lunch', 'both'], nullable: true })
  meal_type: 'breakfast' | 'lunch' | 'both';

  @Column({ nullable: true })
  zone_id: number;

  // Transport only. Parents bring the pupil in the morning; the bus is the ride home.
  // Those pupils pay half the zone price. Everyone else is a full ride.
  @Column({ type: 'boolean', default: false })
  half_way: boolean;

  // Legacy single-payment fields (nullable — membership model uses `payments`)
  @Column({ type: 'date', nullable: true })
  payment_date: string;

  @Column({ type: 'int', nullable: true })
  duration_days: number;

  @Index()
  @Column({ type: 'date', nullable: true })
  expiry_date: string;

  // Monthly payment grid, filed per term.
  //  Keys are calendar months the accountant opened: "2026-09B", "2026-09L",
  //  and "2026-09" for transport. Older ticks used "1B"…"4L" and "1"…"4";
  //  those still show on the 1st, 2nd, 3rd and 4th month of the term.
  //  Both store { paid_on, months, expires_on, kind, unit_price,
  //               full_amount, amount_paid, balance } once money is recorded.
  @Column({ type: 'jsonb', default: () => "'{}'" })
  payments: Record<string, any>;

  @Column({ type: 'enum', enum: ['active', 'archived'], default: 'active' })
  status: 'active' | 'archived';

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;

  @ManyToOne(() => Student, (s) => s.enrollments, { onDelete: 'CASCADE' })
  student: Student;

  @ManyToOne(() => Zone, (z) => z.enrollments, { nullable: true, onDelete: 'SET NULL' })
  zone: Zone;
}
