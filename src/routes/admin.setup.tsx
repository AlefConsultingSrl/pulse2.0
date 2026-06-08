import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical, Plus, Pencil, Trash2, Snowflake, Sun, Save, Loader2, X, Sliders, ListChecks, Type,
  Send, AlertTriangle, BellRing, KeyRound, Info, RefreshCw, Clock, CheckCircle2, XCircle, Power, CalendarDays,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Question } from "@/lib/questionnaire-types";
import { makeEmptyQuestion } from "@/lib/questionnaire-types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/setup")({
  head: () => ({ meta: [{ title: "Pulse — Setup" }] }),
  component: SetupPage,
});

const APP_VERSION = "1.0.0";

type LogRow = {
  id: string;
  sent_at: string;
  status: "success" | "failed";
  onesignal_response: unknown;
};

type DayKey = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
const DAY_LABELS: { key: DayKey; short: string }[] = [
  { key: "monday", short: "Lun" },
  { key: "tuesday", short: "Mar" },
  { key: "wednesday", short: "Mer" },
  { key: "thursday", short: "Gio" },
  { key: "friday", short: "Ven" },
  { key: "saturday", short: "Sab" },
  { key: "sunday", short: "Dom" },
];

function SetupPage() {
  const [loading, setLoading] = useState(true);

  // Questionario
  const [questionnaireId, setQuestionnaireId] = useState<string | null>(null);
  const [questionnaireName, setQuestionnaireName] = useState("Questionario principale");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [editing, setEditing] = useState<Question | null>(null);
  const [creating, setCreating] = useState(false);
  const [savingQ, setSavingQ] = useState(false);

  // OneSignal
  const [appId, setAppId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [configId, setConfigId] = useState<string | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);
  const [testingCfg, setTestingCfg] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  // Reset
  const [resetText, setResetText] = useState("");
  const [resetting, setResetting] = useState(false);

  // Stato cron / schedule
  const [lastSent, setLastSent] = useState<string | null>(null);
  const [nextScheduled, setNextScheduled] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<number>(0);
  const [sentThisWeek, setSentThisWeek] = useState<number>(0);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [sendingNow, setSendingNow] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  const [cronActive, setCronActive] = useState<boolean | null>(null);
  const [togglingCron, setTogglingCron] = useState(false);

  // Editor pianificazione
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [freqEdit, setFreqEdit] = useState<number>(2);
  const [days, setDays] = useState<Record<DayKey, boolean>>({
    monday: true, tuesday: true, wednesday: true, thursday: true,
    friday: true, saturday: false, sunday: false,
  });
  const [winStart, setWinStart] = useState("09:00");
  const [winEnd, setWinEnd] = useState("18:00");
  const [notifTitle, setNotifTitle] = useState("Pulse");
  const [notifMessage, setNotifMessage] = useState("");
  const [savingSchedule, setSavingSchedule] = useState(false);

  const refreshSchedule = useCallback(async () => {
    const [sRes, logRes, cronRes] = await Promise.all([
      supabase.from("notification_schedule")
        .select("id, last_sent_at, next_scheduled_at, frequency_per_week, active_days, time_window_start, time_window_end, notification_title, notification_message")
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("notification_log")
        .select("id, sent_at, status, onesignal_response")
        .order("sent_at", { ascending: false }).limit(20),
      supabase.rpc("pulse_cron_is_active" as never).then(
        (r) => r,
        () => ({ data: null, error: { message: "rpc_unavailable" } }),
      ),
    ]);
    const s = sRes.data as Record<string, unknown> | null;
    setLastSent((s?.last_sent_at as string) ?? null);
    setNextScheduled((s?.next_scheduled_at as string) ?? null);
    setFrequency((s?.frequency_per_week as number) ?? 0);
    setLogs((logRes.data ?? []) as LogRow[]);

    if (s) {
      setScheduleId(s.id as string);
      setFreqEdit((s.frequency_per_week as number) ?? 2);
      const activeArr = (s.active_days as string[]) ?? [];
      setDays({
        monday: activeArr.includes("monday"),
        tuesday: activeArr.includes("tuesday"),
        wednesday: activeArr.includes("wednesday"),
        thursday: activeArr.includes("thursday"),
        friday: activeArr.includes("friday"),
        saturday: activeArr.includes("saturday"),
        sunday: activeArr.includes("sunday"),
      });
      setWinStart(((s.time_window_start as string) ?? "09:00:00").slice(0, 5));
      setWinEnd(((s.time_window_end as string) ?? "18:00:00").slice(0, 5));
      setNotifTitle((s.notification_title as string) ?? "Pulse");
      setNotifMessage((s.notification_message as string) ?? "");
    }

    const now = new Date();
    const day = now.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    const weekStart = new Date(now);
    weekStart.setUTCDate(weekStart.getUTCDate() + diff);
    weekStart.setUTCHours(0, 0, 0, 0);
    const { count } = await supabase.from("notification_log")
      .select("*", { count: "exact", head: true })
      .eq("status", "success")
      .eq("onesignal_response->>source", "scheduled")
      .gte("sent_at", weekStart.toISOString());
    setSentThisWeek(count ?? 0);

    const cronData = (cronRes as { data: unknown }).data;
    if (typeof cronData === "boolean") setCronActive(cronData);
    else setCronActive(null);
  }, []);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const [qRes, cfgRes] = await Promise.all([
        supabase.from("questionnaires").select("id, name, questions").eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("onesignal_config").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (cancel) return;
      if (qRes.data) {
        setQuestionnaireId(qRes.data.id);
        setQuestionnaireName(qRes.data.name);
        setQuestions((qRes.data.questions as unknown as Question[]) ?? []);
      }
      if (cfgRes.data) {
        setConfigId(cfgRes.data.id);
        setAppId(cfgRes.data.app_id ?? "");
        setApiKey(cfgRes.data.api_key ?? "");
      }
      await refreshSchedule();
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [refreshSchedule]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = useCallback((e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setQuestions((prev) => {
      const oldIdx = prev.findIndex((q) => q.id === active.id);
      const newIdx = prev.findIndex((q) => q.id === over.id);
      return arrayMove(prev, oldIdx, newIdx);
    });
  }, []);

  const toggleFreeze = (id: string) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, frozen: !q.frozen } : q)));
  };

  const removeQuestion = (id: string) => {
    if (!confirm("Eliminare questa domanda? L'azione non sarà reversibile.")) return;
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const upsertQuestion = (q: Question) => {
    setQuestions((prev) => {
      const i = prev.findIndex((x) => x.id === q.id);
      if (i === -1) return [...prev, q];
      const next = [...prev];
      next[i] = q;
      return next;
    });
    setEditing(null);
    setCreating(false);
  };

  const saveQuestionnaire = async () => {
    setSavingQ(true);
    let res;
    if (questionnaireId) {
      res = await supabase.from("questionnaires").update({
        name: questionnaireName,
        questions: questions as unknown as never,
        is_active: true,
      }).eq("id", questionnaireId).select().maybeSingle();
    } else {
      res = await supabase.from("questionnaires").insert({
        name: questionnaireName,
        questions: questions as unknown as never,
        is_active: true,
      }).select().maybeSingle();
    }
    setSavingQ(false);
    if (res.error) { alert("Errore: " + res.error.message); return; }
    if (res.data) setQuestionnaireId(res.data.id);
    alert("Questionario salvato.");
  };

  const saveConfig = async () => {
    setSavingCfg(true);
    const payload = { app_id: appId.trim() || null, api_key: apiKey.trim() || null };
    const res = configId
      ? await supabase.from("onesignal_config").update(payload).eq("id", configId)
      : await supabase.from("onesignal_config").insert(payload).select().maybeSingle();
    setSavingCfg(false);
    if (res.error) { alert("Errore: " + res.error.message); return; }
    if (!configId && "data" in res && res.data) setConfigId(res.data.id);
    alert("Configurazione OneSignal salvata.");
  };

  const testConfig = async () => {
    setTestingCfg(true);
    setTestResult(null);
    if (!appId) { setTestResult("Inserisci l'App ID."); setTestingCfg(false); return; }
    try {
      const res = await fetch(`https://onesignal.com/api/v1/apps/${appId}`, {
        headers: apiKey ? { Authorization: `Basic ${apiKey}` } : {},
      });
      if (res.ok) setTestResult("✅ Connessione OK. App ID e API Key validi.");
      else if (res.status === 401 || res.status === 403) setTestResult("❌ API Key non valida o non autorizzata.");
      else if (res.status === 404) setTestResult("❌ App ID non trovata.");
      else setTestResult(`⚠️ Risposta inattesa (${res.status}).`);
    } catch (e) {
      setTestResult("❌ Errore di rete: " + String(e instanceof Error ? e.message : e));
    }
    setTestingCfg(false);
  };

  const sendTestNow = async () => {
    if (!notifMessage.trim()) { alert("Il testo della notifica non può essere vuoto."); return; }
    if (!confirm("Inviare subito una notifica push a tutti gli iscritti?")) return;
    setSendingNow(true);
    const { error } = await supabase.functions.invoke("send-notifications", {
      body: { message: notifMessage.trim(), title: notifTitle?.trim() || undefined },
    });
    setSendingNow(false);
    if (error) { alert("Errore: " + error.message); return; }
    await refreshSchedule();
  };

  const recalculateNext = async () => {
    setRecalculating(true);
    const { data, error } = await supabase.functions.invoke("calculate-next-notification");
    setRecalculating(false);
    if (error) { alert("Errore: " + error.message); return; }
    setNextScheduled((data as { next_scheduled_at?: string })?.next_scheduled_at ?? null);
  };

  const toggleCron = async () => {
    if (cronActive === null) {
      alert("Lo stato del cron non è disponibile. Controlla la configurazione del database.");
      return;
    }
    const willActivate = !cronActive;
    if (!confirm(willActivate
      ? "Attivare il cron automatico? Le notifiche partiranno secondo la pianificazione."
      : "Disattivare il cron automatico? Nessuna notifica verrà inviata finché non lo riattivi.")) return;
    setTogglingCron(true);
    const rpcName = willActivate ? "pulse_cron_enable" : "pulse_cron_disable";
    const { error } = await supabase.rpc(rpcName as never);
    setTogglingCron(false);
    if (error) { alert("Errore: " + error.message); return; }
    await refreshSchedule();
  };

  const saveSchedule = async () => {
    if (freqEdit < 1 || freqEdit > 7) { alert("La frequenza deve essere tra 1 e 7."); return; }
    const activeDays = (Object.keys(days) as DayKey[]).filter((k) => days[k]);
    if (activeDays.length === 0) { alert("Seleziona almeno un giorno."); return; }
    if (winStart >= winEnd) { alert("L'orario di inizio deve essere prima di quello di fine."); return; }
    if (!notifMessage.trim()) { alert("Il testo della notifica non può essere vuoto."); return; }
    setSavingSchedule(true);
    const payload = {
      frequency_per_week: freqEdit,
      active_days: activeDays,
      time_window_start: winStart + ":00",
      time_window_end: winEnd + ":00",
      notification_title: notifTitle.trim() || "Pulse",
      notification_message: notifMessage.trim(),
      next_scheduled_at: null,
    };
    const res = scheduleId
      ? await supabase.from("notification_schedule").update(payload).eq("id", scheduleId)
      : await supabase.from("notification_schedule").insert(payload);
    setSavingSchedule(false);
    if (res.error) { alert("Errore: " + res.error.message); return; }
    await refreshSchedule();
    alert("Pianificazione salvata. La prossima notifica verrà ricalcolata al prossimo tick.");
  };

  const resetData = async () => {
    if (resetText !== "ELIMINA") { alert('Devi digitare esattamente "ELIMINA".'); return; }
    if (!confirm("ULTIMA CONFERMA: cancellare TUTTI i feedback, i log notifiche e azzerare lo stato delle notifiche?")) return;
    setResetting(true);
    const { error: e1 } = await supabase.from("feedback_responses").delete().not("id", "is", null);
    const { error: e2 } = await supabase.from("notification_schedule").update({
      last_sent_at: null, next_scheduled_at: null,
    }).not("id", "is", null);
    const { error: e3 } = await supabase.from("notification_log").delete().not("id", "is", null);
    setResetting(false);
    if (e1 || e2 || e3) { alert("Errore: " + (e1?.message || e2?.message || e3?.message)); return; }
    setResetText("");
    await refreshSchedule();
    alert("Reset completato.");
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-secondary" /></div>;
  }

  const fmt = (iso: string | null) => iso
    ? new Date(iso).toLocaleString("it-IT", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-serif text-3xl text-foreground">Setup</h2>
        <p className="mt-1 text-sm text-muted-foreground">Domande, notifiche, configurazione e info sistema.</p>
      </div>

      {/* Domande */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl text-foreground">Domande</h3>
            <p className="text-xs text-muted-foreground">Trascina per riordinare. Le domande "freeze" non vengono più somministrate.</p>
          </div>
          <button
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" /> Aggiungi
          </button>
        </div>

        <div className="mb-3">
          <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Nome questionario</label>
          <input
            value={questionnaireName}
            onChange={(e) => setQuestionnaireName(e.target.value)}
            className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {questions.length === 0 ? (
          <p className="rounded-md border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            Nessuna domanda. Aggiungi la prima con il pulsante in alto.
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-2">
                {questions.map((q, i) => (
                  <SortableQuestionRow
                    key={q.id} q={q} index={i + 1}
                    onEdit={() => setEditing(q)}
                    onRemove={() => removeQuestion(q.id)}
                    onFreeze={() => toggleFreeze(q.id)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}

        <div className="mt-5 flex justify-end">
          <button
            onClick={saveQuestionnaire}
            disabled={savingQ}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90 disabled:opacity-60"
          >
            {savingQ ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salva questionario
          </button>
        </div>
      </section>

      {/* Stato cron + prossima notifica */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <Clock className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Cron automatico</h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <InfoBox
            label="Stato"
            value={cronActive === null ? "Sconosciuto" : cronActive ? "✅ Attivo (ogni 10 min)" : "⏸ Disattivato"}
          />
          <InfoBox label="Prossima notifica" value={fmt(nextScheduled)} />
          <InfoBox label="Inviate questa settimana" value={`${sentThisWeek} / ${frequency || "∞"}`} />
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button onClick={recalculateNext} disabled={recalculating}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-muted disabled:opacity-60">
            {recalculating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Ricalcola prossima
          </button>
          <button onClick={toggleCron} disabled={togglingCron || cronActive === null}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-muted disabled:opacity-60">
            {togglingCron ? <Loader2 className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
            {cronActive ? "Disattiva cron" : "Attiva cron"}
          </button>
          <button onClick={sendTestNow} disabled={sendingNow}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90 disabled:opacity-60">
            {sendingNow ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Invia ora
          </button>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Ultima notifica inviata: {fmt(lastSent)}
        </p>
      </section>

      {/* Pianificazione */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Pianificazione notifiche</h3>
        </div>

        <div className="space-y-5">
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Quante volte a settimana?
            </label>
            <div className="mt-2 flex items-center gap-3">
              <input
                type="number" min={1} max={7} value={freqEdit}
                onChange={(e) => setFreqEdit(Math.max(1, Math.min(7, Number(e.target.value) || 1)))}
                className="w-20 rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <span className="text-sm text-muted-foreground">notifiche/settimana (1–7)</span>
            </div>
          </div>

          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Giorni abilitati
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {DAY_LABELS.map(({ key, short }) => {
                const on = days[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDays((d) => ({ ...d, [key]: !d[key] }))}
                    className={`min-w-[56px] rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                      on
                        ? "border-secondary bg-secondary text-secondary-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted"
                    }`}
                    aria-pressed={on}
                  >
                    {short}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Finestra oraria
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">dalle</span>
                <input type="time" value={winStart} onChange={(e) => setWinStart(e.target.value)}
                  className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">alle</span>
                <input type="time" value={winEnd} onChange={(e) => setWinEnd(e.target.value)}
                  className="rounded-md border border-input bg-background px-3 py-2 text-sm" />
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Titolo notifica push
            </label>
            <input
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              maxLength={60}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Testo notifica push
            </label>
            <textarea
              value={notifMessage}
              onChange={(e) => setNotifMessage(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Es. È il momento del tuo check-in Pulse 📋"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-muted-foreground">{notifMessage.length}/300 caratteri</p>
          </div>

          <div className="flex justify-end">
            <button onClick={saveSchedule} disabled={savingSchedule}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {savingSchedule ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Salva pianificazione
            </button>
          </div>
        </div>
      </section>

      {/* Log notifiche */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <BellRing className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Log notifiche (ultime 20)</h3>
        </div>
        {logs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun invio registrato.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3">Data e ora</th>
                  <th className="py-2 pr-3">Esito</th>
                  <th className="py-2">Risposta OneSignal</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-b border-border/50 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">{new Date(l.sent_at).toLocaleString("it-IT")}</td>
                    <td className="py-2 pr-3">
                      {l.status === "success" ? (
                        <span className="inline-flex items-center gap-1 text-secondary">
                          <CheckCircle2 className="h-4 w-4" /> success
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-destructive">
                          <XCircle className="h-4 w-4" /> failed
                        </span>
                      )}
                    </td>
                    <td className="py-2 font-mono text-xs text-muted-foreground">
                      <code className="line-clamp-2 break-all">{JSON.stringify(l.onesignal_response)}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* OneSignal */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Credenziali OneSignal</h3>
        </div>
        {!apiKey.trim() && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">API Key OneSignal mancante</p>
              <p className="text-destructive/80">Le notifiche push non funzioneranno finché non inserisci la REST API Key qui sotto e premi Salva.</p>
            </div>
          </div>
        )}
        <div className="space-y-3">
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">App ID</label>
            <input value={appId} onChange={(e) => setAppId(e.target.value)}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm" />
          </div>
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">REST API Key</label>
            <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm" />
            <p className="mt-1 text-xs text-muted-foreground">Salvata in chiaro nella tabella; per la produzione le push usano i secret env (ONESIGNAL_REST_API_KEY).</p>
          </div>
          {testResult && (
            <div className="rounded-md bg-muted/50 p-3 text-sm">{testResult}</div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button onClick={testConfig} disabled={testingCfg}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-muted disabled:opacity-60">
              {testingCfg ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Testa connessione
            </button>
            <button onClick={saveConfig} disabled={savingCfg}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
              {savingCfg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salva
            </button>
          </div>
        </div>
      </section>

      {/* Reset */}
      <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-destructive" />
          <h3 className="font-serif text-xl text-destructive">Zona pericolosa</h3>
        </div>
        <p className="text-sm text-foreground">
          Elimina <strong>tutti i feedback</strong>, i <strong>log notifiche</strong> e azzera lo stato dello schedule (last_sent_at, next_scheduled_at).
          Le domande del questionario restano intatte. <strong>L'azione è irreversibile.</strong>
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input value={resetText} onChange={(e) => setResetText(e.target.value)}
            placeholder='Digita ELIMINA per confermare'
            className="flex-1 min-w-[200px] rounded-md border border-input bg-background px-3 py-2 text-sm" />
          <button onClick={resetData} disabled={resetting || resetText !== "ELIMINA"}
            className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-40">
            {resetting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            Elimina dati
          </button>
        </div>
      </section>

      {/* Info sistema */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-3 flex items-center gap-2">
          <Info className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Info sistema</h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <InfoBox label="Versione app" value={APP_VERSION} />
          <InfoBox label="Tick cron" value="ogni 10 minuti" />
        </div>
      </section>

      {(creating || editing) && (
        <QuestionEditorModal
          initial={creating ? null : editing}
          onClose={() => { setEditing(null); setCreating(false); }}
          onSave={upsertQuestion}
        />
      )}
    </div>
  );
}

function InfoBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-muted/40 px-3 py-2">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="text-sm font-medium text-foreground">{value}</p>
    </div>
  );
}

function SortableQuestionRow({
  q, index, onEdit, onRemove, onFreeze,
}: {
  q: Question; index: number;
  onEdit: () => void; onRemove: () => void; onFreeze: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  const Icon = q.type === "scale" ? Sliders : q.type === "closed" ? ListChecks : Type;

  return (
    <li
      ref={setNodeRef} style={style}
      className={cn(
        "flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-sm",
        q.frozen && "opacity-60",
      )}
    >
      <button {...attributes} {...listeners} aria-label="Trascina" className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="text-xs font-mono text-muted-foreground">#{index}</span>
      <Icon className="h-4 w-4 text-secondary" />
      <span className="flex-1 truncate text-sm font-medium text-foreground">
        {q.text || <span className="italic text-muted-foreground">(senza testo)</span>}
        {q.frozen && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">freeze</span>}
      </span>
      <div className="flex items-center gap-1">
        <button onClick={onFreeze} title={q.frozen ? "Riattiva" : "Freeze"} className="rounded p-1.5 text-muted-foreground hover:bg-muted">
          {q.frozen ? <Sun className="h-4 w-4" /> : <Snowflake className="h-4 w-4" />}
        </button>
        <button onClick={onEdit} title="Modifica" className="rounded p-1.5 text-muted-foreground hover:bg-muted">
          <Pencil className="h-4 w-4" />
        </button>
        <button onClick={onRemove} title="Elimina" className="rounded p-1.5 text-destructive hover:bg-destructive/10">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}

function QuestionEditorModal({
  initial, onClose, onSave,
}: { initial: Question | null; onClose: () => void; onSave: (q: Question) => void }) {
  const [draft, setDraft] = useState<Question>(initial ?? makeEmptyQuestion("scale"));
  const isEdit = !!initial;

  const setType = (t: Question["type"]) => {
    if (t === draft.type) return;
    const empty = makeEmptyQuestion(t);
    setDraft({ ...empty, id: draft.id, text: draft.text });
  };

  const handleSave = () => {
    if (!draft.text.trim()) { alert("Inserisci il testo della domanda"); return; }
    if (draft.type === "closed" && draft.options.filter((o) => o.trim()).length < 2) {
      alert("Servono almeno 2 opzioni"); return;
    }
    onSave(draft);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-xl bg-card p-5 shadow-elegant sm:max-w-lg sm:rounded-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-xl text-foreground">{isEdit ? "Modifica domanda" : "Nuova domanda"}</h3>
          <button onClick={onClose} aria-label="Chiudi"><X className="h-5 w-5 text-muted-foreground" /></button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Testo</label>
            <textarea
              rows={2} value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Tipo</label>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {(["scale", "closed", "open"] as const).map((t) => (
                <button
                  key={t} type="button" onClick={() => setType(t)}
                  className={cn(
                    "rounded-md border px-3 py-2 text-xs font-medium transition-colors",
                    draft.type === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-secondary",
                  )}
                >
                  {t === "scale" ? "Scala" : t === "closed" ? "Chiusa" : "Aperta"}
                </button>
              ))}
            </div>
          </div>

          {draft.type === "scale" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground">Etichetta sinistra</label>
                  <input value={draft.labelMin} onChange={(e) => setDraft({ ...draft, labelMin: e.target.value })}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Etichetta destra</label>
                  <input value={draft.labelMax} onChange={(e) => setDraft({ ...draft, labelMax: e.target.value })}
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Numero scatti: {draft.steps}</label>
                <input type="range" min={2} max={10} value={draft.steps}
                  onChange={(e) => setDraft({ ...draft, steps: Number(e.target.value) })}
                  className="mt-1 w-full" />
              </div>
            </div>
          )}

          {draft.type === "closed" && (
            <ClosedOptionsEditor
              options={draft.options}
              onChange={(opts) => setDraft({ ...draft, options: opts })}
            />
          )}

          {draft.type === "open" && (
            <div>
              <label className="text-xs text-muted-foreground">Placeholder</label>
              <input value={draft.placeholder ?? ""} onChange={(e) => setDraft({ ...draft, placeholder: e.target.value })}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted">Annulla</button>
          <button onClick={handleSave} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
            {isEdit ? "Salva modifiche" : "Aggiungi"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ClosedOptionsEditor({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const update = (i: number, v: string) => {
    const next = [...options]; next[i] = v; onChange(next);
  };
  const add = () => { if (options.length < 8) onChange([...options, `Opzione ${options.length + 1}`]); };
  const remove = (i: number) => { if (options.length > 2) onChange(options.filter((_, x) => x !== i)); };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= options.length) return;
    const next = [...options]; [next[i], next[j]] = [next[j], next[i]]; onChange(next);
  };
  return (
    <div>
      <label className="text-xs text-muted-foreground">Opzioni (min 2, max 8)</label>
      <ul className="mt-1 space-y-2">
        {options.map((o, i) => (
          <li key={i} className="flex items-center gap-2">
            <input value={o} onChange={(e) => update(i, e.target.value)}
              className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm" />
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 text-xs text-muted-foreground hover:bg-muted disabled:opacity-30">↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === options.length - 1} className="rounded p-1 text-xs text-muted-foreground hover:bg-muted disabled:opacity-30">↓</button>
            <button type="button" onClick={() => remove(i)} disabled={options.length <= 2} className="rounded p-1 text-destructive hover:bg-destructive/10 disabled:opacity-30">
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={add} disabled={options.length >= 8}
        className="mt-2 inline-flex items-center gap-1 rounded-md border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-40">
        <Plus className="h-3 w-3" /> Aggiungi opzione
      </button>
    </div>
  );
}
