import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { History, Download, ChevronDown, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getUserCode } from "@/lib/user-identity";
import type { Answer, Question } from "@/lib/questionnaire-types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/storico")({
  head: () => ({
    meta: [
      { title: "Pulse — I miei feedback" },
      { name: "description", content: "Storico personale dei feedback inviati." },
    ],
  }),
  component: StoricoPage,
});

type FeedbackRow = {
  id: string;
  submitted_at: string;
  questionnaire_id: string;
  answers: Answer[];
  questionnaire?: { name: string; questions: Question[] } | null;
};

function StoricoPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const code = getUserCode();
      if (!code) {
        setLoading(false);
        return;
      }
      const { data: feedbacks } = await supabase
        .from("feedback_responses")
        .select("id, submitted_at, questionnaire_id, answers")
        .eq("user_code", code)
        .order("submitted_at", { ascending: false });
      if (cancel) return;
      const list = (feedbacks ?? []) as unknown as FeedbackRow[];

      // Carica i questionari riferiti (senza join, con un IN).
      const ids = Array.from(new Set(list.map((r) => r.questionnaire_id)));
      if (ids.length > 0) {
        const { data: qs } = await supabase
          .from("questionnaires")
          .select("id, name, questions")
          .in("id", ids);
        const map = new Map(
          (qs ?? []).map((q) => [
            q.id,
            { name: q.name, questions: (q.questions as unknown as Question[]) ?? [] },
          ]),
        );
        list.forEach((r) => {
          r.questionnaire = map.get(r.questionnaire_id) ?? null;
        });
      }
      setRows(list);
      setLoading(false);
    })();
    return () => {
      cancel = true;
    };
  }, []);

  const exportCsv = () => {
    const header = [
      "submitted_at",
      "questionnaire",
      "question_id",
      "question_text",
      "type",
      "answer",
    ];
    const lines: string[] = [header.join(",")];
    for (const r of rows) {
      const qmap = new Map(r.questionnaire?.questions.map((q) => [q.id, q]) ?? []);
      for (const a of r.answers ?? []) {
        const q = qmap.get(a.questionId);
        const cells = [
          r.submitted_at,
          r.questionnaire?.name ?? r.questionnaire_id,
          a.questionId,
          q?.text ?? "",
          a.type,
          a.value ?? "",
        ].map(csvEscape);
        lines.push(cells.join(","));
      }
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pulse-feedback-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <main className="mx-auto flex max-w-md items-center justify-center px-5 pt-20">
        <Loader2 className="h-6 w-6 animate-spin text-secondary" />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-6">
        <p className="text-xs font-medium uppercase tracking-widest text-secondary">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">I miei feedback</h1>
      </header>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center shadow-soft">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted">
            <History className="h-7 w-7 text-secondary" />
          </div>
          <p className="mt-4 font-serif text-xl text-foreground">Nessun feedback inviato</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Quando completerai il primo questionario lo troverai qui.
          </p>
        </div>
      ) : (
        <>
          <button
            onClick={exportCsv}
            className="mb-4 inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <Download className="h-4 w-4" /> Esporta i miei dati (CSV)
          </button>

          <ul className="space-y-3">
            {rows.map((r) => {
              const open = openId === r.id;
              const qmap = new Map(r.questionnaire?.questions.map((q) => [q.id, q]) ?? []);
              const answered = (r.answers ?? []).filter(
                (a) => a.value !== null && a.value !== "",
              ).length;
              return (
                <li
                  key={r.id}
                  className="overflow-hidden rounded-xl border border-border bg-card shadow-soft"
                >
                  <button
                    onClick={() => setOpenId(open ? null : r.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50"
                  >
                    <div>
                      <p className="font-serif text-base text-primary">
                        {r.questionnaire?.name ?? "Questionario"}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDate(r.submitted_at)} · {answered}/{r.answers?.length ?? 0} risposte
                      </p>
                    </div>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-muted-foreground transition-transform",
                        open && "rotate-180",
                      )}
                    />
                  </button>
                  {open && (
                    <div className="border-t border-border bg-muted/20 px-4 py-3">
                      <ul className="space-y-3">
                        {(r.answers ?? []).map((a, i) => {
                          const q = qmap.get(a.questionId);
                          return (
                            <li key={i} className="text-sm">
                              <p className="text-foreground">
                                <span className="text-muted-foreground">{i + 1}. </span>
                                {q?.text ?? a.questionId}
                              </p>
                              <p className="mt-0.5 pl-5 font-medium text-secondary">
                                {a.value === null || a.value === ""
                                  ? "— nessuna risposta"
                                  : String(a.value)}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("it-IT", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function csvEscape(v: unknown): string {
  const s = String(v ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
