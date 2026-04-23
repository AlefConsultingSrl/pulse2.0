// Wrapper minimale per OneSignal Web SDK v16.
// Carica lo script solo se app_id è disponibile in onesignal_config.
import { supabase } from '@/integrations/supabase/client';
import { getUserCode } from '@/lib/user-identity';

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
  const { data } = await supabase
    .from('onesignal_public_config' as any)
    .select('app_id')
    .limit(1)
    .maybeSingle();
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

/** Inizializza OneSignal una sola volta. Ritorna true se attivo. */
export function initOneSignal(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const appId = await fetchAppId();
    if (!appId) return false;
    await loadSdk();
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    return new Promise<boolean>((resolve) => {
      window.OneSignalDeferred!.push(async (OneSignal) => {
        try {
          await OneSignal.init({
            appId,
            allowLocalhostAsSecureOrigin: true,
            serviceWorkerPath: '/OneSignalSDKWorker.js',
          });
          const userCode = getUserCode();
          if (userCode) {
            try { await OneSignal.login(userCode); } catch { /* noop */ }
          }
          resolve(true);
        } catch (e) {
          console.error('OneSignal init error', e);
          resolve(false);
        }
      });
    });
  })();
  return initPromise;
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

export async function setPushOptIn(opt: boolean): Promise<boolean> {
  const ok = await initOneSignal();
  if (!ok || !window.OneSignal) return false;
  try {
    if (opt) {
      // Mostra il prompt nativo se non è ancora stato concesso il permesso.
      const perm = await window.OneSignal.Notifications.permission;
      if (!perm) {
        await window.OneSignal.Notifications.requestPermission();
      }
      await window.OneSignal.User.PushSubscription.optIn();
    } else {
      await window.OneSignal.User.PushSubscription.optOut();
    }
    return Boolean(window.OneSignal.User?.PushSubscription?.optedIn) === opt;
  } catch (e) {
    console.error('OneSignal opt-in error', e);
    return false;
  }
}
