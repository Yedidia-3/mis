import { useState, useEffect, useMemo, useRef } from "react";
import { FileText, Download, CheckSquare, Loader2, Printer, RotateCcw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { api } from "../../../lib/api";
import { toast } from "sonner";

interface ExpiringEnrollment {
  id: number;
  row_key?: string;
  unpaid?: boolean;
  service?: string;
  months_due?: number;
  months_label?: string;
  amount_due?: number | null;
  type: 'feeding' | 'transport';
  meal_type: string | null;
  expiry_date: string;
  student: {
    id: number;
    name: string;
    current_class: { name: string; p_level: { name: string; }; } | null;
  } | null;
  zone: { name: string; } | null;
  half_way?: boolean;
}

const FILTER_OPTIONS = [
  { label: 'Expiring Today', days: 0 },
  { label: 'Expiring in 2 Days', days: 2 },
  { label: 'Expiring in 3 Days', days: 3 },
  { label: 'Expiring in 7 Days', days: 7 },
];

// Friendly fill-in fields. Staff click a button to drop one in — they never
// type code. Each [Field] is automatically replaced with the student's detail.
const TOKENS: { token: string; label: string; desc: string }[] = [
  { token: "[Student Name]", label: "Student Name", desc: "e.g. Alice Mukamana" },
  { token: "[Class]",        label: "Class",        desc: "e.g. P2A" },
  { token: "[Service]",      label: "Service",      desc: "Breakfast, Lunch, Transport" },
  { token: "[Payment Services]", label: "Payment Services", desc: "Breakfast, Lunch, Transport" },
  { token: "[Months Due]",   label: "Months Due",   desc: "e.g. 2 months · October and November" },
  { token: "[Amount Due]",   label: "Amount Due",   desc: "e.g. RWF 30,000" },
  { token: "[Expiry Date]",  label: "Expiry Date",  desc: "e.g. 12 Jun 2026" },
  { token: "[Today's Date]", label: "Today's Date", desc: "today's date" },
];

const PREVIOUS_TEMPLATE =
`Dear Parent/Guardian of [Student Name],

This is a friendly reminder that your child's [Service] subscription (Class [Class]) expires on [Expiry Date].

Kindly visit the school accounting office to renew before the expiry date so the service is not interrupted.

Thank you for your cooperation,
Jericho School — Accounting Office
[Today's Date]`;

const DEFAULT_TEMPLATE =
`Dear Parent/Guardian of [Student Name],

[Student Name] (Class [Class]) is due to pay for [Service].
This covers [Months Due].
Amount due: [Amount Due].
Cover: [Expiry Date].

Kindly visit the school accounting office to settle this so the service is not interrupted.

Thank you for your cooperation,
Jericho School — Accounting Office
[Today's Date]`;

const TEMPLATE_KEY = "jericho.communique.template.v2";

function fmtDate(d: string): string {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, day ?? 1).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const SERVICE_NAMES = ["Breakfast", "Lunch", "Transport"] as const;

/** The name only. No zone, no “feeding”, so the same word fits any language. */
function paymentServiceName(e: ExpiringEnrollment): string {
  if (e.type === "transport") return "Transport";
  if (e.meal_type === "lunch") return "Lunch";
  if (e.meal_type === "breakfast") return "Breakfast";
  const service = (e.service ?? "").toLowerCase();
  if (service.includes("lunch") && !service.includes("breakfast")) return "Lunch";
  if (service.includes("transport")) return "Transport";
  return "Breakfast";
}

interface ServiceDue {
  name: string;
  months: string;
  amount: number | null;
  expiry: string;
  halfWay?: boolean;
}

interface StudentReminder {
  key: string;
  name: string;
  className: string;
  levelName: string;
  services: ServiceDue[];
}

function studentKey(e: ExpiringEnrollment): string {
  return e.student?.id != null ? `student:${e.student.id}` : `row:${rowKey(e)}`;
}

function shortMonths(label: string): string {
  return label.replace(/^\d+ months? · /, "");
}

/** One communiqué per pupil, with every service they owe on that same record. */
function groupStudents(rows: ExpiringEnrollment[]): StudentReminder[] {
  const order: string[] = [];
  const map = new Map<string, ExpiringEnrollment[]>();
  for (const row of rows) {
    const key = studentKey(row);
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(row);
  }
  return order.map((key) => {
    const group = map.get(key)!;
    const byName = new Map<string, ExpiringEnrollment[]>();
    for (const row of group) {
      const name = paymentServiceName(row);
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name)!.push(row);
    }
    const services = SERVICE_NAMES.filter((name) => byName.has(name)).map((name) => {
      const items = byName.get(name)!;
      const months = [...new Set(items.map((item) => shortMonths(item.months_label || "")).filter(Boolean))].join("; ");
      const amounts = items.map((item) => item.amount_due).filter((amount): amount is number => amount != null);
      const dates = [...new Set(items.map((item) => item.unpaid || !item.expiry_date ? "not yet paid" : fmtDate(item.expiry_date)))];
      return {
        name,
        months,
        amount: amounts.length ? amounts.reduce((sum, amount) => sum + amount, 0) : null,
        expiry: dates.join(", "),
        halfWay: name === "Transport" && items.some((item) => item.half_way === true),
      };
    });
    const first = group[0];
    return {
      key,
      name: first.student?.name ?? "—",
      className: getClassName(first),
      levelName: first.student?.current_class?.p_level?.name ?? "",
      services,
    };
  });
}

function serviceLabel(service: ServiceDue): string {
  return service.halfWay ? `${service.name} · Half-way` : service.name;
}

function servicesText(student: StudentReminder): string {
  return student.services.map((service) => service.name).join(", ");
}

function monthsText(student: StudentReminder): string {
  return student.services.map((service) => service.months ? `${serviceLabel(service)}: ${service.months}` : serviceLabel(service)).join("; ");
}

function amountText(student: StudentReminder): string {
  const amounts = student.services.map((service) => service.amount).filter((amount): amount is number => amount != null);
  return amounts.length ? rwf(amounts.reduce((sum, amount) => sum + amount, 0)) : "";
}

function expiryText(student: StudentReminder): string {
  if (student.services.length <= 1) return student.services[0]?.expiry || "not yet paid";
  return student.services.map((service) => `${serviceLabel(service)} ${service.expiry}`).join(", ");
}

function dueSummaryStudent(student: StudentReminder): string {
  const lines = student.services.map((service) => [
    serviceLabel(service),
    service.months,
    service.amount != null ? rwf(service.amount) : "",
    service.expiry,
  ].filter(Boolean).join(" · "));
  const total = amountText(student);
  return lines.join("\n") + (student.services.length > 1 && total ? `\nTotal ${total}` : "");
}

function getClassName(e: ExpiringEnrollment): string {
  if (!e.student?.current_class) return '—';
  return `${e.student.current_class.p_level?.name ?? ''}${e.student.current_class.name}`;
}

function byLabel(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function compactLabel(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

/** P1 matches P1A and P1B. It does not match P3, P6, or P10. */
function classInLevel(className: string, level: string): boolean {
  const code = compactLabel(className);
  const want = compactLabel(level);
  if (!want || !code || code === "—") return false;
  if (code === want) return true;
  if (!code.startsWith(want)) return false;
  return !/[0-9]/.test(code.charAt(want.length));
}

function inScope(student: StudentReminder, level: string, klass: string): boolean {
  if (klass !== "all" && compactLabel(student.className) !== compactLabel(klass)) return false;
  if (level === "all") return true;
  // The class printed on the letter decides. P3C and P6A stay out of a P1 job.
  if (student.className && student.className !== "—") return classInLevel(student.className, level);
  return compactLabel(student.levelName) === compactLabel(level);
}

function studentDue(student: StudentReminder): number {
  return student.services.reduce((sum, service) => sum + (service.amount ?? 0), 0);
}

function rowKey(e: ExpiringEnrollment): string {
  return e.row_key || `${e.id}:${e.meal_type ?? "row"}`;
}

function rwf(n: number): string {
  return `RWF ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function fillTemplate(tpl: string, student: StudentReminder): string {
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  // Payment Services is replaced first so it is not partly eaten by [Service].
  // Both tokens are the short names together: Breakfast, Lunch, Transport.
  return tpl
    .split("[Payment Services]").join(servicesText(student))
    .split("[Student Name]").join(student.name === "—" ? "" : student.name)
    .split("[Class]").join(student.className)
    .split("[Service]").join(servicesText(student))
    .split("[Months Due]").join(monthsText(student))
    .split("[Amount Due]").join(amountText(student))
    .split("[Expiry Date]").join(expiryText(student))
    .split("[Today's Date]").join(today);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Real colours. The print window does not inherit the app's CSS variables. */
const PRINT_COLORS = {
  maroon: "#800020",
  navy: "#001F5B",
  gold: "#C9A84C",
  ink: "#2C2C2C",
  unpaid: "#C0392B",
  cover: "#D97706",
};

const RECORD_TOKENS = [
  "[Payment Services]",
  "[Student Name]",
  "[Class]",
  "[Service]",
  "[Months Due]",
  "[Amount Due]",
  "[Expiry Date]",
  "[Today's Date]",
] as const;

function recordValues(student: StudentReminder): Record<string, string> {
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return {
    "[Payment Services]": servicesText(student),
    "[Student Name]": student.name === "—" ? "" : student.name,
    "[Class]": student.className,
    "[Service]": servicesText(student),
    "[Months Due]": monthsText(student),
    "[Amount Due]": amountText(student),
    "[Expiry Date]": expiryText(student),
    "[Today's Date]": today,
  };
}

/** The filled-in records — name, class, service, months, amount, date — print in bold. */
function boldRecord(value: string): string {
  const marked = escapeHtml(value)
    .replace(/not yet paid/g, `<span class="unpaid">not yet paid</span>`)
    .replace(/RWF [\d,]+(?:\.\d+)?/g, (amount) => `<span class="amount">${amount}</span>`);
  return `<strong class="rec">${marked}</strong>`;
}

function fillTemplateHtml(tpl: string, student: StudentReminder): string {
  const values = recordValues(student);
  let html = escapeHtml(tpl);
  for (const token of RECORD_TOKENS) html = html.split(token).join(boldRecord(values[token] ?? ""));
  return html.replace(/\n/g, "<br/>");
}

function RecordValue({ value }: { value: string }) {
  const parts = value.split(/(not yet paid|RWF [\d,]+(?:\.\d+)?)/g);
  return (
    <strong>
      {parts.map((part, index) => {
        if (part === "not yet paid") return <span key={index} style={{ color: "var(--danger-red)" }}>{part}</span>;
        if (part.startsWith("RWF ")) return <span key={index} style={{ color: "var(--maroon)" }}>{part}</span>;
        return <span key={index}>{part}</span>;
      })}
    </strong>
  );
}

function previewBody(template: string, student: StudentReminder) {
  const values = recordValues(student);
  const parts = template.split(/(\[Payment Services\]|\[Student Name\]|\[Class\]|\[Service\]|\[Months Due\]|\[Amount Due\]|\[Expiry Date\]|\[Today's Date\])/g);
  return parts.map((part, index) => (
    part in values ? <RecordValue key={index} value={values[part]} /> : <span key={index}>{part}</span>
  ));
}

function dueLinesHtml(student: StudentReminder): string {
  const lines = student.services.map((service) => {
    const bits = [
      boldRecord(serviceLabel(service)),
      service.months ? boldRecord(service.months) : "",
      service.amount != null ? boldRecord(rwf(service.amount)) : "",
    ].filter(Boolean);
    const status = boldRecord(service.expiry);
    return `<div class="due-line">${bits.join(" · ")} · ${status}</div>`;
  });
  const total = amountText(student);
  if (student.services.length > 1 && total) {
    lines.push(`<div class="total">Total <span class="amount">${escapeHtml(total)}</span></div>`);
  }
  return lines.join("");
}

interface ClassListGroup {
  className: string;
  levelName: string;
  pupils: StudentReminder[];
}

function classGroups(pupils: StudentReminder[]): ClassListGroup[] {
  const map = new Map<string, StudentReminder[]>();
  for (const pupil of pupils) {
    const name = pupil.className && pupil.className !== "—" ? pupil.className : "No class";
    if (!map.has(name)) map.set(name, []);
    map.get(name)!.push(pupil);
  }
  return [...map.entries()]
    .sort((a, b) => byLabel(a[0], b[0]))
    .map(([className, group]) => ({
      className,
      levelName: group[0]?.levelName ?? "",
      pupils: [...group].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
    }));
}

function classListPage(group: ClassListGroup, today: string): string {
  const due = group.pupils.reduce((sum, pupil) => sum + studentDue(pupil), 0);
  const rows = group.pupils.map((pupil, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${boldRecord(pupil.name)}</td>
      <td>${boldRecord(servicesText(pupil))}</td>
      <td>${boldRecord(pupil.services.map((service) => service.months || serviceLabel(service)).join("; "))}</td>
      <td>${boldRecord(amountText(pupil) || "—")}</td>
      <td>${boldRecord(expiryText(pupil).replaceAll("not yet paid", "Not paid"))}</td>
    </tr>`).join("");
  return `
    <section class="list-page">
      <div class="head">JERICHO SCHOOL <span class="sub">— Class list</span></div>
      <h2>${escapeHtml(group.className)}</h2>
      <p class="meta">${escapeHtml(today)} · ${boldRecord(String(group.pupils.length))} pupil${group.pupils.length === 1 ? "" : "s"} · ${boldRecord(rwf(due))} due</p>
      <table>
        <thead>
          <tr><th>#</th><th>Student</th><th>Service</th><th>Months</th><th>Amount due</th><th>Cover</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="note">Hand this list to ${escapeHtml(group.className)}. Each bold name has a communiqué. Give that communiqué to the pupil named here.</p>
    </section>`;
}

const PRINT_BASE = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Arial, Helvetica, sans-serif; color: ${PRINT_COLORS.ink}; margin: 0; }
  .head { color: ${PRINT_COLORS.maroon}; font-weight: 800; }
  .sub { color: ${PRINT_COLORS.navy}; font-weight: 600; }
  .due, .due-line { font-weight: 700; }
  .rule { background: ${PRINT_COLORS.gold}; }
  .unpaid { color: ${PRINT_COLORS.unpaid}; font-weight: 800; }
  .cover { color: ${PRINT_COLORS.cover}; font-weight: 800; }
  .amount, .total { color: ${PRINT_COLORS.maroon}; font-weight: 800; }
  .rec { font-weight: 800; }
`;

function openPrintDocument(title: string, body: string, css: string): boolean {
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
    <style>${PRINT_BASE}${css}</style></head><body>${body}</body></html>`;
  const w = window.open("", "_blank", "width=900,height=900");
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); }, 300);
  return true;
}

export function CommuniqueGenerator() {
  const [students, setStudents] = useState<StudentReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterDays, setFilterDays] = useState<string>("3");
  const [levelFilter, setLevelFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [currentStep, setCurrentStep] = useState<"select" | "compose">("select");
  const [template, setTemplate] = useState<string>(() => {
    const saved = localStorage.getItem(TEMPLATE_KEY);
    if (!saved || saved === PREVIOUS_TEMPLATE) return DEFAULT_TEMPLATE;
    return saved;
  });
  const [perPage, setPerPage] = useState<string>("4");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const load = async (days: number) => {
    setLoading(true);
    setSelected(new Set());
    try {
      const res = await api.get<any>(`/api/v1/accountant/enrollments/expiring?days=${days}`);
      const list: ExpiringEnrollment[] = Array.isArray(res) ? res : res.data ?? [];
      const grouped = groupStudents(list);
      setStudents(grouped);
    } catch {
      toast.error('Failed to load expiring enrollments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(+filterDays); }, [filterDays]);
  useEffect(() => { localStorage.setItem(TEMPLATE_KEY, template); }, [template]);

  const levels = useMemo(
    () => [...new Set(students.map((student) => student.levelName).filter(Boolean))].sort(byLabel),
    [students],
  );
  const classes = useMemo(() => {
    const pool = students.filter((student) => inScope(student, levelFilter, "all"));
    return [...new Set(pool.map((student) => student.className).filter((name) => name && name !== "—"))].sort(byLabel);
  }, [students, levelFilter]);
  const visible = useMemo(
    () => students.filter((student) => inScope(student, levelFilter, classFilter)),
    [students, levelFilter, classFilter],
  );
  // The filter is the print job. Choosing P1 drops P3 and P6 from the selection.
  useEffect(() => {
    setSelected(new Set(students.filter((student) => inScope(student, levelFilter, classFilter)).map((student) => student.key)));
  }, [students, levelFilter, classFilter]);
  const visibleSelected = visible.filter((student) => selected.has(student.key)).length;
  const visibleDue = visible.reduce((sum, student) => sum + studentDue(student), 0);
  const allVisibleSelected = visible.length > 0 && visibleSelected === visible.length;
  const narrowed = levelFilter !== "all" || classFilter !== "all";

  const chooseLevel = (value: string) => {
    setLevelFilter(value);
    if (value !== "all" && classFilter !== "all") {
      const stillThere = students.some((student) => inScope(student, value, classFilter));
      if (!stillThere) setClassFilter("all");
    }
  };

  const scopeLabel = classFilter !== "all" ? classFilter : levelFilter !== "all" ? levelFilter : "All classes";

  const handleSelectVisible = (checked: boolean) => {
    const next = new Set(selected);
    for (const student of visible) {
      if (checked) next.add(student.key);
      else next.delete(student.key);
    }
    setSelected(next);
  };

  const handleSelect = (key: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(key); else next.delete(key);
    setSelected(next);
  };

  const selectedStudents = students.filter((student) => selected.has(student.key));
  const selectedCount = selectedStudents.length;

  const insertToken = (token: string) => {
    const ta = textareaRef.current;
    if (!ta) { setTemplate(t => t + token); return; }
    const start = ta.selectionStart ?? template.length;
    const end = ta.selectionEnd ?? template.length;
    const next = template.slice(0, start) + token + template.slice(end);
    setTemplate(next);
    // restore caret after the inserted token
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + token.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  const listPupils = visible.filter((student) => selected.has(student.key));
  const lists = classGroups(listPupils);

  const handlePrint = () => {
    if (listPupils.length === 0) { toast.error("Select at least one student in this list"); return; }

    const per = Math.max(1, +perPage);
    const single = per === 1;
    // One class finishes before the next begins, and a page never mixes classes.
    const pages: StudentReminder[][] = [];
    for (const group of classGroups(listPupils)) {
      for (let i = 0; i < group.pupils.length; i += per) pages.push(group.pupils.slice(i, i + per));
    }

    const slipHtml = (student: StudentReminder) => `
      <div class="slip">
        <div class="head">JERICHO SCHOOL <span class="sub">— ${escapeHtml(student.className)} Payment Reminder</span></div>
        <div class="due">${dueLinesHtml(student)}</div>
        <div class="rule"></div>
        <div class="body">${fillTemplateHtml(template, student)}</div>
      </div>`;

    const pagesHtml = pages.map(group =>
      `<div class="page">${group.map(slipHtml).join('<div class="cut"></div>')}</div>`
    ).join("");

    const css = single
      ? `
        .page { page-break-after: always; padding: 56px 64px; }
        .page:last-child { page-break-after: auto; }
        .head { font-size:26px; text-align:center; }
        .sub { font-size:14px; }
        .due { text-align:center; font-size:15px; margin-top:10px; }
        .rule { height:4px; margin-top:16px; }
        .body { font-size:16px; line-height:1.8; margin-top:16px; }
        .cut { display:none; }`
      : `
        .page { page-break-after: always; padding: 24px 28px; }
        .page:last-child { page-break-after: auto; }
        .slip { padding: 10px 4px; }
        .head { font-size:15px; }
        .sub { font-size:11px; }
        .due { font-size:12px; margin-top:4px; }
        .rule { height:3px; margin-top:8px; }
        .body { font-size:12.5px; line-height:1.45; margin-top:8px; }
        .cut { border-top:1px dashed #B0B0B0; margin:6px 0; }`;

    if (!openPrintDocument(`Communiqués — ${scopeLabel}`, pagesHtml, css)) {
      toast.error("Pop-up blocked — allow pop-ups to print");
      return;
    }
    toast.success(`${listPupils.length} communiqué(s) prepared — ${pages.length} page${pages.length !== 1 ? "s" : ""}`);
  };

  const handlePrintLists = () => {
    if (lists.length === 0) { toast.error("Select at least one student in this list"); return; }
    const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    const body = lists.map((group) => classListPage(group, today)).join("");
    const css = `
      .list-page { page-break-after: always; padding: 28px 32px; }
      .list-page:last-child { page-break-after: auto; }
      .head { font-size: 22px; text-align: center; }
      .sub { font-size: 13px; }
      h2 { margin: 8px 0 0; text-align: center; color: ${PRINT_COLORS.navy}; font-size: 20px; }
      .meta { text-align: center; font-size: 13px; margin: 6px 0 14px; }
      table { width: 100%; border-collapse: collapse; }
      th { background: ${PRINT_COLORS.navy}; color: #fff; text-align: left; padding: 7px 8px; font-size: 12px; }
      td { border-bottom: 1px solid #E4E4E4; padding: 7px 8px; font-size: 12.5px; vertical-align: top; }
      .note { margin-top: 14px; font-size: 12.5px; }
    `;
    if (!openPrintDocument(`Class lists — ${scopeLabel}`, body, css)) {
      toast.error("Pop-up blocked — allow pop-ups to print");
      return;
    }
    toast.success(`${lists.length} class list${lists.length === 1 ? "" : "s"} prepared`);
  };

  const handleDownload = () => {
    if (listPupils.length === 0) { toast.error("Select at least one student in this list"); return; }
    const text = listPupils.map((student) =>
      dueSummaryStudent(student) + "\n\n" + fillTemplate(template, student) + "\n\n" + "—".repeat(40) + "\n\n"
    ).join("");
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `communiques-${new Date().toISOString().split("T")[0]}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${listPupils.length} communiqué(s) downloaded`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold" style={{ color: "var(--dark-gray)" }}>Generate Communiqué</h1>
        <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
          Each pupil is listed once, with every service they still owe. A ticked month stays off this list. Choose a P-level and a class, then print that class list and send it with the communiqués. The pupil's name, class, service, months, and amount print in bold.
        </p>
      </div>

      {/* Step Indicator */}
      <Card style={{ borderColor: "var(--border)" }}>
        <CardContent className="p-4">
          <div className="flex items-center">
            {["Select Students", "Write & Generate"].map((step, index) => {
              const stepKey = ["select", "compose"][index];
              const active = currentStep === stepKey;
              return (
                <div key={step} className="flex items-center flex-1">
                  <div className="flex flex-col items-center">
                    <div className="w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm"
                      style={{ backgroundColor: active ? "var(--maroon)" : "var(--border)", color: active ? "#FFFFFF" : "var(--mid-gray)" }}>
                      {index + 1}
                    </div>
                    <p className="text-sm mt-2 font-medium whitespace-nowrap"
                      style={{ color: active ? "var(--maroon)" : "var(--mid-gray)" }}>{step}</p>
                  </div>
                  {index < 1 && <div className="h-0.5 flex-1 mx-4 -mt-6" style={{ backgroundColor: "var(--border)" }} />}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Step 1: Select Students */}
      {currentStep === "select" && (
        <Card style={{ borderColor: "var(--border)" }}>
          <CardHeader>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <CardTitle>Reminders</CardTitle>
              <div className="flex flex-col sm:flex-row gap-2">
                <Select value={levels.includes(levelFilter) ? levelFilter : "all"} onValueChange={chooseLevel}>
                  <SelectTrigger className="w-full sm:w-40 h-10 bg-white" aria-label="P-level"><SelectValue placeholder="P-level" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All levels</SelectItem>
                    {levels.map((level) => <SelectItem key={level} value={level}>{level}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={classes.includes(classFilter) ? classFilter : "all"} onValueChange={setClassFilter}>
                  <SelectTrigger className="w-full sm:w-40 h-10 bg-white" aria-label="Class"><SelectValue placeholder="Class" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All classes</SelectItem>
                    {classes.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={filterDays} onValueChange={setFilterDays}>
                  <SelectTrigger className="w-full sm:w-52 h-10 bg-white" aria-label="Expiry window"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FILTER_OPTIONS.map(o => <SelectItem key={o.days} value={String(o.days)}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {!loading && students.length > 0 && (
              <div className="sticky top-0 z-20 -mx-6 px-6 py-3 mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b bg-white"
                style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center gap-3">
                  <Checkbox checked={allVisibleSelected}
                    onCheckedChange={(checked) => handleSelectVisible(checked === true)}
                    aria-label={narrowed ? "Select every pupil in this class" : "Select every pupil who is due"} />
                  <div>
                    <p className="font-medium" style={{ color: "var(--dark-gray)" }}>
                      {visibleSelected} of {visible.length} shown
                    </p>
                    <p className="text-xs" style={{ color: "var(--mid-gray)" }}>
                      {narrowed
                        ? `${scopeLabel} only · ${visible.length} pupil${visible.length === 1 ? "" : "s"} · ${rwf(visibleDue)} due. Other levels are not in this print.`
                        : "Everyone listed is due. Choose a P-level or a class before printing, so the job is that level only."}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Button variant="outline" onClick={handlePrintLists} disabled={listPupils.length === 0}
                    className="h-11 w-full sm:w-auto" style={{ color: "var(--maroon)", borderColor: "var(--maroon)" }}>
                    <Printer size={16} className="mr-2" /> Print {scopeLabel} list
                  </Button>
                  <Button onClick={() => setCurrentStep("compose")} disabled={selectedCount === 0}
                    className="h-11 w-full sm:w-auto" style={{ backgroundColor: "var(--maroon)", color: "#FFFFFF" }}>
                    <CheckSquare size={16} className="mr-2" /> Continue to Write Message
                  </Button>
                </div>
              </div>
            )}
            {loading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin" size={28} style={{ color: "var(--navy-blue)" }} />
              </div>
            ) : students.length === 0 ? (
              <div className="text-center py-12">
                <FileText size={48} className="mx-auto mb-3" style={{ color: "var(--mid-gray)" }} />
                <p className="text-lg font-semibold" style={{ color: "var(--dark-gray)" }}>No reminders</p>
                <p className="text-sm mt-2" style={{ color: "var(--mid-gray)" }}>
                  Nothing is expiring in this window, and every P1 pupil has paid breakfast.
                </p>
              </div>
            ) : visible.length === 0 ? (
              <div className="text-center py-12">
                <FileText size={48} className="mx-auto mb-3" style={{ color: "var(--mid-gray)" }} />
                <p className="text-lg font-semibold" style={{ color: "var(--dark-gray)" }}>Nothing due in this class</p>
                <p className="text-sm mt-2" style={{ color: "var(--mid-gray)" }}>
                  {classFilter !== "all" ? classFilter : levelFilter} has no reminder in this window. Choose another class, or all classes.
                </p>
              </div>
            ) : (
              <>
                <div className="border rounded-lg overflow-x-auto" style={{ borderColor: "var(--border)" }}>
                  <Table>
                    <TableHeader style={{ backgroundColor: "var(--navy-blue)" }}>
                      <TableRow>
                        <TableHead className="text-white w-12">
                          <Checkbox checked={allVisibleSelected}
                            onCheckedChange={(checked) => handleSelectVisible(checked === true)} />
                        </TableHead>
                        <TableHead className="text-white">Student</TableHead>
                        <TableHead className="text-white">Class</TableHead>
                        <TableHead className="text-white">Due</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.map((student, index) => (
                        <TableRow key={student.key} style={{ backgroundColor: index % 2 === 0 ? "#FFFFFF" : "var(--light-gray)" }}>
                          <TableCell>
                            <Checkbox checked={selected.has(student.key)}
                              onCheckedChange={(checked) => handleSelect(student.key, checked as boolean)} />
                          </TableCell>
                          <TableCell className="font-medium" style={{ color: "var(--dark-gray)" }}>{student.name}</TableCell>
                          <TableCell>
                            <span className="px-2 py-1 rounded text-xs font-semibold text-white"
                              style={{ backgroundColor: "var(--navy-blue)" }}>{student.className}</span>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium" style={{ color: "var(--dark-gray)" }}>{servicesText(student)}</div>
                            <div className="mt-1 space-y-1">
                              {student.services.map((service) => (
                                <div key={service.name} className="text-sm" style={{ color: "var(--dark-gray)" }}>
                                  <span className="font-medium">{serviceLabel(service)}</span>
                                  {service.months ? ` · ${service.months}` : ""}
                                  {service.amount != null ? ` · ${rwf(service.amount)}` : ""}
                                  <span className="text-xs ml-1" style={{ color: service.expiry.includes("not yet paid") ? "var(--danger-red)" : "var(--warning-amber)" }}>
                                    {service.expiry === "not yet paid" ? "Not paid" : service.expiry}
                                  </span>
                                </div>
                              ))}
                            </div>
                            {student.services.length > 1 && amountText(student) && (
                              <div className="text-sm font-semibold mt-1" style={{ color: "var(--maroon)" }}>Total {amountText(student)}</div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 2: Write & Generate */}
      {currentStep === "compose" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Editor */}
          <Card style={{ borderColor: "var(--border)" }}>
            <CardHeader>
              <CardTitle>Your Message</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm mb-2" style={{ color: "var(--mid-gray)" }}>
                  Click a button to drop in a detail — it fills in automatically for each student:
                </p>
                <div className="flex flex-wrap gap-2">
                  {TOKENS.map(t => (
                    <button key={t.token} onClick={() => insertToken(t.token)} title={`Inserts the ${t.desc}`}
                      className="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors hover:bg-gray-50"
                      style={{ borderColor: "var(--gold)", color: "var(--maroon)", backgroundColor: "#FFFDF5" }}>
                      + {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                ref={textareaRef}
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                rows={14}
                className="w-full rounded-lg border p-4 text-sm leading-relaxed font-mono resize-y focus:outline-none"
                style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
                placeholder="Write your communiqué here. Use the placeholder buttons above."
              />

              <div className="flex items-center justify-between">
                <Button variant="ghost" size="sm" onClick={() => setTemplate(DEFAULT_TEMPLATE)}
                  style={{ color: "var(--mid-gray)" }}>
                  <RotateCcw size={14} className="mr-1" /> Reset to default
                </Button>
                <span className="text-xs" style={{ color: "var(--mid-gray)" }}>Your message is saved automatically</span>
              </div>
            </CardContent>
          </Card>

          {/* Live preview */}
          <Card style={{ borderColor: "var(--border)" }}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Live Preview</CardTitle>
                {listPupils[0] && (
                  <span className="text-xs" style={{ color: "var(--mid-gray)" }}>
                    Showing: <strong style={{ color: "var(--dark-gray)" }}>{listPupils[0].name}</strong>
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="border-2 border-dashed rounded-lg p-6"
                style={{ borderColor: "var(--border)", backgroundColor: "#FAFAFA", minHeight: 280 }}>
                <div className="text-center">
                  <div className="text-xl font-extrabold" style={{ color: "var(--maroon)" }}>JERICHO SCHOOL</div>
                  <div className="text-sm" style={{ color: "var(--navy-blue)" }}>Payment Reminder</div>
                </div>
                <div className="h-1 my-4" style={{ backgroundColor: "var(--gold)" }} />
                {listPupils[0] && (
                  <div className="text-sm mb-3 space-y-1" style={{ color: "var(--dark-gray)" }}>
                    {listPupils[0].services.map((service) => (
                      <div key={service.name}>
                        <RecordValue value={serviceLabel(service)} />
                        {service.months ? <> · <RecordValue value={service.months} /></> : null}
                        {service.amount != null && <> · <RecordValue value={rwf(service.amount)} /></>}
                        {" · "}
                        <RecordValue value={service.expiry === "not yet paid" ? "Not paid" : service.expiry} />
                      </div>
                    ))}
                    {listPupils[0].services.length > 1 && amountText(listPupils[0]) && (
                      <div><RecordValue value={`Total ${amountText(listPupils[0])}`} /></div>
                    )}
                  </div>
                )}
                <p className="text-sm whitespace-pre-wrap leading-relaxed" style={{ color: "var(--dark-gray)" }}>
                  {listPupils[0] ? previewBody(template, listPupils[0]) : "Select students to preview."}
                </p>
              </div>

              <div className="mt-4 p-3 rounded-lg" style={{ backgroundColor: "#F0FDF4" }}>
                <p className="text-sm" style={{ color: "var(--success-green)" }}>
                  This print is <strong>{scopeLabel}</strong> only
                  {listPupils.length > 0 && (
                    <> — <strong>{listPupils.length}</strong> pupil{listPupils.length === 1 ? "" : "s"}, <strong>{Math.ceil(listPupils.length / Math.max(1, +perPage))}</strong> page{Math.ceil(listPupils.length / Math.max(1, +perPage)) !== 1 ? "s" : ""}.</>
                  )}
                  {narrowed ? " Other levels are left out." : ""}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2" style={{ borderColor: "var(--border)" }}>
            <CardHeader>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <CardTitle>Class lists</CardTitle>
                  <p className="text-sm mt-1" style={{ color: "var(--mid-gray)" }}>
                    One sheet per class. Send it with the communiqués so the class knows who to give them to.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Select value={levels.includes(levelFilter) ? levelFilter : "all"} onValueChange={chooseLevel}>
                    <SelectTrigger className="w-full sm:w-40 h-10 bg-white" aria-label="P-level"><SelectValue placeholder="P-level" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All levels</SelectItem>
                      {levels.map((level) => <SelectItem key={level} value={level}>{level}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={classes.includes(classFilter) ? classFilter : "all"} onValueChange={setClassFilter}>
                    <SelectTrigger className="w-full sm:w-40 h-10 bg-white" aria-label="Class"><SelectValue placeholder="Class" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All classes</SelectItem>
                      {classes.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button variant="outline" onClick={handlePrintLists} disabled={lists.length === 0} className="h-10"
                    style={{ color: "var(--maroon)", borderColor: "var(--maroon)" }}>
                    <Printer size={16} className="mr-2" /> Print {scopeLabel} list
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {lists.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--mid-gray)" }}>
                  No selected pupil in this level or class. Choose another class, or go back and tick the pupils.
                </p>
              ) : lists.map((group) => (
                <div key={group.className}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                    <h3 className="text-base font-semibold" style={{ color: "var(--navy-blue)" }}>{group.className}</h3>
                    <p className="text-sm" style={{ color: "var(--mid-gray)" }}>
                      <strong style={{ color: "var(--dark-gray)" }}>{group.pupils.length}</strong> pupil{group.pupils.length === 1 ? "" : "s"}
                      {" · "}
                      <strong style={{ color: "var(--maroon)" }}>{rwf(group.pupils.reduce((sum, pupil) => sum + studentDue(pupil), 0))}</strong> due
                    </p>
                  </div>
                  <div className="border rounded-lg overflow-x-auto" style={{ borderColor: "var(--border)" }}>
                    <Table>
                      <TableHeader style={{ backgroundColor: "var(--navy-blue)" }}>
                        <TableRow>
                          <TableHead className="text-white w-12">#</TableHead>
                          <TableHead className="text-white">Student</TableHead>
                          <TableHead className="text-white">Service</TableHead>
                          <TableHead className="text-white">Months</TableHead>
                          <TableHead className="text-white">Amount due</TableHead>
                          <TableHead className="text-white">Cover</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {group.pupils.map((pupil, index) => (
                          <TableRow key={pupil.key}>
                            <TableCell>{index + 1}</TableCell>
                            <TableCell><RecordValue value={pupil.name} /></TableCell>
                            <TableCell><RecordValue value={servicesText(pupil)} /></TableCell>
                            <TableCell><RecordValue value={pupil.services.map((service) => service.months || serviceLabel(service)).join("; ")} /></TableCell>
                            <TableCell><RecordValue value={amountText(pupil) || "—"} /></TableCell>
                            <TableCell><RecordValue value={expiryText(pupil).replaceAll("not yet paid", "Not paid")} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Actions */}
          <div className="lg:col-span-2 flex flex-col sm:flex-row items-center justify-between gap-3">
            <Button variant="ghost" onClick={() => setCurrentStep("select")} className="h-11">
              Back to Selection
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              {/* Students per printed page */}
              <div className="flex items-center gap-2">
                <span className="text-sm" style={{ color: "var(--mid-gray)" }}>Per page:</span>
                <Select value={perPage} onValueChange={setPerPage}>
                  <SelectTrigger className="w-36 h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 (full letter)</SelectItem>
                    <SelectItem value="2">2 students</SelectItem>
                    <SelectItem value="3">3 students</SelectItem>
                    <SelectItem value="4">4 students</SelectItem>
                    <SelectItem value="6">6 students</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" onClick={handlePrintLists} disabled={lists.length === 0} className="h-11"
                style={{ color: "var(--maroon)", borderColor: "var(--maroon)" }}>
                <Printer size={18} className="mr-2" /> Print {scopeLabel} list
              </Button>
              <Button variant="outline" onClick={handleDownload} className="h-11"
                style={{ color: "var(--maroon)", borderColor: "var(--maroon)" }}>
                <Download size={18} className="mr-2" /> Download (.txt)
              </Button>
              <Button onClick={handlePrint} className="h-11"
                style={{ backgroundColor: "var(--maroon)", color: "#FFFFFF" }}>
                <Printer size={18} className="mr-2" /> Print {scopeLabel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
