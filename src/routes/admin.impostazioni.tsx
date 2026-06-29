import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import {
  Loader2, Save, Send, Trash2, AlertTriangle, BellRing, KeyRound,
  Info, RefreshCw, Clock, CheckCircle2, XCircle, Power, CalendarDays, Layers, Pencil,
  ShieldCheck, UserPlus, X as XIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAdminSubset } from "@/components/admin/AdminSubsetContext";
import { deleteSubset, updateSubset } from "@/lib/subsets.functions";
import { listAdmins, createAdmin, updateAdmin, deleteAdmin, type AdminMember } from "@/lib/admins.functions";
import type { Subset } from "@/lib/subsets.functions";

export const Route = createFileRoute("/admin/impostazioni")({
  head: () => ({ meta: [{ title: "Pulse — Impostazioni" }] }),
  component: ImpostazioniPage,
});

const APP_VERSION = "1.0.0";
const CRON_JOB_NAME = "pulse-notification-tick";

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


function ImpostazioniPage() {
  const { current: subset, subsets, allSubsets, isSuper, refresh } = useAdminSubset();
  const subsetId = subset?.id ?? null;
  const [loading, setLoading] = useState(true);
  const [appId, setAppId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [configId, setConfigId] = useState<string | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);
  const [testingCfg, setTestingCfg] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const [resetText, setResetText] = useState("");
  const [resetting, setResetting] = useState(false);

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
    if (!subsetId) return;
    const [sRes, logRes, cronRes] = await Promise.all([
      supabase.from("notification_schedule")
        .select("id, last_sent_at, next_scheduled_at, frequency_per_week, active_days, time_window_start, time_window_end, notification_title, notification_message")
        .eq("subset_id", subsetId)
        .maybeSingle(),
      supabase.from("notification_log")
        .select("id, sent_at, status, onesignal_response")
        .order("sent_at", { ascending: false }).limit(100),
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
    } else {
      setScheduleId(null);
    }

    // Conta success di questa settimana per il sottoinsieme corrente.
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
      .eq("onesignal_response->>subset_id", subsetId)
      .gte("sent_at", weekStart.toISOString());
    setSentThisWeek(count ?? 0);

    const cronData = (cronRes as { data: unknown }).data;
    if (typeof cronData === "boolean") setCronActive(cronData);
    else setCronActive(null);
  }, [subsetId]);

  useEffect(() => {
    if (!subsetId) return;
    let cancel = false;
    setLoading(true);
    (async () => {
      const cfgRes = await supabase.from("onesignal_config")
        .select("*").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (cancel) return;
      if (cfgRes.data) {
        setConfigId(cfgRes.data.id);
        setAppId(cfgRes.data.app_id ?? "");
        setApiKey(cfgRes.data.api_key ?? "");
      }
      await refreshSchedule();
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [refreshSchedule, subsetId]);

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
    if (!subsetId || !subset) return;
    if (!notifMessage.trim()) { alert("Il testo della notifica non può essere vuoto."); return; }
    if (!confirm(`Inviare subito una notifica push agli iscritti del sottoinsieme "${subset.name}"?`)) return;
    setSendingNow(true);
    const { error } = await supabase.functions.invoke("send-notifications", {
      body: { message: notifMessage.trim(), title: notifTitle?.trim() || undefined, subsetId, subsetCode: subset.code },
    });
    setSendingNow(false);
    if (error) { alert("Errore: " + error.message); return; }
    await refreshSchedule();
  };

  const [sendingTestMe, setSendingTestMe] = useState(false);
  const sendTestToMe = async () => {
    const myCode = typeof window !== "undefined" ? localStorage.getItem("pulse:user_code") : null;
    if (!myCode) { alert("Non trovo il tuo user_code locale. Apri prima /profilo da questo dispositivo."); return; }
    if (!confirm(`Inviare una notifica di test SOLO al tuo device (user_code = ${myCode})?`)) return;
    setSendingTestMe(true);
    const { data, error } = await supabase.functions.invoke("send-notifications", {
      body: {
        testUserCode: myCode,
        subsetId, subsetCode: subset?.code,
        title: "Pulse — Test",
        message: "Notifica di test inviata dall'admin al tuo device.",
      },
    });
    setSendingTestMe(false);
    if (error) { alert("Errore: " + error.message); return; }
    const recipients = (data as { recipients?: number } | null)?.recipients ?? "?";
    alert(`Inviata. OneSignal recipients = ${recipients}. Se è 0, il device non è registrato (riapri la PWA e premi 'Re-sincronizza notifiche' nel profilo).`);
    await refreshSchedule();
  };


  const recalculateNext = async () => {
    if (!subsetId) return;
    setRecalculating(true);
    const { data, error } = await supabase.functions.invoke("calculate-next-notification", {
      body: { subsetId },
    });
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
    if (!subsetId) return;
    if (freqEdit < 1 || freqEdit > 7) { alert("La frequenza deve essere tra 1 e 7."); return; }
    const activeDays = (Object.keys(days) as DayKey[]).filter((k) => days[k]);
    if (activeDays.length === 0) { alert("Seleziona almeno un giorno."); return; }
    if (winStart >= winEnd) { alert("L'orario di inizio deve essere prima di quello di fine."); return; }
    if (!notifMessage.trim()) { alert("Il testo della notifica non può essere vuoto."); return; }
    setSavingSchedule(true);
    const payload = {
      frequency_per_week: freqEdit,
      active_days: activeDays as unknown as never,
      time_window_start: winStart + ":00",
      time_window_end: winEnd + ":00",
      notification_title: notifTitle.trim() || "Pulse",
      notification_message: notifMessage.trim(),
      next_scheduled_at: null, // forza ricalcolo al prossimo tick
    };
    const res = scheduleId
      ? await supabase.from("notification_schedule").update(payload).eq("id", scheduleId)
      : await supabase.from("notification_schedule").insert({ subset_id: subsetId, ...payload });
    setSavingSchedule(false);
    if (res.error) { alert("Errore: " + res.error.message); return; }
    await refreshSchedule();
    alert("Pianificazione salvata. La prossima notifica verrà ricalcolata al prossimo tick.");
  };


  const resetData = async () => {
    if (!subsetId || !subset) return;
    if (resetText !== "ELIMINA") { alert('Devi digitare esattamente "ELIMINA".'); return; }
    if (!confirm(`ULTIMA CONFERMA: cancellare TUTTI i feedback del sottoinsieme "${subset.name}" e azzerare lo stato delle notifiche?`)) return;
    setResetting(true);
    const { error: e1 } = await supabase.from("feedback_responses").delete().eq("subset_id", subsetId);
    const { error: e2 } = await supabase.from("notification_schedule").update({
      last_sent_at: null, next_scheduled_at: null,
    }).eq("subset_id", subsetId);
    setResetting(false);
    if (e1 || e2) { alert("Errore: " + (e1?.message || e2?.message)); return; }
    setResetText("");
    await refreshSchedule();
    alert("Reset completato per il sottoinsieme corrente.");
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-secondary" /></div>;

  const fmt = (iso: string | null) => iso
    ? new Date(iso).toLocaleString("it-IT", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-serif text-3xl text-foreground">Impostazioni</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Sottoinsiemi, notifiche, reset dati e info sistema. Le impostazioni di pianificazione e reset agiscono sul sottoinsieme corrente: <strong>{subset?.name ?? "—"}</strong>.
        </p>
      </div>

      {/* Sottoinsiemi (solo super admin) */}
      {isSuper && <SubsetsAdminSection subsets={subsets} onChange={refresh} />}

      {/* Amministratori (solo super admin) */}
      {isSuper && <AdminsSection allSubsets={allSubsets} />}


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
          <button onClick={sendTestToMe} disabled={sendingTestMe}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-60">
            {sendingTestMe ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Invia test al mio device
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
          {/* Frequenza */}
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

          {/* Giorni */}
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

          {/* Finestra oraria */}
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

          {/* Testo notifica */}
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

      {/* Log notifiche del sottoinsieme corrente */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <BellRing className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">
            Log notifiche · {subset?.name ?? "—"}
          </h3>
        </div>
        {(() => {
          // Mostra solo i log del sottoinsieme corrente; scarta quelli senza subset_id
          // o di altri sottoinsiemi.
          const filtered = logs.filter((l) => {
            const resp = (l.onesignal_response ?? {}) as Record<string, unknown>;
            const sid = resp.subset_id as string | undefined;
            return Boolean(sid) && sid === subsetId;
          });
          if (filtered.length === 0) {
            return <p className="text-sm text-muted-foreground">Nessun invio registrato per questo sottoinsieme.</p>;
          }
          const rows = filtered.slice(0, 20);
          return (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <th className="px-3 py-2">Data e ora</th>
                    <th className="px-3 py-2">Esito</th>
                    <th className="px-3 py-2">Tipo</th>
                    <th className="px-3 py-2">Destinatari</th>
                    <th className="px-3 py-2">Modalità</th>
                    <th className="px-3 py-2">Risposta OneSignal</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => {
                    const resp = (l.onesignal_response ?? {}) as Record<string, unknown>;
                    const source = (resp.source as string) ?? "—";
                    const recipients = (resp.recipients as number | null | undefined);
                    const mode = (resp.targeting_mode as string) ?? "—";
                    const subs = (resp.subscribers_count as number | undefined);
                    return (
                      <tr key={l.id} className="border-b border-border/40 align-top">
                        <td className="px-3 py-2 whitespace-nowrap">{new Date(l.sent_at).toLocaleString("it-IT")}</td>
                        <td className="px-3 py-2">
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
                        <td className="px-3 py-2 text-xs text-muted-foreground">{source}</td>
                        <td className="px-3 py-2 text-xs">
                          <span className={recipients === 0 ? "font-semibold text-destructive" : "text-foreground"}>
                            {recipients ?? "—"}
                          </span>
                          {typeof subs === "number" && <span className="text-muted-foreground"> / {subs}</span>}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{mode}</td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                          <code className="line-clamp-2 break-all">{JSON.stringify(l.onesignal_response)}</code>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}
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


function SubsetsAdminSection({
  subsets, onChange,
}: { subsets: Subset[]; onChange: () => Promise<Subset[]> | void }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);

  const startEdit = (s: Subset) => {
    setEditingId(s.id);
    setEditCode(s.code);
    setEditName(s.name);
  };
  const cancelEdit = () => { setEditingId(null); setEditCode(""); setEditName(""); };

  const saveEdit = async () => {
    if (!editingId) return;
    setBusy(true);
    try {
      await updateSubset({ data: { id: editingId, code: editCode.trim().toUpperCase(), name: editName.trim() } });
      await onChange();
      cancelEdit();
    } catch (e) {
      alert("Errore: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  const removeRow = async (s: Subset) => {
    if (!confirm(`Eliminare il sottoinsieme "${s.name}" (${s.code})? Verranno cancellati anche tutti i questionari, risposte e pianificazione collegati. Irreversibile.`)) return;
    setBusy(true);
    try {
      await deleteSubset({ data: { id: s.id } });
      await onChange();
    } catch (e) {
      alert("Errore: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="mb-4 flex items-center gap-2">
        <Layers className="h-4 w-4 text-secondary" />
        <h3 className="font-serif text-xl text-foreground">Sottoinsiemi</h3>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Per creare un nuovo sottoinsieme usa il pulsante "Nuovo" in alto a destra. Qui puoi rinominare o eliminare quelli esistenti.
      </p>
      <ul className="divide-y divide-border">
        {subsets.map((s) => {
          const editing = editingId === s.id;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
              {editing ? (
                <>
                  <input
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                    className="w-28 rounded-md border border-input bg-background px-2 py-1.5 font-mono text-xs"
                  />
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                  />
                  <button onClick={saveEdit} disabled={busy} className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
                    Salva
                  </button>
                  <button onClick={cancelEdit} disabled={busy} className="rounded-md border border-border px-3 py-1.5 text-xs hover:bg-muted">
                    Annulla
                  </button>
                </>
              ) : (
                <>
                  <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">{s.code}</span>
                  <span className="flex-1 text-sm text-foreground">{s.name}</span>
                  <button onClick={() => startEdit(s)} className="rounded p-1.5 text-muted-foreground hover:bg-muted" aria-label="Modifica">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => removeRow(s)} disabled={busy} className="rounded p-1.5 text-destructive hover:bg-destructive/10" aria-label="Elimina">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AdminsSection({ allSubsets }: { allSubsets: Subset[] }) {
  const [loading, setLoading] = useState(true);
  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) return;
    setCurrentUserId(session.session?.user.id ?? null);
    try {
      const rows = await listAdmins({ data: { accessToken: token } });
      setAdmins(rows);
    } catch (e) {
      console.error("[admins] list", e);
    }
  }, []);

  useEffect(() => {
    (async () => {
      await reload();
      setLoading(false);
    })();
  }, [reload]);

  const onDelete = async (a: AdminMember) => {
    if (!confirm(`Eliminare l'admin "${a.email ?? a.user_id}"? L'account verrà rimosso.`)) return;
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) return;
    setBusyId(a.user_id);
    try {
      await deleteAdmin({ data: { accessToken: token, userId: a.user_id } });
      await reload();
    } catch (e) {
      alert("Errore: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyId(null);
    }
  };

  const onChangeRole = async (a: AdminMember, role: "super" | "sub", subsetId: string | null) => {
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) return;
    setBusyId(a.user_id);
    try {
      await updateAdmin({ data: { accessToken: token, userId: a.user_id, role, subsetId } });
      await reload();
    } catch (e) {
      alert("Errore: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Amministratori</h3>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          <UserPlus className="h-3.5 w-3.5" /> Nuovo admin
        </button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        I <strong>super admin</strong> vedono e gestiscono tutti i sottoinsiemi. I <strong>sub admin</strong> accedono solo al sottoinsieme assegnato.
      </p>
      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-4 w-4 animate-spin text-secondary" /></div>
      ) : (
        <ul className="divide-y divide-border">
          {admins.map((a) => {
            const isSelf = a.user_id === currentUserId;
            return (
            <li key={a.user_id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="flex-1 min-w-[180px]">
                <p className="text-sm font-medium text-foreground">
                  {a.email ?? "(email mancante)"}
                  {isSelf && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">tu</span>}
                </p>
                <p className="text-[11px] text-muted-foreground">Aggiunto {new Date(a.created_at).toLocaleDateString("it-IT")}</p>
              </div>
              <select
                value={a.role === "super" ? "__super" : (a.subset_id ?? "")}
                disabled={busyId === a.user_id || isSelf}
                title={isSelf ? "Non puoi modificare il tuo stesso ruolo" : undefined}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "__super") onChangeRole(a, "super", null);
                  else onChangeRole(a, "sub", v);
                }}
                className="rounded-md border border-input bg-background px-2 py-1.5 text-xs disabled:opacity-60"
              >
                <option value="__super">Super admin (tutti)</option>
                {allSubsets.map((s) => (
                  <option key={s.id} value={s.id}>Sub · {s.code} — {s.name}</option>
                ))}
              </select>
              <button
                onClick={() => onDelete(a)}
                disabled={busyId === a.user_id || isSelf}
                title={isSelf ? "Non puoi eliminare te stesso" : undefined}
                className="rounded p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-40"
                aria-label="Elimina admin"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
            );
          })}
          {admins.length === 0 && (
            <li className="py-4 text-sm text-muted-foreground">Nessun admin oltre a te.</li>
          )}
        </ul>
      )}
      {showCreate && (
        <CreateAdminDialog
          allSubsets={allSubsets}
          onClose={() => setShowCreate(false)}
          onCreated={async () => { setShowCreate(false); await reload(); }}
        />
      )}
    </section>
  );
}

function CreateAdminDialog({
  allSubsets, onClose, onCreated,
}: { allSubsets: Subset[]; onClose: () => void; onCreated: () => void | Promise<void> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"super" | "sub">("sub");
  const [subsetId, setSubsetId] = useState<string>(allSubsets[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (password.length < 8) { setErr("Password minima: 8 caratteri."); return; }
    if (role === "sub" && !subsetId) { setErr("Seleziona un sottoinsieme."); return; }
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) { setErr("Sessione scaduta."); return; }
    setBusy(true);
    try {
      await createAdmin({
        data: {
          accessToken: token,
          email: email.trim(),
          password,
          role,
          subsetId: role === "sub" ? subsetId : null,
        },
      });
      await onCreated();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-t-xl bg-card p-5 shadow-elegant sm:rounded-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-xl text-foreground">Nuovo admin</h3>
          <button type="button" onClick={onClose} aria-label="Chiudi"><XIcon className="h-5 w-5 text-muted-foreground" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Email</label>
            <input
              type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Password iniziale</label>
            <input
              type="text" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder="Almeno 8 caratteri"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Comunicagliela tu — non riceverà email di conferma.</p>
          </div>
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Ruolo</label>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setRole("sub")}
                className={`flex-1 rounded-md border px-3 py-2 text-sm ${role === "sub" ? "border-secondary bg-secondary text-secondary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}>
                Sub admin
              </button>
              <button type="button" onClick={() => setRole("super")}
                className={`flex-1 rounded-md border px-3 py-2 text-sm ${role === "super" ? "border-secondary bg-secondary text-secondary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}>
                Super admin
              </button>
            </div>
          </div>
          {role === "sub" && (
            <div>
              <label className="text-xs uppercase tracking-wider text-muted-foreground">Sottoinsieme assegnato</label>
              <select
                value={subsetId} onChange={(e) => setSubsetId(e.target.value)}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">— seleziona —</option>
                {allSubsets.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </div>
          )}
          {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">{err}</p>}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted">Annulla</button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Crea
          </button>
        </div>
      </form>
    </div>
  );
}


