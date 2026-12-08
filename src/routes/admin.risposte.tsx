import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend,
} from "recharts";
import { Loader2, Download, FileSpreadsheet, ChevronUp, ChevronDown, Trash2 } from "lucide-react";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import type { Answer, Question } from "@/lib/questionnaire-types";
import { mean, median, stdDev, countBy } from "@/lib/stats";
import { buildExportRows, downloadCSV, downloadXLSX } from "@/lib/export";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { FeedbackTrendChart } from "@/components/FeedbackTrendChart";
import type { MyFeedbackItem } from "@/lib/storico.functions";
import { useAdminSubset } from "@/components/admin/AdminSubsetContext";
import { publishPulseFeedback } from "@/lib/publish-knowledge";

export const Route = createFileRoute("/admin/risposte")({
  head: () => ({ meta: [{ title: "Pulse — Risposte" }] }),
  component: RispostePage,
});

type Row = { id: string; user_code: string; submitted_at: string; answers: Answer[] };

const PIE_COLORS = ["#1f4f5e", "#7da33b", "#d4a73e", "#5a8a99", "#a3c470", "#e6c067", "#3d6f7d", "#b8d188"];
const TZ = "Europe/Rome";
const MONTH_NAMES = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];

function ymRome(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("sv-SE", { timeZone: TZ }).slice(0, 7); // YYYY-MM
}

function RispostePage() {
  const { current: subset } = useAdminSubset();
  const subsetId = subset?.id ?? null;
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionnaireMeta, setQuestionnaireMeta] = useState<{ id: string; name: string } | null>(null);

  const [filterUser, setFilterUser] = useState("__all__");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sortKey, setSortKey] = useState<string>("submitted_at");
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE = 20;

  // Analysis chart-driven month + expanded state
  const now = new Date();
  const [chartCursor, setChartCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [chartExpanded, setChartExpanded] = useState(false);
  const [analysisUserFilter, setAnalysisUserFilter] = useState("__all__");
  const [dueOnly, setDueOnly] = useState(false);
  const [notifTimes, setNotifTimes] = useState<number[]>([]);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!subsetId) return;
    let cancel = false;
    setLoading(true);
    (async () => {
      const [fbRes, qRes, nlRes] = await Promise.all([
        supabase.from("feedback_responses").select("id, user_code, submitted_at, answers").eq("subset_id", subsetId).order("submitted_at", { ascending: false }),
        supabase.from("questionnaires").select("id, name, questions").eq("subset_id", subsetId).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("notification_log").select("sent_at, status, onesignal_response").eq("status", "success").order("sent_at", { ascending: false }).limit(500),
      ]);
      if (cancel) return;
      setRows((fbRes.data ?? []).map((r) => ({
        id: r.id, user_code: r.user_code, submitted_at: r.submitted_at,
        answers: (r.answers as unknown as Answer[]) ?? [],
      })));
      setQuestions(((qRes.data?.questions as unknown as Question[]) ?? []));
      setQuestionnaireMeta(qRes.data ? { id: qRes.data.id, name: qRes.data.name } : null);
      const times = (nlRes.data ?? [])
        .filter((l) => {
          const r = l.onesignal_response as { subset_id?: string } | null;
          return r?.subset_id === subsetId;
        })
        .map((l) => new Date(l.sent_at as string).getTime());
      setNotifTimes(times);
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [subsetId]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filterUser !== "__all__" && !r.user_code.toLowerCase().includes(filterUser.toLowerCase())) return false;
      const t = new Date(r.submitted_at).getTime();
      if (from && t < new Date(from).getTime()) return false;
      if (to && t > new Date(to).getTime() + 86400000) return false;
      return true;
    });
  }, [rows, filterUser, from, to]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a, b) => {
      let av: string | number = "";
      let bv: string | number = "";
      if (sortKey === "user_code") { av = a.user_code; bv = b.user_code; }
      else if (sortKey === "submitted_at") { av = a.submitted_at; bv = b.submitted_at; }
      else {
        const aa = a.answers.find((x) => x.questionId === sortKey);
        const bb = b.answers.find((x) => x.questionId === sortKey);
        av = (aa?.value ?? "") as string | number;
        bv = (bb?.value ?? "") as string | number;
      }
      if (av < bv) return sortAsc ? -1 : 1;
      if (av > bv) return sortAsc ? 1 : -1;
      return 0;
    });
    return arr;
  }, [filtered, sortKey, sortAsc]);

  const paged = useMemo(() => sorted.slice((page - 1) * PAGE, page * PAGE), [sorted, page]);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE));

  const toggleSort = (k: string) => {
    if (sortKey === k) setSortAsc(!sortAsc);
    else { setSortKey(k); setSortAsc(true); }
  };

  const handleExportCSV = () => {
    const { header, data } = buildExportRows(filtered, questions);
    downloadCSV(`pulse-risposte-${todayStamp()}.csv`, header, data);
  };
  const handleExportXLSX = async () => {
    const { header, data } = buildExportRows(filtered, questions);
    await downloadXLSX(`pulse-risposte-${todayStamp()}.xlsx`, header, data);
  };

  // Unique user codes for the dropdown filter
  const userCodes = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.user_code))).sort();
  }, [rows]);

  // When dueOnly: keep only responses on days where a notification was sent
  // for this subset, and for each (user, day) pick the response closest in
  // time to any notification on that day.
  const analysisRows = useMemo(() => {
    if (!dueOnly) return rows;
    if (!notifTimes.length) return [];
    const dayKey = (t: number) =>
      new Date(t).toLocaleDateString("sv-SE", { timeZone: TZ });
    const timesByDay = new Map<string, number[]>();
    for (const t of notifTimes) {
      const k = dayKey(t);
      if (!timesByDay.has(k)) timesByDay.set(k, []);
      timesByDay.get(k)!.push(t);
    }
    const best = new Map<string, { row: Row; dist: number }>();
    for (const r of rows) {
      const t = new Date(r.submitted_at).getTime();
      const k = dayKey(t);
      const ts = timesByDay.get(k);
      if (!ts) continue;
      let minD = Infinity;
      for (const nt of ts) {
        const d = Math.abs(t - nt);
        if (d < minD) minD = d;
      }
      const key = `${r.user_code}::${k}`;
      const cur = best.get(key);
      if (!cur || minD < cur.dist) best.set(key, { row: r, dist: minD });
    }
    return Array.from(best.values()).map((x) => x.row);
  }, [rows, dueOnly, notifTimes]);

  const userFilteredRows = useMemo(() => {
    if (analysisUserFilter === "__all__") return analysisRows;
    return analysisRows.filter((r) => r.user_code === analysisUserFilter);
  }, [analysisRows, analysisUserFilter]);

  // Rows in the month currently selected on the chart
  const monthRows = useMemo(() => {
    return userFilteredRows.filter((r) => {
      const d = new Date(r.submitted_at);
      return d.getFullYear() === chartCursor.year && d.getMonth() === chartCursor.month;
    });
  }, [userFilteredRows, chartCursor]);

  // Map admin rows to the shape FeedbackTrendChart expects
  const trendItems = useMemo<MyFeedbackItem[]>(() => {
    if (!questionnaireMeta) return [];
    return userFilteredRows.map((r) => ({
      id: r.id,
      submitted_at: r.submitted_at,
      questionnaire_id: questionnaireMeta.id,
      answers: r.answers,
      questionnaire: { name: questionnaireMeta.name, questions },
      user_code: r.user_code,
    }));
  }, [userFilteredRows, questionnaireMeta, questions]);

  // Monthly average: per ogni utente prima si fa la media dei suoi voti del
  // mese, poi si fa la media tra le medie degli utenti (peso uguale per
  // ciascun utente, a prescindere dal numero di sondaggi compilati).
  const monthlyAverage = useMemo(() => {
    const byUser = new Map<string, number[]>();
    for (const r of monthRows) {
      for (const a of r.answers ?? []) {
        if (a.type !== "scale" || typeof a.value !== "number") continue;
        if (!byUser.has(r.user_code)) byUser.set(r.user_code, []);
        byUser.get(r.user_code)!.push(a.value);
      }
    }
    const userAvgs: number[] = [];
    for (const [, vals] of byUser) {
      if (vals.length) userAvgs.push(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
    if (!userAvgs.length) return null;
    return userAvgs.reduce((a, b) => a + b, 0) / userAvgs.length;
  }, [monthRows]);

  // Per-question monthly averages: stessa logica (media per utente, poi media tra utenti).
  const perQuestionAverages = useMemo(() => {
    return questions
      .filter((q) => q.type === "scale")
      .map((q) => {
        const byUser = new Map<string, number[]>();
        for (const r of monthRows) {
          const a = r.answers.find((x) => x.questionId === q.id);
          if (a && a.type === "scale" && typeof a.value === "number") {
            if (!byUser.has(r.user_code)) byUser.set(r.user_code, []);
            byUser.get(r.user_code)!.push(a.value);
          }
        }
        const userAvgs: number[] = [];
        for (const [, vals] of byUser) {
          if (vals.length) userAvgs.push(vals.reduce((a, b) => a + b, 0) / vals.length);
        }
        return {
          id: q.id,
          text: q.text || "Domanda",
          avg: userAvgs.length ? userAvgs.reduce((a, b) => a + b, 0) / userAvgs.length : null,
          n: byUser.size,
        };
      });
  }, [monthRows, questions]);

  const monthLabelChart = `${MONTH_NAMES[chartCursor.month]} ${chartCursor.year}`;

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from("feedback_responses").delete().eq("id", deleteTarget.id);
    setDeleting(false);
    if (error) {
      toast.error("Errore nell'eliminazione: " + error.message);
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== deleteTarget.id));
    if (subsetId) await publishPulseFeedback(subsetId);
    toast.success("Risposta eliminata");
    setDeleteTarget(null);
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl text-foreground">Risposte</h2>
          <p className="mt-1 text-sm text-muted-foreground">{rows.length} totali</p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleExportCSV} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-sm hover:bg-muted">
            <Download className="h-4 w-4" /> CSV
          </button>
          <button onClick={handleExportXLSX} className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-sm hover:bg-muted">
            <FileSpreadsheet className="h-4 w-4" /> Excel
          </button>
        </div>
      </div>

      <Tabs defaultValue="table" className="space-y-6">
        <TabsList>
          <TabsTrigger value="table">Tabella</TabsTrigger>
          <TabsTrigger value="analysis">Analisi</TabsTrigger>
        </TabsList>

        <TabsContent value="table" className="space-y-6">
          <p className="text-sm text-muted-foreground">{filtered.length} risultati filtrati</p>
          {/* Filtri */}
          <div className="grid gap-3 rounded-xl border border-border bg-card p-4 shadow-soft sm:grid-cols-3">
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Codice utente</label>
              <div className="mt-1">
                <Select value={filterUser} onValueChange={(v) => { setFilterUser(v); setPage(1); }}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Tutti gli utenti" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tutti gli utenti</SelectItem>
                    {userCodes.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Dal</label>
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Al</label>
              <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" />
            </div>
          </div>

          {/* Tabella */}
          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-soft">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <Th label="Utente" k="user_code" sortKey={sortKey} sortAsc={sortAsc} onSort={toggleSort} />
                  <Th label="Data" k="submitted_at" sortKey={sortKey} sortAsc={sortAsc} onSort={toggleSort} />
                  <th className="px-3 py-2.5">Ora</th>
                  {questions.map((q) => (
                    <Th key={q.id} label={truncate(q.text, 30)} k={q.id} sortKey={sortKey} sortAsc={sortAsc} onSort={toggleSort} />
                  ))}
                  <th className="px-3 py-2.5 text-right">Azioni</th>
                </tr>
              </thead>
              <tbody>
                {paged.length === 0 ? (
                  <tr><td colSpan={4 + questions.length} className="px-3 py-10 text-center text-muted-foreground">Nessuna risposta.</td></tr>
                ) : paged.map((r) => {
                  const dt = new Date(r.submitted_at);
                  return (
                    <tr key={r.id} className="border-t border-border hover:bg-muted/30">
                      <td className="px-3 py-2.5 font-mono text-xs">{r.user_code}</td>
                      <td className="px-3 py-2.5">{dt.toLocaleDateString("it-IT", { timeZone: TZ })}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{dt.toLocaleTimeString("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}</td>
                      {questions.map((q) => {
                        const a = r.answers.find((x) => x.questionId === q.id);
                        return (
                          <td key={q.id} className="max-w-[220px] truncate px-3 py-2.5" title={String(a?.value ?? "")}>
                            {a?.value ?? <span className="text-muted-foreground">—</span>}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-right">
                        <button
                          onClick={() => setDeleteTarget(r)}
                          className="inline-flex items-center gap-1 rounded-xl border border-border bg-background px-2 py-1 text-xs text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
                          aria-label="Elimina risposta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Paginazione */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Pagina {page} di {totalPages}</span>
            <div className="flex gap-2">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                className="rounded-xl border border-border bg-card px-3 py-1.5 hover:bg-muted disabled:opacity-40">‹ Prec</button>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                className="rounded-xl border border-border bg-card px-3 py-1.5 hover:bg-muted disabled:opacity-40">Succ ›</button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="analysis" className="space-y-5">
          <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">Risposte dovute dalle notifiche</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Solo un sondaggio per utente nei giorni in cui è stata inviata una notifica; gli altri vengono esclusi.
                </p>
              </div>
              <button
                onClick={() => setDueOnly((v) => !v)}
                aria-pressed={dueOnly}
                className={cn(
                  "shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors",
                  dueOnly
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                {dueOnly ? "Attivo" : "Disattivo"}
              </button>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Filtra per codice utente</label>
            <div className="mt-1">
              <Select value={analysisUserFilter} onValueChange={setAnalysisUserFilter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Seleziona un utente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Tutti gli utenti</SelectItem>
                  {userCodes.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!chartExpanded ? (
            <div className="rounded-xl border border-border bg-card p-4 shadow-soft">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Media voti · {monthLabelChart}
                {analysisUserFilter !== "__all__" ? ` · ${analysisUserFilter}` : ""}
              </p>
              <p className="mt-1 font-serif text-3xl text-primary">
                {monthlyAverage !== null ? monthlyAverage.toFixed(2) : "—"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                su {monthRows.length} risposte
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Media per domanda · {monthLabelChart}
                {analysisUserFilter !== "__all__" ? ` · ${analysisUserFilter}` : ""}
              </p>
              {perQuestionAverages.length === 0 ? (
                <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground shadow-soft">
                  Nessuna domanda a scala.
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {perQuestionAverages.map((p) => (
                    <div key={p.id} className="rounded-xl border border-border bg-card p-3 shadow-soft">
                      <p className="line-clamp-2 text-xs text-muted-foreground">{p.text}</p>
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <p className="font-serif text-2xl text-primary">
                          {p.avg !== null ? p.avg.toFixed(2) : "—"}
                        </p>
                        <span className="text-[10px] text-muted-foreground">{p.n} risp.</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {trendItems.length > 0 && (
            <FeedbackTrendChart
              rows={trendItems}
              cursor={chartCursor}
              onCursorChange={setChartCursor}
              expanded={chartExpanded}
              onExpandedChange={setChartExpanded}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Delete confirmation dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare questa risposta?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && (
                <>
                  Stai per eliminare la risposta di <span className="font-mono">{deleteTarget.user_code}</span> del{" "}
                  {new Date(deleteTarget.submitted_at).toLocaleString("it-IT", { timeZone: TZ })}.
                  L'azione è irreversibile.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Annulla</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Elimino…" : "Elimina"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


/* ---------------- existing helpers ---------------- */

function Th({ label, k, sortKey, sortAsc, onSort }: { label: string; k: string; sortKey: string; sortAsc: boolean; onSort: (k: string) => void }) {
  const active = sortKey === k;
  return (
    <th className="px-3 py-2.5">
      <button onClick={() => onSort(k)} className="inline-flex items-center gap-1 hover:text-foreground">
        {label}
        {active ? (sortAsc ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />) : null}
      </button>
    </th>
  );
}

function Analysis({ q, rows, prevRows }: { q: Question; rows: Row[]; prevRows: Row[] | null }) {
  const values = rows.flatMap((r) => {
    const a = r.answers.find((x) => x.questionId === q.id);
    return a && a.value !== null && a.value !== "" ? [a.value] : [];
  });
  const prevValues = prevRows
    ? prevRows.flatMap((r) => {
        const a = r.answers.find((x) => x.questionId === q.id);
        return a && a.value !== null && a.value !== "" ? [a.value] : [];
      })
    : null;

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{q.type === "scale" ? "Scala" : q.type === "closed" ? "Chiusa" : "Aperta"}</p>
          <h4 className="mt-1 font-serif text-lg text-foreground">{q.text}</h4>
        </div>
        <span className="text-xs text-muted-foreground">{values.length} risposte</span>
      </div>

      {q.type === "scale" && <ScaleAnalysis q={q} values={values as number[]} prevValues={prevValues as number[] | null} />}
      {q.type === "closed" && <ClosedAnalysis q={q} values={values as string[]} />}
      {q.type === "open" && <OpenAnalysis values={values as string[]} />}
    </div>
  );
}

function DeltaPill({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="text-[10px] text-muted-foreground">vs mese prec. —</span>;
  const cls = delta < 0 ? "text-red-500" : delta > 0 ? "text-green-500" : "text-muted-foreground";
  const txt = delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2);
  return <span className={cn("text-[10px] font-medium", cls)}>vs mese prec. {txt}</span>;
}

function ScaleAnalysis({ q, values, prevValues }: { q: Extract<Question, { type: "scale" }>; values: number[]; prevValues: number[] | null }) {
  const dist = Array.from({ length: q.steps }, (_, i) => ({
    step: String(i + 1),
    count: values.filter((v) => v === i + 1).length,
  }));
  const m = values.length ? mean(values) : null;
  const med = values.length ? median(values) : null;
  const sd = values.length >= 2 ? stdDev(values) : null;

  const pm = prevValues && prevValues.length ? mean(prevValues) : null;
  const pmed = prevValues && prevValues.length ? median(prevValues) : null;
  const psd = prevValues && prevValues.length >= 2 ? stdDev(prevValues) : null;

  const dMean = m !== null && pm !== null ? m - pm : null;
  const dMed = med !== null && pmed !== null ? med - pmed : null;
  const dSd = sd !== null && psd !== null ? sd - psd : null;

  return (
    <div className="mt-3 space-y-3">
      <div className="grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-xl bg-muted/40 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Media</p>
          <p className="font-serif text-lg text-primary">{m !== null ? m.toFixed(2) : "—"}</p>
          <DeltaPill delta={dMean} />
        </div>
        <div className="rounded-xl bg-muted/40 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Mediana</p>
          <p className="font-serif text-lg text-primary">{med !== null ? med.toFixed(2) : "—"}</p>
          <DeltaPill delta={dMed} />
        </div>
        <div className="rounded-xl bg-muted/40 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Dev. std</p>
          <p className="font-serif text-lg text-primary">{sd !== null ? sd.toFixed(2) : "—"}</p>
          <DeltaPill delta={dSd} />
        </div>
      </div>
      <div className="h-44">
        <ResponsiveContainer>
          <BarChart data={dist} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
            <XAxis dataKey="step" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
            <Tooltip />
            <Bar dataKey="count" fill="var(--color-secondary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ClosedAnalysis({ q, values }: { q: Extract<Question, { type: "closed" }>; values: string[] }) {
  const cnt = countBy(values);
  const pie = q.options.map((o) => ({ name: o, value: cnt[o] ?? 0 })).filter((x) => x.value > 0);
  if (!pie.length) return <p className="mt-3 text-sm text-muted-foreground">Nessuna risposta.</p>;
  return (
    <div className="mt-3 h-56">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={pie} dataKey="value" nameKey="name" outerRadius={80} label={(p) => `${p.name ?? ""} ${Math.round((Number(p.percent) || 0) * 100)}%`}>
            {pie.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function OpenAnalysis({ values }: { values: string[] }) {
  const last = values.slice(0, 20);
  if (!last.length) return <p className="mt-3 text-sm text-muted-foreground">Nessuna risposta testuale.</p>;
  return (
    <ul className="mt-3 space-y-2">
      {last.map((t, i) => (
        <li key={i} className="rounded-xl border border-border bg-muted/30 p-3 text-sm text-foreground">"{t}"</li>
      ))}
    </ul>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/40 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="font-serif text-lg text-primary">{value}</p>
    </div>
  );
}

function truncate(s: string, n: number) {
  if (!s) return "(senza testo)";
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
