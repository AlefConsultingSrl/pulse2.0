import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, ListChecks, MessagesSquare, Settings, LogOut, Menu, X, ShieldCheck,
  ChevronDown, Plus, Loader2, Layers,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { AltaFooter } from "@/components/AltaFooter";
import { useAdminSubset } from "@/components/admin/AdminSubsetContext";
import { createSubset } from "@/lib/subsets.functions";

const MONTH_NAMES_IT = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
];

const NAV = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/setup", label: "Setup", icon: ListChecks },
  { to: "/admin/risposte", label: "Risposte", icon: MessagesSquare },
  { to: "/admin/impostazioni", label: "Impostazioni", icon: Settings },
] as const;

export function AdminShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { loading, subsets, current, isSuper, setCurrent, refresh } = useAdminSubset();

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/admin/login" });
  };

  // Stato per creazione nuovo sottoinsieme
  const [showCreate, setShowCreate] = useState(false);

  // Notifica mensile: il primo di ogni mese mostra un toast con i risultati
  // del mese precedente. Mostrata una sola volta per mese, per browser.
  useEffect(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const key = "admin:monthly-results-notified";
    try {
      if (localStorage.getItem(key) === ym) return;
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const prevName = MONTH_NAMES_IT[prev.getMonth()];
      toast(`Sono usciti i risultati delle analisi del mese di ${prevName}`, {
        duration: 8000,
      });
      localStorage.setItem(key, ym);
    } catch {
      // localStorage non disponibile: ignora
    }
  }, []);

  return (
    <div className="min-h-screen bg-background">
      {/* Top bar mobile */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-primary px-4 py-3 md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          className="rounded-md p-1.5 text-primary-foreground hover:bg-primary-foreground/10"
          aria-label="Apri menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent" />
          <span className="font-serif text-lg text-primary-foreground">Pulse Admin</span>
        </div>
        <button
          onClick={handleLogout}
          className="rounded-md p-1.5 text-primary-foreground hover:bg-primary-foreground/10"
          aria-label="Esci"
        >
          <LogOut className="h-5 w-5" />
        </button>
      </header>

      {/* Drawer mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-card shadow-elegant">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-widest text-accent">Admin</p>
                <p className="font-serif text-xl text-primary">Pulse</p>
              </div>
              <button onClick={() => setMobileOpen(false)} aria-label="Chiudi menu">
                <X className="h-5 w-5 text-muted-foreground" />
              </button>
            </div>
            <nav className="flex flex-col gap-1 p-3">
              {NAV.map(({ to, label, icon: Icon }) => {
                const active = pathname === to || pathname.startsWith(to + "/");
                return (
                  <Link
                    key={to}
                    to={to}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                      active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      <div className="md:flex md:min-h-screen">
        {/* Sidebar desktop */}
        <aside className="hidden w-64 shrink-0 border-r border-border bg-primary md:flex md:flex-col">
          <div className="border-b border-primary-foreground/10 px-5 py-5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-accent" />
              <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-foreground">
                Admin
              </span>
            </div>
            <p className="mt-3 font-serif text-2xl text-primary-foreground">Pulse</p>
            <p className="text-xs text-primary-foreground/70">Pannello di controllo</p>
          </div>

          <nav className="flex flex-1 flex-col gap-1 p-3">
            {NAV.map(({ to, label, icon: Icon }) => {
              const active = pathname === to || pathname.startsWith(to + "/");
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary-foreground text-primary"
                      : "text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="border-t border-primary-foreground/10 p-3">
            <button
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-primary-foreground/80 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              <LogOut className="h-4 w-4" /> Esci
            </button>
          </div>
        </aside>

        {/* Contenuto */}
        <main className="flex flex-1 flex-col overflow-x-hidden">
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-10">
            {/* Selettore sottoinsieme */}
            <SubsetBar
              loading={loading}
              subsets={subsets}
              current={current}
              canCreate={isSuper}
              onSelect={(id) => setCurrent(id)}
              onCreate={() => setShowCreate(true)}
            />


            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-secondary" />
              </div>
            ) : subsets.length === 0 ? (
              isSuper ? (
                <EmptySubsetsState onCreate={() => setShowCreate(true)} />
              ) : (
                <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground shadow-soft">
                  Non hai ancora un sottoinsieme assegnato. Contatta un super admin.
                </div>
              )
            ) : !current ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground shadow-soft">
                Seleziona un sottoinsieme per continuare.
              </div>
            ) : (
              children
            )}
          </div>
          <AltaFooter />
        </main>
      </div>

      {showCreate && (
        <CreateSubsetDialog
          onClose={() => setShowCreate(false)}
          onCreated={async (id) => {
            await refresh();
            setCurrent(id);
            setShowCreate(false);
          }}
        />
      )}
    </div>
  );
}

function SubsetBar({
  loading, subsets, current, canCreate, onSelect, onCreate,
}: {
  loading: boolean;
  subsets: ReturnType<typeof useAdminSubset>["subsets"];
  current: ReturnType<typeof useAdminSubset>["current"];
  canCreate: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-soft">
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-secondary" />
        <span className="text-xs uppercase tracking-wider text-muted-foreground">Sottoinsieme</span>
      </div>
      <div className="relative flex items-center gap-2">
        <button
          onClick={() => setOpen((o) => !o)}
          disabled={loading || subsets.length === 0}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          <span className="font-mono text-xs text-muted-foreground">{current?.code ?? "—"}</span>
          <span className="text-foreground">{current?.name ?? "Nessuno"}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <div className="absolute right-0 top-full z-40 mt-1 w-72 overflow-hidden rounded-md border border-border bg-popover shadow-elegant">
              <ul className="max-h-72 overflow-y-auto py-1">
                {subsets.map((s) => (
                  <li key={s.id}>
                    <button
                      onClick={() => { onSelect(s.id); setOpen(false); }}
                      className={cn(
                        "flex w-full items-start gap-3 px-3 py-2 text-left text-sm hover:bg-muted",
                        current?.id === s.id && "bg-muted",
                      )}
                    >
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {s.code}
                      </span>
                      <span className="flex-1 text-foreground">{s.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
        {canCreate && (
          <button
            onClick={onCreate}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" /> Nuovo
          </button>
        )}
      </div>
    </div>
  );
}

function EmptySubsetsState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="rounded-xl border border-border bg-card p-10 text-center shadow-soft">
      <Layers className="mx-auto h-10 w-10 text-secondary" />
      <h2 className="mt-4 font-serif text-2xl text-foreground">Nessun sottoinsieme</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Crea il primo sottoinsieme per iniziare a gestire questionari e notifiche.
      </p>
      <button
        onClick={onCreate}
        className="mt-5 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" /> Crea sottoinsieme
      </button>
    </div>
  );
}

function CreateSubsetDialog({
  onClose, onCreated,
}: { onClose: () => void; onCreated: (id: string) => Promise<void> | void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const c = code.trim().toUpperCase();
    const n = name.trim();
    if (c.length < 2 || !/^[A-Za-z0-9_-]+$/.test(c)) {
      setErr("Codice non valido. Usa solo lettere, numeri, _ e -.");
      return;
    }
    if (n.length < 1) {
      setErr("Inserisci un nome.");
      return;
    }
    setBusy(true);
    try {
      const sub = await createSubset({ data: { code: c, name: n } });
      await onCreated(sub.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Errore");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-t-xl bg-card p-5 shadow-elegant sm:rounded-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-xl text-foreground">Nuovo sottoinsieme</h3>
          <button type="button" onClick={onClose} aria-label="Chiudi"><X className="h-5 w-5 text-muted-foreground" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Codice (univoco)</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ES. TEAM-A"
              autoCapitalize="characters"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Sarà il codice che gli utenti inseriscono al primo accesso.</p>
          </div>
          <div>
            <label className="text-xs uppercase tracking-wider text-muted-foreground">Nome</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Es. Team Alfa"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          {err && <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">{err}</p>}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md border border-border px-4 py-2 text-sm hover:bg-muted">Annulla</button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Crea
          </button>
        </div>
      </form>
    </div>
  );
}
