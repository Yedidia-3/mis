import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../components/ui/dialog";

export interface FeedingPaymentCell {
  paid_on: string;
  months: number;
  expires_on: string;
  kind?: "full" | "partial";
  unit_price?: number;
  full_amount?: number;
  amount_paid?: number;
  balance?: number;
}

export interface FeedingProfileStudent {
  id: number;
  name: string;
  student_id_number?: string | null;
  photo?: string | null;
  current_class: { id: number; name: string; p_level: { id: number; name: string } | null } | null;
}

const MONTHS = [
  { n: 1, title: "1st month" },
  { n: 2, title: "2nd month" },
  { n: 3, title: "3rd month" },
  { n: 4, title: "4th month" },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function fmtLocal(dateStr: string): string {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function rwf(n: number): string {
  return `RWF ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function classLabel(student: FeedingProfileStudent | null): string {
  const cc = student?.current_class;
  if (!cc) return "No class";
  return `${cc.p_level?.name ?? ""}${cc.name}`;
}

function mealState(cell?: FeedingPaymentCell): "none" | "active" | "soon" | "expired" {
  if (!cell?.expires_on) return cell ? "active" : "none";
  const today = new Date().toISOString().split("T")[0];
  if (cell.expires_on < today) return "expired";
  const soon = new Date();
  soon.setDate(soon.getDate() + 3);
  if (cell.expires_on <= soon.toISOString().split("T")[0]) return "soon";
  return "active";
}

const STATE_COLOR: Record<string, string> = {
  active: "var(--success-green)",
  soon: "var(--warning-amber)",
  expired: "var(--danger-red)",
  none: "var(--mid-gray)",
};

export function FeedingProfileDialog({
  open,
  onOpenChange,
  student,
  payments,
  termName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: FeedingProfileStudent | null;
  payments: Record<string, FeedingPaymentCell>;
  termName: string | null;
}) {
  const name = student?.name ?? "Student";
  const idLabel = student?.student_id_number?.trim() || (student ? String(student.id) : "—");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="pr-8">
          <DialogTitle className="sr-only">{name}</DialogTitle>
          <DialogDescription className="sr-only">
            Feeding profile for the current term.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col sm:flex-row gap-4 sm:items-center -mt-2">
          <Portrait name={name} photo={student?.photo} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>Names</p>
            <p className="text-xl font-semibold leading-tight" style={{ color: "var(--dark-gray)" }}>{name}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="text-xs font-semibold px-2 py-1 rounded-md" style={{ backgroundColor: "var(--light-gray)", color: "var(--dark-gray)" }}>
                ID {idLabel}
              </span>
              <span className="text-xs font-semibold px-2 py-1 rounded-md text-white" style={{ backgroundColor: "var(--navy-blue)" }}>
                {classLabel(student)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-2">
          <p className="text-sm font-semibold" style={{ color: "var(--dark-gray)" }}>Payment history</p>
          <p className="text-xs mt-1" style={{ color: "var(--mid-gray)" }}>
            {termName
              ? `These months are for ${termName} only. A closed term keeps its own payments, and the next term starts empty.`
              : "Month-by-month payments are shown only for the term that is open. No term is open right now."}
          </p>
        </div>

        {termName ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MONTHS.map((month) => (
              <MonthCard
                key={month.n}
                title={month.title}
                breakfast={payments[`${month.n}B`]}
                lunch={payments[`${month.n}L`]}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border px-4 py-8 text-center text-sm" style={{ borderColor: "var(--border)", color: "var(--mid-gray)" }}>
            Open a term to see this student's feeding months.
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Portrait({ name, photo }: { name: string; photo?: string | null }) {
  const [failed, setFailed] = useState(false);
  const showPhoto = !!photo && !failed;
  return (
    <div
      className="w-24 h-24 rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border"
      style={{ borderColor: "var(--border)", backgroundColor: "color-mix(in srgb, var(--navy-blue) 12%, white)" }}
    >
      {showPhoto ? (
        <img src={photo!} alt="" className="w-full h-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span className="text-2xl font-semibold" style={{ color: "var(--navy-blue)" }}>{initials(name)}</span>
      )}
    </div>
  );
}

function MonthCard({ title, breakfast, lunch }: { title: string; breakfast?: FeedingPaymentCell; lunch?: FeedingPaymentCell }) {
  return (
    <div className="rounded-xl border p-3" style={{ borderColor: "var(--border)" }}>
      <p className="text-sm font-semibold mb-2" style={{ color: "var(--dark-gray)" }}>{title}</p>
      <MealLine label="Breakfast" cell={breakfast} />
      <div className="h-px my-2" style={{ backgroundColor: "var(--border)" }} />
      <MealLine label="Lunch" cell={lunch} />
    </div>
  );
}

function MealLine({ label, cell }: { label: string; cell?: FeedingPaymentCell }) {
  const state = mealState(cell);
  const color = STATE_COLOR[state];
  let detail = "Not paid";
  if (cell) {
    const when = cell.paid_on ? `Paid ${fmtLocal(cell.paid_on)}` : "Paid";
    const until = cell.expires_on ? ` · until ${fmtLocal(cell.expires_on)}` : "";
    const money = cell.kind === "partial"
      ? ` · ${rwf(cell.amount_paid ?? 0)} received, ${rwf(cell.balance ?? 0)} left`
      : cell.kind === "full"
        ? ` · ${rwf(cell.amount_paid ?? cell.full_amount ?? 0)}`
        : "";
    const span = cell.months > 1 ? ` · ${cell.months} months` : "";
    detail = `${when}${until}${money}${span}`;
  }
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold" style={{ color: "var(--dark-gray)" }}>{label}</span>
        <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color }}>
          {state === "none" ? "Not paid" : state === "expired" ? "Expired" : state === "soon" ? "Due soon" : cell?.kind === "partial" ? "Partial" : "Paid"}
        </span>
      </div>
      <p className="text-xs mt-1" style={{ color: "var(--mid-gray)" }}>{detail}</p>
    </div>
  );
}
