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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

type Cursor = { year: number; month: number };

type Props = {
  rows: MyFeedbackItem[];
  cursor?: Cursor;
  onCursorChange?: (c: Cursor) => void;
  expanded?: boolean;
  onExpandedChange?: (b: boolean) => void;
};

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

type DialogState =
  | { kind: "aggregated"; day: number; questionnaireId: string; questionnaireName: string }
  | { kind: "question"; day: number; questionnaireId: string; questionnaireName: string; question: Question }
  | null;

export function FeedbackTrendChart({
  rows,
  cursor: cursorProp,
  onCursorChange,
  expanded: expandedProp,
  onExpandedChange,
}: Props) {
  const now = new Date();
  const [innerCursor, setInnerCursor] = useState<Cursor>({ year: now.getFullYear(), month: now.getMonth() });
  const cursor = cursorProp ?? innerCursor;
  const setCursor = (c: Cursor) => {
    if (onCursorChange) onCursorChange(c);
    else setInnerCursor(c);
  };

  const [innerExpanded, setInnerExpanded] = useState(false);
  const expanded = expandedProp ?? innerExpanded;
  const setExpanded = (b: boolean) => {
    if (onExpandedChange) onExpandedChange(b);
    else setInnerExpanded(b);
  };

  const [dialog, setDialog] = useState<DialogState>(null);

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

  // Aggregated chart: per day, per questionnaire → first average per user,
  // then average across users (equal weight per user, indipendentemente dal
  // numero di sondaggi compilati).
  const aggregatedData = useMemo(() => {
    // day -> qid -> userCode -> values
    const buckets = new Map<number, Map<string, Map<string, number[]>>>();
    for (const r of rows) {
      const d = new Date(r.submitted_at);
      if (d.getFullYear() !== cursor.year || d.getMonth() !== cursor.month) continue;
      const day = d.getDate();
      const user = r.user_code ?? r.id;
      if (!buckets.has(day)) buckets.set(day, new Map());
      const byQ = buckets.get(day)!;
      if (!byQ.has(r.questionnaire_id)) byQ.set(r.questionnaire_id, new Map());
      const byUser = byQ.get(r.questionnaire_id)!;
      if (!byUser.has(user)) byUser.set(user, []);
      const arr = byUser.get(user)!;
      for (const a of r.answers ?? []) {
        if (a.type === "scale" && typeof a.value === "number") arr.push(a.value);
      }
    }
    const out: Array<Record<string, number | string>> = [];
    for (let day = 1; day <= days; day++) {
      const row: Record<string, number | string> = { day };
      const byQ = buckets.get(day);
      if (byQ) {
        for (const [qid, byUser] of byQ) {
          const userAvgs: number[] = [];
          for (const [, vals] of byUser) {
            if (vals.length) userAvgs.push(vals.reduce((a, b) => a + b, 0) / vals.length);
          }
          if (userAvgs.length) {
            row[qid] = +(userAvgs.reduce((a, b) => a + b, 0) / userAvgs.length).toFixed(2);
          }
        }
      }
      out.push(row);
    }
    return out;
  }, [rows, cursor, days]);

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

      // day -> questionId -> userCode -> values
      const buckets = new Map<number, Map<string, Map<string, number[]>>>();
      for (const r of rows) {
        if (r.questionnaire_id !== qid) continue;
        const d = new Date(r.submitted_at);
        if (d.getFullYear() !== cursor.year || d.getMonth() !== cursor.month) continue;
        const day = d.getDate();
        const user = r.user_code ?? r.id;
        if (!buckets.has(day)) buckets.set(day, new Map());
        const byQ = buckets.get(day)!;
        for (const a of r.answers ?? []) {
          if (a.type !== "scale" || typeof a.value !== "number") continue;
          if (!byQ.has(a.questionId)) byQ.set(a.questionId, new Map());
          const byUser = byQ.get(a.questionId)!;
          if (!byUser.has(user)) byUser.set(user, []);
          byUser.get(user)!.push(a.value);
        }
      }
      const data: Array<Record<string, number | string>> = [];
      for (let day = 1; day <= days; day++) {
        const row: Record<string, number | string> = { day };
        const byQ = buckets.get(day);
        if (byQ) {
          for (const [questionId, byUser] of byQ) {
            const userAvgs: number[] = [];
            for (const [, vals] of byUser) {
              if (vals.length) userAvgs.push(vals.reduce((a, b) => a + b, 0) / vals.length);
            }
            if (userAvgs.length) {
              row[questionId] = +(userAvgs.reduce((a, b) => a + b, 0) / userAvgs.length).toFixed(2);
            }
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

  // Dialog rows
  const dialogRows = useMemo(() => {
    if (!dialog) return [];
    const out: Array<{ user: string; value: number }> = [];
    for (const r of rows) {
      if (r.questionnaire_id !== dialog.questionnaireId) continue;
      const d = new Date(r.submitted_at);
      if (d.getFullYear() !== cursor.year || d.getMonth() !== cursor.month) continue;
      if (d.getDate() !== dialog.day) continue;
      const user = r.user_code ?? r.id.slice(0, 8);
      if (dialog.kind === "aggregated") {
        const v = avgScale(r.answers);
        if (v !== null) out.push({ user, value: +v.toFixed(2) });
      } else {
        const a = r.answers.find((x) => x.questionId === dialog.question.id);
        if (a && a.type === "scale" && typeof a.value === "number") {
          out.push({ user, value: a.value });
        }
      }
    }
    return out.sort((a, b) => b.value - a.value);
  }, [dialog, rows, cursor]);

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
          onClick={() => setExpanded(!expanded)}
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
            Media voti per sondaggio · clicca un punto per dettagli
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={aggregatedData}
                margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
                onClick={(e) => {
                  const label = (e as { activeLabel?: string | number } | null)?.activeLabel;
                  if (label === undefined || label === null) return;
                  const day = Number(label);
                  // open dialog for the first questionnaire that has data on this day
                  const dayRow = aggregatedData[day - 1];
                  if (!dayRow) return;
                  const qid = questionnaireEntries.find(([id]) => dayRow[id] !== undefined)?.[0];
                  if (!qid) return;
                  const info = questionnaires.get(qid)!;
                  setDialog({ kind: "aggregated", day, questionnaireId: qid, questionnaireName: info.name });
                }}
              >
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
                    dot={{ r: 3, style: { cursor: "pointer" } }}
                    activeDot={{ r: 5, style: { cursor: "pointer" } }}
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
                          <LineChart
                            data={pq.data}
                            margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
                            onClick={(e) => {
                              const label = (e as { activeLabel?: string | number } | null)?.activeLabel;
                              if (label === undefined || label === null) return;
                              const day = Number(label);
                              setDialog({
                                kind: "question",
                                day,
                                questionnaireId: pq.id,
                                questionnaireName: pq.name,
                                question: q,
                              });
                            }}
                          >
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
                              dot={{ r: 3, style: { cursor: "pointer" } }}
                              activeDot={{ r: 5, style: { cursor: "pointer" } }}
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

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">
              {dialog ? dayLabel(cursor.year, cursor.month, dialog.day) : ""}
            </DialogTitle>
            <DialogDescription>
              {dialog?.kind === "question"
                ? dialog.question.text || "Domanda"
                : dialog?.questionnaireName}
            </DialogDescription>
          </DialogHeader>
          {dialogRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nessun voto in questo giorno.</p>
          ) : (
            <ul className="max-h-80 space-y-1.5 overflow-y-auto">
              {dialogRows.map((r, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-3 py-1.5 text-sm"
                >
                  <span className="font-mono text-xs">{r.user}</span>
                  <span className="font-serif text-base text-primary">{r.value}</span>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
