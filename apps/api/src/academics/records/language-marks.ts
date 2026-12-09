import { LANGUAGE_ORAL_MAX, LANGUAGE_WRITTEN_MAX } from './bulletin';

export { LANGUAGE_ORAL_MAX, LANGUAGE_WRITTEN_MAX };

/** A stored mid-term is the written paper, unless it was one combined mark over the written maximum. */
export function splitLanguageMark(
  score: number | null | undefined,
  oral: number | null | undefined,
  writtenMax = LANGUAGE_WRITTEN_MAX,
  oralMax = LANGUAGE_ORAL_MAX,
): { written: number | null; oral: number | null } {
  if (oral !== null && oral !== undefined) return { written: score ?? null, oral };
  if (score === null || score === undefined) return { written: null, oral: null };
  if (score <= writtenMax) return { written: score, oral: null };
  const rest = Math.round((score - writtenMax) * 100) / 100;
  return { written: writtenMax, oral: Math.min(oralMax, rest) };
}

const WRITTEN_ROW = new Set(['ENG_GRAM', 'FR_GRAM']);
const ORAL_ROW = new Set(['ENG_ORAL', 'FR_ORAL']);

/**
 * The end-of-term test to offer when the teacher has not typed one yet.
 * Ordinary subjects copy the mid-term. English and French copy the written
 * paper or the oral, and only when it fits that column.
 */
export function suggestedTermTest(
  code: string,
  testMax: number,
  point: { score: number | null; oral: number | null } | undefined,
  parts?: { written: number; oral: number } | null,
): number | null {
  if (!point || !(testMax > 0)) return null;
  const writtenMax = parts?.written ?? LANGUAGE_WRITTEN_MAX;
  const oralMax = parts?.oral ?? LANGUAGE_ORAL_MAX;
  let value: number | null = null;
  if (WRITTEN_ROW.has(code)) value = splitLanguageMark(point.score, point.oral, writtenMax, oralMax).written;
  else if (ORAL_ROW.has(code)) value = splitLanguageMark(point.score, point.oral, writtenMax, oralMax).oral;
  else if (point.score !== null && point.score !== undefined) value = point.score;
  if (value === null || value === undefined || value > testMax) return null;
  return value;
}

export function languagePartner(code: string): string | null {
  if (code === 'ENG_GRAM' || code === 'ENG_ORAL') return code === 'ENG_GRAM' ? 'ENG_ORAL' : 'ENG_GRAM';
  if (code === 'FR_GRAM' || code === 'FR_ORAL') return code === 'FR_GRAM' ? 'FR_ORAL' : 'FR_GRAM';
  return null;
}

export function languageGroup(code: string): string[] {
  const partner = languagePartner(code);
  if (!partner) return [code];
  return code.endsWith('GRAM') ? [code, partner] : [partner, code];
}
