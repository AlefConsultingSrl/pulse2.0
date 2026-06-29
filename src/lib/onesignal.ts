// Wrapper minimale per OneSignal Web SDK v16.
// Carica lo script solo se app_id è disponibile in onesignal_config.
import { supabase } from '@/integrations/supabase/client';
import { getUserCode, getUserSubset } from '@/lib/user-identity';

declare global {
  interface Window {
    OneSignal?: any;
    OneSignalDeferred?: Array<(os: any) => void>;
  }
}

let initPromise: Promise<boolean> | null = null;

async function fetchAppId(): Promise<string | null> {
  // Legge da una view pubblica che espone solo app_id (mai api_key),
  // così funziona anche per utenti anonimi su /profilo.
  const { data, error } = await supabase
    .from('onesignal_public_config' as any)
    .select('app_id')
    .limit(1)
    .maybeSingle();
  console.log('[DEBUG] fetchAppId result:', { data, error });
  return (data as any)?.app_id ?? null;
}

function loadSdk(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') return reject(new Error('no document'));
    if (document.getElementById('onesignal-sdk')) return resolve();
    const s = document.createElement('script');
    s.id = 'onesignal-sdk';
    s.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load OneSignal SDK'));
    document.head.appendChild(s);
  });
}

/** Inizializza OneSignal una sola volta. Ritorna true se attivo.
 *  Se l'init fallisce (es. app_id mancante, SDK ko, init error), la cache
 *  viene svuotata così il prossimo tentativo (reload o nuovo click) ritenta. */
export function initOneSignal(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const appId = await fetchAppId();
    if (!appId) return false;
    try {
      await loadSdk();
    } catch (e) {
      console.error('[OneSignal] loadSdk error', e);
      return false;
    }
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    return new Promise<boolean>((resolve) => {
      window.OneSignalDeferred!.push(async (OneSignal) => {
        try {
          console.log('[DEBUG] OneSignal.init chiamato con appId:', appId);
          await OneSignal.init({
            appId,
            allowLocalhostAsSecureOrigin: true,
            // Worker servito alla root: /OneSignalSDKWorker.js (default OneSignal v16).
          });
          // login() iniziale: associa l'alias se l'utente è già iscritto.
          await safeLogin(OneSignal);
          resolve(true);
        } catch (e) {
          console.error('OneSignal init error', e);
          resolve(false);
        }
      });
    });
  })().then((ok) => {
    if (!ok) initPromise = null; // reset così si può ritentare
    return ok;
  }).catch((e) => {
    console.error('[OneSignal] init unexpected error', e);
    initPromise = null;
    return false;
  });
  return initPromise;
}

async function safeLogin(OneSignal: any): Promise<void> {
  const userCode = getUserCode();
  if (userCode) {
    try {
      await OneSignal.login(userCode);
      console.log('[OneSignal] login() chiamato con alias', userCode);
    } catch (e) {
      console.warn('[OneSignal] login() fallito', e);
    }
  }
  await applySubsetTag(OneSignal);
}

async function applySubsetTag(OneSignal: any): Promise<void> {
  const subset = getUserSubset();
  // Non rimuoviamo MAI il tag se il subset non è (ancora) impostato lato
  // client: rischieremmo di azzerare un tag valido in casi di init prima del
  // CodeEntry o tra istanze diverse della stessa PWA.
  if (!subset) return;
  try {
    await OneSignal.User.addTag('subset_code', subset.code);
  } catch (e) {
    console.warn('[OneSignal] tag subset_code error', e);
  }
}

/** Forza il refresh del tag subset_code (da chiamare dopo cambio di codice). */
export async function syncSubsetTag(): Promise<void> {
  const ok = await initOneSignal();
  if (!ok || !window.OneSignal) return;
  await applySubsetTag(window.OneSignal);
}

/** Riallinea completamente l'identità OneSignal: login + tag.
 *  Usato dal pulsante "Re-sincronizza notifiche" nel profilo utente. */
export async function resyncOneSignalIdentity(): Promise<boolean> {
  const ok = await initOneSignal();
  if (!ok || !window.OneSignal) return false;
  await safeLogin(window.OneSignal);
  return true;
}


export async function isPushOptedIn(): Promise<boolean> {
  const ok = await initOneSignal();
  if (!ok || !window.OneSignal) return false;
  try {
    return Boolean(window.OneSignal.User?.PushSubscription?.optedIn);
  } catch {
    return false;
  }
}

export type PushDiagnostics = {
  isIOS: boolean;
  iosVersion: string | null;
  isStandalone: boolean;
  notificationSupported: boolean;
  serviceWorkerSupported: boolean;
  pushManagerSupported: boolean;
  notificationPermission: NotificationPermission | "unsupported";
  oneSignalAvailable: boolean;
  optedIn: boolean | null;
  subscriptionId: string | null;
  subsetCode: string | null;
  userCode: string | null;
};

export async function getPushDiagnostics(): Promise<PushDiagnostics> {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/(Macintosh)/.test(ua) && typeof navigator !== "undefined" && (navigator as any).maxTouchPoints > 1);
  const iosMatch = ua.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))?/);
  const iosVersion = iosMatch ? `${iosMatch[1]}.${iosMatch[2]}${iosMatch[3] ? "." + iosMatch[3] : ""}` : null;
  const isStandalone =
    typeof window !== "undefined" &&
    ((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      // iOS Safari legacy
      (navigator as any).standalone === true);
  const notificationSupported = typeof window !== "undefined" && "Notification" in window;
  const serviceWorkerSupported = typeof navigator !== "undefined" && "serviceWorker" in navigator;
  const pushManagerSupported = typeof window !== "undefined" && "PushManager" in window;
  const notificationPermission: NotificationPermission | "unsupported" = notificationSupported
    ? Notification.permission
    : "unsupported";

  const ok = await initOneSignal();
  let optedIn: boolean | null = null;
  let subscriptionId: string | null = null;
  if (ok && window.OneSignal) {
    try {
      optedIn = Boolean(window.OneSignal.User?.PushSubscription?.optedIn);
      subscriptionId = window.OneSignal.User?.PushSubscription?.id ?? null;
    } catch { /* noop */ }
  }
  const subset = getUserSubset();
  return {
    isIOS,
    iosVersion,
    isStandalone,
    notificationSupported,
    serviceWorkerSupported,
    pushManagerSupported,
    notificationPermission,
    oneSignalAvailable: ok,
    optedIn,
    subscriptionId,
    subsetCode: subset?.code ?? null,
    userCode: getUserCode() || null,
  };
}

export async function setPushOptIn(opt: boolean): Promise<boolean> {
  console.log('[DEBUG] setPushOptIn chiamato', { opt });
  const ok = await initOneSignal();
  console.log('[DEBUG] initOneSignal result:', ok);
  if (!ok || !window.OneSignal) return false;
  try {
    if (opt) {
      // optIn() richiede internamente il permesso del browser se non già concesso
      // e crea la PushSubscription (e quindi il "player" su OneSignal).
      await window.OneSignal.User.PushSubscription.optIn();
      // Dopo l'opt-in il device esiste: ri-associa l'alias per sicurezza.
      await safeLogin(window.OneSignal);
      const id = window.OneSignal.User?.PushSubscription?.id;
      console.log('[OneSignal] subscription id dopo optIn:', id);
    } else {
      await window.OneSignal.User.PushSubscription.optOut();
    }
    return Boolean(window.OneSignal.User?.PushSubscription?.optedIn) === opt;
  } catch (e) {
    console.error('OneSignal opt-in error', e);
    return false;
  }
}
