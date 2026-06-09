
## Obiettivo
Mostrare un pulsante "Scarica app" in alto a destra **solo** quando il sito è aperto da un browser mobile e **non** quando è già installato come PWA / aperto dalla "finta app".

## Come rileviamo i casi
- **Mobile vs desktop**: matchMedia `(max-width: 767px)` + check user agent (`/Android|iPhone|iPad|iPod/`). Riusiamo la logica già esistente in `useIsMobile` e `isIOS`/`isStandalone` di `PWAInstallBanner.tsx`.
- **App installata (standalone)**: `window.matchMedia('(display-mode: standalone)').matches` oppure `navigator.standalone === true` (iOS). Se vero → non mostrare il pulsante.

## Comportamento del pulsante
- **Android / Chrome**: se disponibile l'evento `beforeinstallprompt` (già catturato in `PWAInstallBanner`), al click apriamo il prompt nativo di installazione.
- **iOS Safari**: non esiste prompt nativo → al click apriamo un piccolo dialog con istruzioni ("Tocca Condividi → Aggiungi a Home").
- **Fallback** (mobile senza prompt disponibile): stesso dialog istruzioni.

## Dove inserirlo
- Nuovo componente `src/components/InstallAppButton.tsx` (floating top-right, `fixed top-3 right-3 z-40`, mobile only).
- Montato in `src/routes/__root.tsx` dentro `RootComponent`, accanto a `PWAInstallBanner`. Escluso dalle route `/admin/*` (come già fatto per la bottom nav).
- Non rimuoviamo `PWAInstallBanner` esistente; il nuovo pulsante è un'entry-point sempre disponibile in alto, il banner resta come prompt contestuale (oppure, se preferisci, lo nascondiamo — ditemi).

## Stato condiviso
Per evitare duplicazione della logica `beforeinstallprompt` tra banner e bottone, estraggo un piccolo hook `src/hooks/use-pwa-install.ts` che espone:
- `canInstall` (mobile && !standalone)
- `isStandalone`
- `isIOS`
- `promptInstall()` (usa `beforeinstallprompt` se disponibile, altrimenti apre dialog istruzioni)

Sia `InstallAppButton` sia `PWAInstallBanner` lo consumano.

## File toccati
- nuovo: `src/hooks/use-pwa-install.ts`
- nuovo: `src/components/InstallAppButton.tsx`
- modificato: `src/components/PWAInstallBanner.tsx` (usa hook condiviso)
- modificato: `src/routes/__root.tsx` (monta `<InstallAppButton />` fuori da `/admin`)

## Nota importante (PWA)
"Scaricare l'app" su web = aggiungere alla home screen tramite manifest (già presente in `public/manifest.webmanifest`). Non è uno store install; è il comportamento standard PWA — coerente con quanto già fatto nel progetto.
