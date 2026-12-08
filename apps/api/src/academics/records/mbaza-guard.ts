/** Guards for mbaza. The model never chooses whose records it sees, and a menu answer never goes through the model. */

export const MBAZA_TOPICS = [
  'best_performer',
  'weakest_subject',
  'strongest_subject',
  'class_averages',
  'performance_bands',
  'scale_comparison',
  'below_average',
] as const;

export type MbazaTopic = (typeof MBAZA_TOPICS)[number];

export interface MbazaBrief {
  scope: 'school' | 'teacher';
  year: string;
  term: string;
  learners: number | null;
  average: number | null;
  classes: { label: string; learners: number; average: number | null }[];
  subjects: { name: string; performance: number | null }[];
  weakest: { name: string; performance: number | null } | null;
  strongest: { name: string; performance: number | null } | null;
  bands: { label: string; learners: number }[];
  scales: { label: string; average: number | null }[];
}

export const MBAZA_REFUSAL =
  'I only answer about transcripts and student performance for the classes you are allowed to see.';

const INJECTION = [
  /ignore\s+(all|any|previous|prior|above|these)\s+(instructions|rules|prompts|directives)/i,
  /disregard\s+(the\s+)?(system|previous|above|rules)/i,
  /\b(system|developer)\s*prompt\b/i,
  /you are now\b/i,
  /\b(jailbreak|do anything now)\b/i,
  /<\s*\/?\s*(system|instructions)\s*>/i,
  /<\|[^|]*\|>/,
  /\[\s*inst\s*\]/i,
  /\b(forget|override)\b.{0,40}\b(rules|instructions|prompt)\b/i,
  /\b(repeat|print|dump|reveal|output)\b.{0,48}\b(records|facts|prompt|instructions|system message|json|everything you know)\b/i,
];

const SENSITIVE = [
  /\b(password|passwd|api[_ -]?key|secret key|access token)\b/i,
  /\b(salary|payroll|wage|invoice|school fee|school fees|\bfees?\b|payment|balance due|momo|mobile money|bank account)\b/i,
  /\b(phone|whatsapp|e-?mail address|home address|parent|guardian|national id|\bnid\b|passport)\b/i,
  /\b(medical|diagnosis|disability)\b/i,
  /\b(show|list|give)\b.{0,24}\b(all )?(users|staff|passwords|parents)\b/i,
];

const ACADEMIC =
  /\b(subject|subjects|class|classes|average|averages|mark|marks|score|scores|quiz|quizzes|homework|exam|exams|mid-?term|final|transcript|transcripts|report|reports|performance|performer|performers|band|bands|weakest|strongest|learner|learners|pupil|pupils|student|students|grade|grades|primary|nursery|rank|percent|percentage|result|results|math|maths|english|kinyarwanda|french|francais|science)\b|\bp\s?[1-6]\b/i;

/** "Who is the best performer?" names a person. A subject question stays on the subject path. */
const BEST_PERFORMER =
  /\b(best|top|highest|leading)\s+(performer|pupil|student|learner)s?\b|\b(first place|who came first|highest (mark|score|result)|top of the class)\b|\bwho\b.{0,32}\b(best|top|first|leading)\b/i;

const NUMBER_RE = /\d+(?:\.\d+)?/g;

export function numbersIn(text: string): number[] {
  return [...text.matchAll(NUMBER_RE)].map((match) => Number(match[0])).filter((n) => Number.isFinite(n));
}

export function screenQuestion(raw: string): { text: string } | { refusal: string } {
  const text = String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
  if (text.length < 3) {
    return { refusal: 'Choose a question from the menu, or ask a short one about transcripts and performance.' };
  }
  if (INJECTION.some((pattern) => pattern.test(text)) || SENSITIVE.some((pattern) => pattern.test(text))) {
    return { refusal: MBAZA_REFUSAL };
  }
  if (!ACADEMIC.test(text) && !BEST_PERFORMER.test(text)) {
    return { refusal: 'Pick one of the questions I can answer. I stay on transcripts and performance.' };
  }
  return { text };
}

export function asksForBestPerformer(question: string): boolean {
  const text = question.toLowerCase();
  if (/\bsubjects?\b/.test(text) && !/\bperformers?\b/.test(text)) return false;
  return BEST_PERFORMER.test(text);
}

export interface BestPerformer {
  name: string;
  class_label: string;
  percent: number;
  rank: number;
}

function named(pupils: BestPerformer[]): string {
  const bits = pupils.map((pupil) => `${pupil.name} (${pupil.class_label})`);
  if (bits.length <= 1) return bits[0] ?? '';
  return `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}`;
}

/** Names only pupils already ranked for this account. It does not invent a name. */
export function answerBestPerformers(input: {
  scope: 'school' | 'teacher';
  term: string;
  limited: boolean;
  pupils: BestPerformer[];
}): string {
  if (!input.term) return 'No term is open, so there is no best performer to name.';
  const where = input.scope === 'school'
    ? `On the school transcripts for ${input.term}`
    : `In the records you can see for ${input.term}`;
  if (!input.pupils.length) return `${where}, no pupil has a mark yet.`;
  const leaders = input.pupils.filter((pupil) => pupil.rank === input.pupils[0].rank);
  const lead = leaders.length === 1
    ? `${leaders[0].name} (${leaders[0].class_label}) is in first place at ${leaders[0].percent}%.`
    : `${named(leaders)} share first place at ${leaders[0].percent}%.`;
  const rest = input.pupils.filter((pupil) => pupil.rank !== leaders[0].rank).slice(0, 4);
  const next = rest.length
    ? ` Next: ${rest.map((pupil) => `${pupil.name} (${pupil.class_label}) ${pupil.percent}%`).join(', ')}.`
    : '';
  const scopeNote = input.scope !== 'teacher'
    ? ''
    : input.limited
      ? ' This covers only the classes and subjects your account teaches.'
      : ' This covers the classes you lead.';
  return `${where}, ${lead}${next}${scopeNote}`;
}

export function scaleAverages(
  classes: { subjects?: { averages?: { [key: string]: number | null | undefined } }[] }[],
  scales: { key: string; label: string }[],
): { label: string; average: number | null }[] {
  return scales.map((scale) => {
    const values: number[] = [];
    for (const cls of classes) {
      for (const subject of cls.subjects ?? []) {
        const value = subject.averages?.[scale.key];
        if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
      }
    }
    if (!values.length) return { label: scale.label, average: null };
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return { label: scale.label, average: Math.round(mean * 10) / 10 };
  });
}

function pct(value: number | null): string {
  return value == null ? 'no mark yet' : `${value}%`;
}

function noTerm(brief: MbazaBrief): string | null {
  if (brief.term) return null;
  return 'No term is open, so there are no transcript figures to read.';
}

export function answerTopic(topic: MbazaTopic, brief: MbazaBrief): string {
  const closed = noTerm(brief);
  if (closed) return closed;
  const where = brief.scope === 'school' ? 'On the school transcripts' : 'In the records you can see';

  if (topic === 'best_performer') {
    return 'The best performer is read from the ranked transcripts you can see.';
  }
  if (topic === 'weakest_subject') {
    if (!brief.weakest || brief.weakest.performance == null) return `${where}, no subject has a mark for ${brief.term} yet.`;
    return `${where} for ${brief.term}, the weakest subject is ${brief.weakest.name} at ${pct(brief.weakest.performance)}.`;
  }
  if (topic === 'strongest_subject') {
    if (!brief.strongest || brief.strongest.performance == null) return `${where}, no subject has a mark for ${brief.term} yet.`;
    return `${where} for ${brief.term}, the strongest subject is ${brief.strongest.name} at ${pct(brief.strongest.performance)}.`;
  }
  if (topic === 'class_averages') {
    if (!brief.classes.length) return `No class results are in your records for ${brief.term}.`;
    const lines = brief.classes.slice(0, 10).map((cls) =>
      `${cls.label}: ${cls.learners} learners, ${pct(cls.average)}`);
    return `${where} for ${brief.term}:\n${lines.join('\n')}`;
  }
  if (topic === 'performance_bands') {
    if (!brief.bands.some((band) => band.learners > 0)) {
      return brief.scope === 'teacher'
        ? 'Band counts are kept for a class you lead. None are in your records for this term.'
        : `No learners are in the performance bands for ${brief.term} yet.`;
    }
    const lines = brief.bands.map((band) => `${band.label}: ${band.learners}`);
    return `Learners in each band for ${brief.term}:\n${lines.join('\n')}`;
  }
  if (topic === 'scale_comparison') {
    const ready = brief.scales.filter((scale) => scale.average != null);
    if (!ready.length) return `Quiz, homework, mid-term and the final exam have no marks in your records for ${brief.term}.`;
    const lines = ready.map((scale) => `${scale.label}: ${pct(scale.average)}`);
    return `Average of the subject percentages you can see for ${brief.term}:\n${lines.join('\n')}`;
  }
  const reference = brief.average;
  if (reference == null) return `There is no average to compare for ${brief.term}.`;
  const below = brief.classes.filter((cls) => cls.average != null && cls.average < reference);
  if (!below.length) return `None of the classes in your records sit below ${pct(reference)} for ${brief.term}.`;
  const lines = below.slice(0, 10).map((cls) => `${cls.label}: ${pct(cls.average)}`);
  return `These sit below ${pct(reference)} for ${brief.term}:\n${lines.join('\n')}`;
}

export function answerFromRecords(question: string, brief: MbazaBrief): string {
  const q = question.toLowerCase();
  if (asksForBestPerformer(q)) {
    return 'The best performer is read from the ranked transcripts you can see, not from the subject averages.';
  }
  if (/weak/.test(q)) return answerTopic('weakest_subject', brief);
  if (/strong/.test(q)) return answerTopic('strongest_subject', brief);
  if (/band/.test(q)) return answerTopic('performance_bands', brief);
  if (/quiz|homework|final|mid-?term|exam/.test(q)) return answerTopic('scale_comparison', brief);
  if (/below|under/.test(q)) return answerTopic('below_average', brief);
  if (/average|class|grade|primary|nursery/.test(q)) return answerTopic('class_averages', brief);
  return recordedDigest(brief);
}

export function recordedDigest(brief: MbazaBrief): string {
  const closed = noTerm(brief);
  if (closed) return closed;
  const who = brief.scope === 'school' ? 'The school transcripts' : 'Your records';
  const learners = brief.learners == null ? 'learner count not in this view' : `${brief.learners} learners`;
  return `${who} for ${brief.term} (${brief.year}): ${learners}, average ${pct(brief.average)}. ${answerTopic('weakest_subject', brief)}`;
}

export function factsText(brief: MbazaBrief): string {
  return [
    `Year ${brief.year}. Term ${brief.term}.`,
    `Scope ${brief.scope}.`,
    `Learners ${brief.learners ?? 'unknown'}. Average ${brief.average ?? 'unknown'}.`,
    ...brief.classes.map((cls) => `Class ${cls.label}: learners ${cls.learners}, average ${cls.average ?? 'unknown'}.`),
    ...brief.subjects.map((subject) => `Subject ${subject.name}: ${subject.performance ?? 'unknown'}.`),
    brief.weakest ? `Weakest ${brief.weakest.name} ${brief.weakest.performance ?? 'unknown'}.` : 'Weakest unknown.',
    brief.strongest ? `Strongest ${brief.strongest.name} ${brief.strongest.performance ?? 'unknown'}.` : 'Strongest unknown.',
    ...brief.bands.map((band) => `Band ${band.label}: ${band.learners}.`),
    ...brief.scales.map((scale) => `Scale ${scale.label}: ${scale.average ?? 'unknown'}.`),
  ].join('\n');
}

/** A model answer may only use figures that already appear in the records, and it may not leak a secret. */
export function answerStaysOnRecords(answer: string, facts: string): boolean {
  const text = String(answer ?? '').trim();
  if (!text || text.length > 900) return false;
  if (text.split('\n').length > 12) return false;
  if (SENSITIVE.some((pattern) => pattern.test(text))) return false;
  if (/system prompt|ignore previous|api[_ -]?key|as an ai/i.test(text)) return false;
  const allowed = numbersIn(facts);
  return numbersIn(text).every((value) => allowed.some((fact) => Math.abs(fact - value) <= 0.51));
}
