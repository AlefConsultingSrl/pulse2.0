import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar,
} from "recharts";
import { Loader2, MessagesSquare, Smartphone, Clock, BellRing } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Answer, Question } from "@/lib/questionnaire-types";
import { mean, countBy } from "@/lib/stats";
import { useAdminSubset } from "@/components/admin/AdminSubsetContext";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({ meta: [{ title: "Pulse — Dashboard admin" }] }),
  component: AdminDashboard,
});

type FB = { id: string; user_code: string; submitted_at: string; answers: Answer[] };

function AdminDashboard() {
  const { current: subset } = useAdminSubset();
  const subsetId = subset?.id ?? null;
  const [loading, setLoading] = useState(true);
  const [feedbacks, setFeedbacks] = useState<FB[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionnaireId, setQuestionnaireId] = useState<string | null>(null);
  const [nextScheduled, setNextScheduled] = useState<string | null>(null);

  useEffect(() => {
    if (!subsetId) return;
    let cancel = false;
    setLoading(true);
    (async () => {
      const [fbRes, qRes, schedRes] = await Promise.all([
        supabase.from("feedback_responses").select("id, user_code, submitted_at, answers").eq("subset_id", subsetId).order("submitted_at", { ascending: false }),
        supabase.from("questionnaires").select("id, questions").eq("subset_id", subsetId).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("notification_schedule").select("next_scheduled_at").eq("subset_id", subsetId).maybeSingle(),
      ]);
      if (cancel) return;
      setFeedbacks((fbRes.data ?? []).map((r) => ({
        id: r.id, user_code: r.user_code, submitted_at: r.submitted_at,
        answers: (r.answers as unknown as Answer[]) ?? [],
      })));
      if (qRes.data) {
        setQuestionnaireId(qRes.data.id);
        setQuestions((qRes.data.questions as unknown as Question[]) ?? []);
      } else {
        setQuestionnaireId(null);
        setQuestions([]);
      }
      setNextScheduled(schedRes.data?.next_scheduled_at ?? null);
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [subsetId]);

  const stats = useMemo(() => {
    const total = feedbacks.length;
    const devices = new Set(feedbacks.map((f) => f.user_code)).size;
    const last = feedbacks[0]?.submitted_at ?? null;
    return { total, devices, last };
  }, [feedbacks]);

  const last30 = useMemo(() => {
    const days: { day: string; count: number }[] = [];
    const now = new Date();
    const map: Record<string, number> = {};
    for (const f of feedbacks) {
      const d = new Date(f.submitted_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      map[key] = (map[key] ?? 0) + 1;
    }
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      days.push({ day: `${d.getDate()}/${d.getMonth() + 1}`, count: map[key] ?? 0 });
    }
    return days;
  }, [feedbacks]);

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-serif text-3xl text-foreground">Dashboard</h2>
        <p className="mt-1 text-sm text-muted-foreground">Panoramica feedback e notifiche</p>
      </div>

      {/* KPI */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={MessagesSquare} label="Feedback totali" value={String(stats.total)} />
        <KpiCard icon={Smartphone} label="Device unici" value={String(stats.devices)} />
        <KpiCard icon={Clock} label="Ultimo feedback" value={stats.last ? formatDateTime(stats.last) : "—"} />
        <KpiCard icon={BellRing} label="Prossima notifica" value={nextScheduled ? formatDateTime(nextScheduled) : "Non pianificata"} />
      </div>

      {/* Grafico 30 giorni */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <h3 className="font-serif text-xl text-foreground">Feedback ultimi 30 giorni</h3>
        <div className="mt-4 h-64 w-full">
          <ResponsiveContainer>
            <LineChart data={last30} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
              <XAxis dataKey="day" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
              <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
              <Tooltip />
              <Line type="monotone" dataKey="count" stroke="var(--color-primary)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Analisi per domanda */}
      <section className="space-y-4">
        <h3 className="font-serif text-xl text-foreground">Analisi per domanda</h3>
        {questions.length === 0 && (
          <p className="text-sm text-muted-foreground">Nessun questionario attivo.</p>
        )}
        {questions.map((q) => (
          <QuestionAnalytics key={q.id} q={q} feedbacks={feedbacks} questionnaireId={questionnaireId} />
        ))}
      </section>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <p className="mt-2 font-serif text-2xl text-primary">{value}</p>
    </div>
  );
}

function QuestionAnalytics({
  q, feedbacks,
}: { q: Question; feedbacks: FB[]; questionnaireId: string | null }) {
  const values = feedbacks.flatMap((f) => {
    const a = f.answers.find((x) => x.questionId === q.id);
    return a && a.value !== null ? [a.value] : [];
  });

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{labelForType(q.type)}</p>
          <h4 className="mt-1 font-serif text-lg text-foreground">{q.text || "(senza testo)"}</h4>
        </div>
        <span className="text-xs text-muted-foreground">{values.length} risposte</span>
      </div>

      {q.type === "scale" && <ScaleStats q={q} values={values as number[]} />}
      {q.type === "closed" && <ClosedStats q={q} values={values as string[]} />}
      {q.type === "open" && <OpenStats values={values as string[]} />}
    </div>
  );
}

function labelForType(t: Question["type"]) {
  return t === "scale" ? "Scala" : t === "closed" ? "Chiusa" : "Aperta";
}

function ScaleStats({ q, values }: { q: Extract<Question, { type: "scale" }>; values: number[] }) {
  const m = mean(values);
  const dist: { step: string; count: number }[] = Array.from({ length: q.steps }, (_, i) => ({
    step: String(i + 1),
    count: values.filter((v) => v === i + 1).length,
  }));
  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-muted-foreground">Media: <span className="font-semibold text-foreground">{values.length ? m.toFixed(2) : "—"}</span></p>
      <div className="h-40">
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

function ClosedStats({ q, values }: { q: Extract<Question, { type: "closed" }>; values: string[] }) {
  const cnt = countBy(values);
  const dist = q.options.map((o) => ({ option: o, count: cnt[o] ?? 0 }));
  return (
    <div className="mt-3 h-44">
      <ResponsiveContainer>
        <BarChart data={dist} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
          <YAxis dataKey="option" type="category" tick={{ fontSize: 11 }} width={120} />
          <Tooltip />
          <Bar dataKey="count" fill="var(--color-accent)" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function OpenStats({ values }: { values: string[] }) {
  return (
    <p className="mt-2 text-sm text-muted-foreground">
      {values.length} risposte testuali. Vedi tutte in <span className="font-medium">Risposte</span>.
    </p>
  );
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" });
}
