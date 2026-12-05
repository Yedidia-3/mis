import { CalendarCheck2, CalendarRange, Lock } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../../../lib/api";
import { EmptyState, ErrorState, formatDate, Loading, PageHeader } from "../../components/academic";
import { Button } from "../../components/ui/button";

interface TermRow {
  id: number;
  name: string;
  sequence: number;
  start_date: string;
  end_date: string;
  status: "upcoming" | "active" | "closed";
}

interface Overview {
  academic_year: { id: number; name: string } | null;
  current_term_id: number | null;
  terms: TermRow[];
}

const STATUS: Record<TermRow["status"], { label: string; bg: string; fg: string }> = {
  upcoming: { label: "Not opened", bg: "var(--light-gray)", fg: "var(--mid-gray)" },
  active: { label: "Open · current term", bg: "color-mix(in srgb, var(--success-green) 12%, white)", fg: "var(--success-green)" },
  closed: { label: "Closed", bg: "color-mix(in srgb, var(--navy-blue) 10%, white)", fg: "var(--navy-blue)" },
};

/** Read-only term list. The dean is the only account that can open or close a term. */
export function TermStatus() {
  const navigate = useNavigate();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api.get<Overview>("/api/v1/academics/assessments/terms/overview")); }
    catch (e: any) { setError(e?.message ?? "Could not load the terms"); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const current = data?.terms.find((t) => t.id === data.current_term_id) ?? null;
  const closed = data?.terms.filter((t) => t.status === "closed") ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Terms"
        subtitle="The open term is where new recordings go. Closed terms keep the marks already recorded. Only the dean can open or close a term."
      />

      {error ? <ErrorState message={error} onRetry={load} /> : !data ? <Loading /> : !data.academic_year ? (
        <EmptyState icon={<CalendarRange size={44} />} title="No active academic year" />
      ) : (
        <>
          <div className="rounded-2xl border p-4 flex items-start gap-3"
            style={{
              borderColor: current ? "color-mix(in srgb, var(--success-green) 35%, white)" : "color-mix(in srgb, var(--warning-amber) 45%, white)",
              backgroundColor: current ? "color-mix(in srgb, var(--success-green) 6%, white)" : "color-mix(in srgb, var(--warning-amber) 8%, white)",
            }}>
            {current
              ? <CalendarCheck2 size={22} style={{ color: "var(--success-green)" }} className="mt-0.5 shrink-0" />
              : <Lock size={22} style={{ color: "var(--warning-amber)" }} className="mt-0.5 shrink-0" />}
            <div className="text-sm" style={{ color: "var(--dark-gray)" }}>
              {current ? (
                <>
                  <div className="font-semibold">Operating term: {current.name}</div>
                  <div style={{ color: "var(--mid-gray)" }}>
                    {formatDate(current.start_date)} to {formatDate(current.end_date)}. New recordings are saved in {current.name}.
                  </div>
                </>
              ) : (
                <>
                  <div className="font-semibold">No term is open</div>
                  <div style={{ color: "var(--mid-gray)" }}>
                    New recordings wait until the dean opens a term. Closed terms stay available to read.
                  </div>
                </>
              )}
            </div>
          </div>

          {data.terms.length === 0 ? (
            <EmptyState icon={<CalendarRange size={44} />} title="No terms yet">
              The dean adds the year's terms and opens the one in use.
            </EmptyState>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {data.terms.map((term) => {
                const s = STATUS[term.status];
                const isOpen = term.status === "active";
                return (
                  <div key={term.id} className="bg-white rounded-2xl border p-5"
                    style={{ borderColor: isOpen ? "var(--success-green)" : "var(--border)" }}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>
                          Term {term.sequence}
                        </div>
                        <div className="text-lg font-semibold" style={{ color: "var(--dark-gray)" }}>{term.name}</div>
                      </div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap"
                        style={{ backgroundColor: s.bg, color: s.fg }}>{s.label}</span>
                    </div>
                    <div className="text-sm mt-2" style={{ color: "var(--mid-gray)" }}>
                      {formatDate(term.start_date)} to {formatDate(term.end_date)}
                    </div>
                    <p className="text-sm mt-3" style={{ color: "var(--dark-gray)" }}>
                      {isOpen
                        ? "Recordings made now are stored in this term."
                        : term.status === "closed"
                          ? "Recordings from this term are closed with it and stay readable."
                          : "This term is not open for recordings yet."}
                    </p>
                    {(isOpen || term.status === "closed") && (
                      <Button variant="outline" className="mt-4" onClick={() => navigate(`/terms/${term.id}`)}>
                        Read recordings
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {closed.length > 0 && (
            <p className="text-sm" style={{ color: "var(--mid-gray)" }}>
              Closed: {closed.map((t) => t.name).join(", ")}.
            </p>
          )}
        </>
      )}
    </div>
  );
}
