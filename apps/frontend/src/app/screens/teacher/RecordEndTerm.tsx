import { Loader2, RotateCcw, Save, Send } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "../../../lib/api";
import { sanitiseNumberTyping, validateScore } from "../../../lib/academicRules";
import { EmptyState, ErrorState, Loading } from "../../components/academic";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";

interface Student { id: number; name: string }
interface TermSubject { code: string; name: string; test_max: number; exam_max: number; submitted?: boolean }
interface Term { id: number; name: string; status: string }
interface Sheet {
  mode: "endterm";
  label: string;
  term: Term;
  locked: boolean;
  class_teacher?: boolean;
  students: Student[];
  subjects: TermSubject[];
  marks: { student_id: number; subject_code: string; test: number | null; exam: number | null }[];
  conducts: { student_id: number; conduct: number | null; observation: string }[];
  verdicts: { student_id: number; verdict: string }[];
  verdict_options: { value: string; label: string }[];
}
interface Payload {
  current_term_id: number | null;
  terms: Term[];
  sheet: Sheet | null;
}

export function RecordEndTerm({ classId, onClose }: { classId: string; onClose: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [termId, setTermId] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [tests, setTests] = useState<Record<number, string>>({});
  const [exams, setExams] = useState<Record<number, string>>({});
  const [conducts, setConducts] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [verdicts, setVerdicts] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState<"all" | "blank" | "recorded">("all");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const applySheet = (res: Payload, keepSubject?: string) => {
    setData(res);
    const term = (res.sheet?.term?.id ? String(res.sheet.term.id) : "")
      || (res.current_term_id ? String(res.current_term_id) : "");
    setTermId(term);
    const subjects = res.sheet?.mode === "endterm" ? res.sheet.subjects : [];
    const code = subjects.some((s) => s.code === keepSubject) ? keepSubject! : subjects[0]?.code ?? "";
    setSubjectCode(code);
    const nextTests: Record<number, string> = {};
    const nextExams: Record<number, string> = {};
    for (const row of res.sheet?.marks ?? []) {
      if (row.subject_code !== code) continue;
      if (row.test !== null) nextTests[row.student_id] = String(row.test);
      if (row.exam !== null) nextExams[row.student_id] = String(row.exam);
    }
    setTests(nextTests);
    setExams(nextExams);
    setConducts(Object.fromEntries((res.sheet?.conducts ?? []).map((c) => [c.student_id, c.conduct === null ? "" : String(c.conduct)])));
    setNotes(Object.fromEntries((res.sheet?.conducts ?? []).map((c) => [c.student_id, c.observation ?? ""])));
    setVerdicts(Object.fromEntries((res.sheet?.verdicts ?? []).map((v) => [v.student_id, v.verdict])));
  };

  const load = useCallback(async (nextTerm?: string, keepSubject?: string) => {
    setError(null);
    const q = new URLSearchParams({ paper: "end_of_term", class_id: classId });
    if (nextTerm) q.set("term_id", nextTerm);
    try {
      const res = await api.get<Payload>(`/api/v1/academics/assessments/recording-sheet?${q}`);
      applySheet(res, keepSubject);
    } catch (e: any) {
      setError(e?.message ?? "Could not open the end-of-term sheet");
    }
  }, [classId]);

  useEffect(() => { load(); }, [load]);

  const sheet = data?.sheet?.mode === "endterm" ? data.sheet : null;
  const subject = sheet?.subjects.find((s) => s.code === subjectCode) ?? null;
  const submitted = !!subject?.submitted;
  const locked = !!sheet?.locked || submitted;

  const chooseSubject = (code: string) => {
    setSubjectCode(code);
    const nextTests: Record<number, string> = {};
    const nextExams: Record<number, string> = {};
    for (const row of sheet?.marks ?? []) {
      if (row.subject_code !== code) continue;
      if (row.test !== null) nextTests[row.student_id] = String(row.test);
      if (row.exam !== null) nextExams[row.student_id] = String(row.exam);
    }
    setTests(nextTests);
    setExams(nextExams);
  };

  const rows = useMemo(() => {
    if (!sheet) return [];
    const q = search.trim().toLowerCase();
    return sheet.students.filter((student) => {
      if (q && !student.name.toLowerCase().includes(q)) return false;
      const ready = (tests[student.id] ?? "").trim() !== "" && (exams[student.id] ?? "").trim() !== "";
      if (filter === "blank") return !ready;
      if (filter === "recorded") return ready;
      return true;
    });
  }, [sheet, search, filter, tests, exams]);

  const markError = useMemo(() => {
    if (!sheet || !subject) return null;
    for (const student of sheet.students) {
      const testMessage = validateScore(tests[student.id] ?? "", subject.test_max).error;
      if (testMessage) return `${student.name}, test: ${testMessage}`;
      const examMessage = validateScore(exams[student.id] ?? "", subject.exam_max).error;
      if (examMessage) return `${student.name}, exam: ${examMessage}`;
      if (sheet.class_teacher) {
        const conductMessage = validateScore(conducts[student.id] ?? "", 40).error;
        if (conductMessage) return `${student.name}, conduct: ${conductMessage}`;
      }
    }
    return null;
  }, [sheet, subject, tests, exams, conducts]);

  const blankCount = useMemo(() => {
    if (!sheet) return 0;
    return sheet.students.filter((student) => (tests[student.id] ?? "").trim() === "" || (exams[student.id] ?? "").trim() === "").length;
  }, [sheet, tests, exams]);

  const saveBody = () => {
    if (!sheet || !subject) return null;
    const body: Record<string, unknown> = {
      class_id: Number(classId),
      term_id: Number(termId),
      paper: "end_of_term",
    };
    if (!submitted && !sheet.locked) {
      body.term_marks = sheet.students.map((student) => {
        const test = (tests[student.id] ?? "").trim();
        const exam = (exams[student.id] ?? "").trim();
        return {
          student_id: student.id,
          subject_code: subject.code,
          test: test === "" ? null : Number(test),
          exam: exam === "" ? null : Number(exam),
        };
      });
    }
    if (sheet.class_teacher && !sheet.locked) {
      body.conducts = sheet.students.map((student) => ({
        student_id: student.id,
        conduct: (conducts[student.id] ?? "").trim() === "" ? null : Number(conducts[student.id]),
        observation: notes[student.id] ?? "",
      }));
      body.verdicts = sheet.students.map((student) => ({
        student_id: student.id,
        verdict: verdicts[student.id] || null,
      }));
    }
    return body;
  };

  const save = async () => {
    if (!sheet || !subject || markError) return;
    setSaving(true);
    try {
      const res = await api.put<Payload>("/api/v1/academics/assessments/recording-sheet", saveBody());
      applySheet(res, subject.code);
      toast.success(`${subject.name} saved`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!sheet || !subject || markError || submitted || blankCount > 0) return;
    setSubmitting(true);
    try {
      await api.put<Payload>("/api/v1/academics/assessments/recording-sheet", saveBody());
      const res = await api.post<Payload>("/api/v1/academics/assessments/recording-sheet/submit-end-term", {
        class_id: Number(classId),
        term_id: Number(termId),
        subject_code: subject.code,
      });
      applySheet(res, subject.code);
      toast.success(`${subject.name} submitted to the dean`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not submit to the dean");
    } finally {
      setSubmitting(false);
    }
  };

  const reopen = async () => {
    if (!sheet || !subject || !submitted) return;
    setSubmitting(true);
    try {
      const res = await api.post<Payload>("/api/v1/academics/assessments/recording-sheet/reopen-end-term", {
        class_id: Number(classId),
        term_id: Number(termId),
        subject_code: subject.code,
      });
      applySheet(res, subject.code);
      toast.success(`${subject.name} reopened for corrections`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not reopen");
    } finally {
      setSubmitting(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={() => load(termId, subjectCode)} />;
  if (!data) return <Loading />;
  if (data.sheet && data.sheet.mode !== "endterm") {
    return (
      <EmptyState icon={<Save size={44} />} title="This class does not take an end-of-term mark">
        Nursery classes keep the nursery bulletin. End of term is for P1 to P6.
      </EmptyState>
    );
  }
  if (!sheet?.subjects.length) {
    return (
      <EmptyState icon={<Save size={44} />} title="No subject of yours on this report">
        The class teacher records every row. A subject teacher records the course the dean assigned.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-end gap-3">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
            Subject
            <Select value={subjectCode} onValueChange={chooseSubject}>
              <SelectTrigger className="mt-1 bg-white" aria-label="Subject"><SelectValue placeholder="Subject" /></SelectTrigger>
              <SelectContent>
                {sheet.subjects.map((item) => (
                  <SelectItem key={item.code} value={item.code}>
                    {item.name} · {item.test_max} + {item.exam_max}{item.submitted ? " · submitted" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
            Term
            <Select value={termId || undefined} onValueChange={(v) => { setTermId(v); load(v, subjectCode); }}>
              <SelectTrigger className="mt-1 bg-white" aria-label="Term"><SelectValue placeholder="Term" /></SelectTrigger>
              <SelectContent>
                {data.terms.map((term) => (
                  <SelectItem key={term.id} value={String(term.id)}>
                    {term.name}{term.status === "active" ? " (current)" : term.status === "closed" ? " (closed)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
        <Button variant="outline" onClick={onClose}>Back to class list</Button>
      </div>

      <div className="rounded-2xl border p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ borderColor: "var(--border)", backgroundColor: "color-mix(in srgb, var(--maroon) 6%, white)" }}>
        <div className="text-sm" style={{ color: "var(--dark-gray)" }}>
          {submitted
            ? `${subject?.name} is with the dean. Reopen only to correct a mark.`
            : blankCount > 0
              ? `Save as you go. ${blankCount} pupil${blankCount === 1 ? "" : "s"} still need a test and an exam before Submit to dean.`
              : `Every pupil has a test and an exam for ${subject?.name}. Submit to dean when you are ready.`}
        </div>
        <div className="flex flex-wrap gap-2">
          {!submitted ? (
            <>
              <Button onClick={save} disabled={sheet.locked || saving || submitting || !!markError}
                style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                {saving ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <Save size={16} className="mr-1.5" />}
                Save
              </Button>
              <Button onClick={submit}
                disabled={sheet.locked || saving || submitting || !!markError || blankCount > 0}
                style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
                {submitting ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <Send size={16} className="mr-1.5" />}
                Submit to dean
              </Button>
            </>
          ) : (
            <>
              {sheet.class_teacher && (
                <Button onClick={save} disabled={sheet.locked || saving || submitting || !!markError}
                  style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                  {saving ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <Save size={16} className="mr-1.5" />}
                  Save conduct
                </Button>
              )}
              <Button onClick={reopen} disabled={sheet.locked || submitting}
                style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
                {submitting ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <RotateCcw size={16} className="mr-1.5" />}
                Reopen to correct
              </Button>
            </>
          )}
        </div>
      </div>

      {sheet.locked && !submitted && (
        <p className="text-sm rounded-xl border p-3" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}>
          {sheet.term.name} is {sheet.term.status === "closed" ? "closed" : "not open"}. These marks stay readable and cannot be changed.
        </p>
      )}
      {markError && <p className="text-sm" style={{ color: "var(--danger-red)" }}>{markError}</p>}

      <div className="flex flex-col sm:flex-row gap-2">
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search pupil" className="h-11" />
        <Select value={filter} onValueChange={(v) => setFilter(v as "all" | "blank" | "recorded")}>
          <SelectTrigger className="w-full sm:w-52 h-11 bg-white" aria-label="Filter pupils"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All pupils</SelectItem>
            <SelectItem value="blank">Not yet recorded</SelectItem>
            <SelectItem value="recorded">Already recorded</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
              <th className="text-left px-3 py-3 font-medium w-12">#</th>
              <th className="text-left px-3 py-3 font-medium">Pupil</th>
              <th className="text-right px-3 py-3 font-medium w-36">Test / {subject?.test_max}</th>
              <th className="text-right px-3 py-3 font-medium w-36">Exam / {subject?.exam_max}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-8 text-center" style={{ color: "var(--mid-gray)" }}>No pupils match this filter.</td></tr>
            ) : rows.map((student, index) => (
              <tr key={student.id} className="border-t" style={{ borderColor: "var(--border)" }}>
                <td className="px-3 py-2" style={{ color: "var(--mid-gray)" }}>{index + 1}</td>
                <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{student.name}</td>
                <td className="px-3 py-2">
                  <Input inputMode="decimal" disabled={locked} className="text-right tabular-nums"
                    aria-label={`${student.name} test`}
                    value={tests[student.id] ?? ""}
                    onChange={(e) => {
                      const value = sanitiseNumberTyping(e.target.value);
                      if (value === null) return;
                      setTests({ ...tests, [student.id]: value });
                    }} />
                </td>
                <td className="px-3 py-2">
                  <Input inputMode="decimal" disabled={locked} className="text-right tabular-nums"
                    aria-label={`${student.name} exam`}
                    value={exams[student.id] ?? ""}
                    onChange={(e) => {
                      const value = sanitiseNumberTyping(e.target.value);
                      if (value === null) return;
                      setExams({ ...exams, [student.id]: value });
                    }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sheet.class_teacher && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold" style={{ color: "var(--dark-gray)" }}>Conduct and verdict</h3>
          <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
            Conduct is out of 40. The dean sees a flag when it is missing. The verdict of the jury is for the year.
          </p>
          {sheet.students.map((student) => (
            <section key={student.id} className="bg-white rounded-2xl border p-4 grid gap-3 sm:grid-cols-3" style={{ borderColor: "var(--border)" }}>
              <div className="font-medium sm:col-span-3" style={{ color: "var(--dark-gray)" }}>{student.name}</div>
              <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
                Conduct
                <Input inputMode="decimal" disabled={sheet.locked} className="mt-1 text-right tabular-nums"
                  aria-label={`Conduct for ${student.name}`}
                  value={conducts[student.id] ?? ""}
                  onChange={(e) => {
                    const value = sanitiseNumberTyping(e.target.value);
                    if (value === null) return;
                    setConducts({ ...conducts, [student.id]: value });
                  }} />
              </label>
              <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
                Observation
                <Input className="mt-1" maxLength={120} disabled={sheet.locked}
                  aria-label={`Observation for ${student.name}`}
                  value={notes[student.id] ?? ""}
                  onChange={(e) => setNotes({ ...notes, [student.id]: e.target.value })} />
              </label>
              <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
                Verdict of the jury
                <select className="mt-1 w-full border rounded-md px-2 py-2 bg-white" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                  aria-label={`Verdict for ${student.name}`}
                  disabled={sheet.locked}
                  value={verdicts[student.id] ?? ""}
                  onChange={(e) => setVerdicts({ ...verdicts, [student.id]: e.target.value })}>
                  <option value="">Not yet</option>
                  {sheet.verdict_options.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                </select>
              </label>
            </section>
          ))}
        </div>
      )}
      <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
        Use Save while you type. Use Submit to dean when the subject is complete. A blank test or exam prints as zero and is flagged.
      </p>
    </div>
  );
}
