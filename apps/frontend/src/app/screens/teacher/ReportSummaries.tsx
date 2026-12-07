import { BookOpen, FileSpreadsheet, FileText, Loader2, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { api, BASE_URL } from "../../../lib/api";
import { AverageChart, BandChart, ScaleComparison, SubjectChart } from "../../components/analytics-charts";
import { EmptyState, ErrorState, Loading, PageHeader } from "../../components/academic";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";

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

interface SubjectRow {
  subject_id: number; name: string; max: number;
  marks_obtained: number; possible_marks: number; performance: number | null;
}
interface Lesson {
  class_id: number; label: string; learners: number; average: number | null; subject: SubjectRow;
}
interface ClassTeacherClass {
  class_id: number; label: string; learners: number; average: number | null;
  bands: Record<string, number>; subjects: SubjectRow[]; read_only: boolean;
}
interface Band { key: string; label: string }
interface SubjectPerf {
  code?: string; name: string; marks_obtained: number; possible_marks: number;
  performance: number | null; classes: number; class_labels?: string[];
}
interface Data {
  academic_year: { id: number; name: string } | null;
  term: { id: number; name: string } | null;
  bands: Band[];
  terms?: { id: number; name: string; status: string }[];
  lessons: Lesson[];
  class_teacher_classes: ClassTeacherClass[];
  subject_performance?: {
    subjects: SubjectPerf[];
    weakest: SubjectPerf | null;
    strongest: SubjectPerf | null;
  };
}

export function TeacherReportSummaries() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [focusClass, setFocusClass] = useState("all");
  const [termId, setTermId] = useState("");
  const [downloading, setDownloading] = useState<"pdf" | "xlsx" | null>(null);

  const load = useCallback(async (nextTerm?: string) => {
    setError(null);
    try {
      const q = nextTerm ? `?term_id=${nextTerm}` : "";
      const res = await api.get<Data>(`/api/v1/academics/summaries/mine${q}`);
      setData(res);
      if (res.term) setTermId(String(res.term.id));
    } catch (e: any) {
      setError(e?.message ?? "Could not load your analytics");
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
        `/academics/summaries/mine/export?${q}`,
        `Jericho-my-analytics.${format}`,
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

  const classTeacher = focusClass === "all"
    ? null
    : data.class_teacher_classes.find((c) => String(c.class_id) === focusClass) ?? null;
  const canDownload = data.lessons.length > 0 || data.class_teacher_classes.length > 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        subtitle={data.term
          ? `Charts for the courses you teach · ${data.term.name}`
          : "Charts for the courses you teach"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data.terms?.length ? (
              <Select value={termId} onValueChange={(v) => { setTermId(v); load(v); }}>
                <SelectTrigger className="w-48 bg-white" aria-label="Term"><SelectValue placeholder="Term" /></SelectTrigger>
                <SelectContent>
                  {data.terms.map((t) => (
                    <SelectItem key={t.id} value={String(t.id)}>
                      {t.name}{t.status === "active" ? " (current)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {canDownload && (
            <>
              <Button variant="outline" disabled={!!downloading} onClick={() => download("pdf")}>
                {downloading === "pdf" ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <FileText size={16} className="mr-1.5" />}
                PDF
              </Button>
              <Button variant="outline" disabled={!!downloading} onClick={() => download("xlsx")}>
                {downloading === "xlsx" ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <FileSpreadsheet size={16} className="mr-1.5" />}
                Excel
              </Button>
            </>
            )}
          </div>
        }
      />

      {termId ? <ScaleComparison termId={termId} /> : null}

      {!data.lessons.length && !data.class_teacher_classes.length ? (
        <EmptyState icon={<BookOpen size={44} />} title="No mid-term marks for analytics yet">
          Analytics appear after you record and save marks for your assigned lessons.
        </EmptyState>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
              Your courses
            </h2>
            <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                    <th className="text-left px-3 py-3 font-medium">Class</th>
                    <th className="text-left px-3 py-3 font-medium">Subject</th>
                    <th className="text-right px-3 py-3 font-medium">Marks obtained</th>
                    <th className="text-right px-3 py-3 font-medium">Possible marks</th>
                    <th className="text-right px-3 py-3 font-medium">Performance (%)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lessons.map((lesson) => (
                    <tr key={`${lesson.class_id}-${lesson.subject.subject_id}`} className="border-t" style={{ borderColor: "var(--border)" }}>
                      <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{lesson.label}</td>
                      <td className="px-3 py-2" style={{ color: "var(--dark-gray)" }}>{lesson.subject.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{lesson.subject.marks_obtained}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{lesson.subject.possible_marks}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">
                        {lesson.subject.performance == null ? "—" : lesson.subject.performance.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {data.class_teacher_classes.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
                    Class teacher view
                  </h2>
                  <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
                    Read-only view of every course in your class.
                  </p>
                </div>
                <Select value={focusClass} onValueChange={setFocusClass}>
                  <SelectTrigger className="w-full sm:w-52 bg-white"><SelectValue placeholder="Your class" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Choose class</SelectItem>
                    {data.class_teacher_classes.map((c) => (
                      <SelectItem key={c.class_id} value={String(c.class_id)}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {classTeacher && (
                <div className="space-y-4">
                  <AverageChart
                    title={`${classTeacher.label} by subject`}
                    note="Mid-term percentage for every subject in the class."
                    rows={classTeacher.subjects.map((s) => ({ label: s.name, average: s.performance }))}
                  />
                  <BandChart bands={data.bands} rows={[{ grade: classTeacher.label, bands: classTeacher.bands }]} />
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
                        {classTeacher.subjects.map((s) => (
                          <tr key={s.subject_id} className="border-t" style={{ borderColor: "var(--border)" }}>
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
                      {classTeacher.label} · {classTeacher.learners} learners · average {classTeacher.average == null ? "—" : `${classTeacher.average}%`} · read only
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
                    <table className="w-full text-sm">
                      <thead>
                        <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                          {data.bands.map((b) => <th key={b.key} className="px-2 py-3 font-medium text-center">{b.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          {data.bands.map((b) => (
                            <td key={b.key} className="px-2 py-3 text-center tabular-nums font-semibold" style={{ color: "var(--dark-gray)" }}>
                              {classTeacher.bands[b.key] ?? 0}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}

          {(data.subject_performance?.subjects?.length ?? 0) > 0 && (
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
                  Subject performance
                </h2>
                <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
                  Your mid-term courses combined by subject, weakest to strongest.
                </p>
              </div>
              <SubjectChart rows={data.subject_performance!.subjects.map((s) => ({ name: s.name, performance: s.performance }))} />
              {(data.subject_performance?.weakest || data.subject_performance?.strongest) && (
                <p className="text-sm" style={{ color: "var(--dark-gray)" }}>
                  {data.subject_performance?.weakest
                    ? <>Weakest: <span className="font-semibold">{data.subject_performance.weakest.name}</span> ({data.subject_performance.weakest.performance?.toFixed(2)}%)</>
                    : null}
                  {data.subject_performance?.weakest && data.subject_performance?.strongest ? " · " : null}
                  {data.subject_performance?.strongest
                    ? <>Strongest: <span className="font-semibold">{data.subject_performance.strongest.name}</span> ({data.subject_performance.strongest.performance?.toFixed(2)}%)</>
                    : null}
                </p>
              )}
              <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
                <table className="w-full text-sm min-w-[640px]">
                  <thead>
                    <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                      <th className="text-left px-3 py-3 font-medium">Subject</th>
                      <th className="text-left px-3 py-3 font-medium">Classes</th>
                      <th className="text-right px-3 py-3 font-medium">Marks obtained</th>
                      <th className="text-right px-3 py-3 font-medium">Possible marks</th>
                      <th className="text-right px-3 py-3 font-medium">Performance (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.subject_performance!.subjects.map((s) => (
                      <tr key={s.code || s.name} className="border-t" style={{ borderColor: "var(--border)" }}>
                        <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{s.name}</td>
                        <td className="px-3 py-2" style={{ color: "var(--dark-gray)" }}>
                          {(s.class_labels ?? []).join(", ") || s.classes}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{s.marks_obtained}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{s.possible_marks}</td>
                        <td className="px-3 py-2 text-right tabular-nums font-semibold">
                          {s.performance == null ? "—" : s.performance.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
          Ask about these results
        </h2>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input value={question} onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Which of my subjects is weakest?"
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
