import { useEffect, useState } from 'react';
import { X, Share, Plus } from 'lucide-react';

const DISMISSED_KEY = 'pulse:pwa_banner_dismissed';

type BIPEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isStandalone() {
  if (typeof window === 'undefined') return true;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // @ts-expect-error iOS Safari
    window.navigator.standalone === true
  );
}

function isIOS() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function PWAInstallBanner() {
  const [visible, setVisible] = useState(false);
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const ios = isIOS();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isStandalone()) return;
    if (localStorage.getItem(DISMISSED_KEY) === '1') return;

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', handler);

    if (ios) setVisible(true);

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, [ios]);

  if (!visible) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, '1');
    setVisible(false);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    dismiss();
  };

  return (
    <div className="fixed inset-x-0 bottom-20 z-50 mx-auto max-w-md px-4">
      <div className="relative rounded-lg border border-border bg-card p-4 shadow-elegant">
        <button
          onClick={dismiss}
          className="absolute right-2 top-2 rounded-xl p-1 text-muted-foreground hover:bg-muted"
          aria-label="Chiudi"
        >
          <X className="h-4 w-4" />
        </button>
        <h3 className="font-serif text-lg text-primary">Installa Pulse</h3>
        {ios ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Tocca <Share className="inline h-4 w-4 align-text-bottom" /> in Safari, poi
            <span className="mx-1 inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
              <Plus className="h-3 w-3" /> Aggiungi a Home
            </span>
            per ricevere le notifiche.
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              Aggiungi Pulse alla schermata Home per ricevere le notifiche.
            </p>
            {deferred && (
              <button
                onClick={install}
                className="mt-3 rounded-xl border border-primary bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Installa app
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
