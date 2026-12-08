import { ChevronRight, FileText, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../../../lib/api";
import { EmptyState, ErrorState, Loading, PageHeader } from "../../../components/academic";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../components/ui/select";
import { SECTION_ICONS } from "../records/AcademicRecords";

interface ClassRow { id: number; label: string; class_teacher_name: string | null; student_count: number; generated_count: number }
interface Data {
  academic_year: { id: number; name: string } | null;
  terms: { id: number; name: string; sequence: number; status: string }[];
  sections: { key: keyof typeof SECTION_ICONS; label: string; classes: ClassRow[] }[];
}

export function ReportsHome() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const termParam = params.get("term");
  const termId = termParam && /^\d{1,10}$/.test(termParam) ? termParam : null;
  const paper = params.get("paper") === "end_of_term" ? "end_of_term" : "mid_term";
  const [mid, setMid] = useState<Data | null>(null);
  const [nursery, setNursery] = useState<Data | null>(null);
  const [endTerm, setEndTerm] = useState<Data | null>(null);
  const [annual, setAnnual] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      // Nursery loads without a term, and also returns the year's terms, so the
      // mid-term list can pick the current term before asking for classes.
      const nurseryQuery = new URLSearchParams({ kind: "nursery" });
      if (termId) nurseryQuery.set("term_id", termId);
      const nurseryRes = await api.get<Data>(`/api/v1/academics/reports/classes?${nurseryQuery}`);
      setNursery(nurseryRes);
      let chosen = termId;
      if (!chosen && nurseryRes.terms.length) {
        const pick = nurseryRes.terms.find((t) => t.status === "active") ?? nurseryRes.terms[nurseryRes.terms.length - 1];
        chosen = String(pick.id);
        setParams({ term: chosen }, { replace: true });
      }
      const q = new URLSearchParams({ kind: "mid_term" });
      const end = new URLSearchParams({ kind: "end_of_term" });
      const nurseryWithTerm = new URLSearchParams({ kind: "nursery" });
      if (chosen) {
        q.set("term_id", chosen);
        end.set("term_id", chosen);
        nurseryWithTerm.set("term_id", chosen);
      }
      const [midRes, endRes, annualRes, nurseryForTerm] = await Promise.all([
        api.get<Data>(`/api/v1/academics/reports/classes?${q}`),
        api.get<Data>(`/api/v1/academics/reports/classes?${end}`),
        api.get<Data>(`/api/v1/academics/reports/classes?kind=end_of_year`),
        chosen ? api.get<Data>(`/api/v1/academics/reports/classes?${nurseryWithTerm}`) : Promise.resolve(nurseryRes),
      ]);
      setMid(midRes);
      setEndTerm(endRes);
      setAnnual(annualRes);
      if (chosen) setNursery(nurseryForTerm);
    } catch (e: any) {
      setError(e?.message ?? "Could not load classes");
    }
  }, [termId, setParams]);
  useEffect(() => { load(); }, [load]);

  const termName = mid?.terms.find((t) => String(t.id) === termId)?.name;

  return (
    <div className="space-y-8">
      <PageHeader title="Transcripts"
        subtitle="Nursery, then mid-term or end of term for the same classes, and the annual progressive report. Teachers record the marks." />

      {error ? <ErrorState message={error} onRetry={load} /> : !mid || !nursery || !endTerm || !annual ? <Loading /> : !mid.academic_year ? (
        <EmptyState icon={<FileText size={44} />} title="No active academic year" />
      ) : (
        <>
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>Nursery</h2>
              {nursery.terms.length > 0 && (
                <Select value={termId ?? ""} onValueChange={(v) => setParams(paper === "end_of_term" ? { term: v, paper } : { term: v })}>
                  <SelectTrigger className="w-full sm:w-48 bg-white" aria-label="Nursery term"><SelectValue placeholder="Choose term" /></SelectTrigger>
                  <SelectContent>
                    {nursery.terms.map((t) => (
                      <SelectItem key={t.id} value={String(t.id)}>
                        {t.name}{t.status === "closed" ? " (closed)" : t.status === "active" ? " (current)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {!termId ? <Loading /> : (
              <ClassGrid sections={nursery.sections} onOpen={(id) => navigate(`/dean/reports/classes/${id}?kind=nursery&term=${termId}`)} />
            )}
            {termName && (
              <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
                Nursery bulletin for {termName}. It prints that term only.
              </p>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>Primary reports</h2>
              <PaperSwitch value={paper} onChange={(next) => {
                const nextParams: Record<string, string> = {};
                if (termId) nextParams.term = termId;
                if (next === "end_of_term") nextParams.paper = "end_of_term";
                setParams(nextParams);
              }} />
              {mid.terms.length > 0 && (
                <Select value={termId ?? ""} onValueChange={(v) => setParams(paper === "end_of_term" ? { term: v, paper } : { term: v })}>
                  <SelectTrigger className="w-full sm:w-48 bg-white" aria-label="Term"><SelectValue placeholder="Choose term" /></SelectTrigger>
                  <SelectContent>
                    {mid.terms.map((t) => (
                      <SelectItem key={t.id} value={String(t.id)}>
                        {t.name}{t.status === "closed" ? " (closed)" : t.status === "active" ? " (current)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {mid.terms.length === 0 ? (
              <EmptyState icon={<FileText size={44} />} title="No terms set up yet">
                Add the year's terms from Terms before printing these reports.
              </EmptyState>
            ) : !termId ? <Loading /> : (
              <ClassGrid
                sections={(paper === "end_of_term" ? endTerm : mid).sections}
                onOpen={(id) => navigate(`/dean/reports/classes/${id}?kind=${paper}&term=${termId}`)}
              />
            )}
            {termName && (
              <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
                {paper === "end_of_term"
                  ? `End-of-term report cards for ${termName}. Each subject has a test and an exam.`
                  : `Mid-term bulletins for ${termName}. Each subject is out of the maximum on the school's sheet.`}
              </p>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>Annual report</h2>
            <ClassGrid sections={annual.sections} onOpen={(id) => navigate(`/dean/reports/classes/${id}?kind=end_of_year`)} />
            <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
              Progressive school report. It gathers the three terms, conduct, and the verdict of the jury.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

export function PaperSwitch({
  value, onChange,
}: {
  value: "mid_term" | "end_of_term";
  onChange: (next: "mid_term" | "end_of_term") => void;
}) {
  const options = [
    { id: "mid_term" as const, label: "Mid-term" },
    { id: "end_of_term" as const, label: "End of term" },
  ];
  return (
    <div className="inline-flex rounded-xl border p-1 bg-white w-fit" style={{ borderColor: "var(--border)" }} role="tablist" aria-label="Report paper">
      {options.map((opt) => {
        const on = value === opt.id;
        return (
          <button key={opt.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(opt.id)}
            className="px-3 py-1.5 rounded-lg text-sm font-medium"
            style={on ? { backgroundColor: "var(--navy-blue)", color: "#fff" } : { color: "var(--dark-gray)" }}>
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ClassGrid({ sections, onOpen }: { sections: Data["sections"]; onOpen: (id: number) => void }) {
  const any = sections.some((s) => s.classes.length > 0);
  if (!any) return <p className="text-sm" style={{ color: "var(--mid-gray)" }}>No classes in this section yet.</p>;
  return (
    <div className="space-y-6">
      {sections.map((s) => {
        const Icon = SECTION_ICONS[s.key];
        if (!s.classes.length) return null;
        return (
          <div key={s.key}>
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--mid-gray)" }}>
              {Icon && <Icon size={14} />} {s.label}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {s.classes.map((c) => {
                const done = c.student_count > 0 && c.generated_count >= c.student_count;
                return (
                  <button key={c.id} onClick={() => onOpen(c.id)}
                    className="press-subtle text-left bg-white rounded-2xl border p-4 hover:shadow-md transition-shadow"
                    style={{ borderColor: "var(--border)" }}>
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-semibold" style={{ color: "var(--dark-gray)" }}>{c.label}</span>
                      <ChevronRight size={18} style={{ color: "var(--mid-gray)" }} />
                    </div>
                    <div className="text-xs mt-1 truncate" style={{ color: "var(--mid-gray)" }}>{c.class_teacher_name ?? "No class teacher"}</div>
                    <div className="flex items-center justify-between mt-4 text-xs">
                      <span className="flex items-center gap-1" style={{ color: "var(--mid-gray)" }}><Users size={14} /> {c.student_count} pupils</span>
                      <span className="px-2 py-0.5 rounded-full font-semibold" style={done
                        ? { backgroundColor: "color-mix(in srgb, var(--success-green) 12%, white)", color: "var(--success-green)" }
                        : { backgroundColor: "var(--light-gray)", color: "var(--dark-gray)" }}>
                        {c.generated_count}/{c.student_count} generated
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
