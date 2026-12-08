import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { api } from "../../lib/api";
import { ErrorState, Loading } from "./academic";

const NAVY = "#001F5B";
const MAROON = "#800020";
const GOLD = "#C9A84C";

interface Pupil {
  pupil_id: number;
  name: string;
  class_label: string;
  level: string;
  percent: number;
  rank: number;
  basis_label: string;
  courses: number;
}
interface PlaceBand {
  key: string;
  label: string;
  count: number;
  share: number;
  pupils: Pupil[];
}
interface ChangePupil {
  pupil_id: number;
  name: string;
  class_label: string;
  previous: number;
  current: number;
  change: number;
}
interface CoursePoint {
  key: string;
  name: string;
  percent: number;
  pupils: number;
  mixed: boolean;
  below_scope: boolean;
}
interface AssessmentPoint { key: string; label: string; percent: number; pupils: number }
interface Slice { label: string; from: number | null; to: number | null; change: number | null; pupils: number }
interface Insights {
  academic_year: { id: number; name: string } | null;
  term: { id: number; name: string } | null;
  scope: "school" | "teacher";
  focus: string;
  focus_kind: "school" | "level" | "class";
  limited: boolean;
  nursery_note: boolean;
  options: {
    levels: { key: string; label: string }[];
    classes: { id: number; label: string; level: string }[];
  };
  reading: string;
  headline: {
    learners: number;
    average: number | null;
    basis_label: string | null;
    previous_average: number | null;
    change: number | null;
    paired: number;
  };
  best: Pupil[];
  places: PlaceBand[];
  improved: ChangePupil[];
  slipping: ChangePupil[];
  courses: CoursePoint[];
  assessments: AssessmentPoint[];
  cat_vs_exam: {
    cat: number;
    exam: number;
    gap: number;
    exam_label: string;
    courses: { name: string; cat: number; exam: number; gap: number; pupils: number }[];
  } | null;
  terms_compared: {
    from: { name: string; average: number | null; learners: number; basis_label: string | null };
    to: { name: string; average: number | null; learners: number; basis_label: string | null };
    paired: number;
    change: number | null;
    caution: string | null;
    by_class: Slice[];
    by_level: Slice[];
    by_course: Slice[];
  } | null;
  year: { name: string; average: number; learners: number }[];
}

function pct(value: number | null | undefined) {
  return value == null ? "—" : `${value}%`;
}

function signed(value: number | null) {
  if (value == null) return "—";
  if (value > 0) return `+${value}`;
  return String(value);
}

function changeColor(value: number | null) {
  if (value == null || Math.abs(value) < 1) return "var(--mid-gray)";
  return value > 0 ? "var(--success-green)" : "var(--danger-red)";
}

function Panel({ id, title, note, children }: { id?: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section id={id} className="space-y-3 scroll-mt-24">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>{title}</h2>
        {note && <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>{note}</p>}
      </div>
      {children}
    </section>
  );
}

function ChartFrame({ children, height }: { children: ReactNode; height: number }) {
  return (
    <div className="bg-white rounded-2xl border p-3 sm:p-4" style={{ borderColor: "var(--border)" }}>
      <div className="w-full" style={{ height }}>{children}</div>
    </div>
  );
}

function Tip({ active, payload, label }: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-white px-3 py-2 text-xs shadow-md" style={{ borderColor: "var(--border)" }}>
      <div className="font-medium mb-1" style={{ color: "var(--dark-gray)" }}>{label}</div>
      {payload.map((item) => (
        <div key={item.name} className="flex justify-between gap-4">
          <span style={{ color: item.color }}>{item.name}</span>
          <span className="tabular-nums">{item.value == null ? "—" : `${item.value}%`}</span>
        </div>
      ))}
    </div>
  );
}

function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
      <table className="w-full text-sm min-w-[640px]">
        <thead>
          <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
            {headers.map((header) => (
              <th key={header} className={`px-3 py-3 font-medium ${header === "Pupil" || header === "Course" || header === "Assessment" || header === "Class" || header === "Level" ? "text-left" : "text-right"}`}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <tr className="border-t" style={{ borderColor: "var(--border)" }}>{children}</tr>;
}

const cell = "px-3 py-2";
const num = "px-3 py-2 text-right tabular-nums";

export function AcademicInsights({ termId }: { termId: string }) {
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [level, setLevel] = useState("all");
  const [classId, setClassId] = useState("all");

  const load = useCallback(async () => {
    if (!termId) return;
    setLoading(true);
    setError(null);
    const q = new URLSearchParams({ term_id: termId });
    if (level !== "all") q.set("level", level);
    if (classId !== "all") q.set("class_id", classId);
    try {
      setData(await api.get<Insights>(`/api/v1/academics/summaries/insights?${q}`));
    } catch (e: any) {
      setError(e?.message ?? "Could not load the academic reading");
    } finally {
      setLoading(false);
    }
  }, [termId, level, classId]);

  useEffect(() => { load(); }, [load]);

  const classOptions = useMemo(
    () => (data?.options.classes ?? []).filter((cls) => level === "all" || cls.level === level),
    [data, level],
  );

  if (!termId) return null;
  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <Loading />;

  const showClass = data.focus_kind !== "class";
  const bestChart = [...data.best].slice(0, 8).reverse();
  const termChart = data.terms_compared
    ? (data.focus_kind === "class" ? data.terms_compared.by_course : data.focus_kind === "level" ? data.terms_compared.by_class : data.terms_compared.by_level)
    : [];
  const termChartLabel = data.focus_kind === "class" ? "Courses" : data.focus_kind === "level" ? "Classes" : "Primary levels";

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end gap-3 justify-between">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
              Academic reading
            </h2>
            <p className="text-sm mt-1 max-w-2xl" style={{ color: "var(--dark-gray)" }}>{data.reading}</p>
            {data.nursery_note && (
              <p className="text-xs mt-2" style={{ color: "var(--mid-gray)" }}>
                Nursery classes are not in these percentages. Their reports use colours.
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
              Level
              <select
                aria-label="Level"
                className="mt-1 block w-full sm:w-44 border rounded-md px-2 py-2 bg-white"
                style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                value={level}
                onChange={(e) => { setLevel(e.target.value); setClassId("all"); }}
              >
                <option value="all">{data.scope === "teacher" ? "Your classes" : "Whole school"}</option>
                {data.options.levels.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
              </select>
            </label>
            <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
              Class
              <select
                aria-label="Class"
                className="mt-1 block w-full sm:w-44 border rounded-md px-2 py-2 bg-white"
                style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                value={classOptions.some((cls) => String(cls.id) === classId) ? classId : "all"}
                onChange={(e) => setClassId(e.target.value)}
              >
                <option value="all">All classes</option>
                {classOptions.map((cls) => <option key={cls.id} value={String(cls.id)}>{cls.label}</option>)}
              </select>
            </label>
          </div>
        </div>
        {error && <ErrorState message={error} onRetry={load} />}
        {loading && <p className="text-xs" style={{ color: "var(--mid-gray)" }}>Updating the reading…</p>}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Pupils with a mark" value={String(data.headline.learners)} />
          <Stat label="Average" value={pct(data.headline.average)} detail={data.headline.basis_label} />
          <Stat label="Since the previous term" value={signed(data.headline.change)} tone={changeColor(data.headline.change)} detail={data.headline.paired ? `${data.headline.paired} pupils in both` : undefined} />
          <Stat label="In the first five places" value={String(data.places.find((band) => band.key === "1_5")?.count ?? 0)} />
        </div>
      </section>

      {data.headline.learners > 0 && (
        <div className="flex flex-wrap gap-2">
          {[
            ["best", "Best"],
            ["places", "Places"],
            ["improved", "Improved"],
            ["compare", "CAT and exam"],
            ["terms", "Terms"],
            ["weak", "Weak spots"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="px-3 py-1.5 rounded-full text-sm border bg-white"
              style={{ borderColor: "var(--border)", color: "var(--navy-blue)" }}
              onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <Panel id="best" title="Best performers" note="The highest percentages in this group. A shared percentage shares the place.">
        {data.best.length === 0 ? <Empty>No pupil has a mark in this group yet.</Empty> : (
          <>
            <ChartFrame height={Math.max(220, bestChart.length * 36)}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bestChart} layout="vertical" margin={{ left: 8, right: 16, top: 8 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" />
                  <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
                  <YAxis type="category" dataKey="name" width={120} tickLine={false} axisLine={false} />
                  <Tooltip content={<Tip />} />
                  <Bar dataKey="percent" name="Percentage" fill={NAVY} radius={4} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
            <Table headers={showClass ? ["Place", "Pupil", "Class", "Percentage", "Marks used"] : ["Place", "Pupil", "Percentage", "Marks used"]}>
              {data.best.map((pupil) => (
                <Row key={pupil.pupil_id}>
                  <td className={num}>{pupil.rank}</td>
                  <td className={`${cell} font-medium`} style={{ color: "var(--dark-gray)" }}>{pupil.name}</td>
                  {showClass && <td className={cell}>{pupil.class_label}</td>}
                  <td className={`${num} font-semibold`}>{pct(pupil.percent)}</td>
                  <td className={num}>{pupil.basis_label}</td>
                </Row>
              ))}
            </Table>
          </>
        )}
      </Panel>

      <Panel id="places" title="Places: 1–5, 6–10, and 11 to last" note="Place 5 stays in the first group, so the next group starts at 6. The last group runs to the end of this list.">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {data.places.map((band) => (
            <div key={band.key} className="bg-white rounded-2xl border p-4" style={{ borderColor: "var(--border)" }}>
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--maroon)" }}>{band.label}</div>
              <div className="text-3xl font-semibold mt-1" style={{ color: "var(--navy-blue)" }}>{band.count}</div>
              <div className="text-xs mb-3" style={{ color: "var(--mid-gray)" }}>{band.share}% of this group</div>
              {band.pupils.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--mid-gray)" }}>None</p>
              ) : (
                <ul className={`space-y-1 text-sm ${band.key === "11_last" ? "max-h-64 overflow-y-auto" : ""}`}>
                  {band.pupils.map((pupil) => (
                    <li key={pupil.pupil_id} className="flex justify-between gap-3">
                      <span style={{ color: "var(--dark-gray)" }}>{pupil.rank}. {pupil.name}{showClass ? ` · ${pupil.class_label}` : ""}</span>
                      <span className="tabular-nums" style={{ color: "var(--mid-gray)" }}>{pct(pupil.percent)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </Panel>

      <Panel id="improved" title="Most improved, and who has fallen back" note="A pupil is listed only when both terms use the same kind of mark, and the move is at least one point.">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <ChangeList title="Gained ground" rows={data.improved} empty="Nobody gained a full point on the same kind of mark." showClass={showClass} />
          <ChangeList title="Fallen back" rows={data.slipping} empty="Nobody dropped a full point on the same kind of mark." showClass={showClass} />
        </div>
      </Panel>

      <Panel id="compare" title="CAT against the exam" note="CAT is quizzes and homework added together. The exam is the class exam when it has been marked, otherwise the end-of-term exam. A negative gap means the exam sits below the classwork.">
        {!data.cat_vs_exam ? <Empty>CAT and an exam are not both marked for this group yet.</Empty> : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="CAT" value={pct(data.cat_vs_exam.cat)} />
              <Stat label={data.cat_vs_exam.exam_label} value={pct(data.cat_vs_exam.exam)} />
              <Stat label="Gap" value={signed(data.cat_vs_exam.gap)} tone={changeColor(data.cat_vs_exam.gap)} />
            </div>
            {data.cat_vs_exam.courses.length > 0 && (
              <ChartFrame height={Math.max(260, data.cat_vs_exam.courses.length * 48)}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.cat_vs_exam.courses} layout="vertical" margin={{ left: 8, right: 16, top: 8 }}>
                    <CartesianGrid horizontal={false} stroke="var(--border)" />
                    <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
                    <YAxis type="category" dataKey="name" width={120} tickLine={false} axisLine={false} />
                    <Tooltip content={<Tip />} />
                    <Legend />
                    <Bar dataKey="cat" name="CAT" fill={NAVY} radius={3} barSize={10} />
                    <Bar dataKey="exam" name={data.cat_vs_exam.exam_label} fill={MAROON} radius={3} barSize={10} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartFrame>
            )}
          </>
        )}
      </Panel>

      <Panel id="terms" title="This term against the one before" note="The change uses pupils who have the same kind of mark in both terms. From Term 2 the previous term is Term 1. In Term 3 the year is on the chart as well.">
        {!data.terms_compared ? <Empty>The comparison opens once a previous term has marks.</Empty> : (
          <>
            {data.terms_compared.caution && (
              <p className="text-sm rounded-xl border p-3" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}>{data.terms_compared.caution}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Stat label={data.terms_compared.from.name} value={pct(data.terms_compared.from.average)} detail={data.terms_compared.from.basis_label} />
              <Stat label={data.terms_compared.to.name} value={pct(data.terms_compared.to.average)} detail={data.terms_compared.to.basis_label} />
              <Stat label="Change for pupils in both" value={signed(data.terms_compared.change)} tone={changeColor(data.terms_compared.change)} />
            </div>
            {termChart.length > 0 && (
              <ChartFrame height={320}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={termChart} margin={{ left: 0, right: 8, top: 8, bottom: 8 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} angle={termChart.length > 6 ? -35 : 0} textAnchor={termChart.length > 6 ? "end" : "middle"} height={termChart.length > 6 ? 70 : 30} />
                    <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={36} unit="%" />
                    <Tooltip content={<Tip />} />
                    <Legend />
                    <Bar dataKey="from" name={data.terms_compared.from.name} fill={GOLD} radius={3} />
                    <Bar dataKey="to" name={data.terms_compared.to.name} fill={NAVY} radius={3} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartFrame>
            )}
            <p className="text-xs" style={{ color: "var(--mid-gray)" }}>{termChartLabel}. A bar is everyone with a mark in that term.</p>
          </>
        )}
        {data.year.length >= 2 && (
          <>
          <p className="text-sm font-medium" style={{ color: "var(--dark-gray)" }}>The year so far</p>
          <ChartFrame height={260}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.year} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={36} unit="%" />
                <Tooltip content={<Tip />} />
                <Bar dataKey="average" name="Year so far" fill={MAROON} radius={4} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </ChartFrame>
          </>
        )}
      </Panel>

      <Panel id="weak" title="Weak spots" note="Courses first, then the kind of assessment. A course in maroon is under 50%, or at least eight points under the group average.">
        {data.courses.length === 0 ? <Empty>No course has a mark in this group yet.</Empty> : (
          <>
            <ChartFrame height={Math.max(220, data.courses.length * 36)}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...data.courses].reverse()} layout="vertical" margin={{ left: 8, right: 16, top: 8 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" />
                  <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
                  <YAxis type="category" dataKey="name" width={130} tickLine={false} axisLine={false} />
                  <Tooltip content={<Tip />} />
                  <Bar dataKey="percent" name="Course" radius={4} barSize={14}>
                    {[...data.courses].reverse().map((course) => (
                      <Cell key={course.key} fill={course.below_scope || course.percent < 50 ? MAROON : NAVY} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
            <Table headers={["Course", "Pupils", "Percentage"]}>
              {data.courses.map((course) => (
                <Row key={course.key}>
                  <td className={`${cell} font-medium`} style={{ color: course.below_scope ? "var(--maroon)" : "var(--dark-gray)" }}>
                    {course.name}{course.mixed ? " · mixed marks" : ""}
                  </td>
                  <td className={num}>{course.pupils}</td>
                  <td className={`${num} font-semibold`}>{pct(course.percent)}</td>
                </Row>
              ))}
            </Table>
          </>
        )}
        {data.assessments.length > 0 && (
          <>
            <ChartFrame height={Math.max(220, data.assessments.length * 40)}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[...data.assessments].reverse()} layout="vertical" margin={{ left: 8, right: 16, top: 8 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" />
                  <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
                  <YAxis type="category" dataKey="label" width={140} tickLine={false} axisLine={false} />
                  <Tooltip content={<Tip />} />
                  <Bar dataKey="percent" name="Assessment" fill={NAVY} radius={4} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </ChartFrame>
            <Table headers={["Assessment", "Pupils", "Percentage"]}>
              {data.assessments.map((item) => (
                <Row key={item.key}>
                  <td className={`${cell} font-medium`} style={{ color: "var(--dark-gray)" }}>{item.label}</td>
                  <td className={num}>{item.pupils}</td>
                  <td className={`${num} font-semibold`}>{pct(item.percent)}</td>
                </Row>
              ))}
            </Table>
          </>
        )}
      </Panel>
    </div>
  );
}

function Stat({ label, value, detail, tone }: { label: string; value: string; detail?: string | null; tone?: string }) {
  return (
    <div className="bg-white rounded-2xl border p-4" style={{ borderColor: "var(--border)" }}>
      <div className="text-xs" style={{ color: "var(--mid-gray)" }}>{label}</div>
      <div className="text-2xl font-semibold mt-1 tabular-nums" style={{ color: tone ?? "var(--navy-blue)" }}>{value}</div>
      {detail && <div className="text-xs mt-1" style={{ color: "var(--mid-gray)" }}>{detail}</div>}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm rounded-xl border p-4 bg-white" style={{ borderColor: "var(--border)", color: "var(--mid-gray)" }}>{children}</p>;
}

function ChangeList({ title, rows, empty, showClass }: { title: string; rows: ChangePupil[]; empty: string; showClass: boolean }) {
  return (
    <div className="bg-white rounded-2xl border overflow-hidden" style={{ borderColor: "var(--border)" }}>
      <div className="px-3 py-3 text-sm font-semibold" style={{ color: "var(--navy-blue)" }}>{title}</div>
      {rows.length === 0 ? (
        <p className="px-3 pb-4 text-sm" style={{ color: "var(--mid-gray)" }}>{empty}</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map((row) => (
              <tr key={row.pupil_id} className="border-t" style={{ borderColor: "var(--border)" }}>
                <td className="px-3 py-2" style={{ color: "var(--dark-gray)" }}>
                  <div className="font-medium">{row.name}</div>
                  {showClass && <div className="text-xs" style={{ color: "var(--mid-gray)" }}>{row.class_label}</div>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--mid-gray)" }}>{row.previous}% → {row.current}%</td>
                <td className="px-3 py-2 text-right tabular-nums font-semibold" style={{ color: changeColor(row.change) }}>{signed(row.change)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
