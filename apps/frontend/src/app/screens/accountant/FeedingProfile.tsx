import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import type { FeedingPlan } from "./FeedingEnrollment";
import type { BillingMonth } from "./OpenedMonths";

export interface FeedingPaymentCell {
  paid_on: string;
  months: number;
  expires_on: string;
  kind?: "full" | "partial";
  covered_by?: string;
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

const PLANS: { id: FeedingPlan; label: string }[] = [
  { id: "both", label: "Breakfast & lunch" },
  { id: "breakfast", label: "Breakfast only" },
  { id: "lunch", label: "Lunch only" },
];

export function FeedingProfileDialog({
  open,
  onOpenChange,
  student,
  payments,
  termName,
  months,
  plan,
  nursery,
  p1,
  saving,
  onPlan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: FeedingProfileStudent | null;
  payments: Record<string, FeedingPaymentCell>;
  termName: string | null;
  months: BillingMonth[];
  plan: FeedingPlan;
  nursery: boolean;
  p1: boolean;
  saving: boolean;
  onPlan: (plan: FeedingPlan) => void;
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

        <div>
          <p className="text-sm font-semibold" style={{ color: "var(--dark-gray)" }}>Meals taken</p>
          <p className="text-xs mt-1" style={{ color: "var(--mid-gray)" }}>
            {nursery
              ? "Nursery pupils do not take lunch, so only breakfast can be recorded."
              : p1
                ? "P1 breakfast is required. Add lunch only when the family takes it."
                : "This choice is saved on the pupil. Months they do not take stay switched off."}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3">
            {PLANS.map((option) => {
              const locked = (nursery && option.id !== "breakfast") || (p1 && option.id === "lunch");
              const selected = plan === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={locked || saving}
                  onClick={() => onPlan(option.id)}
                  className="h-11 rounded-md border text-sm font-medium disabled:opacity-50"
                  style={{
                    borderColor: selected ? "var(--maroon)" : "var(--border)",
                    backgroundColor: selected ? "var(--maroon)" : "#FFFFFF",
                    color: selected ? "#FFFFFF" : "var(--dark-gray)",
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2">
          <p className="text-sm font-semibold" style={{ color: "var(--dark-gray)" }}>Payment history</p>
          <p className="text-xs mt-1" style={{ color: "var(--mid-gray)" }}>
            {termName
              ? months.length
                ? `These are the months opened for ${termName}. A month left closed, including a short December, is not shown and is not charged.`
                : `No month is open for ${termName} yet. Open September, October, or whichever months pupils are still taking.`
              : "Payments are shown only for the term the dean has open."}
          </p>
        </div>

        {termName && months.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {months.map((month) => (
              <MonthCard
                key={month.key}
                title={month.name}
                breakfast={plan === "lunch" ? undefined : payments[`${month.key}B`]}
                lunch={plan === "breakfast" ? undefined : payments[`${month.key}L`]}
                breakfastTaken={plan !== "lunch"}
                lunchTaken={plan !== "breakfast"}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border px-4 py-8 text-center text-sm" style={{ borderColor: "var(--border)", color: "var(--mid-gray)" }}>
            {termName ? "Open a month of this term to see payments here." : "Open a term to see this student's feeding months."}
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

function MonthCard({ title, breakfast, lunch, breakfastTaken, lunchTaken }: {
  title: string;
  breakfast?: FeedingPaymentCell;
  lunch?: FeedingPaymentCell;
  breakfastTaken: boolean;
  lunchTaken: boolean;
}) {
  return (
    <div className="rounded-xl border p-3" style={{ borderColor: "var(--border)" }}>
      <p className="text-sm font-semibold mb-2" style={{ color: "var(--dark-gray)" }}>{title}</p>
      <MealLine label="Breakfast" cell={breakfast} taken={breakfastTaken} />
      <div className="h-px my-2" style={{ backgroundColor: "var(--border)" }} />
      <MealLine label="Lunch" cell={lunch} taken={lunchTaken} />
    </div>
  );
}

function MealLine({ label, cell, taken }: { label: string; cell?: FeedingPaymentCell; taken: boolean }) {
  if (!taken) {
    return (
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: "var(--mid-gray)" }}>{label}</span>
          <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--mid-gray)" }}>Not taken</span>
        </div>
      </div>
    );
  }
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
    const span = cell.covered_by
      ? ` · covered by ${cell.covered_by}`
      : cell.months > 1 ? ` · ${cell.months} months` : "";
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
