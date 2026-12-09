import { applyPromotionRanks, isPromotionLevel, mergePromotionIssues, promotionLabel, PromotionStudent, sortByPlace } from './promotion';

describe('unified class', () => {
  it('is only for P5 and P6', () => {
    expect(isPromotionLevel('P5')).toBe(true);
    expect(isPromotionLevel('P6')).toBe(true);
    expect(isPromotionLevel('P 5')).toBe(true);
    expect(isPromotionLevel('P4')).toBe(false);
    expect(isPromotionLevel('P1')).toBe(false);
    expect(isPromotionLevel('N3')).toBe(false);
  });

  it('prints the promotion, not the stream', () => {
    expect(promotionLabel('P5')).toBe('P5');
    expect(promotionLabel('P6')).toBe('P6');
  });

  it('ranks pupils from every stream as one promotion', () => {
    const students: PromotionStudent[] = [
      { student_id: 1, name: 'Ada', total: 80, max_total: 100, class_size: 2, position: 1, subjects: [{ code: 'MATH', total: 40 }, { code: 'ENG', total: 40 }] },
      { student_id: 2, name: 'Bo', total: 70, max_total: 100, class_size: 2, position: 2, subjects: [{ code: 'MATH', total: 30 }, { code: 'ENG', total: 40 }] },
      { student_id: 3, name: 'Cia', total: 90, max_total: 100, class_size: 2, position: 1, subjects: [{ code: 'MATH', total: 50 }, { code: 'ENG', total: 40 }] },
      { student_id: 4, name: 'Dan', total: 70, max_total: 100, class_size: 2, position: 2, subjects: [{ code: 'MATH', total: 40 }, { code: 'ENG', total: 30 }] },
    ];
    applyPromotionRanks(students, 'end_of_term');
    expect(students.map((s) => [s.name, s.position, s.class_size])).toEqual([
      ['Ada', 2, 4],
      ['Bo', 3, 4],
      ['Cia', 1, 4],
      ['Dan', 3, 4],
    ]);
    expect(students.find((s) => s.name === 'Cia')?.subjects.find((line) => line.code === 'MATH')?.rank).toBe(1);
    expect(students.find((s) => s.name === 'Ada')?.subjects.find((line) => line.code === 'MATH')?.rank).toBe(2);
    expect(students.find((s) => s.name === 'Dan')?.subjects.find((line) => line.code === 'MATH')?.rank).toBe(2);
    expect(sortByPlace(students).map((s) => s.name)).toEqual(['Cia', 'Ada', 'Bo', 'Dan']);
  });

  it('ranks each term of the annual report across the promotion', () => {
    const students: PromotionStudent[] = [
      {
        student_id: 1, name: 'Ada', total: 50, max_total: 100, class_size: 1, position: 1,
        term_positions: [1, 1, null], term_percentages: [50, 40, null],
        subjects: [{ terms: [{ total: 50 }, { total: 40 }, null] }],
      },
      {
        student_id: 2, name: 'Bo', total: 80, max_total: 200, class_size: 1, position: 1,
        term_positions: [1, 1, 1], term_percentages: [70, 60, 50],
        subjects: [{ terms: [{ total: 70 }, { total: 60 }, { total: 50 }] }],
      },
    ];
    applyPromotionRanks(students, 'end_of_year');
    expect(students.find((s) => s.name === 'Bo')?.position).toBe(1);
    expect(students.find((s) => s.name === 'Ada')?.position).toBe(2);
    expect(students.find((s) => s.name === 'Bo')?.term_positions).toEqual([1, 1, 1]);
    expect(students.find((s) => s.name === 'Ada')?.term_positions?.[0]).toBe(2);
    expect(students.find((s) => s.name === 'Ada')?.term_positions?.[2]).toBeNull();
    expect(students[0].class_size).toBe(2);
  });

  it('names the stream on a warning and blocks an empty promotion', () => {
    expect(mergePromotionIssues([
      { label: 'P5A', studentCount: 0, issues: [{ level: 'blocking', message: 'This class has no pupils' }] },
      { label: 'P5B', studentCount: 0, issues: [{ level: 'blocking', message: 'This class has no pupils' }] },
    ])).toEqual([{ level: 'blocking', message: 'This promotion has no pupils' }]);

    expect(mergePromotionIssues([
      { label: 'P5A', studentCount: 10, issues: [{ level: 'warning', message: 'No marks entered for Mathematics' }] },
      { label: 'P5B', studentCount: 8, issues: [{ level: 'blocking', message: 'Missing from P5: English' }] },
      { label: 'P5C', studentCount: 0, issues: [{ level: 'blocking', message: 'This class has no pupils' }] },
    ])).toEqual([
      { level: 'warning', message: 'P5A: No marks entered for Mathematics' },
      { level: 'blocking', message: 'Missing from P5: English' },
    ]);
  });
});
