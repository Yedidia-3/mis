import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../lib/api";
import { Card, CardContent } from "../../components/ui/card";

export interface BillingMonth {
  key: string;
  year: number;
  month: number;
  name: string;
  opened: boolean;
}

interface BillingMonthsResponse {
  term: { id: number; name: string; start_date: string; end_date: string } | null;
  months: BillingMonth[];
}

function fmt(date: string): string {
  if (!date) return "";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

export function ownPayments<T extends { covered_by?: string }>(payments: Record<string, T> | null | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(payments ?? {})) {
    if (value && !value.covered_by) out[key] = value;
  }
  return out;
}

export function OpenedMonths({ onChanged, onMonths }: { onChanged?: () => void; onMonths?: (months: BillingMonth[]) => void }) {
  const [data, setData] = useState<BillingMonthsResponse | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<BillingMonthsResponse>("/api/v1/accountant/billing-months");
      setData(res);
      onMonths?.(res?.months ?? []);
    } catch (err: any) {
      toast.error(err.message ?? "Could not load the months of this term");
    }
  }, [onMonths]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (month: BillingMonth) => {
    setBusyKey(month.key);
    try {
      const res = month.opened
        ? await api.delete<BillingMonthsResponse>(`/api/v1/accountant/billing-months/${month.year}/${month.month}`)
        : await api.post<BillingMonthsResponse>("/api/v1/accountant/billing-months", { year: month.year, month: month.month });
      setData(res);
      onMonths?.(res?.months ?? []);
      toast.success(month.opened ? `${month.name} is closed and will not be charged` : `${month.name} is open for payment`);
      onChanged?.();
    } catch (err: any) {
      toast.error(err.message ?? `Could not change ${month.name}`);
    } finally {
      setBusyKey(null);
    }
  };

  const term = data?.term;
  const months = data?.months ?? [];

  return (
    <Card style={{ borderColor: "var(--border)" }}>
      <CardContent className="p-5">
        <p className="font-semibold" style={{ color: "var(--dark-gray)" }}>Months of this term</p>
        {!data ? (
          <div className="flex items-center gap-2 mt-3 text-sm" style={{ color: "var(--mid-gray)" }}>
            <Loader2 className="animate-spin" size={16} /> Loading the term
          </div>
        ) : !term ? (
          <p className="text-sm mt-2" style={{ color: "var(--mid-gray)" }}>
            The dean has not opened a term, so no month can be opened for feeding or transport.
          </p>
        ) : (
          <>
            <p className="text-sm mt-1" style={{ color: "var(--dark-gray)" }}>
              {term.name} runs {fmt(term.start_date)} to {fmt(term.end_date)}. Open a month by its name only while pupils are still taking the service.
            </p>
            <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
              If classes stop on 7 December, leave December closed. A closed month is not a column and is not charged. Payments already recorded line up with these months in order: the old first month appears when you open the first month of the term.
            </p>
            <div className="flex flex-wrap gap-2 mt-4">
              {months.map((month) => (
                <button
                  key={month.key}
                  type="button"
                  disabled={busyKey === month.key}
                  onClick={() => toggle(month)}
                  className="h-11 px-4 rounded-md border text-sm font-medium disabled:opacity-60"
                  style={{
                    borderColor: month.opened ? "var(--maroon)" : "var(--border)",
                    backgroundColor: month.opened ? "var(--maroon)" : "#FFFFFF",
                    color: month.opened ? "#FFFFFF" : "var(--dark-gray)",
                  }}
                >
                  {busyKey === month.key ? "Saving…" : month.opened ? `${month.name} · open` : `Open ${month.name}`}
                </button>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
