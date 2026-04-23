import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { ensureAdminSession, touchAdminActivity } from "@/lib/admin-session";
import { AdminShell } from "@/components/admin/AdminShell";

export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ location }) => {
    const ok = await ensureAdminSession();
    if (!ok && location.pathname !== "/admin/login") {
      throw redirect({ to: "/admin/login" });
    }
  },
  component: AdminLayoutRoute,
});

function AdminLayoutRoute() {
  useEffect(() => {
    const onActivity = () => touchAdminActivity();
    window.addEventListener("click", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      window.removeEventListener("click", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, []);

  return (
    <AdminShell>
      <Outlet />
    </AdminShell>
  );
}
