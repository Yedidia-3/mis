import { Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "../../../lib/api";
import { sanitiseNumberTyping, validateScore } from "../../../lib/academicRules";
import { EmptyState, ErrorState, Loading, PageHeader } from "../../components/academic";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";

interface Student { id: number; name: string }
interface TermSubject { code: string; name: string; test_max: number; exam_max: number }
interface Term { id: number; name: string; status: string }
interface ClassOption { id: number; label: string; mode: "nursery" | "midterm" }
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
  classes: ClassOption[];
  terms: Term[];
  sheet: Sheet | null;
}

export function RecordEndTerm({ classId, onClose }: { classId?: string; onClose?: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosenClass, setChosenClass] = useState(classId ?? "");
  const [termId, setTermId] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [tests, setTests] = useState<Record<number, string>>({});
  const [exams, setExams] = useState<Record<number, string>>({});
  const [conducts, setConducts] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [verdicts, setVerdicts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);

  const apply = (res: Payload, keepClass?: string, keepTerm?: string, keepSubject?: string) => {
    setData(res);
    const cls = keepClass || chosenClass || (res.classes.find((c) => c.mode !== "nursery")?.id ? String(res.classes.find((c) => c.mode !== "nursery")!.id) : "");
    setChosenClass(cls);
    const term = keepTerm
      || (res.sheet?.term?.id ? String(res.sheet.term.id) : "")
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

  const load = useCallback(async (nextClass?: string, nextTerm?: string, keepSubject?: string) => {
    setError(null);
    const q = new URLSearchParams({ paper: "end_of_term" });
    const cls = nextClass || classId || "";
    if (cls) q.set("class_id", cls);
    if (nextTerm) q.set("term_id", nextTerm);
    try {
      const res = await api.get<Payload>(`/api/v1/academics/assessments/recording-sheet?${q}`);
      if (!cls) {
        const first = res.classes.find((c) => c.mode !== "nursery");
        if (first) return load(String(first.id), nextTerm, keepSubject);
      }
      apply(res, cls, nextTerm, keepSubject);
    } catch (e: any) {
      setError(e?.message ?? "Could not open the end-of-term sheet");
    }
  }, [classId]);

  useEffect(() => { load(classId); }, [load, classId]);

  const sheet = data?.sheet?.mode === "endterm" ? data.sheet : null;
  const subject = sheet?.subjects.find((s) => s.code === subjectCode) ?? null;
  const locked = !!sheet?.locked;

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

  const save = async () => {
    if (!sheet || !subject || !chosenClass || !termId || markError) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        class_id: Number(chosenClass),
        term_id: Number(termId),
        paper: "end_of_term",
      };
      if (!locked) {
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
        if (sheet.class_teacher) {
          body.conducts = sheet.students.map((student) => ({
            student_id: student.id,
            conduct: (conducts[student.id] ?? "").trim() === "" ? null : Number(conducts[student.id]),
            observation: notes[student.id] ?? "",
          }));
        }
      }
      if (sheet.class_teacher) {
        body.verdicts = sheet.students.map((student) => ({
          student_id: student.id,
          verdict: verdicts[student.id] || null,
        }));
      }
      const res = await api.put<Payload>("/api/v1/academics/assessments/recording-sheet", body);
      apply(res, chosenClass, termId, subject.code);
      toast.success(locked ? "Verdict saved" : `${subject.name} saved`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const primaryClasses = (data?.classes ?? []).filter((c) => c.mode !== "nursery");

  if (error) return <ErrorState message={error} onRetry={() => load(chosenClass, termId, subjectCode)} />;
  if (!data) return <Loading />;
  if (!primaryClasses.length && !classId) {
    return <EmptyState icon={<Save size={44} />} title="No primary class to record">End-of-term marks are for P1 to P6.</EmptyState>;
  }

  return (
    <div className="space-y-4">
      {!classId && (
        <PageHeader title="End of term"
          subtitle="Enter the test and the exam. The class teacher also records conduct, out of 40, and the verdict of the jury." />
      )}
      <div className="flex flex-col lg:flex-row lg:items-end gap-3">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
          {!classId && (
            <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
              Class
              <Select value={chosenClass} onValueChange={(v) => { setChosenClass(v); load(v, termId, subjectCode); }}>
                <SelectTrigger className="mt-1 bg-white" aria-label="Class"><SelectValue placeholder="Class" /></SelectTrigger>
                <SelectContent>
                  {primaryClasses.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
          )}
          <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
            Subject
            <Select value={subjectCode} onValueChange={chooseSubject}>
              <SelectTrigger className="mt-1 bg-white" aria-label="Subject"><SelectValue placeholder="Subject" /></SelectTrigger>
              <SelectContent>
                {(sheet?.subjects ?? []).map((item) => (
                  <SelectItem key={item.code} value={item.code}>
                    {item.name} · {item.test_max} + {item.exam_max}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
            Term
            <Select value={termId || undefined} onValueChange={(v) => { setTermId(v); load(chosenClass, v, subjectCode); }}>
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
        <div className="flex flex-wrap gap-2">
          {onClose && <Button variant="outline" onClick={onClose}>Back to class list</Button>}
          <Button onClick={save} disabled={!sheet || !subject || saving || !!markError || (locked && !sheet.class_teacher)}
            style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
            {saving ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <Save size={16} className="mr-1.5" />}
            Save
          </Button>
        </div>
      </div>

      {!sheet?.subjects.length ? (
        <EmptyState icon={<Save size={44} />} title="No subject of yours on this report">
          The class teacher records every row. A subject teacher records the course the dean assigned.
        </EmptyState>
      ) : (
        <>
          {locked && (
            <p className="text-sm rounded-xl border p-3" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}>
              {sheet.term.name} is {sheet.term.status === "closed" ? "closed" : "not open"}. Test, exam, and conduct stay as recorded.
              {sheet.class_teacher ? " The verdict of the jury can still be set." : ""}
            </p>
          )}
          {markError && <p className="text-sm" style={{ color: "var(--danger-red)" }}>{markError}</p>}
          <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
            A blank test or exam prints as zero. Leave both empty to keep that subject off this pupil's sheet.
          </p>
          <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
                  <th className="text-left px-3 py-3 font-medium">Pupil</th>
                  <th className="text-right px-3 py-3 font-medium">Test / {subject?.test_max}</th>
                  <th className="text-right px-3 py-3 font-medium">Exam / {subject?.exam_max}</th>
                  {sheet.class_teacher && <th className="text-right px-3 py-3 font-medium">Conduct / 40</th>}
                  {sheet.class_teacher && <th className="text-left px-3 py-3 font-medium">Observation</th>}
                  {sheet.class_teacher && <th className="text-left px-3 py-3 font-medium">Verdict</th>}
                </tr>
              </thead>
              <tbody>
                {sheet.students.map((student) => (
                  <tr key={student.id} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{student.name}</td>
                    <td className="px-2 py-2">
                      <Input inputMode="decimal" disabled={locked} className="text-right tabular-nums h-9"
                        aria-label={`${student.name} test`}
                        value={tests[student.id] ?? ""}
                        onChange={(e) => {
                          const value = sanitiseNumberTyping(e.target.value);
                          if (value === null) return;
                          setTests({ ...tests, [student.id]: value });
                        }} />
                    </td>
                    <td className="px-2 py-2">
                      <Input inputMode="decimal" disabled={locked} className="text-right tabular-nums h-9"
                        aria-label={`${student.name} exam`}
                        value={exams[student.id] ?? ""}
                        onChange={(e) => {
                          const value = sanitiseNumberTyping(e.target.value);
                          if (value === null) return;
                          setExams({ ...exams, [student.id]: value });
                        }} />
                    </td>
                    {sheet.class_teacher && (
                      <>
                        <td className="px-2 py-2">
                          <Input inputMode="decimal" disabled={locked} className="text-right tabular-nums h-9"
                            aria-label={`Conduct for ${student.name}`}
                            value={conducts[student.id] ?? ""}
                            onChange={(e) => {
                              const value = sanitiseNumberTyping(e.target.value);
                              if (value === null) return;
                              setConducts({ ...conducts, [student.id]: value });
                            }} />
                        </td>
                        <td className="px-2 py-2">
                          <Input maxLength={120} disabled={locked} className="h-9"
                            aria-label={`Observation for ${student.name}`}
                            value={notes[student.id] ?? ""}
                            onChange={(e) => setNotes({ ...notes, [student.id]: e.target.value })} />
                        </td>
                        <td className="px-2 py-2">
                          <select className="w-full border rounded-md px-2 py-2 bg-white text-sm"
                            style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                            aria-label={`Verdict for ${student.name}`}
                            value={verdicts[student.id] ?? ""}
                            onChange={(e) => setVerdicts({ ...verdicts, [student.id]: e.target.value })}>
                            <option value="">Not yet</option>
                            {sheet.verdict_options.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                          </select>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
