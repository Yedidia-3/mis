import { FileSpreadsheet, FileText, Loader2, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api, BASE_URL } from "../../../../lib/api";
import { AverageChart, BandChart, ScaleComparison, SubjectChart } from "../../../components/analytics-charts";
import { EmptyState, ErrorState, Loading, PageHeader } from "../../../components/academic";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/select";

async function downloadSummary(path: string, fallbackName: string) {
  const token = localStorage.getItem("token");
  const clean = path.replace(/^\/?api\/v1\/?/, "/");
  const res = await fetch(`${BASE_URL}${clean.startsWith("/") ? clean : `/${clean}`}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message ?? `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="?([^"]+)"?/);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = match?.[1] ?? fallbackName;
  a.click();
  URL.revokeObjectURL(url);
}

interface Band { key: string; label: string }
interface GradeBandRow {
  grade: string; grade_label: string; year: number; learners: number;
  bands: Record<string, number>; total: number;
}
interface ClassRow {
  class_id: number; label: string; year: number; learners: number; average: number | null;
  subjects: { name: string; marks_obtained: number; possible_marks: number; performance: number | null }[];
}
interface GradeAvg { grade_label: string; learners: number; average: number | null }
interface SubjectPerf {
  code?: string; name: string; marks_obtained: number; possible_marks: number;
  performance: number | null; classes: number;
}
interface SubjectPerfGrade {
  grade: string; grade_label: string; year: number; subjects: SubjectPerf[];
  weakest: SubjectPerf | null; strongest: SubjectPerf | null;
}
interface Data {
  academic_year: { id: number; name: string } | null;
  term: { id: number; name: string } | null;
  terms: { id: number; name: string; status: string }[];
  bands: Band[];
  by_grade: GradeBandRow[];
  classes: ClassRow[];
  grades: GradeAvg[];
  whole_school: { learners: number; average: number | null } | null;
  subject_performance?: {
    by_grade: SubjectPerfGrade[];
    school: SubjectPerf[];
    weakest: SubjectPerf | null;
    strongest: SubjectPerf | null;
  };
}

export function ReportSummaries() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [termId, setTermId] = useState("");
  const [classId, setClassId] = useState("all");
  const [subjectGrade, setSubjectGrade] = useState("school");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [downloading, setDownloading] = useState<"pdf" | "xlsx" | null>(null);

  const load = useCallback(async (nextTerm?: string) => {
    setError(null);
    try {
      const q = nextTerm ? `?term_id=${nextTerm}` : "";
      const res = await api.get<Data>(`/api/v1/academics/summaries/school${q}`);
      setData(res);
      if (res.term) setTermId(String(res.term.id));
    } catch (e: any) {
      setError(e?.message ?? "Could not load analytics");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const ask = async () => {
    if (question.trim().length < 3) return;
    setAsking(true);
    try {
      const res = await api.post<{ answer: string }>("/api/v1/academics/summaries/ask", {
        question: question.trim(),
        ...(termId ? { term_id: Number(termId) } : {}),
      });
      setAnswer(res.answer);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not answer");
    } finally {
      setAsking(false);
    }
  };

  const download = async (format: "pdf" | "xlsx") => {
    setDownloading(format);
    try {
      const q = new URLSearchParams({ format });
      if (termId) q.set("term_id", termId);
      await downloadSummary(
        `/academics/summaries/school/export?${q}`,
        `Jericho-analytics.${format}`,
      );
      toast.success(format === "pdf" ? "PDF download started" : "Excel download started");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not download");
    } finally {
      setDownloading(null);
    }
  };

  if (error) return <div className="space-y-6"><PageHeader title="Analytics" /><ErrorState message={error} onRetry={() => load(termId)} /></div>;
  if (!data) return <Loading />;
  if (!data.academic_year) {
    return (
      <div className="space-y-6">
        <PageHeader title="Analytics" subtitle="Distribution of learners by performance bands, from mid-term marks." />
        <EmptyState icon={<Send size={44} />} title="No active academic year" />
      </div>
    );
  }

  const selectedClass = classId === "all" ? null : data.classes.find((c) => String(c.class_id) === classId) ?? null;
  const bandKeys = data.bands.map((b) => b.key);
  const subjectPerf = data.subject_performance;
  const subjectRows = subjectGrade === "school"
    ? subjectPerf?.school ?? []
    : subjectPerf?.by_grade.find((g) => g.grade === subjectGrade)?.subjects ?? [];
  const subjectFocus = subjectGrade === "school"
    ? { weakest: subjectPerf?.weakest ?? null, strongest: subjectPerf?.strongest ?? null }
    : {
        weakest: subjectPerf?.by_grade.find((g) => g.grade === subjectGrade)?.weakest ?? null,
        strongest: subjectPerf?.by_grade.find((g) => g.grade === subjectGrade)?.strongest ?? null,
      };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        subtitle={`Charts of learner performance, with the tables underneath · ${data.academic_year.name}${data.term ? ` · ${data.term.name}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.terms?.length ? (
              <Select value={termId} onValueChange={(v) => { setTermId(v); load(v); }}>
                <SelectTrigger className="w-48 bg-white"><SelectValue placeholder="Term" /></SelectTrigger>
                <SelectContent>
                  {data.terms.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}{t.status === "active" ? " (current)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button variant="outline" disabled={!!downloading} onClick={() => download("pdf")}>
              {downloading === "pdf" ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <FileText size={16} className="mr-1.5" />}
              PDF
            </Button>
            <Button variant="outline" disabled={!!downloading} onClick={() => download("xlsx")}>
              {downloading === "xlsx" ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <FileSpreadsheet size={16} className="mr-1.5" />}
              Excel
            </Button>
          </div>
        }
      />

      {termId ? <ScaleComparison termId={termId} /> : null}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
          Performance distribution by grade
        </h2>
        <BandChart bands={data.bands} rows={data.by_grade} />
        <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
          <table className="w-full text-sm min-w-[720px]">
            <thead>
              <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                <th className="text-left px-3 py-3 font-medium">Grade</th>
                {data.bands.map((b) => <th key={b.key} className="px-2 py-3 font-medium text-center">{b.label}</th>)}
                <th className="px-3 py-3 font-medium text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.by_grade.map((row) => (
                <tr key={row.grade} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{row.grade}</td>
                  {bandKeys.map((key) => (
                    <td key={key} className="px-2 py-2 text-center tabular-nums" style={{ color: "var(--dark-gray)" }}>
                      {row.bands[key] ?? 0}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{row.total}</td>
                </tr>
              ))}
              <tr className="border-t" style={{ borderColor: "var(--border)", backgroundColor: "var(--light-gray)" }}>
                <td className="px-3 py-2 font-semibold">TOTAL</td>
                {bandKeys.map((key) => (
                  <td key={key} className="px-2 py-2 text-center tabular-nums font-semibold">
                    {data.by_grade.reduce((n, row) => n + (row.bands[key] ?? 0), 0)}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums font-semibold">
                  {data.by_grade.reduce((n, row) => n + row.total, 0)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
            Available subject results
          </h2>
          <Select value={classId} onValueChange={setClassId}>
            <SelectTrigger className="w-full sm:w-52 bg-white"><SelectValue placeholder="Class" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Choose a class</SelectItem>
              {data.classes.map((c) => (
                <SelectItem key={c.class_id} value={String(c.class_id)}>{c.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {!selectedClass ? (
          <p className="text-sm" style={{ color: "var(--mid-gray)" }}>Pick a class to see subject totals for that sheet.</p>
        ) : (
          <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                  <th className="text-left px-3 py-3 font-medium">Subject</th>
                  <th className="text-right px-3 py-3 font-medium">Marks obtained</th>
                  <th className="text-right px-3 py-3 font-medium">Possible marks</th>
                  <th className="text-right px-3 py-3 font-medium">Performance (%)</th>
                </tr>
              </thead>
              <tbody>
                {selectedClass.subjects.map((s) => (
                  <tr key={s.name} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{s.name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.marks_obtained}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.possible_marks}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">
                      {s.performance == null ? "—" : s.performance.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs px-3 py-2" style={{ color: "var(--mid-gray)" }}>
              {selectedClass.label} · {selectedClass.learners} learners · class average {selectedClass.average == null ? "—" : `${selectedClass.average}%`}
            </p>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
          Overall class performance
        </h2>
        <AverageChart rows={data.classes.map((c) => ({ label: c.label, average: c.average }))} />
        <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                <th className="text-left px-3 py-3 font-medium">Class</th>
                <th className="text-right px-3 py-3 font-medium">Number of learners</th>
                <th className="text-right px-3 py-3 font-medium">Average (%)</th>
              </tr>
            </thead>
            <tbody>
              {data.classes.map((c) => (
                <tr key={c.class_id} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{c.label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.learners}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.average == null ? "—" : c.average.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
          Performance by grade
        </h2>
        <p className="text-sm" style={{ color: "var(--mid-gray)" }}>
          Estimated weighted average performance for each grade.
        </p>
        <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                <th className="text-left px-3 py-3 font-medium">Grade</th>
                <th className="text-right px-3 py-3 font-medium">Learners</th>
                <th className="text-right px-3 py-3 font-medium">Average (%)</th>
              </tr>
            </thead>
            <tbody>
              {data.grades.map((g) => (
                <tr key={g.grade_label} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{g.grade_label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{g.learners}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{g.average == null ? "—" : g.average.toFixed(2)}</td>
                </tr>
              ))}
              {data.whole_school && (
                <tr className="border-t" style={{ borderColor: "var(--border)", backgroundColor: "var(--light-gray)" }}>
                  <td className="px-3 py-2 font-semibold">Whole school</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{data.whole_school.learners}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">
                    {data.whole_school.average == null ? "—" : data.whole_school.average.toFixed(2)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
              Subject performance
            </h2>
            <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
              Mid-term subject totals ranked from weakest to strongest.
            </p>
          </div>
          <Select value={subjectGrade} onValueChange={setSubjectGrade}>
            <SelectTrigger className="w-full sm:w-52 bg-white"><SelectValue placeholder="Scope" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="school">Whole school</SelectItem>
              {(subjectPerf?.by_grade ?? []).map((g) => (
                <SelectItem key={g.grade} value={g.grade}>{g.grade_label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <SubjectChart rows={subjectRows.map((s) => ({ name: s.name, performance: s.performance }))} />
        {(subjectFocus.weakest || subjectFocus.strongest) && (
          <p className="text-sm" style={{ color: "var(--dark-gray)" }}>
            {subjectFocus.weakest
              ? <>Weakest: <span className="font-semibold">{subjectFocus.weakest.name}</span> ({subjectFocus.weakest.performance?.toFixed(2)}%)</>
              : null}
            {subjectFocus.weakest && subjectFocus.strongest ? " · " : null}
            {subjectFocus.strongest
              ? <>Strongest: <span className="font-semibold">{subjectFocus.strongest.name}</span> ({subjectFocus.strongest.performance?.toFixed(2)}%)</>
              : null}
          </p>
        )}
        <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                <th className="text-left px-3 py-3 font-medium">Subject</th>
                <th className="text-right px-3 py-3 font-medium">Marks obtained</th>
                <th className="text-right px-3 py-3 font-medium">Possible marks</th>
                <th className="text-right px-3 py-3 font-medium">Performance (%)</th>
                <th className="text-right px-3 py-3 font-medium">Classes</th>
              </tr>
            </thead>
            <tbody>
              {subjectRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-sm" style={{ color: "var(--mid-gray)" }}>
                    No subject marks recorded for this scope yet.
                  </td>
                </tr>
              ) : subjectRows.map((s) => (
                <tr key={s.code || s.name} className="border-t" style={{ borderColor: "var(--border)" }}>
                  <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{s.name}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.marks_obtained}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.possible_marks}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">
                    {s.performance == null ? "—" : s.performance.toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.classes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
          Ask about these results
        </h2>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Which subject is weakest in Primary Five?"
            className="h-11" onKeyDown={(e) => { if (e.key === "Enter") ask(); }} />
          <Button onClick={ask} disabled={asking || question.trim().length < 3}
            style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
            {asking ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <Send size={16} className="mr-1.5" />}
            Ask
          </Button>
        </div>
        {answer && (
          <p className="text-sm rounded-xl border p-3 whitespace-pre-wrap" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}>
            {answer}
          </p>
        )}
      </section>
    </div>
  );
}
