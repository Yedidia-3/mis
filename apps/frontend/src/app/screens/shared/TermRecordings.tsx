import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import { api } from "../../../lib/api";
import { useAuth } from "../../../lib/auth";
import { EmptyState, ErrorState, Loading, PageHeader } from "../../components/academic";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { BookOpenCheck } from "lucide-react";

interface ClassRow { id: number; label: string; mode: "nursery" | "midterm"; recorded: number }
interface Student { id: number; name: string }
interface Subject { id: number; name: string; max: number }
interface Area { title: string; subjects: { code: string; name: string }[] }
interface Sheet {
  mode: "nursery" | "midterm";
  label: string;
  locked: boolean;
  students: Student[];
  subjects?: Subject[];
  scores?: { student_id: number; subject_id: number; score: number }[];
  areas?: Area[];
  ratings?: { student_id: number; subject_code: string; rating: string }[];
  observations?: { student_id: number; observation: string }[];
}
interface Data {
  academic_year: { id: number; name: string } | null;
  term: { id: number; name: string; status: string };
  read_only: boolean;
  classes: ClassRow[];
  sheet: Sheet | null;
}

export function TermRecordings() {
  const { termId } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [classId, setClassId] = useState("");

  const load = useCallback(async (nextClass?: string) => {
    if (!termId) return;
    setError(null);
    const q = nextClass ? `?class_id=${nextClass}` : "";
    try {
      const res = await api.get<Data>(`/api/v1/academics/assessments/terms/${termId}/recordings${q}`);
      setData(res);
      if (nextClass) setClassId(nextClass);
    } catch (e: any) {
      setError(e?.message ?? "Could not open these recordings");
    }
  }, [termId]);

  useEffect(() => { load(); }, [load]);

  const closed = data?.term.status === "closed";
  const statusLabel = data?.term.status === "active" ? "open" : data?.term.status === "closed" ? "closed" : "not open";

  return (
    <div className="space-y-6">
      <PageHeader
        back={user?.role === "dean" ? "/dean/terms" : "/terms"}
        title={data ? `${data.term.name} recordings` : "Recordings"}
        subtitle={data
          ? `Read only. These marks belong to ${data.term.name}, which is ${statusLabel}.`
          : "Read the marks recorded in this term."}
      />

      {error ? <ErrorState message={error} onRetry={() => load(classId || undefined)} /> : !data ? <Loading /> : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <Select value={classId || undefined} onValueChange={(v) => load(v)}>
              <SelectTrigger className="w-full sm:w-64 bg-white"><SelectValue placeholder="Choose a class" /></SelectTrigger>
              <SelectContent>
                {data.classes.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>
                    {c.label}{c.recorded ? ` · ${c.recorded} recorded` : " · nothing recorded"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {closed && (
              <p className="text-sm" style={{ color: "var(--mid-gray)" }}>
                Closed with this term. Nothing here can be changed.
              </p>
            )}
          </div>

          {!classId || !data.sheet ? (
            <EmptyState icon={<BookOpenCheck size={44} />} title="Choose a class">
              Every class in this term is listed, including ones whose recordings are already closed.
            </EmptyState>
          ) : data.sheet.students.length === 0 ? (
            <EmptyState icon={<BookOpenCheck size={44} />} title="This class has no pupils" />
          ) : data.sheet.mode === "midterm" ? (
            <MidtermRead sheet={data.sheet} />
          ) : (
            <NurseryRead sheet={data.sheet} />
          )}
        </>
      )}
    </div>
  );
}

function MidtermRead({ sheet }: { sheet: Sheet }) {
  const subjects = sheet.subjects ?? [];
  const scoreOf = new Map((sheet.scores ?? []).map((r) => [`${r.student_id}:${r.subject_id}`, r.score]));
  if (!subjects.length) {
    return <EmptyState icon={<BookOpenCheck size={44} />} title="No subjects on this sheet" />;
  }
  return (
    <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
      <table className="w-full text-sm min-w-[720px]">
        <thead>
          <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
            <th className="text-left px-3 py-3 font-medium">Pupil</th>
            {subjects.map((s) => (
              <th key={s.id} className="px-2 py-3 font-medium text-right">{s.name}<div className="font-normal opacity-80">/ {s.max}</div></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.students.map((student) => (
            <tr key={student.id} className="border-t" style={{ borderColor: "var(--border)" }}>
              <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{student.name}</td>
              {subjects.map((s) => {
                const value = scoreOf.get(`${student.id}:${s.id}`);
                return (
                  <td key={s.id} className="px-2 py-2 text-right tabular-nums" style={{ color: "var(--dark-gray)" }}>
                    {value == null ? "—" : value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NurseryRead({ sheet }: { sheet: Sheet }) {
  const areas = sheet.areas ?? [];
  const subjects = areas.flatMap((a) => a.subjects);
  const ratingOf = new Map((sheet.ratings ?? []).map((r) => [`${r.student_id}:${r.subject_code}`, r.rating]));
  const noteOf = new Map((sheet.observations ?? []).map((o) => [o.student_id, o.observation]));
  return (
    <div className="bg-white rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--border)" }}>
      <table className="w-full text-sm min-w-[720px]">
        <thead>
          <tr style={{ backgroundColor: "var(--navy-blue)", color: "#fff" }}>
            <th className="text-left px-3 py-3 font-medium">Pupil</th>
            {subjects.map((s) => <th key={s.code} className="px-2 py-3 font-medium text-left">{s.name}</th>)}
            <th className="text-left px-3 py-3 font-medium">Observation</th>
          </tr>
        </thead>
        <tbody>
          {sheet.students.map((student) => (
            <tr key={student.id} className="border-t" style={{ borderColor: "var(--border)" }}>
              <td className="px-3 py-2 font-medium" style={{ color: "var(--dark-gray)" }}>{student.name}</td>
              {subjects.map((s) => (
                <td key={s.code} className="px-2 py-2" style={{ color: "var(--dark-gray)" }}>
                  {ratingOf.get(`${student.id}:${s.code}`) ?? "—"}
                </td>
              ))}
              <td className="px-3 py-2" style={{ color: "var(--dark-gray)" }}>{noteOf.get(student.id) || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
