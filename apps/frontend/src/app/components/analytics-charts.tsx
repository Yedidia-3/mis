import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { api } from "../../lib/api";
import { ErrorState, Loading } from "./academic";

const BAND_COLORS = ["#800020", "#C46B4A", "#C9A84C", "#7A8FBF", "#001F5B", "#1F7A4D"];

const SCALE_COLORS: Record<string, string> = {
  quiz: "#001F5B",
  homework: "#800020",
  exam: "#C9A84C",
  midterm: "#2F6F4E",
  final: "#5C4B8A",
};

interface BandRow { grade: string; bands: Record<string, number> }
interface Band { key: string; label: string }

function ChartCard({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border p-3 sm:p-4" style={{ borderColor: "var(--border)" }}>
      <h3 className="text-sm font-semibold" style={{ color: "var(--dark-gray)" }}>{title}</h3>
      {note && <p className="text-xs mt-1 mb-3" style={{ color: "var(--mid-gray)" }}>{note}</p>}
      {!note && <div className="mb-3" />}
      {children}
    </div>
  );
}

function Tip({ active, payload, label, unit = "%" }: {
  active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string; unit?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-white px-3 py-2 text-xs shadow-md" style={{ borderColor: "var(--border)" }}>
      <div className="font-medium mb-1" style={{ color: "var(--dark-gray)" }}>{label}</div>
      {payload.map((item) => (
        <div key={item.name} className="flex justify-between gap-4">
          <span style={{ color: item.color }}>{item.name}</span>
          <span className="tabular-nums">{item.value == null ? "—" : `${item.value}${unit}`}</span>
        </div>
      ))}
    </div>
  );
}

function shortBand(label: string) {
  if (label.toLowerCase().startsWith("below")) return "Below 50";
  return label.replace(".99%", "").replace("%", "");
}

export function BandChart({ bands, rows }: { bands: Band[]; rows: BandRow[] }) {
  const data = rows.map((row) => {
    const point: Record<string, string | number> = { grade: row.grade };
    for (const band of bands) point[band.key] = row.bands[band.key] ?? 0;
    return point;
  });
  if (!data.length) return null;
  return (
    <ChartCard title="Learners in each band" note="How many pupils in each grade fall into each percentage band.">
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="grade" tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
            <Tooltip content={<Tip unit="" />} />
            <Legend />
            {bands.map((band, i) => (
              <Bar key={band.key} dataKey={band.key} name={shortBand(band.label)} stackId="bands" fill={BAND_COLORS[i % BAND_COLORS.length]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function AverageChart({
  rows, title = "Average by class", note = "Mid-term average for each class that has marks.",
}: {
  rows: { label: string; average: number | null }[];
  title?: string;
  note?: string;
}) {
  const data = rows.filter((row) => row.average != null).map((row) => ({ label: row.label, Average: row.average }));
  if (!data.length) return null;
  const tall = data.length > 8;
  return (
    <ChartCard title={title} note={note}>
      <div className="w-full" style={{ height: tall ? Math.min(640, data.length * 36) : 280 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 8 }}>
            <CartesianGrid horizontal={false} stroke="var(--border)" />
            <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
            <YAxis type="category" dataKey="label" width={72} tickLine={false} axisLine={false} />
            <Tooltip content={<Tip />} />
            <Bar dataKey="Average" fill="#001F5B" radius={4} barSize={16} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function SubjectChart({ rows }: { rows: { name: string; performance: number | null }[] }) {
  const data = rows.filter((row) => row.performance != null).map((row) => ({ label: row.name, Performance: row.performance }));
  if (!data.length) return null;
  return (
    <ChartCard title="Subject performance" note="Weakest subjects are at the top. The length of the bar is the percentage.">
      <div className="w-full" style={{ height: Math.max(240, data.length * 36) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 8 }}>
            <CartesianGrid horizontal={false} stroke="var(--border)" />
            <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
            <YAxis type="category" dataKey="label" width={120} tickLine={false} axisLine={false} />
            <Tooltip content={<Tip />} />
            <Bar dataKey="Performance" fill="#800020" radius={4} barSize={14} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

interface Scores {
  quiz: number | null; homework: number | null; exam: number | null; midterm: number | null; final: number | null;
}
interface ComparePupil { student_id: number; name: string; scores: Scores }
interface CompareSubject {
  subject_id: number | null; code: string; name: string; averages: Scores; pupils: ComparePupil[];
}
interface CompareClass {
  class_id: number; label: string; class_teacher: boolean; learners: number; subjects: CompareSubject[];
}
interface CompareData {
  academic_year: { name: string } | null;
  term: { id: number; name: string } | null;
  terms: { id: number; name: string; status: string }[];
  scope: "school" | "teacher";
  scales: { key: keyof Scores; label: string }[];
  classes: CompareClass[];
}

const mean = (values: (number | null)[]) => {
  const nums = values.filter((v): v is number => v != null);
  if (!nums.length) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
};

export function ScaleComparison({ termId }: { termId: string }) {
  const [data, setData] = useState<CompareData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [classId, setClassId] = useState("all");
  const [subjectKey, setSubjectKey] = useState("all");
  const [active, setActive] = useState<string[]>(["quiz", "homework", "exam", "midterm", "final"]);

  const load = useCallback(async (nextClass: string) => {
    setError(null);
    const q = new URLSearchParams({ term_id: termId });
    if (nextClass !== "all") q.set("class_id", nextClass);
    try {
      setData(await api.get<CompareData>(`/api/v1/academics/summaries/compare?${q}`));
    } catch (e: any) {
      setError(e?.message ?? "Could not load the comparison");
    }
  }, [termId]);

  useEffect(() => {
    setClassId("all");
    setSubjectKey("all");
    load("all");
  }, [load]);

  const subjects = useMemo(() => {
    const bag = new Map<string, string>();
    const source = classId === "all"
      ? data?.classes ?? []
      : (data?.classes ?? []).filter((c) => String(c.class_id) === classId);
    for (const cls of source) {
      for (const subject of cls.subjects) {
        const key = subject.code || subject.name;
        if (!bag.has(key)) bag.set(key, subject.name);
      }
    }
    return [...bag.entries()].map(([key, name]) => ({ key, name }));
  }, [data, classId]);

  const rows = useMemo(() => {
    if (!data) return [];
    const picked = (subject: CompareSubject) => (subject.code || subject.name) === subjectKey;
    if (classId !== "all" && subjectKey !== "all") {
      const cls = data.classes.find((c) => String(c.class_id) === classId);
      const subject = cls?.subjects.find(picked);
      return (subject?.pupils ?? []).map((pupil) => ({ label: pupil.name, ...pupil.scores }));
    }
    if (classId !== "all") {
      const cls = data.classes.find((c) => String(c.class_id) === classId);
      return (cls?.subjects ?? []).map((subject) => ({ label: subject.name, ...subject.averages }));
    }
    if (subjectKey !== "all") {
      return data.classes.flatMap((cls) => {
        const subject = cls.subjects.find(picked);
        return subject ? [{ label: cls.label, ...subject.averages }] : [];
      });
    }
    return data.classes.map((cls) => {
      const point: Record<string, string | number | null> = { label: cls.label };
      for (const key of ["quiz", "homework", "exam", "midterm", "final"] as const) {
        point[key] = mean(cls.subjects.map((subject) => subject.averages[key]));
      }
      return point;
    });
  }, [data, classId, subjectKey]);

  const scales = (data?.scales ?? []).filter((scale) => active.includes(scale.key));
  const hasValue = rows.some((row) => scales.some((scale) => row[scale.key] != null));
  const pupilView = classId !== "all" && subjectKey !== "all";
  const chartHeight = pupilView ? Math.max(280, Math.min(720, rows.length * 32)) : 320;
  const selectedClass = data?.classes.find((c) => String(c.class_id) === classId);

  const title = pupilView
    ? "Each pupil"
    : classId !== "all"
      ? "Subjects in this class"
      : subjectKey !== "all"
        ? "This subject across classes"
        : "Class averages";

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
          Quiz, homework, mid-term and final exam
        </h2>
        <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
          {data?.scope === "teacher"
            ? "Your courses. A class you lead includes every subject. Turn a scale off to compare the ones you want."
            : "Every primary class. Turn a scale off to compare the ones you want. Choose a class and a subject to see each pupil."}
        </p>
      </div>

      {error ? <ErrorState message={error} onRetry={() => load(classId)} /> : !data ? <Loading /> : data.classes.length === 0 ? (
        <p className="text-sm rounded-xl border p-4" style={{ borderColor: "var(--border)", color: "var(--mid-gray)" }}>
          {data.scope === "teacher"
            ? "No class is assigned to you yet, so there is nothing to chart."
            : "No primary classes are ready to chart yet."}
        </p>
      ) : (
        <>
          <div className="flex flex-col lg:flex-row lg:flex-wrap gap-2">
            <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
              Class
              <select className="mt-1 block w-full lg:w-48 border rounded-md px-2 py-2 bg-white" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                aria-label="Class"
                value={classId}
                onChange={(e) => {
                  const next = e.target.value;
                  setClassId(next);
                  setSubjectKey("all");
                  load(next);
                }}>
                <option value="all">All classes</option>
                {data.classes.map((cls) => (
                  <option key={cls.class_id} value={String(cls.class_id)}>
                    {cls.label}{cls.class_teacher && data.scope === "teacher" ? " · whole class" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
              Subject
              <select className="mt-1 block w-full lg:w-56 border rounded-md px-2 py-2 bg-white" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                aria-label="Subject"
                value={subjectKey}
                onChange={(e) => setSubjectKey(e.target.value)}>
                <option value="all">{classId === "all" ? "All subjects" : "Every subject"}</option>
                {subjects.map((subject) => <option key={subject.key} value={subject.key}>{subject.name}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Scales">
            {data.scales.map((scale) => {
              const on = active.includes(scale.key);
              const color = SCALE_COLORS[scale.key] ?? "#001F5B";
              return (
                <button key={scale.key} type="button" aria-pressed={on}
                  onClick={() => setActive((prev) => on ? prev.filter((key) => key !== scale.key) : [...prev, scale.key])}
                  className="px-3 py-1.5 rounded-full text-sm border"
                  style={on
                    ? { backgroundColor: color, borderColor: color, color: "#fff" }
                    : { borderColor: "var(--border)", color: "var(--dark-gray)", backgroundColor: "#fff" }}>
                  {scale.label}
                </button>
              );
            })}
          </div>
          {selectedClass?.class_teacher && data.scope === "teacher" && (
            <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
              You lead {selectedClass.label}, so this chart covers every subject in the class, not only the ones you teach.
            </p>
          )}

          {!scales.length ? (
            <p className="text-sm" style={{ color: "var(--mid-gray)" }}>Turn on at least one scale.</p>
          ) : !hasValue ? (
            <p className="text-sm rounded-xl border p-4" style={{ borderColor: "var(--border)", color: "var(--mid-gray)" }}>
              No marks saved for this choice yet. Quizzes, homework and exams appear when they are recorded. Mid-term and the final exam appear from those sheets.
            </p>
          ) : (
            <ChartCard title={title} note="A bar is the percentage. Pupils with no mark on that scale are left out of a class average.">
              <div className="w-full" style={{ height: chartHeight }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={rows}
                    layout={pupilView ? "vertical" : "horizontal"}
                    margin={{ left: 8, right: 8, top: 8, bottom: pupilView ? 0 : 8 }}
                  >
                    <CartesianGrid stroke="var(--border)" vertical={!pupilView} horizontal={pupilView} />
                    {pupilView ? (
                      <>
                        <XAxis type="number" domain={[0, 100]} tickLine={false} axisLine={false} unit="%" />
                        <YAxis type="category" dataKey="label" width={120} tickLine={false} axisLine={false} />
                      </>
                    ) : (
                      <>
                        <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} angle={rows.length > 6 ? -35 : 0} textAnchor={rows.length > 6 ? "end" : "middle"} height={rows.length > 6 ? 70 : 30} />
                        <YAxis domain={[0, 100]} tickLine={false} axisLine={false} width={36} unit="%" />
                      </>
                    )}
                    <Tooltip content={<Tip />} />
                    <Legend />
                    {scales.map((scale) => (
                      <Bar key={scale.key} dataKey={scale.key} name={scale.label} fill={SCALE_COLORS[scale.key] ?? "#001F5B"} radius={3} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          )}
        </>
      )}
    </section>
  );
}
