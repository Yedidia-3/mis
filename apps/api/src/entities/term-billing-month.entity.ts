import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Term } from './term.entity';

// A calendar month the accountant has opened for feeding and transport bills.
// Only months inside the dean's open term can be opened. A closed month is not charged.
@Entity('term_billing_months')
@Unique(['term_id', 'year', 'month'])
export class TermBillingMonth {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column()
  term_id: number;

  @Column({ type: 'int' })
  year: number;

  @Column({ type: 'int' })
  month: number;

  @CreateDateColumn()
  opened_at: Date;

  @ManyToOne(() => Term, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'term_id' })
  term: Term;
}
