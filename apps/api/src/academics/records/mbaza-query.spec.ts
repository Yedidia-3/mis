import { answerTranscriptQuery, planTranscriptQuery } from './mbaza-query';

const pupils = [
  { name: 'Aline', classLabel: 'P4A', level: 'P4', percent: 90 },
  { name: 'Eric', classLabel: 'P4A', level: 'P4', percent: 70 },
  { name: 'Beza', classLabel: 'P5B', level: 'P5', percent: 40 },
  { name: 'Diane', classLabel: 'P5B', level: 'P5', percent: 55 },
  { name: 'Chris', classLabel: 'P2A', level: 'P2', percent: 30 },
];

const input = {
  scope: 'school' as const,
  term: 'Term 1',
  limited: false,
  pupils,
  courses: [
    {
      name: 'Mathematics',
      pupils: [
        { name: 'Aline', classLabel: 'P4A', level: 'P4', percent: 80 },
        { name: 'Chris', classLabel: 'P2A', level: 'P2', percent: 20 },
        { name: 'Beza', classLabel: 'P5B', level: 'P5', percent: 35 },
      ],
    },
  ],
  classes: [
    { label: 'P4A', learners: 2, average: 80 },
    { label: 'P5B', learners: 2, average: 47.5 },
  ],
  classLabels: ['P4A', 'P5B', 'P2A'],
};

describe('transcript queries', () => {
  it('reads a count and an order instead of a saved question', () => {
    expect(planTranscriptQuery('3 last students')).toMatchObject({ who: 'pupil', direction: 'worst', limit: 3 });
    expect(planTranscriptQuery('last 3 students')).toMatchObject({ direction: 'worst', limit: 3 });
    expect(planTranscriptQuery('three last pupils')).toMatchObject({ direction: 'worst', limit: 3 });
    expect(planTranscriptQuery('les 3 derniers eleves')).toMatchObject({ direction: 'worst', limit: 3 });
    expect(planTranscriptQuery('worst performers')).toMatchObject({ who: 'pupil', direction: 'worst', limit: 5 });
    expect(planTranscriptQuery('the worst performer')).toMatchObject({ direction: 'worst', limit: 1 });
    expect(planTranscriptQuery('top 4 in P4A')).toMatchObject({ direction: 'best', limit: 4, classLabel: 'P4A' });
    expect(planTranscriptQuery('bottom five in mathematics')).toMatchObject({
      direction: 'worst', limit: 5, subject: 'Mathematics',
    });
    expect(planTranscriptQuery('who is last')).toMatchObject({ direction: 'worst', limit: 1 });
    expect(planTranscriptQuery('best performer')).toMatchObject({ direction: 'best', limit: null });
    expect(planTranscriptQuery('worst subject')).toMatchObject({ who: 'subject', direction: 'worst' });
    expect(planTranscriptQuery('which class is worst')).toMatchObject({ who: 'class', direction: 'worst' });
    expect(planTranscriptQuery('last term')).toBeNull();
    expect(planTranscriptQuery('how are the classes doing')).toBeNull();
    expect(planTranscriptQuery('Tell me a joke')).toBeNull();
    expect(planTranscriptQuery('show the last 3 passwords')).toBeNull();
  });

  it('ranks the rows returned by the marks query', () => {
    const last = planTranscriptQuery('3 last students');
    expect(last).not.toBeNull();
    const answer = answerTranscriptQuery(last!, input);
    expect(answer).toContain('Chris (P2A) 30%');
    expect(answer).toContain('Beza (P5B) 40%');
    expect(answer).toContain('Diane (P5B) 55%');
    expect(answer).not.toContain('Aline');
    const worst = planTranscriptQuery('worst performers');
    expect(answerTranscriptQuery(worst!, input)).toContain('Chris (P2A) 30%');
    const maths = planTranscriptQuery('2 last students in mathematics');
    const mathsAnswer = answerTranscriptQuery(maths!, input);
    expect(mathsAnswer).toContain('Chris (P2A) 20%');
    expect(mathsAnswer).toContain('Beza (P5B) 35%');
    expect(mathsAnswer).not.toContain('Aline');
    expect(answerTranscriptQuery(planTranscriptQuery('worst subject')!, input)).toContain('Mathematics');
    expect(answerTranscriptQuery(planTranscriptQuery('which class is worst')!, input)).toContain('P5B');
    expect(answerTranscriptQuery(planTranscriptQuery('last 2 in P6C')!, input)).toContain('outside the records');
  });
});
