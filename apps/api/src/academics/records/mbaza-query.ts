/**
 * Reads a transcript question into a small query: who, which way to sort,
 * how many, and any class, level, or subject named in the sentence.
 * The reply is computed from the marks loaded for this account. Nothing here
 * is a stored answer.
 */

export interface TranscriptQuery {
  who: 'pupil' | 'subject' | 'class';
  direction: 'best' | 'worst';
  /** Null when the person asked for the best pupil with no count. The ranked-tie reply is used then. */
  limit: number | null;
  classLabel: string | null;
  level: string | null;
  subject: string | null;
}

export interface QueryPupil {
  name: string;
  classLabel: string;
  level: string;
  percent: number;
}

export interface QueryCourse {
  name: string;
  pupils: QueryPupil[];
}

export interface QueryClass {
  label: string;
  learners: number;
  average: number | null;
}

const PEOPLE = /\b(students?|pupils?|learners?|performers?|eleves?|children|kids)\b/i;
const SUBJECT_NOUN = /\b(subjects?|courses?|disciplines?|matieres?)\b/i;
const CLASS_NOUN = /\b(classes|forms|which class|worst class|best class|top class|bottom class)\b/i;
const WORST = /\b(worst|bottom|lowest|poorest|weakest|trailing|pires?|moins bons?)\b/i;
const BEST = /\b(best|top|highest|leading|foremost|strongest|meilleurs?)\b/i;
const COUNT_WORD: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5,
};
const SUBJECTS: { pattern: RegExp; label: string }[] = [
  { pattern: /\b(maths?|mathematics|mathematiques)\b/i, label: 'Mathematics' },
  { pattern: /\b(english|anglais)\b/i, label: 'English' },
  { pattern: /\b(kinyarwanda|kinya)\b/i, label: 'Kinyarwanda' },
  { pattern: /\b(french|francais)\b/i, label: 'French' },
  { pattern: /\b(social studies|s\.?r\.?s\.?|sciences sociales)\b/i, label: 'Social studies' },
  { pattern: /\b(set|elementary technology|science and elementary|ste)\b/i, label: 'SET' },
  { pattern: /\b(eps|pes|physical education|sport)\b/i, label: 'Physical education' },
  { pattern: /\b(art|dessin|init\.?\s*art|creative arts)\b/i, label: 'Creative arts' },
  { pattern: /\b(esr)\b/i, label: 'ESR' },
];
const LEVEL_WORDS: Record<string, string> = {
  one: 'P1', two: 'P2', three: 'P3', four: 'P4', five: 'P5', six: 'P6',
  '1': 'P1', '2': 'P2', '3': 'P3', '4': 'P4', '5': 'P5', '6': 'P6',
};

function fold(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[‘’]/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9.'/\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lastMeansRank(text: string): boolean {
  if (!/\blast\b/.test(text)) return false;
  if (/\blast\s+(term|year|week|month|time|night)\b/.test(text) && !PEOPLE.test(text)) return false;
  return PEOPLE.test(text) || /\bwho\b/.test(text) || /\b(last|bottom)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/.test(text)
    || /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+last\b/.test(text);
}

function readCount(text: string): number | null {
  const stripped = text
    .replace(/\bp\s*[1-6]\s*[a-d]\b/g, ' ')
    .replace(/\bprimary\s+(one|two|three|four|five|six|[1-6])\b/g, ' ')
    .replace(/\bp\s*[1-6]\b/g, ' ')
    .replace(/\bterms?\s*[1-3]\b/g, ' ');
  const digit = stripped.match(/\b(\d{1,2})\b/);
  if (digit) {
    const value = Number(digit[1]);
    if (value >= 1 && value <= 20) return value;
  }
  for (const [word, value] of Object.entries(COUNT_WORD)) {
    if (new RegExp(`\\b${word}\\b`).test(stripped)) return value;
  }
  return null;
}

function readClass(text: string): string | null {
  const match = text.match(/\bp\s*([1-6])\s*([a-d])\b/i);
  return match ? `P${match[1]}${match[2].toUpperCase()}` : null;
}

function readLevel(text: string): string | null {
  const word = text.match(/\bprimary\s+(one|two|three|four|five|six|[1-6])\b/i);
  if (word) return LEVEL_WORDS[word[1].toLowerCase()] ?? null;
  const code = text.match(/\bp\s*([1-6])\b(?!\s*[a-d])/i);
  return code ? `P${code[1]}` : null;
}

function readSubject(text: string): string | null {
  const found = SUBJECTS.find((item) => item.pattern.test(text));
  return found?.label ?? null;
}

/** Turns the sentence into a query. A greeting, a joke, or "last term" is not one. */
export function planTranscriptQuery(raw: string): TranscriptQuery | null {
  const text = fold(raw);
  if (!text || text.length > 400) return null;
  if (/\b(passwords?|parents?|fees?|audit|payroll|salary|users?|accounts?|ledger)\b/.test(text)) return null;
  const worst = WORST.test(text) || /\bderniers?\b/.test(text) || lastMeansRank(text);
  const best = BEST.test(text);
  if (!worst && !best) return null;
  const people = PEOPLE.test(text) || /\bwho\b/.test(text);
  const subjectNoun = SUBJECT_NOUN.test(text);
  const classNoun = CLASS_NOUN.test(text);
  if (!people && !subjectNoun && !classNoun && !/\b(worst|bottom|lowest|top|best|highest|last)\b/.test(text)) return null;

  let who: TranscriptQuery['who'] = 'pupil';
  if (subjectNoun && !people) who = 'subject';
  else if (classNoun && !people && !/\bin\s+(?:the\s+)?class\b/.test(text)) who = 'class';

  const subject = who === 'pupil' ? readSubject(text) : null;
  const classLabel = who === 'pupil' ? readClass(text) : null;
  const level = who === 'pupil' && !classLabel ? readLevel(text) : null;
  const counted = readCount(text);
  const plural = /\b(students|pupils|learners|performers|eleves|children|kids|subjects|classes|derniers|pires)\b/.test(text);
  const limit = counted ?? (who === 'pupil' && !plural && (people || /\bwho\b/.test(text)) ? 1 : who === 'pupil' && (plural || !people) ? (people || counted ? 5 : 5) : 1);
  const direction: TranscriptQuery['direction'] = worst && !best ? 'worst' : 'best';
  if (direction === 'best' && who === 'pupil' && counted == null && !subject && !classLabel && !level) {
    return { who, direction, limit: null, classLabel, level, subject };
  }
  return {
    who,
    direction,
    limit: Math.min(20, Math.max(1, limit)),
    classLabel,
    level,
    subject,
  };
}

function select(rows: QueryPupil[], direction: 'best' | 'worst', limit: number) {
  const sorted = [...rows].sort((a, b) => (
    direction === 'worst' ? a.percent - b.percent : b.percent - a.percent
  ) || a.name.localeCompare(b.name));
  const picked = sorted.slice(0, limit);
  if (!picked.length) return { picked, more: 0 };
  const edge = picked[picked.length - 1].percent;
  const more = sorted.slice(limit).filter((row) => row.percent === edge).length;
  return { picked, more };
}

function pct(value: number): string {
  return Number.isInteger(value) ? `${value}%` : `${value}%`;
}

function pupilLines(rows: QueryPupil[]): string {
  return rows.map((pupil) => `${pupil.name} (${pupil.classLabel}) ${pct(pupil.percent)}`).join('\n');
}

/** Ranks the rows the database returned. It does not invent a name or a figure. */
export function answerTranscriptQuery(query: TranscriptQuery, input: {
  scope: 'school' | 'teacher';
  term: string;
  limited: boolean;
  pupils: QueryPupil[];
  courses: QueryCourse[];
  classes: QueryClass[];
  classLabels?: string[];
}): string {
  if (!input.term) return 'No term is open, so there is nothing to rank.';
  const where = input.scope === 'school' ? `On the school transcripts for ${input.term}` : `In the records you can see for ${input.term}`;
  const scopeNote = input.scope !== 'teacher' ? '' : input.limited
    ? ' This covers only the classes and subjects your account teaches.'
    : ' This covers the classes you lead.';

  if (query.who === 'subject') {
    const courses = input.courses
      .map((course) => ({
        label: course.name,
        average: course.pupils.length
          ? Math.round((course.pupils.reduce((sum, pupil) => sum + pupil.percent, 0) / course.pupils.length) * 10) / 10
          : null,
      }))
      .filter((course) => course.average != null) as { label: string; average: number }[];
    if (!courses.length) return `${where}, no subject has a mark yet.`;
    courses.sort((a, b) => (query.direction === 'worst' ? a.average - b.average : b.average - a.average) || a.label.localeCompare(b.label));
    const lead = courses[0];
    const word = query.direction === 'worst' ? 'lowest' : 'highest';
    return `${where}, the ${word} subject is ${lead.label} at ${pct(lead.average)}.${scopeNote}`;
  }

  if (query.who === 'class') {
    const classes = input.classes.filter((cls) => cls.average != null) as { label: string; learners: number; average: number }[];
    if (!classes.length) return `${where}, no class has a mark yet.`;
    classes.sort((a, b) => (query.direction === 'worst' ? a.average - b.average : b.average - a.average) || a.label.localeCompare(b.label));
    const lead = classes[0];
    const word = query.direction === 'worst' ? 'lowest' : 'highest';
    return `${where}, the ${word} class average is ${lead.label} at ${pct(lead.average)} (${lead.learners} learners).${scopeNote}`;
  }

  let rows = input.pupils;
  if (query.classLabel) {
    const key = query.classLabel.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const known = new Set((input.classLabels ?? input.pupils.map((pupil) => pupil.classLabel))
      .map((label) => label.replace(/[^A-Z0-9]/gi, '').toUpperCase()));
    if (!known.has(key)) return `${query.classLabel} is outside the records you are allowed to see.`;
    rows = rows.filter((pupil) => pupil.classLabel.replace(/[^A-Z0-9]/gi, '').toUpperCase() === key);
  }
  if (query.level) {
    const any = input.pupils.some((pupil) => pupil.level === query.level || pupil.classLabel.toUpperCase().startsWith(query.level!));
    if (!any) return `${query.level.replace('P', 'Primary ')} is outside the records you are allowed to see.`;
    rows = rows.filter((pupil) => pupil.level === query.level || pupil.classLabel.toUpperCase().startsWith(query.level!));
  }
  if (query.subject) {
    const wanted = query.subject.toLowerCase();
    const course = input.courses.find((item) => {
      const name = item.name.toLowerCase();
      return name.includes(wanted) || wanted.includes(name) || name.slice(0, 4) === wanted.slice(0, 4);
    });
    if (!course) return `${query.subject} is not in the records you are allowed to see.`;
    rows = course.pupils.filter((pupil) => {
      if (query.classLabel && pupil.classLabel.replace(/[^A-Z0-9]/gi, '').toUpperCase() !== query.classLabel.replace(/[^A-Z0-9]/gi, '').toUpperCase()) return false;
      if (query.level && pupil.level !== query.level && !pupil.classLabel.toUpperCase().startsWith(query.level)) return false;
      return true;
    }).map((pupil) => ({ ...pupil }));
  }

  const limit = query.limit ?? 1;
  const { picked, more } = select(rows, query.direction, limit);
  if (!picked.length) return `${where}, no pupil has a mark yet.${scopeNote}`;
  const place = query.classLabel ? ` in ${query.classLabel}` : query.level ? ` in ${query.level.replace('P', 'Primary ')}` : '';
  const course = query.subject ? ` in ${query.subject}` : '';
  const heading = query.direction === 'worst'
    ? `the last ${picked.length} pupil${picked.length === 1 ? '' : 's'}${place}${course}`
    : `the first ${picked.length} pupil${picked.length === 1 ? '' : 's'}${place}${course}`;
  const tied = more > 0 ? `\n${more} more ${more === 1 ? 'pupil is' : 'pupils are'} on the same mark.` : '';
  return `${where}, ${heading}:\n${pupilLines(picked)}${tied}${scopeNote}`;
}
