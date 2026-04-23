import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, Save, Send, Trash2, AlertTriangle, BellRing, KeyRound, Info, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/impostazioni")({
  head: () => ({ meta: [{ title: "Pulse — Impostazioni" }] }),
  component: ImpostazioniPage,
});

const APP_VERSION = "1.0.0";

function ImpostazioniPage() {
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
  const [sendingNow, setSendingNow] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const [cfgRes, sRes] = await Promise.all([
        supabase.from("onesignal_config").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("notification_schedule").select("last_sent_at, next_scheduled_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (cancel) return;
      if (cfgRes.data) {
        setConfigId(cfgRes.data.id);
        setAppId(cfgRes.data.app_id ?? "");
        setApiKey(cfgRes.data.api_key ?? "");
      }
      setLastSent(sRes.data?.last_sent_at ?? null);
      setNextScheduled(sRes.data?.next_scheduled_at ?? null);
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, []);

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
    if (!confirm("Inviare subito una notifica push a tutti gli iscritti?")) return;
    setSendingNow(true);
    const { data, error } = await supabase.functions.invoke("send-notifications", {
      body: { message: "🔔 Test notifica Pulse" },
    });
    setSendingNow(false);
    if (error) { alert("Errore: " + error.message); return; }
    alert("Inviato. Risposta: " + JSON.stringify(data));
    // refresh last_sent
    const { data: s } = await supabase.from("notification_schedule").select("last_sent_at, next_scheduled_at").order("created_at", { ascending: false }).limit(1).maybeSingle();
    setLastSent(s?.last_sent_at ?? null);
    setNextScheduled(s?.next_scheduled_at ?? null);
  };

  const recalculateNext = async () => {
    setRecalculating(true);
    const { data, error } = await supabase.functions.invoke("calculate-next-notification");
    setRecalculating(false);
    if (error) { alert("Errore: " + error.message); return; }
    setNextScheduled((data as { next_scheduled_at?: string })?.next_scheduled_at ?? null);
  };

  const resetData = async () => {
    if (resetText !== "ELIMINA") { alert('Devi digitare esattamente "ELIMINA".'); return; }
    if (!confirm("ULTIMA CONFERMA: cancellare TUTTI i feedback e azzerare lo stato delle notifiche?")) return;
    setResetting(true);
    const { error: e1 } = await supabase.from("feedback_responses").delete().not("id", "is", null);
    const { error: e2 } = await supabase.from("notification_schedule").update({
      last_sent_at: null, next_scheduled_at: null,
    }).not("id", "is", null);
    setResetting(false);
    if (e1 || e2) { alert("Errore: " + (e1?.message || e2?.message)); return; }
    setResetText("");
    alert("Reset completato.");
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-secondary" /></div>;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-serif text-3xl text-foreground">Impostazioni</h2>
        <p className="mt-1 text-sm text-muted-foreground">Notifiche, reset dati e info sistema.</p>
      </div>

      {/* OneSignal */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Credenziali OneSignal</h3>
        </div>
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

      {/* Notifiche manuali */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <Send className="h-4 w-4 text-secondary" />
          <h3 className="font-serif text-xl text-foreground">Notifiche manuali</h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <InfoBox label="Ultima inviata" value={lastSent ? new Date(lastSent).toLocaleString("it-IT") : "Mai"} />
          <InfoBox label="Prossima pianificata" value={nextScheduled ? new Date(nextScheduled).toLocaleString("it-IT") : "Non pianificata"} />
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button onClick={recalculateNext} disabled={recalculating}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm hover:bg-muted disabled:opacity-60">
            {recalculating ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Ricalcola prossima
          </button>
          <button onClick={sendTestNow} disabled={sendingNow}
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90 disabled:opacity-60">
            {sendingNow ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Invia ora
          </button>
        </div>
      </section>

      {/* Reset */}
      <section className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-destructive" />
          <h3 className="font-serif text-xl text-destructive">Zona pericolosa</h3>
        </div>
        <p className="text-sm text-foreground">
          Elimina <strong>tutti i feedback</strong> e azzera lo stato delle notifiche (last_sent_at, next_scheduled_at).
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
          <InfoBox label="Cron automatico" value="Da attivare nel prossimo step" />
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
