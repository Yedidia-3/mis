import { analyseMarks, InsightMark, rankPupils, verdictOf } from './academic-analytics';

const terms = [
  { id: 1, name: 'Term 1', sequence: 1 },
  { id: 2, name: 'Term 2', sequence: 2 },
  { id: 3, name: 'Term 3', sequence: 3 },
];

function mark(partial: Partial<InsightMark> & Pick<InsightMark, 'pupilId' | 'pupilName' | 'termId' | 'courseKey'>): InsightMark {
  return {
    classId: 1,
    classLabel: 'P4A',
    level: 'P4',
    courseName: partial.courseKey === 'ENG' ? 'English' : 'Mathematics',
    standingObtained: 0,
    standingPossible: 0,
    basis: 'end_of_term',
    quizObtained: 0,
    quizPossible: 0,
    homeworkObtained: 0,
    homeworkPossible: 0,
    examObtained: 0,
    examPossible: 0,
    midtermObtained: 0,
    midtermPossible: 0,
    termTestObtained: 0,
    termTestPossible: 0,
    termExamObtained: 0,
    termExamPossible: 0,
    ...partial,
  };
}

describe('academic analytics', () => {
  it('gives tied pupils the same place and skips the next place', () => {
    const ranked = rankPupils([
      { pupil_id: 1, name: 'Zoe', class_id: 1, class_label: 'P4A', level: 'P4', percent: 80, basis: 'end_of_term', basis_label: 'End of term', courses: 1 },
      { pupil_id: 2, name: 'Aline', class_id: 1, class_label: 'P4A', level: 'P4', percent: 80, basis: 'end_of_term', basis_label: 'End of term', courses: 1 },
      { pupil_id: 3, name: 'Eric', class_id: 1, class_label: 'P4A', level: 'P4', percent: 70, basis: 'end_of_term', basis_label: 'End of term', courses: 1 },
    ]);
    expect(ranked.map((pupil) => [pupil.name, pupil.rank])).toEqual([['Aline', 1], ['Zoe', 1], ['Eric', 3]]);
  });

  it('keeps end-of-term marks when a mid-term is also present', () => {
    const result = analyseMarks({
      focus: 'P4A',
      limited: false,
      terms,
      selectedTermId: 2,
      marks: [
        mark({ pupilId: 1, pupilName: 'Aline', termId: 2, courseKey: 'MATH', basis: 'end_of_term', standingObtained: 80, standingPossible: 100 }),
        mark({ pupilId: 1, pupilName: 'Aline', termId: 2, courseKey: 'ENG', basis: 'midterm', standingObtained: 10, standingPossible: 100 }),
      ],
    });
    expect(result.headline.average).toBe(80);
    expect(result.headline.basis).toBe('end_of_term');
    expect(result.best[0].courses).toBe(1);
  });

  it('reads best pupils, places, gains, weak courses, and CAT against the exam', () => {
    const marks: InsightMark[] = [
      mark({ pupilId: 1, pupilName: 'Aline', termId: 1, courseKey: 'MATH', standingObtained: 60, standingPossible: 100 }),
      mark({ pupilId: 2, pupilName: 'Eric', termId: 1, courseKey: 'MATH', standingObtained: 70, standingPossible: 100 }),
      mark({
        pupilId: 1, pupilName: 'Aline', termId: 2, courseKey: 'MATH',
        standingObtained: 80, standingPossible: 100,
        quizObtained: 8, quizPossible: 10, homeworkObtained: 9, homeworkPossible: 10,
        examObtained: 14, examPossible: 20,
      }),
      mark({ pupilId: 1, pupilName: 'Aline', termId: 2, courseKey: 'ENG', standingObtained: 90, standingPossible: 100 }),
      mark({
        pupilId: 2, pupilName: 'Eric', termId: 2, courseKey: 'MATH',
        standingObtained: 50, standingPossible: 100,
        quizObtained: 5, quizPossible: 10, examObtained: 4, examPossible: 10,
      }),
      mark({ pupilId: 3, pupilName: 'Marie', classId: 2, classLabel: 'P4B', termId: 2, courseKey: 'MATH', standingObtained: 40, standingPossible: 100 }),
      mark({ pupilId: 1, pupilName: 'Aline', termId: 3, courseKey: 'MATH', standingObtained: 99, standingPossible: 100 }),
    ];
    const result = analyseMarks({
      focus: 'Primary 4', limited: false, terms, selectedTermId: 2, marks,
    });

    expect(result.best.map((pupil) => [pupil.name, pupil.percent, pupil.rank])).toEqual([
      ['Aline', 85, 1],
      ['Eric', 50, 2],
      ['Marie', 40, 3],
    ]);
    expect(result.places.find((band) => band.key === '1_5')?.count).toBe(3);
    expect(result.places.find((band) => band.key === '11_last')?.count).toBe(0);
    expect(result.improved.map((pupil) => [pupil.name, pupil.change])).toEqual([['Aline', 25]]);
    expect(result.slipping.map((pupil) => [pupil.name, pupil.change])).toEqual([['Eric', -20]]);
    expect(result.courses[0].name).toBe('Mathematics');
    expect(result.courses[0].percent).toBe(56.7);
    expect(result.cat_vs_exam).toMatchObject({ cat: 73.3, exam: 60, gap: -13.3, exam_kind: 'class_exam' });
    expect(result.terms_compared?.change).toBe(2.5);
    expect(result.terms_compared?.by_class.find((row) => row.label === 'P4A')?.change).toBe(2.5);
    expect(result.terms_compared?.caution).toBeNull();
    expect(result.year.map((point) => point.name)).toEqual(['Term 1', 'Term 2']);
    expect(result.mark_book.pass_mark).toBe(60);
    expect(result.mark_book.current).toMatchObject({ pupils: 3, passed: 1, failed: 2, pass_rate: 33.3 });
    expect(result.mark_book.previous).toMatchObject({ pupils: 2, passed: 2, failed: 0, pass_rate: 100 });
    expect(result.mark_book.newly_failed).toBe(1);
    expect(result.mark_book.falling.map((pupil) => pupil.name)).toEqual(['Eric']);
    expect(result.mark_book.subjects.find((subject) => subject.key === 'MATH')).toMatchObject({
      from_average: 65, to_average: 56.7, average_change: -8.3, movement: 'Declined',
      from_pass_rate: 100, to_pass_rate: 33.3,
    });
    expect(result.mark_book.classes.map((row) => row.label)).toEqual(['P4A', 'P4B']);
    expect(result.reading).toContain('1 of 3 reached the 60% pass mark');
    expect(result.reading).toContain('Mathematics fell 8.3 points since Term 1');
    expect(result.reading).toContain('Mathematics is the weakest course at 56.7%');
    expect(result.reading).toContain('The class exam sits 13.3 points under CAT');
    expect(result.reading).toContain('Aline (P4A) is in first place at 85%');
  });

  it('does not call a rise when the two terms are different kinds of mark', () => {
    const result = analyseMarks({
      focus: 'The whole school',
      limited: true,
      terms,
      selectedTermId: 2,
      marks: [
        mark({ pupilId: 1, pupilName: 'Aline', termId: 1, courseKey: 'MATH', basis: 'midterm', standingObtained: 50, standingPossible: 100 }),
        mark({ pupilId: 1, pupilName: 'Aline', termId: 2, courseKey: 'MATH', basis: 'end_of_term', standingObtained: 80, standingPossible: 100 }),
      ],
    });
    expect(result.improved).toEqual([]);
    expect(result.headline.change).toBeNull();
    expect(result.terms_compared?.caution).toContain('mid-term');
    expect(result.terms_compared?.caution).toContain('end of term');
    expect(result.reading).toContain('Only the subjects this account teaches are included.');
  });

  it('puts a shared first place in 1–5 and the tail in 11 to last', () => {
    const marks = Array.from({ length: 12 }, (_, index) => mark({
      pupilId: index + 1,
      pupilName: `Pupil ${String(index + 1).padStart(2, '0')}`,
      termId: 2,
      courseKey: 'MATH',
      standingObtained: 100 - index,
      standingPossible: 100,
    }));
    marks.push(mark({
      pupilId: 20, pupilName: 'Twin', termId: 2, courseKey: 'MATH', standingObtained: 100, standingPossible: 100,
    }));
    const result = analyseMarks({ focus: 'P4A', limited: false, terms, selectedTermId: 2, marks });
    const top = result.places.find((band) => band.key === '1_5');
    expect(top?.pupils.every((pupil) => pupil.rank <= 5)).toBe(true);
    expect(result.places.find((band) => band.key === '11_last')?.count).toBeGreaterThan(0);
    expect(result.best.filter((pupil) => pupil.rank === 1).map((pupil) => pupil.name).sort()).toEqual(['Pupil 01', 'Twin']);
  });

  it('lays each subject beside the pupil when one class is open', () => {
    const result = analyseMarks({
      focus: 'P4A',
      limited: false,
      terms,
      selectedTermId: 2,
      marks: [
        mark({ pupilId: 1, pupilName: 'Aline', termId: 1, courseKey: 'MATH', standingObtained: 60, standingPossible: 100 }),
        mark({ pupilId: 1, pupilName: 'Aline', termId: 2, courseKey: 'MATH', standingObtained: 80, standingPossible: 100 }),
      ],
    });
    expect(result.mark_book.roster[0].subjects.find((subject) => subject.key === 'MATH')).toMatchObject({
      previous: 60, current: 80, change: 20,
    });
  });

  it('treats 60% as the pass line', () => {
    expect(verdictOf(59.9)).toBe('Fail');
    expect(verdictOf(60)).toBe('Pass');
  });

  it('says when the selected term has no marks', () => {
    const result = analyseMarks({ focus: 'Your classes', limited: false, terms, selectedTermId: 2, marks: [] });
    expect(result.reading).toBe('Your classes have no marks for Term 2 yet.');
    expect(result.headline.learners).toBe(0);
  });
});
