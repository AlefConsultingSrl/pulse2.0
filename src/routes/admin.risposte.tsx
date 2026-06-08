import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend,
} from "recharts";
import { Loader2, Download, FileSpreadsheet, ChevronUp, ChevronDown, Search, ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Answer, Question } from "@/lib/questionnaire-types";
import { mean, median, stdDev, countBy } from "@/lib/stats";
import { buildExportRows, downloadCSV, downloadXLSX } from "@/lib/export";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/risposte")({
  head: () => ({ meta: [{ title: "Pulse — Risposte" }] }),
  component: RispostePage,
});

type Row = { id: string; user_code: string; submitted_at: string; answers: Answer[] };

const PIE_COLORS = ["#1f4f5e", "#7da33b", "#d4a73e", "#5a8a99", "#a3c470", "#e6c067", "#3d6f7d", "#b8d188"];
const TZ = "Europe/Rome";

function ymdRome(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  // sv-SE locale gives YYYY-MM-DD
  return date.toLocaleDateString("sv-SE", { timeZone: TZ });
}

function RispostePage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<Row[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);

  const [filterUser, setFilterUser] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sortKey, setSortKey] = useState<string>("submitted_at");
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE = 20;

  useEffect(() => {
    let cancel = false;
    (async () => {
      const [fbRes, qRes] = await Promise.all([
        supabase.from("feedback_responses").select("id, user_code, submitted_at, answers").order("submitted_at", { ascending: false }),
        supabase.from("questionnaires").select("questions").eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (cancel) return;
      setRows((fbRes.data ?? []).map((r) => ({
        id: r.id, user_code: r.user_code, submitted_at: r.submitted_at,
        answers: (r.answers as unknown as Answer[]) ?? [],
      })));
      setQuestions(((qRes.data?.questions as unknown as Question[]) ?? []));
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filterUser && !r.user_code.toLowerCase().includes(filterUser.toLowerCase())) return false;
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

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-secondary" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl text-foreground">Risposte</h2>
          <p className="mt-1 text-sm text-muted-foreground">{rows.length} totali</p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleExportCSV} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-muted">
            <Download className="h-4 w-4" /> CSV
          </button>
          <button onClick={handleExportXLSX} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-muted">
            <FileSpreadsheet className="h-4 w-4" /> Excel
          </button>
        </div>
      </div>

      <Tabs defaultValue="calendar" className="space-y-6">
        <TabsList>
          <TabsTrigger value="calendar">Calendario</TabsTrigger>
          <TabsTrigger value="table">Tabella</TabsTrigger>
          <TabsTrigger value="analysis">Analisi</TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="space-y-4">
          <CalendarView rows={rows} questions={questions} />
        </TabsContent>

        <TabsContent value="table" className="space-y-6">
          <p className="text-sm text-muted-foreground">{filtered.length} risultati filtrati</p>
          {/* Filtri */}
          <div className="grid gap-3 rounded-xl border border-border bg-card p-4 shadow-soft sm:grid-cols-3">
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Codice utente</label>
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <input value={filterUser} onChange={(e) => { setFilterUser(e.target.value); setPage(1); }}
                  placeholder="USR-…" className="w-full rounded-md border border-input bg-background py-2 pl-8 pr-3 text-sm" />
              </div>
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Dal</label>
              <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Al</label>
              <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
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
                </tr>
              </thead>
              <tbody>
                {paged.length === 0 ? (
                  <tr><td colSpan={3 + questions.length} className="px-3 py-10 text-center text-muted-foreground">Nessuna risposta.</td></tr>
                ) : paged.map((r) => {
                  const dt = new Date(r.submitted_at);
                  return (
                    <tr key={r.id} className="border-t border-border hover:bg-muted/30">
                      <td className="px-3 py-2.5 font-mono text-xs">{r.user_code}</td>
                      <td className="px-3 py-2.5">{dt.toLocaleDateString("it-IT")}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{dt.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</td>
                      {questions.map((q) => {
                        const a = r.answers.find((x) => x.questionId === q.id);
                        return (
                          <td key={q.id} className="max-w-[220px] truncate px-3 py-2.5" title={String(a?.value ?? "")}>
                            {a?.value ?? <span className="text-muted-foreground">—</span>}
                          </td>
                        );
                      })}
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
                className="rounded-md border border-border bg-card px-3 py-1.5 hover:bg-muted disabled:opacity-40">‹ Prec</button>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                className="rounded-md border border-border bg-card px-3 py-1.5 hover:bg-muted disabled:opacity-40">Succ ›</button>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="analysis" className="space-y-4">
          <h3 className="font-serif text-xl text-foreground">Analisi statistica</h3>
          {questions.map((q) => <Analysis key={q.id} q={q} rows={filtered} />)}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------------- Calendar view ---------------- */

const MONTH_NAMES = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
const WEEKDAY_NAMES = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

function CalendarView({ rows, questions }: { rows: Row[]; questions: Question[] }) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Group rows by YYYY-MM-DD in Rome timezone
  const byDay = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of rows) {
      const k = ymdRome(r.submitted_at);
      const arr = m.get(k);
      if (arr) arr.push(r);
      else m.set(k, [r]);
    }
    return m;
  }, [rows]);

  const year = month.getFullYear();
  const monthIdx = month.getMonth();

  // Build grid: first day of month, weekday (Mon=0..Sun=6)
  const firstDay = new Date(year, monthIdx, 1);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const startWeekday = (firstDay.getDay() + 6) % 7; // shift Sun=0 -> 6
  const cells: Array<{ date: Date | null; key: string }> = [];
  for (let i = 0; i < startWeekday; i++) cells.push({ date: null, key: `e${i}` });
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIdx, d);
    cells.push({ date: dt, key: ymdRome(dt) });
  }
  while (cells.length % 7 !== 0) cells.push({ date: null, key: `t${cells.length}` });

  // Month summary
  const monthRows = useMemo(() => {
    return rows.filter((r) => {
      const d = new Date(r.submitted_at);
      const k = ymdRome(d);
      const [yy, mm] = k.split("-").map(Number);
      return yy === year && mm === monthIdx + 1;
    });
  }, [rows, year, monthIdx]);
  const monthUniqueUsers = useMemo(() => new Set(monthRows.map((r) => r.user_code)).size, [monthRows]);

  const todayKey = ymdRome(new Date());

  const goPrev = () => setMonth(new Date(year, monthIdx - 1, 1));
  const goNext = () => setMonth(new Date(year, monthIdx + 1, 1));
  const goToday = () => {
    const d = new Date();
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
  };

  const selectedRows = selectedDay ? (byDay.get(selectedDay) ?? []) : [];

  // Max count for visual intensity scaling
  const maxCount = useMemo(() => {
    let max = 0;
    for (const r of monthRows) {
      const k = ymdRome(r.submitted_at);
      const c = byDay.get(k)?.length ?? 0;
      if (c > max) max = c;
    }
    return max;
  }, [monthRows, byDay]);

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={goPrev} className="rounded-md border border-border bg-background p-2 hover:bg-muted" aria-label="Mese precedente">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={goNext} className="rounded-md border border-border bg-background p-2 hover:bg-muted" aria-label="Mese successivo">
            <ChevronRight className="h-4 w-4" />
          </button>
          <button onClick={goToday} className="ml-1 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs hover:bg-muted">
            <CalendarDays className="h-3.5 w-3.5" /> Oggi
          </button>
        </div>
        <h3 className="font-serif text-xl text-foreground">
          {MONTH_NAMES[monthIdx]} {year}
        </h3>
        <div className="text-xs text-muted-foreground">
          {monthRows.length} risposte · {monthUniqueUsers} utenti
        </div>
      </div>

      {/* Weekday header */}
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-wider text-muted-foreground">
        {WEEKDAY_NAMES.map((w) => <div key={w} className="py-1">{w}</div>)}
      </div>

      {/* Grid */}
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((c) => {
          if (!c.date) return <div key={c.key} className="aspect-square rounded-md bg-muted/20" />;
          const count = byDay.get(c.key)?.length ?? 0;
          const isToday = c.key === todayKey;
          const isSelected = c.key === selectedDay;
          const intensity = maxCount > 0 ? count / maxCount : 0;
          const hasResponses = count > 0;
          return (
            <button
              key={c.key}
              onClick={() => {
                if (!hasResponses) return;
                setSelectedDay(c.key);
                setSheetOpen(true);
              }}
              disabled={!hasResponses}
              className={cn(
                "group relative flex aspect-square flex-col items-center justify-center rounded-md border text-sm transition-colors",
                hasResponses
                  ? "border-secondary/30 hover:border-secondary hover:bg-secondary/10 cursor-pointer"
                  : "border-border/50 text-muted-foreground/60 cursor-default",
                isSelected && "ring-2 ring-secondary",
                isToday && "border-primary/60",
              )}
              style={hasResponses ? { backgroundColor: `color-mix(in oklab, var(--color-secondary) ${Math.round(8 + intensity * 22)}%, transparent)` } : undefined}
              aria-label={`${c.date.getDate()} · ${count} risposte`}
            >
              <span className={cn("font-medium", isToday && "text-primary")}>{c.date.getDate()}</span>
              {hasResponses && (
                <span className="absolute bottom-1 right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-secondary px-1 text-[10px] font-semibold leading-none text-secondary-foreground">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Clicca su un giorno con risposte per vedere il dettaglio.
      </p>

      {/* Sheet detail */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="font-serif text-xl">
              {selectedDay ? formatDayLong(selectedDay) : ""}
            </SheetTitle>
            <p className="text-sm text-muted-foreground">
              {selectedRows.length} {selectedRows.length === 1 ? "risposta" : "risposte"}
            </p>
          </SheetHeader>
          <div className="mt-5 space-y-3">
            {selectedRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessuna risposta in questo giorno.</p>
            ) : (
              [...selectedRows]
                .sort((a, b) => new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime())
                .map((r) => <SubmissionCard key={r.id} row={r} questions={questions} />)
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function SubmissionCard({ row, questions }: { row: Row; questions: Question[] }) {
  const [expanded, setExpanded] = useState(false);
  const dt = new Date(row.submitted_at);
  const time = dt.toLocaleTimeString("it-IT", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

  // Preview: first scale/closed value
  const previewAnswer = row.answers.find((a) => a.type === "scale" || a.type === "closed");
  const previewQ = previewAnswer ? questions.find((q) => q.id === previewAnswer.questionId) : null;

  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <button onClick={() => setExpanded((v) => !v)} className="flex w-full items-start justify-between gap-3 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-foreground">{row.user_code}</span>
            <span className="text-xs text-muted-foreground">· {time}</span>
          </div>
          {previewAnswer && previewQ && (
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {truncate(previewQ.text, 40)}: <span className="text-foreground">{String(previewAnswer.value ?? "—")}</span>
            </p>
          )}
        </div>
        {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {expanded && (
        <ul className="mt-3 space-y-2 border-t border-border pt-3">
          {row.answers.map((a, i) => (
            <li key={`${a.questionId}-${i}`} className="text-sm">
              <p className="text-xs text-muted-foreground">{a.questionText}</p>
              <p className="mt-0.5 text-foreground">{a.value ?? <span className="text-muted-foreground">—</span>}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatDayLong(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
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

function Analysis({ q, rows }: { q: Question; rows: Row[] }) {
  const values = rows.flatMap((r) => {
    const a = r.answers.find((x) => x.questionId === q.id);
    return a && a.value !== null && a.value !== "" ? [a.value] : [];
  });

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-secondary">{q.type === "scale" ? "Scala" : q.type === "closed" ? "Chiusa" : "Aperta"}</p>
          <h4 className="mt-1 font-serif text-lg text-foreground">{q.text}</h4>
        </div>
        <span className="text-xs text-muted-foreground">{values.length} risposte</span>
      </div>

      {q.type === "scale" && <ScaleAnalysis q={q} values={values as number[]} />}
      {q.type === "closed" && <ClosedAnalysis q={q} values={values as string[]} />}
      {q.type === "open" && <OpenAnalysis values={values as string[]} />}
    </div>
  );
}

function ScaleAnalysis({ q, values }: { q: Extract<Question, { type: "scale" }>; values: number[] }) {
  const dist = Array.from({ length: q.steps }, (_, i) => ({
    step: String(i + 1),
    count: values.filter((v) => v === i + 1).length,
  }));
  return (
    <div className="mt-3 space-y-3">
      <div className="grid grid-cols-3 gap-3 text-sm">
        <Stat label="Media" value={values.length ? mean(values).toFixed(2) : "—"} />
        <Stat label="Mediana" value={values.length ? median(values).toFixed(2) : "—"} />
        <Stat label="Dev. std" value={values.length >= 2 ? stdDev(values).toFixed(2) : "—"} />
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
        <li key={i} className="rounded-md border border-border bg-muted/30 p-3 text-sm text-foreground">"{t}"</li>
      ))}
    </ul>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/40 px-3 py-2">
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
