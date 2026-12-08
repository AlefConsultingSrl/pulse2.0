import { useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const items = [
  { to: "/", label: "Questionario" },
  { to: "/storico", label: "I miei feedback" },
  { to: "/profilo", label: "Profilo" },
] as const;

function isCurrent(pathname: string, to: string): boolean {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);
}

export function UserBottomNav() {
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:h-16">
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
              </SheetHeader>
              <nav className="flex flex-col gap-1">
                {items.map(({ to, label }) => {
                  const active = isCurrent(pathname, to);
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
          <Link to="/" className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            Pulse
          </Link>
        </div>

        <nav className="hidden items-center gap-6 md:flex">
          {items.map(({ to, label }) => {
            const active = isCurrent(pathname, to);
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
      </div>
    </header>
  );
}
