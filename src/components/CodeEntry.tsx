import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { resolveSubsetByCode } from "@/lib/subsets.functions";
import { setUserSubset } from "@/lib/user-identity";
import { syncSubsetTag } from "@/lib/onesignal";
import { pingSubscriber } from "@/lib/subscriber";

export function CodeEntry({ onResolved }: { onResolved: () => void }) {
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (trimmed.length < 2) {
      setError("Inserisci un codice valido.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const subset = await resolveSubsetByCode({ data: { code: trimmed } });
      if (!subset) {
        setError("Codice non riconosciuto. Verifica con il tuo referente.");
        setSubmitting(false);
        return;
      }
      setUserSubset({ id: subset.id, code: subset.code, name: subset.name });
      // Sincronizza il tag OneSignal in background, non bloccante.
      syncSubsetTag().catch(() => undefined);
      // Registra l'iscritto a livello server per indirizzare le push per external_id.
      pingSubscriber().catch(() => undefined);
      onResolved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore di rete.");
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-md flex-col items-center justify-center px-5">
      <header className="mb-8 text-center">
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">Inizia ora!</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Inserisci il codice fornito dal tuo referente per accedere al questionario.
        </p>
      </header>

      <form
        onSubmit={submit}
        className="w-full rounded-xl border border-border bg-card p-6 shadow-soft"
      >
        <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Codice di accesso
        </label>
        <div className="relative mt-2">
          <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ES. TEAM-A"
            autoFocus
            autoCapitalize="characters"
            className="w-full rounded-xl border border-border bg-card py-2.5 pl-9 pr-3 font-mono text-sm uppercase tracking-wider text-foreground focus:border-foreground/40 focus:outline-none"
          />
        </div>

        {error && (
          <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Accedi
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Il codice identifica il gruppo a cui appartieni. Le tue risposte restano anonime.
      </p>
    </main>
  );
}
