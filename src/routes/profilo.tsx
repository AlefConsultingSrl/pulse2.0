import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { User, Save, Check } from "lucide-react";
import { getUserAlias, getUserCode, setUserAlias } from "@/lib/user-identity";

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

  useEffect(() => {
    setCode(getUserCode());
    setAlias(getUserAlias());
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setUserAlias(alias.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-secondary">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">Profilo</h1>
      </header>

      <div className="rounded-xl border border-border bg-card p-6 shadow-soft">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <User className="h-6 w-6 text-secondary" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Codice device</p>
            <p className="font-mono text-sm font-medium text-foreground">{code || "—"}</p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="alias" className="mb-1.5 block text-sm font-medium text-foreground">
              Il tuo nome / alias
            </label>
            <input
              id="alias"
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Come vuoi essere chiamato"
              maxLength={40}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Visibile solo a te su questo device. Mai inviato al server.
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
    </main>
  );
}
