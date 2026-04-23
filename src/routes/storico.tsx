import { createFileRoute } from "@tanstack/react-router";
import { History } from "lucide-react";

export const Route = createFileRoute("/storico")({
  head: () => ({
    meta: [
      { title: "Pulse — I miei feedback" },
      { name: "description", content: "Storico personale dei feedback inviati." },
    ],
  }),
  component: StoricoPage,
});

function StoricoPage() {
  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-secondary">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">I miei feedback</h1>
      </header>

      <div className="rounded-xl border border-border bg-card p-8 text-center shadow-soft">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted">
          <History className="h-7 w-7 text-secondary" />
        </div>
        <p className="mt-4 font-serif text-xl text-foreground">Nessun feedback inviato</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Qui apparirà lo storico dei tuoi invii.
        </p>
      </div>
    </main>
  );
}
