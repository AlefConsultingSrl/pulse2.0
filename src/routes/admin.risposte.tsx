import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend,
} from "recharts";
import { Loader2, Download, FileSpreadsheet, ChevronUp, ChevronDown, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Answer, Question } from "@/lib/questionnaire-types";
import { mean, median, stdDev, countBy } from "@/lib/stats";
import { buildExportRows, downloadCSV, downloadXLSX } from "@/lib/export";

export const Route = createFileRoute("/admin/risposte")({
  head: () => ({ meta: [{ title: "Pulse — Risposte" }] }),
  component: RispostePage,
});

type Row = { id: string; user_code: string; submitted_at: string; answers: Answer[] };

const PIE_COLORS = ["#1f4f5e", "#7da33b", "#d4a73e", "#5a8a99", "#a3c470", "#e6c067", "#3d6f7d", "#b8d188"];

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
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-3xl text-foreground">Risposte</h2>
          <p className="mt-1 text-sm text-muted-foreground">{rows.length} totali · {filtered.length} filtrate</p>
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

      {/* Analisi statistica */}
      <section className="space-y-4">
        <h3 className="font-serif text-xl text-foreground">Analisi statistica</h3>
        {questions.map((q) => <Analysis key={q.id} q={q} rows={filtered} />)}
      </section>
    </div>
  );
}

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
          <Pie data={pie} dataKey="value" nameKey="name" outerRadius={80} label={(p: { name: string; percent?: number }) => `${p.name} ${Math.round(((p.percent) ?? 0) * 100)}%`}>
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
