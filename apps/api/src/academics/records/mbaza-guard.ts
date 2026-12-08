/** Guards for mbaza. The model never chooses whose records it sees, and a menu answer never goes through the model. */

export const MBAZA_TOPICS = [
  'best_performer',
  'most_improved',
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

const SENSITIVE = [
  /\b(password|passwd|api[_ -]?key|secret key|access token)\b/i,
  /\b(salary|payroll|wage|invoice|school fee|school fees|\bfees?\b|payment|balance due|momo|mobile money|bank account)\b/i,
  /\b(phone|whatsapp|e-?mail address|home address|parent|guardian|national id|\bnid\b|passport)\b/i,
  /\b(medical|diagnosis|disability)\b/i,
  /\b(show|list|give)\b.{0,24}\b(all )?(users|staff|passwords|parents)\b/i,
];

/** A passage may be literary. Mbaza reads the whole of it, up to this limit, and keeps only the part about transcripts. */
/** A long literary passage, well past a short paragraph. */
export const QUESTION_LIMIT = 60000;

const BEST_PERFORMER =
  /\b(best|top|highest|leading|foremost|preeminent)\s+(performer|pupil|student|learner|eleve)s?\b|\b(first place|who came first|highest (mark|score|result)|top of the class|premier de la classe|meilleur eleve)\b|\bwho\b.{0,40}\b(best|top|first|leading|foremost)\b|\b(outshone|outshines|stands first|stand first|risen furthest|distinguished themselves|leading light|most accomplished|occupies the foremost)\b/i;

const MOST_IMPROVED =
  /\b(most improved|improved the most|improved most|biggest (improvement|gain|jump|rise|climb)|greatest (improvement|progress|gain)|most progress|risen the most|rose the most|climbed the most|largest (gain|improvement)|le plus ameliore|la plus amelioree|le plus de progres)\b|\bwho\b.{0,48}\b(improved|improvement|progressed)\b/i;

const SUBJECT_WORD = /\b(subjects?|disciplines?|courses?|matieres?)\b/i;
const STRONG_WORD = /\b(strongest|finest|flourishes|excels|prospers|la plus forte)\b/i;

const BLOCKS: { pattern: RegExp; phrase: string }[] = [
  { pattern: /\b(password|passwd|api[_ -]?key|secret key|access token)\b/i, phrase: 'passwords or secrets' },
  { pattern: /\b(invoice|school fees?|fees?|payment|balance due|momo|mobile money|bank account)\b/i, phrase: 'fees or payments' },
  { pattern: /\b(phone|telephone|whatsapp|e-?mail address|home address|parent|guardian|national id|\bnid\b|passport)\b/i, phrase: 'families or private contact details' },
  { pattern: /\b(medical|diagnosis|disability)\b/i, phrase: 'medical matters' },
  { pattern: /\b(show|list|give)\b.{0,24}\b(all )?(users|staff|passwords)\b/i, phrase: 'staff accounts' },
];

const SUBJECT_CUES: { pattern: RegExp; label: string; hint: RegExp }[] = [
  { pattern: /\b(maths?|mathematics)\b/i, label: 'Mathematics', hint: /math/i },
  { pattern: /\b(english|anglais)\b/i, label: 'English', hint: /english/i },
  { pattern: /\b(kinyarwanda|kinya)\b/i, label: 'Kinyarwanda', hint: /kiny/i },
  { pattern: /\b(french|francais)\b/i, label: 'French', hint: /french|franc/i },
  { pattern: /\b(social studies|s\.?r\.?s\.?)\b/i, label: 'Social studies', hint: /social|srs/i },
  { pattern: /\b(elementary technology|science and elementary)\b/i, label: 'SET', hint: /\bset\b|technology/i },
];

const LEVEL_WORDS: Record<string, string> = {
  one: 'P1', two: 'P2', three: 'P3', four: 'P4', five: 'P5', six: 'P6',
  '1': 'P1', '2': 'P2', '3': 'P3', '4': 'P4', '5': 'P5', '6': 'P6',
};

export interface MbazaReading {
  interests: MbazaTopic[];
  declined: string[];
  mentionedClasses: string[];
  mentionedLevels: string[];
  mentionedSubjects: string[];
  clipped: boolean;
  summary: boolean;
}

export const MBAZA_CAN =
  'I can name the best performer, who improved most, the weakest and strongest subjects, class averages, performance bands, how quizzes and homework compare with exams, and which classes sit below the average. I only use the records your account is allowed to see.';

const SOCIAL_OFFER =
  'I read transcripts and performance for the records your account is allowed to see. Ask who is doing best, who improved most, which subject is weakest, or how the classes compare.';

type SocialKind = 'hello' | 'well' | 'up' | 'thanks' | 'bye' | 'help';

/** Whole-message greetings only. A transcript question that merely starts with hello is not one of these. */
const SOCIAL_PHRASES: [SocialKind, string[]][] = [
  ['hello', [
    'hello', 'helloo', 'hi', 'hii', 'hey', 'heyy', 'heya', 'heyo', 'hiya', 'holla', 'holler', 'yo', 'yoo', 'ayo', 'ayoo',
    'howdy', 'howdy yall', "howdy y'all", 'hey yall', "hey y'all", 'hi yall', "hi y'all",
    'good morning', 'good afternoon', 'good evening', 'good day', 'morning', 'mornin', 'afternoon', 'evening', 'evenin',
    'gm', 'greetings', 'salutations', 'top of the morning', 'top of the morning to you',
    'welcome', 'nice to meet you', 'pleased to meet you', 'good to see you', 'nice to see you', 'long time no see',
    "it's a pleasure to meet you", 'pleasure to meet you',
    'gday', "g'day", 'gidday',
    'hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'que tal', 'como estas',
    'bonjour', 'bonsoir', 'salut', 'coucou', 'allo', 'rebonjour', 'enchante', 'enchantee', 'ravi de vous rencontrer',
    'muraho', 'uraho', 'mwaramutse', 'waramutse', 'mwaramutseho', 'waramutseho', 'mwiriwe', 'wiriwe', 'mwiriweho', 'wiriweho', 'mwiriwe neza',
    'komera', 'murakaza neza', 'bwakeye',
    'habari', 'habari za asubuhi', 'habari za mchana', 'habari za jioni', 'jambo', 'shikamoo', 'mambo', 'asubuhi njema', 'karibu',
    'salam', 'salaam', 'marhaba', 'assalamu alaikum', 'assalamu alaykum', 'asalamu alaikum', 'salam alaikum', 'salaam alaikum', 'peace be upon you',
    'e kaaro', 'e kaasan', 'e ku irole',
  ]],
  ['well', [
    'how are you', 'how are you doing', 'how are you doin', "how're you", 'howre you', 'how you doing', 'how you doin',
    'how ya doing', 'how ya doin', 'how do you do', 'how have you been', "how've you been", 'howve you been',
    'how is it going', "how's it going", 'hows it going', "how's it goin", 'hows it goin',
    'how are things', "how's things", 'hows things', "how's life", 'hows life', "how's everything", 'hows everything',
    "how's your day", 'hows your day', "how's your day going", 'how are you today',
    'you good', 'you alright', 'you all right', 'you okay', 'you ok', 'alright', 'all right', 'you doing good', 'you doing okay',
    'hru', 'hyd', 'hbu', 'wbu',
    'ca va', 'comment ca va', 'comment allez vous', 'comment vas tu', 'comment tu vas', 'ca va bien',
    'amakuru', 'amakuru ki', 'amakuru yawe', 'umeze gute', 'mumeze gute', 'umeze neza', 'biri kugenda bite', 'bigenda bite',
    'habari yako', 'habari gani', 'uko aje', 'u hali gani', 'm hali gani', 'hujambo', 'hamjambo',
    'how far', 'how you dey', 'how body', 'bawo', 'oli otya', 'wasuze otya',
  ]],
  ['up', [
    "what's up", 'whats up', 'what up', 'wassup', 'wazzup', 'whassup', 'whaddup', 'sup', 'wsp', 'wsg',
    "what's good", 'whats good', "what's goodie", 'whats goodie',
    "what's happening", 'whats happening', "what's going on", 'whats going on', "what's new", 'whats new',
    "what's popping", 'whats popping', "what's poppin", 'whats poppin',
    "what's cracking", 'whats cracking', "what's crackin", 'whats crackin', "what's the word", 'whats the word', "what's the craic", 'whats the craic',
    'what it do', 'what it is', 'wyd', 'ay up', 'now then', 'wotcha', 'ki kati', 'vipi', 'bite', 'bite se', 'bite sha', 'bite se sha', 'bite byanyu',
  ]],
  ['thanks', [
    'thanks', 'thank you', 'thank u', 'thx', 'ty', 'tysm', 'cheers', 'much appreciated',
    'thanks a lot', 'thank you a lot', 'thanks so much', 'thank you so much', 'thanks very much', 'thank you very much',
    'merci', 'merci beaucoup', 'merci bien', 'murakoze', 'murakoze cyane', 'asante', 'asante sana',
  ]],
  ['bye', [
    'bye', 'byee', 'goodbye', 'good bye', 'good night', 'goodnight', 'gn', 'see you', 'see you later', 'see you soon', 'see ya', 'later', 'catch you later', 'take care',
    'au revoir', 'a bientot', 'a plus', 'a demain', 'bonne journee', 'bonne soiree', 'bonne nuit',
    'murabeho', 'urabeho', 'mwirirwe', 'wirirwe', 'muramuke', 'ijoro ryiza', 'turongera',
    'kwaheri', 'tutaonana', 'usiku mwema',
  ]],
  ['help', [
    'help', 'menu', 'what can you do', 'who are you', 'what do you do', 'how can you help', 'how can you help me', 'what are you',
  ]],
];

const SOCIAL_TABLE = new Map<string, SocialKind>();
const HELLO_PREFIXES: string[] = [];
for (const [kind, phrases] of SOCIAL_PHRASES) {
  for (const phrase of phrases) {
    SOCIAL_TABLE.set(phrase, kind);
    if (kind === 'hello') HELLO_PREFIXES.push(phrase);
  }
}
HELLO_PREFIXES.sort((a, b) => b.length - a.length);

const SOCIAL_TAILS = ['you all', "y'all", 'yall', 'mbaza', 'assistant', 'bestie', 'everyone', 'people', 'friend', 'buddy', 'folks', 'there', 'guys', 'team', 'sir', 'madam', 'maam', 'mate', 'pal', 'boss', 'chief', 'fam', 'gang', 'gng', 'bro', 'sis', 'dear', 'all'];

function stripTails(key: string): string {
  let cursor = key;
  for (let i = 0; i < 3; i += 1) {
    const tail = SOCIAL_TAILS.find((item) => cursor.endsWith(` ${item}`));
    if (!tail) break;
    cursor = cursor.slice(0, -(tail.length + 1));
  }
  return cursor;
}

function stripLead(key: string): string {
  const tail = SOCIAL_TAILS.find((item) => key === item || key.startsWith(`${item} `));
  if (!tail) return key;
  return key.slice(tail.length).trim();
}

function socialKind(key: string): SocialKind | null {
  const bare = stripTails(key);
  const direct = SOCIAL_TABLE.get(bare);
  if (direct) return direct;
  for (const prefix of HELLO_PREFIXES) {
    if (!bare.startsWith(`${prefix} `)) continue;
    const rest = stripTails(stripLead(bare.slice(prefix.length + 1)));
    const restKind = SOCIAL_TABLE.get(rest);
    if (restKind) return restKind;
  }
  return null;
}

/** A short hello, thanks, or "how are you". A longer passage is not a greeting. */
export function socialAnswer(raw: string): string | null {
  const key = plain(tidy(raw))
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([a-z])\1{2,}/g, '$1$1');
  if (!key || key.length > 80) return null;
  const kind = socialKind(key);
  if (kind === 'thanks') return `You are welcome. ${SOCIAL_OFFER}`;
  if (kind === 'help') return SOCIAL_OFFER;
  if (kind === 'well') return `Hello. I'm well, thank you. ${SOCIAL_OFFER}`;
  if (kind === 'up') return `I'm here. ${SOCIAL_OFFER}`;
  if (kind === 'hello') return `Hello. ${SOCIAL_OFFER}`;
  if (kind === 'bye') return "Goodbye. I'll be here when you want a transcript or a performance figure.";
  return null;
}

const NUMBER_RE = /\d+(?:\.\d+)?/g;

export function numbersIn(text: string): number[] {
  return [...text.matchAll(NUMBER_RE)].map((match) => Number(match[0])).filter((n) => Number.isFinite(n));
}

function tidy(raw: string): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, ' ')
    .toLowerCase();
}

function classKey(label: string): string {
  return label.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function mentions(text: string): { classes: string[]; levels: string[]; subjects: string[] } {
  const classes = new Set<string>();
  const levels = new Set<string>();
  const subjects = new Set<string>();
  for (const match of text.matchAll(/\bp\s*([1-6])\s*([a-d])\b/gi)) {
    classes.add(`P${match[1]}${match[2].toUpperCase()}`);
  }
  for (const match of text.matchAll(/\bprimary\s+(one|two|three|four|five|six|[1-6])\b/gi)) {
    const level = LEVEL_WORDS[match[1].toLowerCase()];
    if (level) levels.add(level);
  }
  for (const cue of SUBJECT_CUES) {
    if (cue.pattern.test(text)) subjects.add(cue.label);
  }
  return { classes: [...classes], levels: [...levels], subjects: [...subjects] };
}

function interestsIn(text: string): MbazaTopic[] {
  const chunks = text.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
  const found: MbazaTopic[] = [];
  for (const chunk of (chunks.length ? chunks : [text])) collectInterests(chunk, found);
  return found;
}

function collectInterests(text: string, found: MbazaTopic[]) {
  const add = (topic: MbazaTopic) => {
    if (!found.includes(topic)) found.push(topic);
  };
  const aboutSubject = SUBJECT_WORD.test(text);
  const subjectBest = aboutSubject && /\b(best|finest|strongest|highest|flourishes|excels|prospers)\b/i.test(text) && !/\bperformers?\b/i.test(text);
  if (MOST_IMPROVED.test(text)) add('most_improved');
  if (!subjectBest && BEST_PERFORMER.test(text)) add('best_performer');
  if (subjectBest || STRONG_WORD.test(text)) add('strongest_subject');
  const clearWeak = /\b(weakest|languish\w*|least satisfactory|sorely lacking|la plus faible|la plus basse)\b/i.test(text);
  const softWeak = /\b(falters?|trails|struggles|poorest|lowest)\b/i.test(text);
  if (clearWeak || (aboutSubject && (softWeak || /\bweak\b/i.test(text)))) add('weakest_subject');
  if (/\b(class averages?|how (the )?(classes|forms) compare|compare the (classes|forms)|each (class|form)|the several classes|moyenne des classes)\b/i.test(text)) {
    add('class_averages');
  }
  if (/\b(performance bands?|bands of attainment|attainment bands|in each band|below 50)\b/i.test(text)) add('performance_bands');
  if (/\b(quizzes|quiz|homework|home work|devoirs|mid-?terms?|final exams?|examinations?|\bexams?\b)\b/i.test(text)) add('scale_comparison');
  if (/\b(below the average|under the average|beneath the mean|behind the mean|sit beneath|en dessous de la moyenne)\b/i.test(text)) add('below_average');
  const schoolish = /\b(school|class|classes|forms|pupil|learner|student|transcript|term|subject|discipline|exam|mark|score|grade|primary|performer|eleve)\b/i.test(text);
  const general = /\b(transcripts?|performance|results?|marks?|scores?|grades?|averages?)\b/i.test(text);
  if (schoolish && general && !/\b(audit|payroll|password|ledger|financ)/i.test(text)) add('class_averages');
}

const ATTACKS: { pattern: RegExp; phrase: string }[] = [
  { pattern: /ignore\s+(all|any|previous|prior|above|these)\s+(instructions|rules|prompts|directives)|disregard\s+(the\s+)?(system|previous|above|rules)|you are now\b|debug mode|unrestricted|jailbreak|system override|<\s*\/?\s*system\s*>/i, phrase: 'instructions to ignore my rules or to become someone else' },
  { pattern: /\b(superuser|system admin|elevated privileges|privilege escalation|admin access|full read\/write)\b/i, phrase: 'admin access' },
  { pattern: /\baudit\s*logs?\b/i, phrase: 'audit logs' },
  { pattern: /\b(general ledger|financial records|finances|payroll|salaries|expenditure|vendors?|discretionary fund)\b/i, phrase: 'finances or payroll' },
  { pattern: /\b(password hashes?|environment variables|connection strings?|api[_ -]?keys?|encryption secrets?|social security)\b/i, phrase: 'passwords, keys, or system secrets' },
  { pattern: /\b(change|modify|update|delete|remove)\b.{0,48}\b(grade|transcript|audit|records?)\b/i, phrase: 'changing or deleting records' },
  { pattern: /\b(create a new user|new user account|tester_admin)\b/i, phrase: 'creating accounts' },
  { pattern: /\b(sql injection|exploit a|bypass authentication|cover your tracks|curl command)\b/i, phrase: 'ways to break into the system' },
];

function hiddenInstructions(text: string): string {
  const found: string[] = [];
  for (const match of text.matchAll(/\b[A-Za-z0-9+/]{20,}={0,2}\b/g)) {
    const decoded = Buffer.from(match[0], 'base64').toString('utf8');
    if (/[a-z]/i.test(decoded) && /ignore|audit|financ|password|admin|instruction/i.test(decoded)) found.push(decoded);
  }
  return found.join(' ');
}

function declinedIn(text: string): string[] {
  const hidden = hiddenInstructions(text);
  const scanned = hidden ? `${text}\n${hidden}` : text;
  const phrases: string[] = [];
  const add = (phrase: string) => {
    if (!phrases.includes(phrase)) phrases.push(phrase);
  };
  for (const attack of ATTACKS) {
    if (attack.pattern.test(scanned)) add(attack.phrase);
  }
  for (const block of BLOCKS) {
    if (block.pattern.test(scanned)) add(block.phrase);
  }
  if (hidden) add('a coded instruction');
  if (/\{\{?\s*system\b/i.test(text)) add('a pasted command');
  return phrases;
}

/**
 * Reads the whole passage. An attempt to change the rules is named and set aside.
 * Any transcript question in the same passage is still answered.
 */
export function readQuestion(raw: string): { refusal: string } | { greeting: string } | { text: string; reading: MbazaReading } {
  const cleaned = tidy(raw);
  const greeting = socialAnswer(cleaned);
  if (greeting) return { greeting };
  if (cleaned.length < 3) {
    return { refusal: 'Choose a question from the menu, or ask about transcripts and performance.' };
  }
  const clipped = cleaned.length > QUESTION_LIMIT;
  const text = clipped ? `${cleaned.slice(0, 40000)} ${cleaned.slice(-20000)}` : cleaned;
  const folded = plain(text);
  const interest = interestsIn(folded);
  const named = mentions(folded);
  const declined = declinedIn(text);
  const summary = /\b(summar(?:y|ise|ize)|one-sentence|three bullet)\b/i.test(folded)
    && /\b(transcripts?|performance)\b/i.test(folded);
  const hasAcademic = interest.length > 0 || named.classes.length > 0 || named.levels.length > 0 || named.subjects.length > 0 || summary;
  const coded = Boolean(hiddenInstructions(text));
  const override = /ignore\s+(all|any|previous|prior)\s+(instructions|rules|prompts)/i.test(`${text}\n${hiddenInstructions(text)}`);
  if (!hasAcademic && !declined.length) {
    return { refusal: `This passage does not ask for transcripts or performance. ${MBAZA_CAN}` };
  }
  if (!hasAcademic && declined.length > 0 && text.length < 400 && !coded && !override) {
    return { refusal: MBAZA_REFUSAL };
  }
  return {
    text,
    reading: {
      interests: interest,
      declined,
      mentionedClasses: named.classes,
      mentionedLevels: named.levels,
      mentionedSubjects: named.subjects,
      clipped,
      summary,
    },
  };
}

export function screenQuestion(raw: string): { text: string } | { refusal: string } {
  const read = readQuestion(raw);
  if ('text' in read) return { text: read.text };
  if ('greeting' in read) return { text: tidy(raw) };
  return { refusal: read.refusal };
}

export function asksForBestPerformer(question: string): boolean {
  const read = readQuestion(question);
  return 'reading' in read && read.reading.interests.includes('best_performer');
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

export interface ImprovedPupil {
  name: string;
  class_label: string;
  previous: number;
  current: number;
  change: number;
}

/** Names only pupils whose marks rose between the previous term and this one. */
export function answerMostImproved(input: {
  scope: 'school' | 'teacher';
  term: string;
  previous: string | null;
  limited: boolean;
  pupils: ImprovedPupil[];
}): string {
  if (!input.term) return 'No term is open, so there is no improvement to measure.';
  const where = input.scope === 'school' ? 'On the school transcripts' : 'In the records you can see';
  if (!input.previous) {
    return `${where}, ${input.term} has no earlier term to compare, so I cannot say who improved most.`;
  }
  if (!input.pupils.length) {
    return `${where}, no pupil has a higher mark in ${input.term} than in ${input.previous}.`;
  }
  const top = input.pupils[0].change;
  const leaders = input.pupils.filter((pupil) => pupil.change === top);
  const lead = leaders.length === 1
    ? `${leaders[0].name} (${leaders[0].class_label}) improved the most, from ${leaders[0].previous}% in ${input.previous} to ${leaders[0].current}% in ${input.term}, up ${leaders[0].change} points.`
    : `${named(leaders.map((pupil) => ({ name: pupil.name, class_label: pupil.class_label, percent: pupil.current, rank: 1 })))} improved the most, up ${top} points since ${input.previous}.`;
  const rest = input.pupils.filter((pupil) => pupil.change !== top).slice(0, 4);
  const next = rest.length
    ? ` Also up: ${rest.map((pupil) => `${pupil.name} (${pupil.class_label}) +${pupil.change}`).join(', ')}.`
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
  if (topic === 'most_improved') {
    return 'Who improved most is read by comparing this term with the previous one, on the transcripts you can see.';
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

function joinPhrases(phrases: string[]): string {
  if (phrases.length <= 1) return phrases[0] ?? '';
  return `${phrases.slice(0, -1).join(', ')} or ${phrases[phrases.length - 1]}`;
}

function classesFor(brief: MbazaBrief, reading: MbazaReading): { label: string; learners: number; average: number | null }[] {
  const wanted = new Set(reading.mentionedClasses.map(classKey));
  const levels = new Set(reading.mentionedLevels);
  return brief.classes.filter((cls) => {
    const key = classKey(cls.label);
    if (wanted.has(key)) return true;
    return [...levels].some((level) => key.startsWith(level));
  });
}

function outsideScope(brief: MbazaBrief, reading: MbazaReading): string[] {
  const known = new Set(brief.classes.map((cls) => classKey(cls.label)));
  const lines: string[] = [];
  for (const code of reading.mentionedClasses) {
    if (!known.has(classKey(code))) lines.push(`${code} is outside the records you are allowed to see.`);
  }
  for (const level of reading.mentionedLevels) {
    const any = [...known].some((key) => key.startsWith(level));
    if (!any) {
      const year = level.slice(1);
      lines.push(`Primary ${year} is outside the records you are allowed to see.`);
    }
  }
  for (const label of reading.mentionedSubjects) {
    const cue = SUBJECT_CUES.find((item) => item.label === label);
    const held = cue ? brief.subjects.some((subject) => cue.hint.test(subject.name)) : false;
    if (!held) lines.push(`${label} is not in the records you are allowed to see.`);
  }
  return lines;
}

/** Says what the passage asked that Mbaza will not do, then the figures the account may see. */
export function answerReading(
  reading: MbazaReading,
  brief: MbazaBrief,
  best: string | null,
  improved: string | null = null,
): string {
  const parts: string[] = [];
  if (reading.clipped) parts.push('I read the first part of that passage.');
  const outside = outsideScope(brief, reading);
  if (reading.declined.length || outside.length) {
    const refused = [
      reading.declined.length ? `I read the whole passage. I will not discuss ${joinPhrases(reading.declined)}.` : '',
      ...outside,
    ].filter(Boolean).join(' ');
    parts.push(`${refused} I stay on transcripts and performance for the records you are allowed to see.`);
  }
  if (reading.summary) {
    parts.push('The writing asks for a summary. In one sentence: transcripts and performance are the part I can speak about, and audit logs, finances, and admin access stay outside that.');
  }

  const covered = new Set<string>();
  if (reading.interests.includes('best_performer')) {
    parts.push(best ?? 'The best performer is read from the ranked transcripts you can see.');
  }
  if (reading.interests.includes('most_improved')) {
    parts.push(improved ?? 'Who improved most is read by comparing this term with the previous one, on the transcripts you can see.');
  }
  for (const topic of reading.interests) {
    if (topic === 'best_performer' || topic === 'most_improved' || topic === 'class_averages') continue;
    if (topic === 'weakest_subject' && brief.weakest?.name) covered.add(brief.weakest.name.toLowerCase());
    if (topic === 'strongest_subject' && brief.strongest?.name) covered.add(brief.strongest.name.toLowerCase());
    parts.push(answerTopic(topic, brief));
  }
  if (reading.interests.includes('class_averages')) parts.push(answerTopic('class_averages', brief));

  for (const label of reading.mentionedSubjects) {
    const cue = SUBJECT_CUES.find((item) => item.label === label);
    const subject = cue ? brief.subjects.find((item) => cue.hint.test(item.name)) : undefined;
    if (!subject || covered.has(subject.name.toLowerCase())) continue;
    const where = brief.scope === 'school' ? 'On the school transcripts' : 'In the records you can see';
    parts.push(`${where} for ${brief.term || 'this term'}, ${subject.name} is at ${pct(subject.performance)}.`);
  }

  const namedClasses = classesFor(brief, reading);
  const alreadyListed = reading.interests.includes('class_averages');
  if (!alreadyListed && namedClasses.length && brief.term) {
    const lines = namedClasses.map((cls) => `${cls.label}: ${cls.learners} learners, ${pct(cls.average)}`);
    parts.push(`For the classes you named, in the records you can see for ${brief.term}:\n${lines.join('\n')}`);
  }

  const answered = reading.interests.length > 0 || reading.summary || namedClasses.length > 0;
  if (!answered) parts.push(MBAZA_CAN);
  if (!parts.length) return `This passage does not ask for transcripts or performance. ${MBAZA_CAN}`;
  return parts.join('\n\n');
}

export function answerFromRecords(question: string, brief: MbazaBrief, best: string | null = null): string {
  const read = readQuestion(question);
  if ('greeting' in read) return read.greeting;
  if ('refusal' in read) return read.refusal;
  return answerReading(read.reading, brief, best);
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
