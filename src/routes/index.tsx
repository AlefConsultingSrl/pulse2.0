import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardList, ChevronLeft, ChevronRight, Check, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getUserCode, getUserSubset, type UserSubset } from "@/lib/user-identity";
import type { Question, Answer } from "@/lib/questionnaire-types";
import { isAnswered } from "@/lib/questionnaire-types";
import { cn } from "@/lib/utils";
import { CodeEntry } from "@/components/CodeEntry";
import { publishPulseFeedback } from "@/lib/publish-knowledge";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pulse — Questionario" },
      { name: "description", content: "Compila il questionario attivo." },
    ],
  }),
  component: QuestionariPage,
});

type ActiveQuestionnaire = {
  id: string;
  name: string;
  questions: Question[];
};

function QuestionariPage() {
  const [subset, setSubset] = useState<UserSubset | null>(() => getUserSubset());
  const [loading, setLoading] = useState(true);
  const [questionnaire, setQuestionnaire] = useState<ActiveQuestionnaire | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!subset) {
      setLoading(false);
      return;
    }
    let cancel = false;
    setLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("questionnaires")
        .select("id, name, questions")
        .eq("subset_id", subset.id)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancel) return;
      if (error) setError(error.message);
      else if (data) {
        setQuestionnaire({
          id: data.id,
          name: data.name,
          questions: (data.questions as unknown as Question[]) ?? [],
        });
      } else {
        setQuestionnaire(null);
      }
      setLoading(false);
    })();
    return () => {
      cancel = true;
    };
  }, [subset]);

  if (!subset) {
    return <CodeEntry onResolved={() => setSubset(getUserSubset())} />;
  }

  if (loading) {
    return (
      <main className="mx-auto flex max-w-md items-center justify-center px-5 pt-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </main>
    );
  }

  if (error) {
    return (
      <main className="mx-auto max-w-md px-5 pt-10">
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          Errore nel caricamento: {error}
        </div>
      </main>
    );
  }

  if (!questionnaire || questionnaire.questions.length === 0) {
    return <EmptyState subsetName={subset.name} />;
  }

  return <QuestionnaireRunner q={questionnaire} subsetId={subset.id} />;
}

function EmptyState({ subsetName }: { subsetName: string }) {
  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Pulse · {subsetName}</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">Questionario</h1>
      </header>
      <div className="rounded-xl border border-border bg-card p-8 text-center shadow-soft">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted">
          <ClipboardList className="h-7 w-7 text-muted-foreground" />
        </div>
        <p className="mt-4 font-serif text-xl text-foreground">Nessun questionario attivo</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Riceverai una notifica quando ci sarà un nuovo feedback da dare.
        </p>
      </div>
    </main>
  );
}

function QuestionnaireRunner({ q, subsetId }: { q: ActiveQuestionnaire; subsetId: string }) {
  const [idx, setIdx] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [shake, setShake] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const advanceTimer = useRef<number | null>(null);

  const total = q.questions.length;
  const current = q.questions[idx];
  const currentAnswer = answers[current.id];
  const isLast = idx === total - 1;
  const progress = Math.round(((idx + 1) / total) * 100);

  useEffect(() => {
    return () => {
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    };
  }, []);

  const goNext = () => {
    if (!isAnswered(current, currentAnswer)) {
      setShake(true);
      window.setTimeout(() => setShake(false), 500);
      return;
    }
    if (idx < total - 1) {
      setDirection("forward");
      setIdx(idx + 1);
    }
  };

  const goBack = () => {
    if (idx > 0) {
      setDirection("back");
      setIdx(idx - 1);
    }
  };

  const setAnswer = (a: Answer, autoAdvance: boolean) => {
    setAnswers((prev) => ({ ...prev, [a.questionId]: a }));
    if (autoAdvance && idx < total - 1) {
      if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
      advanceTimer.current = window.setTimeout(() => {
        setDirection("forward");
        setIdx((i) => Math.min(i + 1, total - 1));
      }, 400);
    }
  };

  const submit = async () => {
    if (!isAnswered(current, currentAnswer)) {
      setShake(true);
      window.setTimeout(() => setShake(false), 500);
      return;
    }
    setSubmitting(true);
    const payload = q.questions
      .filter((qq) => !qq.frozen)
      .map<Answer>((qq) => {
        const a = answers[qq.id];
        if (a) return a;
        return { questionId: qq.id, type: qq.type, questionText: qq.text, value: null };
      });
    const { error } = await supabase.from("feedback_responses").insert({
      questionnaire_id: q.id,
      subset_id: subsetId,
      user_code: getUserCode(),
      answers: payload as unknown as never,
    });
    if (error) {
      setSubmitting(false);
      alert("Errore nell'invio: " + error.message);
      return;
    }
    await publishPulseFeedback(subsetId);
    setSubmitting(false);
    setSubmitted(true);
  };

  if (submitted) return <ThankYou questionnaireName={q.name} />;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md flex-col px-5 pt-8">
      {/* Progress */}
      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted-foreground">
          <span className="uppercase tracking-widest text-muted-foreground">{q.name}</span>
          <span>
            Domanda {idx + 1} di {total} · {progress}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Question */}
      <div
        key={current.id}
        className={cn(
          "flex-1",
          direction === "forward" ? "animate-slide-right" : "animate-slide-left",
          shake && "animate-shake",
        )}
      >
        <h2 className="font-serif text-2xl leading-snug text-primary md:text-3xl">{current.text}</h2>

        <div className="mt-8">
          {current.type === "scale" && (
            <ScaleInput
              q={current}
              value={typeof currentAnswer?.value === "number" ? currentAnswer.value : null}
              onChange={(v) =>
                setAnswer(
                  {
                    questionId: current.id,
                    type: "scale",
                    questionText: current.text,
                    value: v,
                    scaleSteps: current.steps,
                    scaleLabels: { min: current.labelMin, max: current.labelMax },
                  },
                  true,
                )
              }
            />
          )}
          {current.type === "closed" && (
            <ClosedInput
              q={current}
              value={typeof currentAnswer?.value === "string" ? currentAnswer.value : null}
              onChange={(v) =>
                setAnswer(
                  {
                    questionId: current.id,
                    type: "closed",
                    questionText: current.text,
                    value: v,
                    options: [...current.options],
                  },
                  true,
                )
              }
            />
          )}
          {current.type === "open" && (
            <OpenInput
              q={current}
              value={typeof currentAnswer?.value === "string" ? currentAnswer.value : ""}
              onChange={(v) =>
                setAnswer(
                  { questionId: current.id, type: "open", questionText: current.text, value: v },
                  false,
                )
              }
            />
          )}
        </div>
      </div>

      {/* Footer nav */}
      <div className="sticky bottom-20 mt-8 flex items-center justify-between gap-3 bg-background pb-4 pt-2">
        <button
          onClick={goBack}
          disabled={idx === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/40 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" /> Indietro
        </button>

        {!isLast ? (
          <button
            onClick={goNext}
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            Avanti <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            onClick={submit}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Conferma feedback
          </button>
        )}
      </div>
    </main>
  );
}

function ScaleInput({
  q,
  value,
  onChange,
}: {
  q: Extract<Question, { type: "scale" }>;
  value: number | null;
  onChange: (v: number) => void;
}) {
  const steps = useMemo(
    () => Array.from({ length: Math.max(2, Math.min(10, q.steps)) }, (_, i) => i + 1),
    [q.steps],
  );
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>{q.labelMin}</span>
        <span className="text-right">{q.labelMax}</span>
      </div>
      <div className="relative px-1">
        <div className="absolute left-1 right-1 top-1/2 h-0.5 -translate-y-1/2 bg-border" />
        <div className="relative flex items-center justify-between">
          {steps.map((s) => {
            const selected = value === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onChange(s)}
                className={cn(
                  "relative z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-semibold transition-all",
                  selected
                    ? "scale-110 border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                )}
                aria-label={`Valore ${s}`}
              >
                {s}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ClosedInput({
  q,
  value,
  onChange,
}: {
  q: Extract<Question, { type: "closed" }>;
  value: string | null;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      {q.options.map((opt) => {
        const selected = value === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-all",
              selected
                ? "border-foreground/70 bg-foreground/10 text-foreground"
                : "border-border bg-card text-foreground hover:border-foreground/40",
            )}
          >
            <span
              className={cn(
                "flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors",
                selected ? "border-primary bg-primary" : "border-border",
              )}
            >
              {selected && <Check className="h-3 w-3 text-primary-foreground" />}
            </span>
            <span className="flex-1">{opt}</span>
          </button>
        );
      })}
    </div>
  );
}

function OpenInput({
  q,
  value,
  onChange,
}: {
  q: Extract<Question, { type: "open" }>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={q.placeholder ?? "Scrivi la tua risposta…"}
      rows={5}
      className="w-full resize-y rounded-xl border border-border bg-card px-4 py-3 text-sm text-foreground transition-colors placeholder:text-muted-foreground/70 focus:border-foreground/40 focus:outline-none"
    />
  );
}

function ThankYou({ questionnaireName }: { questionnaireName: string }) {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md flex-col items-center justify-center px-5 text-center">
      <div className="animate-pop-in flex h-20 w-20 items-center justify-center rounded-full border border-primary bg-primary">
        <Check className="h-10 w-10 text-primary-foreground" strokeWidth={3} />
      </div>
      <h1 className="mt-6 font-serif text-3xl text-primary">Grazie!</h1>
      <p className="mt-2 max-w-xs text-sm text-muted-foreground">
        Il tuo feedback su <span className="font-medium text-foreground">{questionnaireName}</span> è stato inviato in modo anonimo.
      </p>
      <p className="mt-6 text-xs text-muted-foreground">
        Puoi rivedere il tuo storico in <span className="font-medium">I miei feedback</span>.
      </p>
    </main>
  );
}
