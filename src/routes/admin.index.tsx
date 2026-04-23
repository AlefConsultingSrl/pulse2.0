import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/")({
  beforeLoad: () => {
    // Se siamo qui, il guard del layout /admin ha già confermato la sessione admin.
    // Reindirizza alla dashboard.
    throw redirect({ to: "/admin/dashboard" });
  },
});
