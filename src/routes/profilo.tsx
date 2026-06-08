import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { User, Save, Check, Copy, Bell, BellOff, Loader2 } from "lucide-react";
import { getUserAlias, getUserCode, setUserAlias } from "@/lib/user-identity";
import { initOneSignal, isPushOptedIn, setPushOptIn, type InitReason } from "@/lib/onesignal";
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
  const [alias, setAlias] = useState("");
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  // Push state
  const [pushAvailable, setPushAvailable] = useState(false);
  const [pushReason, setPushReason] = useState<InitReason | null>(null);
  const [pushChecking, setPushChecking] = useState(true);
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    setCode(getUserCode());
    setAlias(getUserAlias());
    (async () => {
      const res = await initOneSignal();
      setPushAvailable(res.ok);
      setPushReason(res.ok ? null : res.reason ?? 'init_error');
      if (res.ok) setPushOn(await isPushOptedIn());
      setPushChecking(false);
    })();
  }, []);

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
  };

  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-secondary">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">Profilo</h1>
      </header>

      {/* Codice anonimo */}
      <div className="mb-4 rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <User className="h-6 w-6 text-secondary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              Il tuo codice anonimo
            </p>
            <p className="truncate font-mono text-sm font-medium text-foreground">{code || "—"}</p>
          </div>
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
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
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Visibile solo a te su questo dispositivo. Non viene mai inviato al server.
            </p>
          </div>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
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
              <Bell className="h-6 w-6 text-secondary" />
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
                {pushReason === 'no_config' && "Le notifiche non sono ancora configurate dall'amministratore."}
                {pushReason === 'sdk_load_failed' && "Impossibile caricare il servizio notifiche. Controlla la connessione e riprova."}
                {pushReason === 'init_error' && "Errore nell'inizializzazione delle notifiche. Prova a ricaricare la pagina."}
                {pushReason === 'unsupported' && "Il tuo browser non supporta le notifiche push. Su iPhone installa l'app dalla home con 'Aggiungi a schermata Home'."}
                {!pushReason && "Notifiche non disponibili su questo dispositivo."}
              </p>
            )}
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
