import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({
    meta: [{ title: "Pulse — Dashboard admin" }],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  return (
    <div>
      <h2 className="font-serif text-3xl text-foreground">Benvenuto</h2>
      <p className="mt-2 text-muted-foreground">
        Da qui gestirai questionari, notifiche e risposte. Sezioni in arrivo.
      </p>
    </div>
  );
}
