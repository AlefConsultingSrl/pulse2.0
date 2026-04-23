import { Link, useLocation } from '@tanstack/react-router';
import { ClipboardList, History, User } from 'lucide-react';

const items = [
  { to: '/', label: 'Questionario', icon: ClipboardList },
  { to: '/storico', label: 'I miei feedback', icon: History },
  { to: '/profilo', label: 'Profilo', icon: User },
] as const;

export function UserBottomNav() {
  const { pathname } = useLocation();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-md items-center justify-around px-2 py-2">
        {items.map(({ to, label, icon: Icon }) => {
          const active = pathname === to;
          return (
            <Link
              key={to}
              to={to}
              className={`flex flex-1 flex-col items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors ${
                active
                  ? 'text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-primary' : ''}`} />
              <span className="font-medium">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
