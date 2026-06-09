import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { ensureAdminSession, touchAdminActivity } from "@/lib/admin-session";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminSubsetProvider } from "@/components/admin/AdminSubsetContext";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (location.pathname === "/admin/login") return;
    const ok = await ensureAdminSession();
    if (!ok) throw redirect({ to: "/admin/login" });
  },
  component: AdminLayoutRoute,
});

function AdminLayoutRoute() {
  const { pathname } = useLocation();
  const isLogin = pathname === "/admin/login";

  useEffect(() => {
    if (isLogin) return;
    const onActivity = () => touchAdminActivity();
    window.addEventListener("click", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      window.removeEventListener("click", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [isLogin]);

  if (isLogin) return <Outlet />;

  return (
    <AdminSubsetProvider>
      <AdminShell>
        <Outlet />
      </AdminShell>
    </AdminSubsetProvider>
  );
}
