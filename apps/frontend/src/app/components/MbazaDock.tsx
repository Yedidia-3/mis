import { FormEvent, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { ArrowUp, Loader2, X } from "lucide-react";
import { api } from "../../lib/api";
import mascot from "../../assets/mbaza.jpg";

/** About nine thousand words. The old one-line box stopped near a hundred. */
const PASSAGE_LIMIT = 60000;

const TOPICS = [
  { id: "best_performer", title: "Best performer" },
  { id: "most_improved", title: "Most improved" },
  { id: "weakest_subject", title: "Weakest subject" },
  { id: "strongest_subject", title: "Strongest subject" },
  { id: "class_averages", title: "Class averages" },
  { id: "performance_bands", title: "Performance bands" },
  { id: "scale_comparison", title: "Quiz, homework, and exams" },
  { id: "below_average", title: "Below the average" },
] as const;

type TopicId = (typeof TOPICS)[number]["id"];
type ChatMessage = { id: number; role: "user" | "mbaza"; text: string };

function wordCount(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function MbazaDock({ role }: { role: string }) {
  const location = useLocation();
  const field = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const teacher = role === "teacher";
  const words = wordCount(draft);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(120, Math.min(el.scrollHeight, 320))}px`;
  }, [draft, open]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" });
  }, [messages, asking, open]);

  const push = (role: ChatMessage["role"], text: string) => {
    const id = nextId.current++;
    setMessages((current) => [...current, { id, role, text }]);
  };

  const ask = async (body: { topic?: TopicId; question?: string }, shown: string) => {
    push("user", shown);
    setAsking(true);
    try {
      const term = new URLSearchParams(location.search).get("term");
      const res = await api.post<{ answer: string }>("/api/v1/academics/summaries/ask", {
        ...body,
        ...(term && /^\d+$/.test(term) ? { term_id: Number(term) } : {}),
      });
      push("mbaza", res.answer);
    } catch (error: any) {
      push("mbaza", error?.message ?? "mbaza could not read the records just now.");
    } finally {
      setAsking(false);
      field.current?.focus();
    }
  };

  const choose = (topic: TopicId, title: string) => {
    if (asking) return;
    void ask({ topic }, title);
  };

  const send = () => {
    const question = draft.trim();
    if (question.length < 2 || asking) return;
    setDraft("");
    void ask({ question }, question);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };

  const startOver = () => {
    setMessages([]);
    setDraft("");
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
          className="fixed z-50 inset-y-0 right-0 flex w-full max-w-[440px] flex-col bg-white shadow-2xl"
          style={{ borderLeft: "1px solid var(--border)" }}
          role="dialog"
          aria-label="mbaza"
        >
          <header className="flex items-center gap-3 px-4 py-3" style={{ backgroundColor: "var(--maroon)", color: "#fff" }}>
            <img src={mascot} alt="" className="h-10 w-10 rounded-full object-cover" style={{ boxShadow: "0 0 0 2px var(--gold)" }} />
            <div className="min-w-0 flex-1">
              <div className="text-base font-semibold leading-tight">mbaza</div>
              <div className="text-xs" style={{ color: "var(--gold)" }}>
                {teacher ? "Your transcripts and performance" : "School transcripts and performance"}
              </div>
            </div>
            {messages.length > 0 && (
              <button type="button" onClick={startOver} className="text-xs font-medium text-white/90 hover:text-white">
                Start over
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1 text-white/80 hover:text-white" aria-label="Close">
              <X size={20} />
            </button>
          </header>

          <div ref={thread} className="flex-1 overflow-y-auto px-4 py-4" style={{ backgroundColor: "var(--light-gray)" }}>
            {messages.length === 0 && (
              <div className="space-y-4">
                <p className="text-sm leading-6" style={{ color: "var(--dark-gray)" }}>
                  Ask in your own words, or paste a long passage. I stay on transcripts and performance for the records you can see.
                </p>
                <div className="flex flex-wrap gap-2">
                  {TOPICS.map((topic) => {
                    const title = teacher && topic.id === "class_averages" ? "My class averages" : topic.title;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => choose(topic.id, title)}
                        className="rounded-full border bg-white px-3 py-1.5 text-xs font-medium"
                        style={{ borderColor: "var(--border)", color: "var(--navy-blue)" }}
                      >
                        {title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-4">
              {messages.map((message) => message.role === "user" ? (
                <div key={message.id} className="rounded-2xl bg-white px-3.5 py-2.5 text-sm leading-6 whitespace-pre-wrap" style={{ color: "var(--dark-gray)", border: "1px solid var(--border)" }}>
                  {message.text}
                </div>
              ) : (
                <div key={message.id} className="px-1">
                  <div className="mb-1 text-xs font-semibold" style={{ color: "var(--maroon)" }}>mbaza</div>
                  <p className="whitespace-pre-wrap text-sm leading-6" style={{ color: "var(--dark-gray)" }}>{message.text}</p>
                </div>
              ))}
              {asking && (
                <div className="flex items-center gap-2 px-1 text-sm" style={{ color: "var(--navy-blue)" }}>
                  <Loader2 size={16} className="animate-spin" /> Reading the records…
                </div>
              )}
            </div>
          </div>

          <form onSubmit={submit} className="bg-white px-3 pb-3 pt-2" style={{ borderTop: "1px solid var(--border)" }}>
            <div className="rounded-2xl border bg-white shadow-sm" style={{ borderColor: "var(--border)" }}>
              <label className="sr-only" htmlFor="mbaza-composer">Message mbaza</label>
              <textarea
                id="mbaza-composer"
                ref={field}
                value={draft}
                onChange={(event) => setDraft(event.target.value.slice(0, PASSAGE_LIMIT))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    send();
                  }
                }}
                rows={5}
                placeholder="Message mbaza"
                className="block w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm leading-6 outline-none"
                style={{ color: "var(--dark-gray)", minHeight: 120, maxHeight: 320 }}
              />
              <div className="flex items-center justify-between gap-3 px-2.5 pb-2.5">
                <p className="min-w-0 text-[11px] leading-snug" style={{ color: "var(--mid-gray)" }}>
                  {words.toLocaleString()} {words === 1 ? "word" : "words"}
                  <span className="hidden sm:inline"> · Shift+Enter for a new line</span>
                </p>
                <button
                  type="submit"
                  disabled={asking || draft.trim().length < 2}
                  aria-label="Send"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white disabled:opacity-40"
                  style={{ backgroundColor: "var(--navy-blue)" }}
                >
                  <ArrowUp size={16} />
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
