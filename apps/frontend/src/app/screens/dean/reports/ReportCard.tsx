import { Fragment } from "react";
import "../../../../styles/report-card.css";
import logoImg from "../../../../assets/images/official-logo.png";

export interface Cell { value: number | null; max: number | null; flags: { code: string; message: string }[] }
export interface SubjectLine {
  subject_id: number; name: string; code: string; max?: number | null;
  points?: Cell;
  core?: boolean;
  test_max?: number; exam_max?: number;
  test?: Cell; exam?: Cell;
  total?: number; total_max?: number; rank?: number | null;
  terms?: ({ test: number | null; exam: number | null; total: number } | null)[];
  annual_total?: number; annual_max?: number; percentage?: number | null;
}
export interface NurseryTerm {
  sequence: number; name: string; observation: string;
  ratings: Record<string, string | null>;
}
export interface ReportHeader {
  layout?: "french" | "english" | "nursery" | "term_card" | "annual";
  kind: string; kind_label: string;
  country?: string; ministry?: string; city?: string; district?: string; sector?: string;
  school?: string; phone?: string; email?: string;
  title?: string;
  academic_year: string;
  date?: string;
  year_label?: string; class_label?: string; level_label?: string; level_value?: string;
  name_label?: string; course_label?: string; period_label?: string;
  max_label?: string; points_label?: string; total_label?: string; percentage_label?: string;
  place_label?: string; parent_sign?: string; teacher_sign?: string; done_at?: string; date_label?: string;
  option?: string; term_label?: string; conduct_max?: number;
  head_teacher?: string;
  verdicts?: { value: string; label: string }[];
  term: { id: number; name: string; sequence?: number; status: string } | null;
  terms: { id: number; name: string; sequence: number; status: string }[];
  areas?: { code: string; title: string; subjects: { code: string; name: string }[] }[];
  class: { id: number; label: string; p_level: string; p_level_id: number; band: string | null };
  class_teacher: string | null;
  promotion?: boolean;
  streams?: string[];
}
export interface CardData {
  header: ReportHeader;
  student: { id: number; name: string; student_id_number: string | null };
  subjects: SubjectLine[];
  nursery?: { terms: NurseryTerm[]; decision: string | null } | null;
  conduct?: number | null;
  observation?: string | null;
  verdict?: string | null;
  term_positions?: (number | null)[] | null;
  term_percentages?: (number | null)[] | null;
  conducts?: (number | null)[] | null;
  observations?: (string | null)[] | null;
  total: number; max_total: number; percentage: number | null; position: number | null; class_size: number;
  flagged_count: number; flags: string[];
}

const RATING_CLASS: Record<string, string> = {
  excellent: "nu-excellent",
  tres_bon: "nu-tres",
  bon: "nu-bon",
  assez_bon: "nu-assez",
};

export const fmt = (n: number | null | undefined) => {
  if (n === null || n === undefined) return "";
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
};

const dmy = (iso?: string | null) => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
};

const pct1 = (n: number | null | undefined) => (n === null || n === undefined ? "" : `${n.toFixed(1)}%`);

/** A mark under half its maximum is underlined, as on the printed sheet. */
export function belowHalf(value: number | null | undefined, max: number | null | undefined) {
  if (value === null || value === undefined || max === null || max === undefined || !(max > 0)) return false;
  return value < max / 2;
}

export function ReportCard({ card, highlightFlags = false }: { card: CardData; highlightFlags?: boolean }) {
  if (card.header.layout === "nursery" || card.header.kind === "nursery") return <NurseryCard card={card} />;
  if (card.header.layout === "term_card" || card.header.kind === "end_of_term") return <TermReportCard card={card} highlightFlags={highlightFlags} />;
  if (card.header.layout === "annual" || card.header.kind === "end_of_year") return <AnnualReportCard card={card} />;
  return <MidtermCard card={card} highlightFlags={highlightFlags} />;
}

function SchoolHead({ card, right }: { card: CardData; right: string }) {
  const h = card.header;
  return (
    <header className="et-head">
      <div>
        <div>REPUBLIC OF RWANDA</div>
        <div>{h.school}</div>
        <div>{h.district}</div>
        <div>{h.phone}</div>
      </div>
      <img src={logoImg} alt="" className="et-logo" />
      <div className="et-right">
        <div>MINISTRY OF EDUCATION</div>
        <div>School Year: {h.academic_year}</div>
        <div>{right}</div>
      </div>
    </header>
  );
}

function TermReportCard({ card, highlightFlags }: { card: CardData; highlightFlags: boolean }) {
  const h = card.header;
  const mark = (c: Cell | undefined, max: number | null | undefined) => {
    const flagged = highlightFlags && !!c && c.flags.length > 0;
    const low = belowHalf(c?.value, max);
    const cls = [low ? "et-low" : "", flagged ? "rc-flag" : ""].filter(Boolean).join(" ");
    return <td className={cls || undefined} title={flagged ? c!.flags.map((f) => f.message).join("\n") : undefined}>{fmt(c?.value)}</td>;
  };
  return (
    <article className="report-card term-card">
      <SchoolHead card={card} right={h.term_label ?? h.term?.name ?? ""} />
      <h2 className="et-title">REPORT CARD</h2>
      <div className="et-meta">
        <div>Student Name: <b>{card.student.name}</b></div>
        <div>Class: <b>{h.class.label}</b></div>
        <div>ID No.: <b>{card.student.student_id_number || ""}</b></div>
        <div>N. Students: <b>{card.class_size}</b></div>
        <div>Conduct: <b>{card.conduct === null || card.conduct === undefined ? "" : fmt(card.conduct)}</b> out of {h.conduct_max ?? 40}</div>
      </div>
      <table className="et-table">
        <colgroup>
          <col className="et-col-name" />
          <col span={6} className="et-col-num" />
          <col className="et-col-rank" />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={2}>SUBJECTS</th>
            <th colSpan={3}>MAX POINT</th>
            <th colSpan={3}>O.P</th>
            <th rowSpan={2}>RANK</th>
          </tr>
          <tr>
            <th className="et-max">TEST</th><th className="et-max">EX</th><th className="et-max">TOT</th>
            <th>TEST</th><th>EX</th><th>TOT</th>
          </tr>
        </thead>
        <tbody>
          {card.subjects.map((s) => {
            const totalMax = (s.test_max ?? 0) + (s.exam_max ?? 0);
            return (
              <tr key={s.code}>
                <td className="et-name" title={s.name}>{s.name}</td>
                <td className="et-max">{fmt(s.test_max)}</td>
                <td className="et-max">{fmt(s.exam_max)}</td>
                <td className="et-max">{fmt(totalMax)}</td>
                {mark(s.test, s.test_max)}
                {mark(s.exam, s.exam_max)}
                <td className={belowHalf(s.total, totalMax) ? "et-low" : undefined}>{fmt(s.total)}</td>
                <td>{s.rank ?? ""}</td>
              </tr>
            );
          })}
          <tr className="et-foot">
            <td>Total</td>
            <td className="et-max">{fmt(card.subjects.reduce((n, s) => n + (s.test_max ?? 0), 0))}</td>
            <td className="et-max">{fmt(card.subjects.reduce((n, s) => n + (s.exam_max ?? 0), 0))}</td>
            <td className="et-max">{fmt(card.max_total)}</td>
            <td>{fmt(card.subjects.reduce((n, s) => n + (s.test?.value ?? 0), 0))}</td>
            <td>{fmt(card.subjects.reduce((n, s) => n + (s.exam?.value ?? 0), 0))}</td>
            <td>{fmt(card.total)}</td>
            <td />
          </tr>
          <tr className="et-foot">
            <td>Average</td>
            <td colSpan={3}>{pct1(card.percentage)}</td>
            <td>Rank</td>
            <td colSpan={3}>{card.position ?? ""} out of {card.class_size}</td>
          </tr>
        </tbody>
      </table>
      <table className="et-sign">
        <tbody>
          <tr>
            <td rowSpan={2}><b>Observations</b><div>{card.observation || ""}</div></td>
            <td>Teacher Signature</td>
          </tr>
          <tr><td>Parent Signature</td></tr>
        </tbody>
      </table>
    </article>
  );
}

function sumOf(rows: SubjectLine[], pick: (s: SubjectLine) => number | null | undefined) {
  let total = 0;
  let any = false;
  for (const row of rows) {
    const value = pick(row);
    if (value === null || value === undefined) continue;
    total += value;
    any = true;
  }
  return any ? total : null;
}

function AnnualReportCard({ card }: { card: CardData }) {
  const h = card.header;
  const coreRows = card.subjects.filter((s) => s.core !== false);
  const otherRows = card.subjects.filter((s) => s.core === false);
  const rows = card.subjects;
  const cell = (n: number | null | undefined, max?: number | null) => {
    if (n === null || n === undefined) return "—";
    return <span className={belowHalf(n, max) ? "et-low" : undefined}>{fmt(n)}</span>;
  };
  const block = (title: string, lines: SubjectLine[]) => (
    <>
      <tr className="et-group"><td colSpan={17}>{title}</td></tr>
      {lines.map((s) => {
        const termMax = (s.test_max ?? 0) + (s.exam_max ?? 0);
        return (
          <tr key={s.code}>
            <td className="et-name" title={s.name}>{s.name}</td>
            <td className="et-max">{fmt(s.test_max)}</td>
            <td className="et-max">{fmt(s.exam_max)}</td>
            <td className="et-max">{fmt(termMax)}</td>
            {[0, 1, 2].map((i) => {
              const term = s.terms?.[i];
              return (
                <Fragment key={i}>
                  <td>{cell(term?.test, s.test_max)}</td>
                  <td>{cell(term?.exam, s.exam_max)}</td>
                  <td>{cell(term?.total, termMax)}</td>
                </Fragment>
              );
            })}
            <td className="et-max">{fmt(s.annual_max)}</td>
            <td>{cell(s.annual_total, s.annual_max)}</td>
            <td className={belowHalf(s.percentage, 100) ? "et-low" : undefined}>{pct1(s.percentage)}</td>
            <td>—</td>
          </tr>
        );
      })}
    </>
  );
  const positions = card.term_positions ?? [null, null, null];
  const percents = card.term_percentages ?? [null, null, null];
  const conducts = card.conducts ?? [null, null, null];
  const notes = card.observations ?? ["", "", ""];
  const testMax = sumOf(rows, (s) => s.test_max);
  const examMax = sumOf(rows, (s) => s.exam_max);
  return (
    <article className="report-card annual-card">
      <SchoolHead card={card} right="" />
      <h2 className="et-title">PROGRESSIVE SCHOOL REPORT</h2>
      <div className="et-meta">
        <div>Student's name: <b>{card.student.name}</b></div>
        <div>School Year: <b>{h.academic_year}</b></div>
        <div>Student's number: <b>{card.student.student_id_number || ""}</b></div>
        <div>Class: <b>{h.class.label}</b></div>
        <div>Option: <b>{h.option}</b></div>
      </div>
      <table className="et-table et-annual">
        <colgroup>
          <col className="et-col-name" />
          <col span={16} className="et-col-num" />
        </colgroup>
        <thead>
          <tr>
            <th rowSpan={3}>Subjects</th>
            <th colSpan={3}>MAX POINTS</th>
            <th colSpan={3}>1st TERM</th>
            <th colSpan={3}>2nd TERM</th>
            <th colSpan={3}>3rd TERM</th>
            <th colSpan={3}>ANNUAL POINTS</th>
            <th rowSpan={2}>2nd SITTING</th>
          </tr>
          <tr>
            <th rowSpan={2} className="et-max">TEST</th>
            <th rowSpan={2} className="et-max">EX</th>
            <th rowSpan={2} className="et-max">TOT</th>
            <th colSpan={3}>O.P.</th>
            <th colSpan={3}>O.P.</th>
            <th colSpan={3}>O.P.</th>
            <th colSpan={2}>TOT</th>
            <th rowSpan={2}>%</th>
          </tr>
          <tr>
            <th>TEST</th><th>EX</th><th>TOT</th>
            <th>TEST</th><th>EX</th><th>TOT</th>
            <th>TEST</th><th>EX</th><th>TOT</th>
            <th className="et-max">MAX</th>
            <th>O.P.</th>
            <th>%</th>
          </tr>
        </thead>
        <tbody>
          {block("Core Subjects", coreRows)}
          {otherRows.length > 0 && block("Non-Examinable Subjects", otherRows)}
          <tr className="et-foot">
            <td>TOTAL</td>
            <td className="et-max">{fmt(testMax)}</td>
            <td className="et-max">{fmt(examMax)}</td>
            <td className="et-max">{fmt((testMax ?? 0) + (examMax ?? 0))}</td>
            {[0, 1, 2].map((i) => (
              <Fragment key={i}>
                <td>{fmt(sumOf(rows, (s) => s.terms?.[i]?.test))}</td>
                <td>{fmt(sumOf(rows, (s) => s.terms?.[i]?.exam))}</td>
                <td>{fmt(sumOf(rows, (s) => s.terms?.[i]?.total))}</td>
              </Fragment>
            ))}
            <td className="et-max">{fmt(card.max_total)}</td>
            <td>{fmt(card.total)}</td>
            <td className={belowHalf(card.percentage, 100) ? "et-low" : undefined}>{pct1(card.percentage)}</td>
            <td />
          </tr>
          <tr className="et-foot">
            <td>%</td>
            <td colSpan={3} />
            {[0, 1, 2].map((i) => (
              <td key={i} colSpan={3} className={belowHalf(percents[i], 100) ? "et-low" : undefined}>
                {percents[i] === null || percents[i] === undefined ? "" : pct1(percents[i])}
              </td>
            ))}
            <td colSpan={3} className={belowHalf(card.percentage, 100) ? "et-low" : undefined}>{pct1(card.percentage)}</td>
            <td />
          </tr>
          <tr className="et-foot">
            <td>Position</td>
            <td colSpan={3} />
            {[0, 1, 2].map((i) => (
              <td key={i} colSpan={3}>{positions[i] ? `${positions[i]} / ${card.class_size}` : ""}</td>
            ))}
            <td colSpan={3}>{card.position ? `${card.position} / ${card.class_size}` : ""}</td>
            <td />
          </tr>
          {["Teacher's signature", "Parent's signature"].map((label) => (
            <tr key={label} className="et-sign-row">
              <td className="et-name">{label}</td>
              {Array.from({ length: 16 }, (_, i) => <td key={i} />)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="et-annual-foot">
        <div>
          <b>VERDICT OF THE JURY</b>
          <ul>
            {(h.verdicts ?? []).map((v) => (
              <li key={v.value} className={card.verdict === v.value ? "et-chosen" : undefined}>{v.label}</li>
            ))}
          </ul>
          <b>OBSERVATIONS</b>
          {["1st Term", "2nd Term", "3rd Term"].map((label, i) => (
            <div key={label}>{label}: {notes[i] || ""}</div>
          ))}
        </div>
        <div>
          <b>CONDUCT</b>
          {["1st Term", "2nd Term", "3rd Term"].map((label, i) => (
            <div key={label}>{label}: {conducts[i] === null || conducts[i] === undefined ? "" : `${fmt(conducts[i])} out of ${h.conduct_max ?? 40}`}</div>
          ))}
          <div className="et-head-sign">Headmaster/Headmistress<br />{h.head_teacher}</div>
        </div>
      </div>
    </article>
  );
}

function MidtermCard({ card, highlightFlags }: { card: CardData; highlightFlags: boolean }) {
  const h = card.header;
  const value = (c: Cell | undefined, max: number | null | undefined) => {
    const flagged = highlightFlags && !!c && c.flags.length > 0;
    const low = belowHalf(c?.value, max);
    return (
      <td className={`rc-v${low ? " et-low" : ""}${flagged ? " rc-flag" : ""}`} title={flagged ? c!.flags.map((f) => f.message).join("\n") : undefined}>
        {fmt(c?.value)}
      </td>
    );
  };
  return (
    <article className="report-card">
      <header className="rc-head">
        <div className="rc-left">
          <div>{h.country}</div>
          <div>{h.ministry}</div>
          <div>{h.city}</div>
          <div>{h.district}</div>
          <div>{h.sector}</div>
          <div>{h.school}</div>
          <div>TEL: {h.phone}</div>
          <div>EMAIL: {h.email}</div>
        </div>
        <div className="rc-right">
          <div>{h.year_label} {h.academic_year}</div>
          <div className="rc-pair"><span>{h.class_label}</span><span>{h.class.label}</span></div>
          <div className="rc-pair"><span>{h.level_label}</span><span>{h.level_value}</span></div>
        </div>
      </header>
      <div className="rc-title"><span>{h.title}</span></div>
      <div className="rc-name">
        <span className="rc-name-label">{h.name_label}</span>
        <span className="rc-name-value">{card.student.name}</span>
      </div>
      <table className="rc-table rc-mid">
        <colgroup>
          <col style={{ width: "46%" }} />
          <col style={{ width: "27%" }} />
          <col style={{ width: "27%" }} />
        </colgroup>
        <thead>
          <tr>
            <th className="rc-course">{h.course_label}</th>
            <th colSpan={2}>{h.period_label}</th>
          </tr>
          <tr>
            <th />
            <th className="rc-max">{h.max_label}</th>
            <th>{h.points_label}</th>
          </tr>
        </thead>
        <tbody>
          {card.subjects.map((s) => (
            <tr key={s.subject_id}>
              <td className="rc-course">{s.name}</td>
              <td className="rc-max">{fmt(s.max)}</td>
              {value(s.points, s.max)}
            </tr>
          ))}
          <tr className="rc-foot">
            <td className="rc-course">{h.total_label}</td>
            <td className="rc-max">{fmt(card.max_total)}</td>
            <td className="rc-v">{fmt(card.total)}</td>
          </tr>
          <tr className="rc-foot">
            <td className="rc-course">{h.percentage_label}</td>
            <td className="rc-right-num" colSpan={2}>{card.percentage === null ? "" : `${card.percentage.toFixed(2)}%`}</td>
          </tr>
          <tr className="rc-foot">
            <td className="rc-course">{h.place_label}</td>
            <td className="rc-v">{card.position ?? ""}</td>
            <td className="rc-v">{card.class_size}</td>
          </tr>
          <tr className="rc-sign"><td className="rc-course">{h.parent_sign}</td><td colSpan={2} /></tr>
          <tr className="rc-sign"><td className="rc-course">{h.teacher_sign}</td><td colSpan={2} /></tr>
          <tr className="rc-sign">
            <td className="rc-course">{h.done_at}</td>
            <td colSpan={2}>{h.date_label} {dmy(h.date)}</td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}

const DECISIONS = [
  ["promu", "L'ELEVE EST PROMU"],
  ["redoublement", "L'ELEVE EST ADMIS AU REDOUBLEMENT"],
  ["renvoye", "L'ELEVE EST RENVOYE"],
] as const;
const NURSERY_KEY = [
  ["excellent", "EXCELLENT"],
  ["tres_bon", "TRES BON"],
  ["bon", "BON"],
  ["assez_bon", "ASSEZ BON"],
] as const;

function trimestreLabel(sequence: number) {
  if (sequence === 1) return <>1<sup>er</sup> Trimestre</>;
  return <>{sequence}<sup>ème</sup> Trimestre</>;
}

function NurseryCard({ card }: { card: CardData }) {
  const h = card.header;
  const areas = h.areas ?? [];
  const terms = [...(card.nursery?.terms ?? [])].sort((a, b) => a.sequence - b.sequence);
  const rows = areas.flatMap((area) => [
    { kind: "area" as const, key: area.code, title: area.title },
    ...area.subjects.map((s) => ({ kind: "subject" as const, key: s.code, code: s.code, name: s.name })),
  ]);
  const rating = (sequence: number, code: string) =>
    terms.find((t) => t.sequence === sequence)?.ratings?.[code] ?? null;

  return (
    <article className="report-card nursery-card">
      <header className="nu-head">
        <div>
          <div>REPUBLIQUE DU RWANDA</div>
          <div>MINISTERE DE L'EDUCATION</div>
          <div>VILLE DE KIGALI</div>
          <div>DISTRICT DE NYARUGENGE</div>
          <div>SECTEUR DE NYAMIRAMBO</div>
          <div>JERICHO SCHOOL</div>
          <div>TEL: {h.phone}</div>
          <div>Email: {h.email}</div>
        </div>
        <div className="nu-id">
          <div>ANNEE SCOLAIRE: {h.academic_year}</div>
          <div className="nu-banner">{h.title}</div>
          <div className="nu-line"><span>NOM:</span><b>{card.student.name}</b></div>
          <div className="nu-line"><span>CLASSE:</span><b>{h.class.label}</b></div>
        </div>
      </header>

      <table className={terms.length === 1 ? "nu-table nu-one" : "nu-table"}>
        <colgroup>
          <col className="nu-col-course" />
          {terms.map((term) => <col key={term.sequence} className="nu-col-term" />)}
          <col className="nu-col-obs" />
        </colgroup>
        <thead>
          <tr>
            <th>COURS</th>
            {terms.map((term) => <th key={term.sequence}>{trimestreLabel(term.sequence)}</th>)}
            <th>OBSERVATION</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.key} className={row.kind === "area" ? "nu-area" : undefined}>
              {row.kind === "area" ? (
                <td colSpan={1 + terms.length}>{row.title}</td>
              ) : (
                <>
                  <td className="nu-course">{row.name}</td>
                  {terms.map((term) => {
                    const mark = rating(term.sequence, row.code);
                    return <td key={term.sequence} className={mark ? RATING_CLASS[mark] : undefined} />;
                  })}
                </>
              )}
              {index === 0 && (
                <td className="nu-obs" rowSpan={rows.length}>
                  {terms.map((term) => (
                    <div key={term.sequence} className="nu-obs-block">
                      <div>{trimestreLabel(term.sequence)}</div>
                      <div className="nu-obs-text">{term.observation}</div>
                    </div>
                  ))}
                </td>
              )}
            </tr>
          ))}
          <tr className="nu-key">
            <td>EXPLICATION</td>
            <td colSpan={terms.length + 1}>
              <div className="nu-legend">
                {NURSERY_KEY.map(([value, label]) => (
                  <span key={value} className="nu-chip"><span className={`nu-dot ${RATING_CLASS[value]}`} />{label}</span>
                ))}
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      <footer className="nu-foot">
        <div>
          <div className="nu-delib">DELIBERATION:</div>
          {DECISIONS.map(([value, label]) => (
            <div key={value} className={card.nursery?.decision === value ? "nu-chosen" : undefined}>{label}</div>
          ))}
        </div>
        <div className="nu-signs">
          <div>SIGNATURE DU TITULAIRE</div>
          <div>SIGNATURE DES PARENTS</div>
          <div>DATE: {dmy(h.date)}</div>
        </div>
      </footer>
    </article>
  );
}
