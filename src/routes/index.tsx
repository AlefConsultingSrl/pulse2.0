import { createFileRoute } from "@tanstack/react-router";
import { ClipboardList } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pulse — Questionario" },
      { name: "description", content: "Compila il questionario attivo." },
    ],
  }),
  component: QuestionariPage,
});

function QuestionariPage() {
  return (
    <main className="mx-auto max-w-md px-5 pt-10">
      <header className="mb-8">
        <p className="text-xs font-medium uppercase tracking-widest text-secondary">Pulse</p>
        <h1 className="mt-1 font-serif text-4xl text-primary">Questionario</h1>
      </header>

      <div className="rounded-xl border border-border bg-card p-8 text-center shadow-soft">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-muted">
          <ClipboardList className="h-7 w-7 text-secondary" />
        </div>
        <p className="mt-4 font-serif text-xl text-foreground">Nessun questionario attivo</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Riceverai una notifica quando ci sarà un nuovo feedback da dare.
        </p>
      </div>
    </main>
  );
}
