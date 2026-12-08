import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { LogOut, Menu, ChevronDown, Loader2, Layers } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { AltaFooter } from "@/components/AltaFooter";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useAdminSubset } from "@/components/admin/AdminSubsetContext";

const NAV = [
  { to: "/admin/dashboard", label: "Dashboard" },
  { to: "/admin/setup", label: "Setup" },
  { to: "/admin/risposte", label: "Risposte" },
  { to: "/admin/impostazioni", label: "Impostazioni" },
] as const;

export function AdminShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { loading, subsets, current, isSuper, setCurrent } = useAdminSubset();

  const handleLogout = async () => {
    await supabase.auth.signOut({ scope: "local" });
    navigate({ to: "/admin/login" });
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16 md:px-8">
          <div className="flex items-center gap-2">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="text-foreground md:hidden" aria-label="Apri menu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 border-border bg-card">
                <SheetHeader className="pb-4 text-left">
                  <SheetTitle className="text-lg font-semibold tracking-tight text-foreground">Pulse</SheetTitle>
                  <p className="text-xs text-muted-foreground">Admin</p>
                </SheetHeader>
                <nav className="flex flex-col gap-1">
                  {NAV.map(({ to, label }) => {
                    const active = pathname === to || pathname.startsWith(`${to}/`);
                    return (
                      <Link
                        key={to}
                        to={to}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "flex min-h-11 items-center rounded-xl px-4 py-3 text-[13px] font-medium transition-colors",
                          active
                            ? "bg-white/10 text-foreground"
                            : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
                        )}
                      >
                        {label}
                      </Link>
                    );
                  })}
                </nav>
              </SheetContent>
            </Sheet>
            <Link to="/admin/dashboard" className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              Pulse
            </Link>
          </div>

          <nav className="hidden items-center gap-6 md:flex">
            {NAV.map(({ to, label }) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    "text-[13px] font-medium transition-colors",
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          <Button variant="outline" className="h-10 gap-2 px-3 text-[13px] font-medium" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
            Esci
          </Button>
        </div>
      </header>

      <main className="flex flex-1 flex-col overflow-x-hidden">
          <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-10">
            {/* Selettore sottoinsieme */}
            <SubsetBar
              loading={loading}
              subsets={subsets}
              current={current}
              onSelect={(id) => setCurrent(id)}
            />


            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : subsets.length === 0 ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground shadow-soft">
                {isSuper
                  ? "Nessuno spazio. Gli spazi si creano in ALTA Studio, quando promuovi un sub admin."
                  : "Non hai uno spazio. Si assegna in ALTA Studio."}
              </div>
            ) : !current ? (
              <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground shadow-soft">
                Seleziona uno spazio per continuare.
              </div>
            ) : (
              children
            )}
          </div>
          <AltaFooter />
        </main>
    </div>
  );
}

function SubsetBar({
  loading, subsets, current, onSelect,
}: {
  loading: boolean;
  subsets: ReturnType<typeof useAdminSubset>["subsets"];
  current: ReturnType<typeof useAdminSubset>["current"];
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-soft">
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-muted-foreground" />
        <span className="text-xs uppercase tracking-wider text-muted-foreground">Spazio</span>
      </div>
      <div className="relative flex items-center gap-2">
        <button
          onClick={() => setOpen((o) => !o)}
          disabled={loading || subsets.length === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          <span className="font-mono text-xs text-muted-foreground">{current?.code ?? "—"}</span>
          <span className="text-foreground">{current?.name ?? "Nessuno"}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <div className="absolute right-0 top-full z-40 mt-1 w-72 overflow-hidden rounded-xl border border-border bg-popover shadow-elegant">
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
      </div>
    </div>
  );
}
