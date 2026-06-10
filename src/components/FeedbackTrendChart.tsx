import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { MyFeedbackItem } from "@/lib/storico.functions";
import type { Question } from "@/lib/questionnaire-types";
import { cn } from "@/lib/utils";

type Props = { rows: MyFeedbackItem[] };

const PALETTE = [
  "hsl(210 80% 55%)",
  "hsl(340 75% 55%)",
  "hsl(160 65% 45%)",
  "hsl(35 85% 55%)",
  "hsl(265 65% 60%)",
  "hsl(0 70% 55%)",
  "hsl(190 70% 45%)",
  "hsl(90 55% 45%)",
];

function avgScale(answers: MyFeedbackItem["answers"]): number | null {
  const vals = (answers ?? [])
    .filter((a) => a.type === "scale" && typeof a.value === "number")
    .map((a) => a.value as number);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

const WEEKDAY_NAMES = [
  "domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato",
];

function dayLabel(year: number, month: number, day: number): string {
  const d = new Date(year, month, day);
  return `${WEEKDAY_NAMES[d.getDay()]} ${day}`;
}

const MONTH_NAMES = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre",
];

export function FeedbackTrendChart({ rows }: Props) {
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [expanded, setExpanded] = useState(false);

  // Group rows by questionnaire id (name fallback)
  const questionnaires = useMemo(() => {
    const map = new Map<string, { name: string; questions: Question[] }>();
    for (const r of rows) {
      if (!map.has(r.questionnaire_id)) {
        map.set(r.questionnaire_id, {
          name: r.questionnaire?.name ?? "Questionario",
          questions: r.questionnaire?.questions ?? [],
        });
      }
    }
    return map;
  }, [rows]);

  const days = daysInMonth(cursor.year, cursor.month);

  // Build aggregated dataset: x = day, key = qId -> avg of scale answers (averaged across submissions on that day)
  const aggregatedData = useMemo(() => {
    const buckets = new Map<number, Map<string, number[]>>();
    for (const r of rows) {
      const d = new Date(r.submitted_at);
      if (d.getFullYear() !== cursor.year || d.getMonth() !== cursor.month) continue;
      const day = d.getDate();
      const avg = avgScale(r.answers);
      if (avg === null) continue;
      if (!buckets.has(day)) buckets.set(day, new Map());
      const m = buckets.get(day)!;
      if (!m.has(r.questionnaire_id)) m.set(r.questionnaire_id, []);
      m.get(r.questionnaire_id)!.push(avg);
    }
    const out: Array<Record<string, number | string>> = [];
    for (let day = 1; day <= days; day++) {
      const row: Record<string, number | string> = { day };
      const m = buckets.get(day);
      if (m) {
        for (const [qid, arr] of m) {
          row[qid] = +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2);
        }
      }
      out.push(row);
    }
    return out;
  }, [rows, cursor, days]);

  // Per-question datasets for expanded view: one chart per questionnaire, lines = questions
  const perQuestionnaire = useMemo(() => {
    const result: Array<{
      id: string;
      name: string;
      questions: Question[];
      data: Array<Record<string, number | string>>;
    }> = [];
    for (const [qid, info] of questionnaires) {
      const scaleQs = info.questions.filter((q) => q.type === "scale");
      if (!scaleQs.length) continue;

      const buckets = new Map<number, Map<string, number[]>>(); // day -> questionId -> values
      for (const r of rows) {
        if (r.questionnaire_id !== qid) continue;
        const d = new Date(r.submitted_at);
        if (d.getFullYear() !== cursor.year || d.getMonth() !== cursor.month) continue;
        const day = d.getDate();
        if (!buckets.has(day)) buckets.set(day, new Map());
        const m = buckets.get(day)!;
        for (const a of r.answers ?? []) {
          if (a.type !== "scale" || typeof a.value !== "number") continue;
          if (!m.has(a.questionId)) m.set(a.questionId, []);
          m.get(a.questionId)!.push(a.value);
        }
      }
      const data: Array<Record<string, number | string>> = [];
      for (let day = 1; day <= days; day++) {
        const row: Record<string, number | string> = { day };
        const m = buckets.get(day);
        if (m) {
          for (const [questionId, arr] of m) {
            row[questionId] = +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2);
          }
        }
        data.push(row);
      }
      result.push({ id: qid, name: info.name, questions: scaleQs, data });
    }
    return result;
  }, [rows, questionnaires, cursor, days]);

  const questionnaireEntries = Array.from(questionnaires.entries());

  const aggregatedMax = useMemo(() => {
    let max = 0;
    for (const [, info] of questionnaires) {
      for (const q of info.questions) {
        if (q.type === "scale" && q.steps > max) max = q.steps;
      }
    }
    return max || 10;
  }, [questionnaires]);

  const goPrev = () => {
    const m = cursor.month - 1;
    if (m < 0) setCursor({ year: cursor.year - 1, month: 11 });
    else setCursor({ year: cursor.year, month: m });
  };
  const goNext = () => {
    const m = cursor.month + 1;
    if (m > 11) setCursor({ year: cursor.year + 1, month: 0 });
    else setCursor({ year: cursor.year, month: m });
  };

  return (
    <section className="mb-6 rounded-xl border border-border bg-card p-4 shadow-soft">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={goPrev}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Mese precedente"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="min-w-[7rem] text-center font-serif text-sm text-primary">
            {MONTH_NAMES[cursor.month]} {cursor.year}
          </p>
          <button
            onClick={goNext}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Mese successivo"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <button
          onClick={() => setExpanded((v) => !v)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition-colors",
            expanded ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted",
          )}
          aria-label={expanded ? "Riduci" : "Esplodi grafici"}
        >
          {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          {expanded ? "Riduci" : "Esplodi"}
        </button>
      </div>

      {!expanded ? (
        <>
          <p className="mb-2 text-xs text-muted-foreground">
            Media voti per sondaggio
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={aggregatedData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                <YAxis domain={[1, aggregatedMax]} allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                  labelFormatter={(d) => dayLabel(cursor.year, cursor.month, Number(d))}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {questionnaireEntries.map(([qid, info], i) => (
                  <Line
                    key={qid}
                    type="monotone"
                    dataKey={qid}
                    name={info.name}
                    stroke={PALETTE[i % PALETTE.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      ) : (
        <div className="space-y-6">
          {perQuestionnaire.length === 0 && (
            <p className="text-sm text-muted-foreground">Nessuna domanda a scala in questo mese.</p>
          )}
          {perQuestionnaire.map((pq) => (
            <div key={pq.id}>
              <p className="mb-2 font-serif text-sm text-primary">{pq.name}</p>
              <div className="space-y-4">
                {pq.questions.map((q, i) => {
                  const steps = q.type === "scale" ? q.steps : 10;
                  const label = q.text || `Domanda ${i + 1}`;
                  const color = PALETTE[i % PALETTE.length];
                  return (
                    <div key={q.id}>
                      <p className="mb-1 text-xs text-muted-foreground">{label}</p>
                      <div className="h-48 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={pq.data} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                            <XAxis dataKey="day" tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                            <YAxis domain={[1, steps]} allowDecimals={false} tick={{ fontSize: 11 }} stroke="hsl(var(--muted-foreground))" />
                            <Tooltip
                              contentStyle={{
                                background: "hsl(var(--card))",
                                border: "1px solid hsl(var(--border))",
                                borderRadius: 8,
                                fontSize: 12,
                              }}
                              labelFormatter={(d) => dayLabel(cursor.year, cursor.month, Number(d))}
                            />
                            <Line
                              type="monotone"
                              dataKey={q.id}
                              name={label}
                              stroke={color}
                              strokeWidth={2}
                              dot={{ r: 3 }}
                              connectNulls
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
