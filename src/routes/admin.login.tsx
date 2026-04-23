import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LogIn, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { touchAdminActivity } from "@/lib/admin-session";
import { AltaFooter } from "@/components/AltaFooter";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [{ title: "Pulse — Admin Login" }],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      throw redirect({ to: "/admin" });
    }
  },
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (err) {
      setError("Credenziali non valide.");
      return;
    }
    touchAdminActivity();
    navigate({ to: "/admin" });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--gradient-brand)] px-4 py-8">
      <div className="flex-1" />
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-8 shadow-elegant">
        <div className="mb-6 text-center">
          <p className="text-xs font-medium uppercase tracking-widest text-secondary">Pulse</p>
          <h1 className="mt-1 font-serif text-3xl text-primary">Admin</h1>
          <p className="mt-2 text-sm text-muted-foreground">Accedi per gestire l'app</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-foreground">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-foreground">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {loading ? "Accesso..." : "Accedi"}
          </button>
        </form>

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
