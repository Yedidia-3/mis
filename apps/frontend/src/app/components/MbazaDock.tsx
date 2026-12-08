import { FormEvent, useState } from "react";
import { useLocation } from "react-router";
import { Loader2, X } from "lucide-react";
import { api } from "../../lib/api";
import mascot from "../../assets/mbaza.jpg";

const TOPICS = [
  { id: "best_performer", title: "Best performer", detail: "Who is in first place on the transcripts you can see." },
  { id: "weakest_subject", title: "Weakest subject", detail: "The lowest subject on the transcripts you can see." },
  { id: "strongest_subject", title: "Strongest subject", detail: "The highest subject on those same transcripts." },
  { id: "class_averages", title: "Class averages", detail: "How each class in your records is averaging." },
  { id: "performance_bands", title: "Performance bands", detail: "How learners sit from below 50% up to 90–100%." },
  { id: "scale_comparison", title: "Quiz, homework, and exams", detail: "Quiz, homework, the class exam, mid-term, and the final exam." },
  { id: "below_average", title: "Below the average", detail: "Classes sitting under the average in your records." },
] as const;

type TopicId = (typeof TOPICS)[number]["id"];

export function MbazaDock({ role }: { role: string }) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState("");
  const [prompt, setPrompt] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const teacher = role === "teacher";

  const ask = async (body: { topic?: TopicId; question?: string }) => {
    setAsking(true);
    setAnswer(null);
    try {
      const term = new URLSearchParams(location.search).get("term");
      const res = await api.post<{ answer: string }>("/api/v1/academics/summaries/ask", {
        ...body,
        ...(term && /^\d+$/.test(term) ? { term_id: Number(term) } : {}),
      });
      setAnswer(res.answer);
    } catch (error: any) {
      setAnswer(error?.message ?? "mbaza could not read the records just now.");
    } finally {
      setAsking(false);
    }
  };

  const choose = (topic: TopicId, title: string) => {
    setPrompt(title);
    setDraft("");
    void ask({ topic });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const question = draft.trim();
    if (question.length < 3 || asking) return;
    setPrompt(question);
    setDraft("");
    void ask({ question });
  };

  const back = () => {
    setAnswer(null);
    setPrompt(null);
  };

  return (
    <>
      <style>{`
        @keyframes mbaza-bloom {
          0% { transform: scale(0.86); opacity: 0.55; }
          80% { transform: scale(1.55); opacity: 0; }
          100% { transform: scale(1.55); opacity: 0; }
        }
        .mbaza-bloom { animation: mbaza-bloom 2.4s ease-out infinite; }
        .mbaza-bloom-late { animation-delay: 1.2s; }
        @media (prefers-reduced-motion: reduce) {
          .mbaza-bloom { animation: none; opacity: 0; }
        }
      `}</style>

      {open && (
        <button
          type="button"
          aria-label="Close mbaza"
          className="fixed inset-0 z-40 bg-black/30 md:bg-black/20"
          onClick={() => setOpen(false)}
        />
      )}

      {open && (
        <aside
          className="fixed z-50 inset-y-0 right-0 flex w-full max-w-[420px] flex-col bg-white shadow-2xl"
          style={{ borderLeft: "1px solid var(--border)" }}
          role="dialog"
          aria-label="mbaza"
        >
          <header className="flex items-center gap-3 px-4 py-3" style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
            <img src={mascot} alt="" className="h-12 w-12 rounded-full object-cover" style={{ boxShadow: "0 0 0 2px var(--gold)" }} />
            <div className="min-w-0 flex-1">
              <div className="text-lg font-semibold leading-tight">mbaza</div>
              <div className="text-xs" style={{ color: "var(--gold)" }}>
                {teacher ? "Your transcripts and performance" : "School transcripts and performance"}
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1 text-white/80 hover:text-white" aria-label="Close">
              <X size={20} />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3" style={{ backgroundColor: "var(--light-gray)" }}>
            {!answer && !asking && (
              <>
                <p className="text-sm" style={{ color: "var(--dark-gray)" }}>
                  Ask in a sentence or a longer passage. I pick out the part about transcripts and performance, I say what I cannot do, and I only use figures your account can already open.
                </p>
                {TOPICS.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => choose(topic.id, teacher ? topic.title.replace("Class averages", "My class averages") : topic.title)}
                    className="w-full rounded-2xl border bg-white px-4 py-3 text-left hover:shadow-sm"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="text-sm font-semibold" style={{ color: "var(--navy-blue)" }}>
                      {teacher && topic.id === "class_averages" ? "My class averages" : topic.title}
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: "var(--neutral-ink)" }}>{topic.detail}</div>
                  </button>
                ))}
              </>
            )}

            {asking && (
              <div className="flex items-center gap-2 text-sm" style={{ color: "var(--navy-blue)" }}>
                <Loader2 size={16} className="animate-spin" /> Reading the records…
              </div>
            )}

            {answer && (
              <div className="rounded-2xl border bg-white p-4 space-y-3" style={{ borderColor: "var(--border)" }}>
                {prompt && <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--maroon)" }}>{prompt}</div>}
                <p className="text-sm whitespace-pre-wrap" style={{ color: "var(--dark-gray)" }}>{answer}</p>
                <button type="button" onClick={back} className="text-sm font-medium" style={{ color: "var(--navy-blue)" }}>
                  Other questions
                </button>
              </div>
            )}
          </div>

          <form onSubmit={submit} className="border-t p-3 space-y-2 bg-white" style={{ borderColor: "var(--border)" }}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={2500}
              rows={4}
              placeholder="Ask who the best performer is, or paste a longer passage"
              className="w-full rounded-xl border px-3 py-2 text-sm outline-none resize-y"
              style={{ borderColor: "var(--border)", color: "var(--dark-gray)" }}
            />
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] leading-snug" style={{ color: "var(--mid-gray)" }}>
                A literary wording is fine. Fees, families, staff, and classes outside your account are named and left out.
              </p>
              <button
                type="submit"
                disabled={asking || draft.trim().length < 3}
                className="h-11 shrink-0 rounded-xl px-4 text-sm font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: "var(--maroon)" }}
              >
                Ask
              </button>
            </div>
          </form>
        </aside>
      )}

      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2"
          aria-label="Open mbaza"
        >
          <span className="hidden sm:inline rounded-full bg-white px-3 py-1 text-sm font-semibold shadow-md" style={{ color: "var(--maroon)" }}>
            mbaza
          </span>
          <span className="relative grid h-16 w-16 place-items-center">
            <span className="mbaza-bloom absolute inset-0 rounded-full" style={{ backgroundColor: "var(--gold)" }} />
            <span className="mbaza-bloom mbaza-bloom-late absolute inset-0 rounded-full" style={{ backgroundColor: "var(--maroon)" }} />
            <img
              src={mascot}
              alt=""
              className="relative h-16 w-16 rounded-full object-cover"
              style={{ boxShadow: "0 0 0 3px #fff, 0 0 0 5px var(--gold)" }}
            />
          </span>
        </button>
      )}
    </>
  );
}
