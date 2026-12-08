import { FormEvent, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { ArrowUp, Loader2, X } from "lucide-react";
import { api } from "../../lib/api";
import mascot from "../../assets/mbaza.jpg";

const PASSAGE_LIMIT = 20000;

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

function wordCount(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function MbazaDock({ role }: { role: string }) {
  const location = useLocation();
  const field = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState("");
  const [prompt, setPrompt] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const teacher = role === "teacher";
  const words = wordCount(draft);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(112, Math.min(el.scrollHeight, 280))}px`;
  }, [draft, open]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" });
  }, [prompt, answer, asking]);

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

  const send = () => {
    const question = draft.trim();
    if (question.length < 3 || asking) return;
    setPrompt(question);
    setDraft("");
    void ask({ question });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };

  const back = () => {
    setAnswer(null);
    setPrompt(null);
    field.current?.focus();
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
          className="fixed z-50 inset-y-0 right-0 flex w-full max-w-[480px] flex-col bg-white shadow-2xl"
          style={{ borderLeft: "1px solid var(--border)" }}
          role="dialog"
          aria-label="mbaza"
        >
          <header className="flex items-center gap-3 px-4 py-3" style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
            <img src={mascot} alt="" className="h-11 w-11 rounded-full object-cover" style={{ boxShadow: "0 0 0 2px var(--gold)" }} />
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

          <div ref={thread} className="flex-1 overflow-y-auto px-4 py-4 space-y-3" style={{ backgroundColor: "var(--light-gray)" }}>
            {!prompt && !asking && (
              <div className="space-y-3">
                <p className="text-sm leading-6" style={{ color: "var(--dark-gray)" }}>
                  Write the way you would to a colleague. A long passage is fine. I answer the part about transcripts and performance, and I say what I cannot do.
                </p>
                <div className="flex flex-wrap gap-2">
                  {TOPICS.map((topic) => {
                    const title = teacher && topic.id === "class_averages" ? "My class averages" : topic.title;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        title={topic.detail}
                        onClick={() => choose(topic.id, title)}
                        className="rounded-full border bg-white px-3 py-1.5 text-xs font-medium hover:shadow-sm"
                        style={{ borderColor: "var(--border)", color: "var(--navy-blue)" }}
                      >
                        {title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {prompt && (
              <div className="flex justify-end">
                <div
                  className="max-w-[92%] max-h-64 overflow-y-auto whitespace-pre-wrap rounded-2xl rounded-br-md px-3.5 py-2.5 text-sm leading-6 text-white"
                  style={{ backgroundColor: "var(--maroon)" }}
                >
                  {prompt}
                </div>
              </div>
            )}

            {asking && (
              <div className="flex items-center gap-2 text-sm" style={{ color: "var(--navy-blue)" }}>
                <Loader2 size={16} className="animate-spin" /> Reading the records…
              </div>
            )}

            {answer && (
              <div className="flex justify-start">
                <div className="max-w-[95%] space-y-3 rounded-2xl rounded-bl-md border bg-white px-3.5 py-3" style={{ borderColor: "var(--border)" }}>
                  <p className="whitespace-pre-wrap text-sm leading-6" style={{ color: "var(--dark-gray)" }}>{answer}</p>
                  <button type="button" onClick={back} className="text-sm font-medium" style={{ color: "var(--navy-blue)" }}>
                    New question
                  </button>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={submit} className="bg-white px-3 pb-3 pt-2" style={{ borderTop: "1px solid var(--border)" }}>
            <div className="rounded-2xl border shadow-sm" style={{ borderColor: "var(--border)", backgroundColor: "#fff" }}>
              <textarea
                ref={field}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send();
                  }
                }}
                maxLength={PASSAGE_LIMIT}
                rows={4}
                placeholder="Ask about a pupil, a subject, or paste a passage"
                className="block w-full resize-none bg-transparent px-4 pt-3 pb-1 text-sm leading-6 outline-none"
                style={{ color: "var(--dark-gray)", minHeight: 112 }}
              />
              <div className="flex items-center justify-between gap-3 px-3 pb-2.5">
                <p className="min-w-0 text-[11px] leading-snug" style={{ color: "var(--mid-gray)" }}>
                  {words === 0 ? "Enter to send · Shift+Enter for a new line" : `${words.toLocaleString()} ${words === 1 ? "word" : "words"}`}
                </p>
                <button
                  type="submit"
                  disabled={asking || draft.trim().length < 3}
                  aria-label="Send"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-white disabled:opacity-40"
                  style={{ backgroundColor: "var(--maroon)" }}
                >
                  <ArrowUp size={18} />
                </button>
              </div>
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
