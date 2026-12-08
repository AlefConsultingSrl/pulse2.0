import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { studioOrigin } from "@/lib/studio-handoff";
import { AltaFooter } from "@/components/AltaFooter";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [{ title: "Pulse — Admin Login" }],
  }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      throw redirect({ to: "/admin" });
    }
  },
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const studio =
    studioOrigin(import.meta.env.VITE_ALTA_STUDIO_URL) ??
    (typeof window !== "undefined" ? window.location.origin : null);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="flex-1" />
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-elegant">
        <div className="mb-6 text-center">
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Pulse</p>
          <h1 className="mt-1 font-serif text-3xl text-primary">Admin</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Gli account si creano e si gestiscono in ALTA Studio.
          </p>
        </div>
        <button
          type="button"
          disabled={!studio}
          onClick={() => {
            if (studio) window.location.assign(studio);
          }}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" />
          ALTA Studio
        </button>
        <div className="mt-6 text-center">
          <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
            ← Torna all'app
          </Link>
        </div>
      </div>
      <div className="flex-1" />
      <AltaFooter />
    </div>
  );
}
