import { Eye, Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "../../../lib/api";
import { EmptyState, ErrorState, Loading } from "../../components/academic";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { Input } from "../../components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { CardData, ReportCard } from "../dean/reports/ReportCard";

type Rating = "excellent" | "tres_bon" | "bon" | "assez_bon";
const RATINGS: { value: Rating; label: string; color: string }[] = [
  { value: "excellent", label: "Excellent", color: "#7dce6a" },
  { value: "tres_bon", label: "Très bon", color: "#6eb0e0" },
  { value: "bon", label: "Bon", color: "#f5b7c5" },
  { value: "assez_bon", label: "Assez bon", color: "#ffe14a" },
];
const DECISIONS = [
  { value: "promu", label: "L'élève est promu" },
  { value: "redoublement", label: "Admis au redoublement" },
  { value: "renvoye", label: "L'élève est renvoyé" },
];

interface Student { id: number; name: string }
interface Area { code: string; title: string; subjects: { code: string; name: string }[] }
interface Term { id: number; name: string; status: string; sequence?: number; end_date?: string | null }
interface Sheet {
  mode: "nursery";
  label: string;
  class_title?: string;
  term: Term;
  locked: boolean;
  students: Student[];
  areas: Area[];
  ratings: { student_id: number; subject_code: string; rating: Rating }[];
  observations: { student_id: number; observation: string }[];
  decisions: { student_id: number; decision: string }[];
}
interface Payload {
  academic_year: { id: number; name: string } | null;
  current_term_id: number | null;
  terms: Term[];
  sheet: Sheet | null;
}

const OBSERVATION = "observation";
const DECISION = "decision";

export function RecordNursery({ classId, onClose }: { classId: string; onClose: () => void }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [termId, setTermId] = useState("");
  const [activity, setActivity] = useState("");
  const [values, setValues] = useState<Record<number, string>>({});
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewId, setReviewId] = useState<number | null>(null);

  const applySheet = (res: Payload, keepActivity?: string) => {
    setData(res);
    const term = (res.sheet?.term?.id ? String(res.sheet.term.id) : "")
      || (res.current_term_id ? String(res.current_term_id) : "");
    setTermId(term);
    const sheet = res.sheet?.mode === "nursery" ? res.sheet : null;
    const activities = (sheet?.areas ?? []).flatMap((area) => area.subjects.map((subject) => subject.code));
    const code = activities.includes(keepActivity ?? "") ? keepActivity! : activities[0] ?? OBSERVATION;
    setActivity(code);
    setValues(readColumn(sheet, code));
  };

  const load = useCallback(async (nextTerm?: string, keepActivity?: string) => {
    setError(null);
    const q = new URLSearchParams({ class_id: classId });
    if (nextTerm) q.set("term_id", nextTerm);
    try {
      const res = await api.get<Payload>(`/api/v1/academics/assessments/recording-sheet?${q}`);
      applySheet(res, keepActivity);
    } catch (e: any) {
      setError(e?.message ?? "Could not open the nursery bulletin");
    }
  }, [classId]);

  useEffect(() => { load(); }, [load]);

  const sheet = data?.sheet?.mode === "nursery" ? data.sheet : null;
  const activities = useMemo(() => (sheet?.areas ?? []).flatMap((area) => (
    area.subjects.map((subject) => ({ code: subject.code, label: `${area.title.replace(/^.\.\s*/, "")} · ${subject.name}` }))
  )), [sheet]);
  const current = activities.find((item) => item.code === activity) ?? null;
  const locked = !!sheet?.locked;

  const chooseActivity = (code: string) => {
    setActivity(code);
    setValues(readColumn(sheet, code));
  };

  const rows = useMemo(() => {
    if (!sheet) return [];
    const q = search.trim().toLowerCase();
    return sheet.students.filter((student) => !q || student.name.toLowerCase().includes(q));
  }, [sheet, search]);

  const blankCount = useMemo(() => {
    if (!sheet) return 0;
    return sheet.students.filter((student) => !(values[student.id] ?? "").trim()).length;
  }, [sheet, values]);

  const review = useMemo(() => {
    if (!sheet || reviewId === null) return null;
    const student = sheet.students.find((row) => row.id === reviewId);
    if (!student) return null;
    return bulletinFor(student, sheet, data?.academic_year?.name ?? "", classId, activity, values);
  }, [sheet, reviewId, data?.academic_year?.name, classId, activity, values]);

  const save = async () => {
    if (!sheet || locked) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = { class_id: Number(classId), term_id: Number(termId) };
      if (activity === OBSERVATION) {
        body.observations = sheet.students.map((student) => ({
          student_id: student.id,
          observation: values[student.id] ?? "",
        }));
      } else if (activity === DECISION) {
        body.decisions = sheet.students.map((student) => ({
          student_id: student.id,
          decision: values[student.id] || null,
        }));
      } else {
        body.ratings = sheet.students.map((student) => ({
          student_id: student.id,
          subject_code: activity,
          rating: values[student.id] || null,
        }));
      }
      const res = await api.put<Payload>("/api/v1/academics/assessments/recording-sheet", body);
      applySheet(res, activity);
      toast.success("Saved");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save");
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorState message={error} onRetry={() => load(termId, activity)} />;
  if (!data) return <Loading />;
  if (data.sheet && data.sheet.mode !== "nursery") {
    return (
      <EmptyState icon={<Save size={44} />} title="This class is not a nursery class">
        Nursery colours are for the maternelle bulletin.
      </EmptyState>
    );
  }
  if (!sheet) {
    return (
      <div className="space-y-4">
        <Select value={termId || undefined} onValueChange={(v) => load(v, activity)}>
          <SelectTrigger className="w-full sm:w-64 bg-white" aria-label="Term"><SelectValue placeholder="Choose a term" /></SelectTrigger>
          <SelectContent>
            {data.terms.map((term) => (
              <SelectItem key={term.id} value={String(term.id)}>
                {term.name}{term.status === "closed" ? " (closed)" : term.status === "active" ? " (current)" : " (not open)"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <EmptyState icon={<Save size={44} />} title="No term is open">
          New colours start when the dean opens a term. Pick a closed term above to read what closed with it.
        </EmptyState>
      </div>
    );
  }
  if (!sheet.students.length) {
    return <EmptyState icon={<Save size={44} />} title="This class has no pupils" />;
  }

  const columnLabel = activity === OBSERVATION ? "Observation" : activity === DECISION ? "Délibération" : current?.label ?? "Activity";

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-end gap-3">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
            Activity
            <Select value={activity} onValueChange={chooseActivity}>
              <SelectTrigger className="mt-1 bg-white" aria-label="Activity"><SelectValue placeholder="Activity" /></SelectTrigger>
              <SelectContent>
                {activities.map((item) => (
                  <SelectItem key={item.code} value={item.code}>{item.label}</SelectItem>
                ))}
                <SelectItem value={OBSERVATION}>Observation</SelectItem>
                <SelectItem value={DECISION}>Délibération</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="text-sm" style={{ color: "var(--mid-gray)" }}>
            Term
            <Select value={termId || undefined} onValueChange={(v) => { setTermId(v); load(v, activity); }}>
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
          {blankCount > 0
            ? `${blankCount} pupil${blankCount === 1 ? "" : "s"} still need a choice for ${columnLabel}.`
            : `Every pupil has a choice for ${columnLabel}.`}
          {" "}The printed bulletin uses this term only.
        </div>
        <Button onClick={save} disabled={locked || saving}
          style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
          {saving ? <Loader2 size={16} className="mr-1.5 animate-spin" /> : <Save size={16} className="mr-1.5" />}
          Save
        </Button>
      </div>

      {locked && (
        <p className="text-sm rounded-xl border p-3" style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}>
          {sheet.term.name} is {sheet.term.status === "closed" ? "closed" : "not open"}. These colours stay readable and cannot be changed.
        </p>
      )}

      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search pupil" className="h-11" />

      <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
              <th className="text-left px-3 py-3 font-medium w-12">#</th>
              <th className="text-left px-3 py-3 font-medium">Pupil</th>
              <th className="text-left px-3 py-3 font-medium w-64">{columnLabel}</th>
              <th className="text-right px-3 py-3 font-medium w-32 sticky right-0" style={{ backgroundColor: "var(--navy-blue)" }}>Report</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={4} className="px-3 py-8 text-center" style={{ color: "var(--mid-gray)" }}>No pupils match this search.</td></tr>
            ) : rows.map((student, index) => (
              <tr key={student.id} className="border-t" style={{ borderColor: "var(--border)" }}>
                <td className="px-3 py-2" style={{ color: "var(--mid-gray)" }}>{index + 1}</td>
                <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{student.name}</td>
                <td className="px-3 py-2">
                  <NurseryCell
                    student={student.name}
                    kind={activity === OBSERVATION ? "observation" : activity === DECISION ? "decision" : "rating"}
                    value={values[student.id] ?? ""}
                    disabled={locked}
                    onChange={(value) => setValues({ ...values, [student.id]: value })}
                  />
                </td>
                <td className="px-3 py-2 text-right sticky right-0 bg-white">
                  <Button size="sm" variant="ghost" onClick={() => setReviewId(student.id)}
                    aria-label={`Review the bulletin for ${student.name}`}
                    style={{ color: "var(--maroon)" }}>
                    <Eye size={15} className="mr-1" /> Review
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={reviewId !== null} onOpenChange={(open) => !open && setReviewId(null)}>
        <DialogContent className="sm:max-w-4xl max-h-[94vh] overflow-y-auto">
          {review && (
            <>
              <DialogHeader>
                <DialogTitle>Review · {review.student.name}</DialogTitle>
                <DialogDescription>
                  {sheet.term.name}. {review.blanks > 0
                    ? `${review.blanks} colour${review.blanks === 1 ? " is" : "s are"} still blank. Empty boxes stay empty.`
                    : "Every colour is filled for this term."}
                  {review.unsaved ? " The choice on this screen is included. Save to keep it." : ""}
                </DialogDescription>
              </DialogHeader>
              <div className="border rounded-xl p-4 overflow-x-auto bg-white" style={{ borderColor: "var(--border)" }}>
                <ReportCard card={review.card} />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setReviewId(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function bulletinFor(
  student: Student,
  sheet: Sheet,
  yearName: string,
  classId: string,
  activity: string,
  values: Record<number, string>,
): { student: Student; blanks: number; unsaved: boolean; card: CardData } {
  const saved = readColumn(sheet, activity);
  const chosen = values[student.id] ?? "";
  const unsaved = (saved[student.id] ?? "") !== chosen;
  const ratings: Record<string, string | null> = {};
  const subjects = sheet.areas.flatMap((area) => area.subjects);
  for (const subject of subjects) {
    const row = sheet.ratings.find((item) => item.student_id === student.id && item.subject_code === subject.code);
    ratings[subject.code] = row?.rating ?? null;
  }
  if (activity !== OBSERVATION && activity !== DECISION) {
    ratings[activity] = chosen || null;
  }
  const observation = activity === OBSERVATION
    ? chosen
    : sheet.observations.find((row) => row.student_id === student.id)?.observation ?? "";
  const decision = activity === DECISION
    ? (chosen || null)
    : sheet.decisions.find((row) => row.student_id === student.id)?.decision ?? null;
  const blanks = subjects.filter((subject) => !ratings[subject.code]).length;
  const card: CardData = {
    header: {
      layout: "nursery",
      kind: "nursery",
      kind_label: "Nursery bulletin",
      phone: "0788695562",
      email: "jericho.school@yahoo.fr",
      title: "BULLETIN SCOLAIRE DE LA MATERNELLE",
      academic_year: yearName,
      date: sheet.term.end_date ?? undefined,
      term: {
        id: sheet.term.id,
        name: sheet.term.name,
        sequence: sheet.term.sequence,
        status: sheet.term.status,
      },
      terms: [],
      areas: sheet.areas,
      class: {
        id: Number(classId),
        label: sheet.class_title || sheet.label,
        p_level: "",
        p_level_id: 0,
        band: "nursery",
      },
      class_teacher: null,
    },
    student: { id: student.id, name: student.name, student_id_number: null },
    subjects: [],
    nursery: {
      terms: [{
        sequence: sheet.term.sequence ?? 1,
        name: sheet.term.name,
        observation,
        ratings,
      }],
      decision,
    },
    total: subjects.length - blanks,
    max_total: subjects.length,
    percentage: null,
    position: null,
    class_size: sheet.students.length,
    flagged_count: blanks,
    flags: [],
  };
  return { student, blanks, unsaved, card };
}

function readColumn(sheet: Sheet | null, code: string): Record<number, string> {
  const next: Record<number, string> = {};
  if (!sheet) return next;
  if (code === OBSERVATION) {
    for (const row of sheet.observations ?? []) next[row.student_id] = row.observation ?? "";
    return next;
  }
  if (code === DECISION) {
    for (const row of sheet.decisions ?? []) next[row.student_id] = row.decision ?? "";
    return next;
  }
  for (const row of sheet.ratings ?? []) {
    if (row.subject_code === code) next[row.student_id] = row.rating;
  }
  return next;
}

function NurseryCell({
  student, kind, value, disabled, onChange,
}: {
  student: string;
  kind: "rating" | "observation" | "decision";
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  if (kind === "observation") {
    return (
      <Input maxLength={100} disabled={disabled} value={value}
        aria-label={`Observation for ${student}`}
        onChange={(e) => onChange(e.target.value)} />
    );
  }
  const options = kind === "decision"
    ? DECISIONS
    : RATINGS.map((rating) => ({ value: rating.value, label: rating.label }));
  const tint = kind === "rating" ? RATINGS.find((rating) => rating.value === value)?.color : undefined;
  return (
    <select
      className="w-full border rounded-md px-2 py-2 bg-white"
      style={{ borderColor: "var(--border)", color: "var(--dark-gray)", backgroundColor: tint ?? "#fff" }}
      aria-label={`${kind === "decision" ? "Délibération" : "Colour"} for ${student}`}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Not yet</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}
