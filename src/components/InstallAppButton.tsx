import { useState } from 'react';
import { Download, Share, Plus, X } from 'lucide-react';
import { usePwaInstall } from '@/hooks/use-pwa-install';

export function InstallAppButton() {
  const { canInstall, isIOS, hasNativePrompt, promptInstall } = usePwaInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (!canInstall) return null;

  const onClick = async () => {
    if (hasNativePrompt) {
      const r = await promptInstall();
      if (r === 'instructions') setShowInstructions(true);
    } else {
      setShowInstructions(true);
    }
  };

  return (
    <>
      <button
        onClick={onClick}
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-1.5 rounded-xl border border-primary bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
        aria-label="Scarica app"
      >
        <Download className="h-3.5 w-3.5" />
        Scarica app
      </button>

      {showInstructions && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={() => setShowInstructions(false)}
        >
          <div
            className="relative w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-elegant"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowInstructions(false)}
              className="absolute right-2 top-2 rounded-xl p-1 text-muted-foreground hover:bg-muted"
              aria-label="Chiudi"
            >
              <X className="h-4 w-4" />
            </button>
            <h3 className="font-serif text-lg text-primary">Installa Pulse</h3>
            {isIOS ? (
              <p className="mt-2 text-sm text-muted-foreground">
                In Safari tocca <Share className="inline h-4 w-4 align-text-bottom" /> in basso,
                poi
                <span className="mx-1 inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
                  <Plus className="h-3 w-3" /> Aggiungi a Home
                </span>
                per creare il collegamento sulla schermata Home.
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Apri il menu del browser (⋮) e tocca <strong>“Aggiungi a schermata Home”</strong> o{' '}
                <strong>“Installa app”</strong>.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
