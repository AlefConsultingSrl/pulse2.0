import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { User, Save, Check, Copy, Bell, BellOff, Loader2, LogOut, KeyRound, Smartphone, Info, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { getUserAlias, getUserCode, setUserAlias, getUserSubset, clearUserSubset } from "@/lib/user-identity";
import { initOneSignal, isPushOptedIn, setPushOptIn, getPushDiagnostics, resyncOneSignalIdentity, type PushDiagnostics } from "@/lib/onesignal";
import { pingSubscriber } from "@/lib/subscriber";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/profilo")({
  head: () => ({
    meta: [
      { title: "Pulse — Profilo" },
      { name: "description", content: "Imposta il tuo alias visibile solo a te." },
    ],
  }),
  component: ProfiloPage,
});

function ProfiloPage() {
  const navigate = useNavigate();
  const [alias, setAlias] = useState("");
  const [code, setCode] = useState("");
  const [subsetCode, setSubsetCode] = useState<string>("");
  const [subsetName, setSubsetName] = useState<string>("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  // Push state
  const [pushAvailable, setPushAvailable] = useState(false);
  const [pushChecking, setPushChecking] = useState(true);
  const [pushOn, setPushOn] = useState(true);
  const [pushBusy, setPushBusy] = useState(false);
  const [diag, setDiag] = useState<PushDiagnostics | null>(null);
  const [showDiag, setShowDiag] = useState(false);

  const refreshDiag = async () => {
    try { setDiag(await getPushDiagnostics()); } catch { /* noop */ }
  };

  useEffect(() => {
    setCode(getUserCode());
    setAlias(getUserAlias());
    const s = getUserSubset();
    setSubsetCode(s?.code ?? "");
    setSubsetName(s?.name ?? "");
    (async () => {
      const ok = await initOneSignal();
      setPushAvailable(ok);
      if (ok) {
        const alreadyRequested = localStorage.getItem("pulse_push_requested");
        if (!alreadyRequested) {
          localStorage.setItem("pulse_push_requested", "1");
          const success = await setPushOptIn(true);
          setPushOn(success);
        } else {
          setPushOn(await isPushOptedIn());
        }
      }
      setPushChecking(false);
      await refreshDiag();
      // Riallinea silenziosamente la mappa server user_code → subset_id.
      pingSubscriber().catch(() => undefined);
    })();
  }, []);

  const [resyncing, setResyncing] = useState(false);
  const [resyncMsg, setResyncMsg] = useState<string | null>(null);
  const handleResync = async () => {
    setResyncing(true);
    setResyncMsg(null);
    try {
      const ok = await resyncOneSignalIdentity();
      const pinged = await pingSubscriber();
      await refreshDiag();
      setResyncMsg(ok && pinged ? "✅ Sincronizzazione completata." : ok ? "⚠️ Identità OneSignal aggiornata ma registrazione server fallita." : "❌ OneSignal non disponibile su questo device.");
    } finally {
      setResyncing(false);
      setTimeout(() => setResyncMsg(null), 4000);
    }
  };


  const handleChangeSubset = () => {
    if (!confirm("Vuoi uscire e reinserire un nuovo codice di accesso? Il tuo codice anonimo e le tue risposte restano salvate.")) return;
    clearUserSubset();
    navigate({ to: "/" });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setUserAlias(alias.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  };

  const handleTogglePush = async (next: boolean) => {
    setPushBusy(true);
    const ok = await setPushOptIn(next);
    if (ok) setPushOn(next);
    else setPushOn(await isPushOptedIn());
    setPushBusy(false);
    await refreshDiag();
  };

  const iosNeedsInstall = diag?.isIOS && !diag?.isStandalone;

  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">Profilo</h1>
      </header>

      {/* Codice anonimo */}
      <div className="mb-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <User className="h-6 w-6 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Il tuo codice anonimo
            </p>
            <p className="truncate font-mono text-sm font-medium text-foreground">{code || "—"}</p>
          </div>
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copiato" : "Copia"}
          </button>
        </div>
      </div>

      {/* Alias */}
      <div className="mb-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="alias" className="mb-1.5 block text-sm font-medium text-foreground">
              Come vuoi chiamarti?
            </label>
            <input
              id="alias"
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Nome, nomignolo o alias"
              maxLength={40}
              className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm focus:outline-none focus:border-foreground/40 focus:outline-none"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Visibile solo a te su questo dispositivo. Non viene mai inviato al server.
            </p>
          </div>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:opacity-90"
          >
            {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saved ? "Salvato" : "Salva"}
          </button>
        </form>
      </div>

      {/* Notifiche */}
      <div className="mb-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted">
            {pushOn ? (
              <Bell className="h-6 w-6 text-muted-foreground" />
            ) : (
              <BellOff className="h-6 w-6 text-muted-foreground" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">Ricevi notifiche</p>
                <p className="text-xs text-muted-foreground">
                  Push promemoria per nuovi check-in.
                </p>
              </div>
              {pushChecking ? (
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              ) : (
                <Switch
                  checked={pushOn}
                  disabled={!pushAvailable || pushBusy}
                  onCheckedChange={handleTogglePush}
                  aria-label="Attiva notifiche"
                />
              )}
            </div>
            {!pushChecking && !pushAvailable && (
              <p className="mt-2 text-xs text-muted-foreground">
                Le notifiche non sono ancora configurate dall'amministratore.
              </p>
            )}
            {!pushChecking && iosNeedsInstall && (
              <div className="mt-3 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-100">
                <div className="flex items-start gap-2">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-1">
                    <p className="font-semibold">Su iPhone serve installare l'app</p>
                    <p>Le notifiche su iOS arrivano solo se apri Pulse dall'icona sulla Home. Procedura:</p>
                    <ol className="ml-4 list-decimal space-y-0.5">
                      <li>Tocca il pulsante <strong>Condividi</strong> in basso in Safari.</li>
                      <li>Scegli <strong>"Aggiungi alla schermata Home"</strong>.</li>
                      <li>Apri Pulse dalla nuova icona e riattiva le notifiche.</li>
                    </ol>
                    <p className="pt-1 opacity-80">Richiede iPhone con iOS 16.4 o successivo.</p>
                  </div>
                </div>
              </div>
            )}
            {!pushChecking && diag?.notificationPermission === "denied" && (
              <p className="mt-2 rounded-xl bg-destructive/10 p-2 text-xs text-destructive">
                Hai bloccato le notifiche a livello di sistema. Riattivale da Impostazioni del dispositivo → Notifiche → Pulse.
              </p>
            )}
            {!pushChecking && pushOn && diag?.notificationPermission === "default" && (
              <p className="mt-2 rounded-xl bg-amber-100 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                Il toggle è attivo ma il permesso di sistema non è stato concesso: nessuna notifica arriverà finché non lo concedi.
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResync}
                disabled={resyncing || !pushAvailable}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60"
              >
                {resyncing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                Re-sincronizza notifiche
              </button>
              {resyncMsg && <span className="text-[11px] text-muted-foreground">{resyncMsg}</span>}
            </div>


            <button
              type="button"
              onClick={() => { setShowDiag((v) => !v); void refreshDiag(); }}
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              <Info className="h-3 w-3" />
              Diagnostica notifiche
              {showDiag ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {showDiag && diag && (
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-border bg-muted/40 p-2 font-mono text-[10px] text-foreground">
                <dt className="text-muted-foreground">iOS</dt><dd>{String(diag.isIOS)}{diag.iosVersion ? ` (${diag.iosVersion})` : ""}</dd>
                <dt className="text-muted-foreground">PWA installata</dt><dd>{String(diag.isStandalone)}</dd>
                <dt className="text-muted-foreground">Permesso</dt><dd>{diag.notificationPermission}</dd>
                <dt className="text-muted-foreground">OneSignal</dt><dd>{String(diag.oneSignalAvailable)}</dd>
                <dt className="text-muted-foreground">Opted-in</dt><dd>{String(diag.optedIn)}</dd>
                <dt className="text-muted-foreground">Sub. ID</dt><dd className="truncate" title={diag.subscriptionId ?? ""}>{diag.subscriptionId ? diag.subscriptionId.slice(0, 12) + "…" : "—"}</dd>
                <dt className="text-muted-foreground">Subset tag</dt><dd>{diag.subsetCode ?? "—"}</dd>
                <dt className="text-muted-foreground">User code</dt><dd className="truncate">{diag.userCode ?? "—"}</dd>
                <dt className="text-muted-foreground">SW supportato</dt><dd>{String(diag.serviceWorkerSupported)}</dd>
                <dt className="text-muted-foreground">PushManager</dt><dd>{String(diag.pushManagerSupported)}</dd>
              </dl>
            )}
          </div>
        </div>
      </div>


      {/* Sottoinsieme corrente + logout */}
      <div className="mb-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted">
            <KeyRound className="h-6 w-6 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Gruppo attivo</p>
            <p className="truncate text-sm font-medium text-foreground">
              {subsetName ? `${subsetName} · ` : ""}
              <span className="font-mono text-xs text-muted-foreground">{subsetCode || "—"}</span>
            </p>
            <button
              onClick={handleChangeSubset}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <LogOut className="h-3.5 w-3.5" /> Esci e inserisci un altro codice
            </button>
          </div>
        </div>
      </div>

      {/* Privacy */}
      <p className="px-1 text-xs leading-relaxed text-muted-foreground">
        I tuoi feedback sono anonimi. Il tuo nome è visibile solo a te su questo dispositivo.
      </p>
    </main>
  );
}
