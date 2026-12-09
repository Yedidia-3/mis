import { percent1, sheetMax, termLine, termReport, termTitle } from './term-bulletin';

describe('end-of-term sheet', () => {
  it('uses the maxima printed on the P1, P2 and P4–P6 cards', () => {
    expect(sheetMax(termReport(1).subjects)).toBe(830);
    expect(sheetMax(termReport(2).subjects)).toBe(830);
    expect(sheetMax(termReport(5).subjects)).toBe(1220);
    expect(termReport(5).subjects.find((s) => s.code === 'ENG_GRAM')?.test).toBe(80);
    expect(termReport(5).subjects.find((s) => s.code === 'ENG_ORAL')?.exam).toBe(20);
    expect(termReport(2).subjects.find((s) => s.code === 'ENG_GRAM')?.test).toBe(70);
    expect(termReport(2).subjects.find((s) => s.code === 'ENG_ORAL')?.exam).toBe(30);
    expect(termReport(3).subjects.find((s) => s.code === 'ENG_GRAM')?.exam).toBe(70);
    expect(termReport(3).subjects.find((s) => s.code === 'ENG_ORAL')?.test).toBe(30);
    expect(termReport(2).subjects.find((s) => s.code === 'FR_GRAM')?.test).toBe(80);
    expect(termReport(1).subjects.find((s) => s.code === 'FR_GRAM')?.test).toBe(80);
    expect(termReport(4).subjects.map((s) => s.name)).toEqual(termReport(6).subjects.map((s) => s.name));
    expect(termReport(1).option).toBe('LOWER LEVEL');
    expect(termReport(5).option).toBe('UPPER');
    expect(termReport(1).subjects.find((s) => s.code === 'SOCIAL')?.name).toBe('ESR');
    expect(termReport(5).subjects.find((s) => s.code === 'FR_ORAL')?.core).toBe(false);
  });

  it('names the term the way the report card does', () => {
    expect(termTitle(1)).toBe('1st Term');
    expect(termTitle(2)).toBe('2nd Term');
    expect(termTitle(3)).toBe('3rd Term');
  });

  it('adds test and exam, and flags a blank as zero', () => {
    const math = termReport(5).subjects[0];
    const line = termLine(math, { test: 35, exam: null });
    expect(line.test.value).toBe(35);
    expect(line.exam.value).toBe(0);
    expect(line.exam.flags[0].code).toBe('missing_mark');
    expect(line.total).toBe(35);
    expect(line.total_max).toBe(200);
  });

  it('prints the average to one decimal', () => {
    expect(percent1(705, 790)).toBe(89.2);
    expect(percent1(597, 830)).toBe(71.9);
  });
});
