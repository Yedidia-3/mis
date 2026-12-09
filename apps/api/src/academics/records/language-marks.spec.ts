import { languageGroup, splitLanguageMark, suggestedTermTest } from './language-marks';

describe('language marks', () => {
  it('keeps a written mid-term and leaves the oral empty', () => {
    expect(splitLanguageMark(76, null)).toEqual({ written: 76, oral: null });
  });

  it('splits a combined mark that already passed 80', () => {
    expect(splitLanguageMark(95, null)).toEqual({ written: 80, oral: 15 });
  });

  it('splits a P2 or P3 English mark at 70 written', () => {
    expect(splitLanguageMark(95, null, 70, 30)).toEqual({ written: 70, oral: 25 });
    expect(suggestedTermTest('ENG_GRAM', 70, { score: 95, oral: null }, { written: 70, oral: 30 })).toBe(70);
    expect(suggestedTermTest('ENG_ORAL', 30, { score: 95, oral: null }, { written: 70, oral: 30 })).toBe(25);
  });

  it('keeps an oral the teacher already entered', () => {
    expect(splitLanguageMark(70, 18)).toEqual({ written: 70, oral: 18 });
  });

  it('offers the mid-term as the end-of-term test', () => {
    expect(suggestedTermTest('MATH', 60, { score: 48, oral: null })).toBe(48);
    expect(suggestedTermTest('MATH', 60, { score: 70, oral: null })).toBeNull();
    expect(suggestedTermTest('ENG_GRAM', 80, { score: 76, oral: null })).toBe(76);
    expect(suggestedTermTest('ENG_ORAL', 20, { score: 76, oral: null })).toBeNull();
    expect(suggestedTermTest('ENG_ORAL', 20, { score: 70, oral: 16 })).toBe(16);
    expect(suggestedTermTest('FR_GRAM', 80, { score: 95, oral: null })).toBe(80);
  });

  it('submits English written and oral together', () => {
    expect(languageGroup('ENG_GRAM')).toEqual(['ENG_GRAM', 'ENG_ORAL']);
    expect(languageGroup('FR_ORAL')).toEqual(['FR_GRAM', 'FR_ORAL']);
    expect(languageGroup('MATH')).toEqual(['MATH']);
  });
});
