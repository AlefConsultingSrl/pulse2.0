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

export type InitReason =
  | 'no_config'        // app_id mancante nella view pubblica
  | 'sdk_load_failed'  // script SDK non caricabile (rete/CSP)
  | 'init_error'       // OneSignal.init() ha lanciato (es. SW non registrabile)
  | 'unsupported';     // browser/contesto senza supporto push

export type InitResult = { ok: boolean; reason?: InitReason; error?: string };

let initPromise: Promise<InitResult> | null = null;

function checkSupport(): InitReason | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'unsupported';
  if (!('serviceWorker' in navigator)) return 'unsupported';
  if (typeof Notification === 'undefined') return 'unsupported';
  // window.isSecureContext è true su https e su http://localhost
  if (typeof window.isSecureContext !== 'undefined' && !window.isSecureContext) return 'unsupported';
  return null;
}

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

/** Inizializza OneSignal una sola volta. Ritorna { ok, reason }.
 *  Se l'init fallisce, la cache viene svuotata così il prossimo tentativo ritenta. */
export function initOneSignal(): Promise<InitResult> {
  if (typeof window === 'undefined') return Promise.resolve({ ok: false, reason: 'unsupported' });
  if (initPromise) return initPromise;

  initPromise = (async (): Promise<InitResult> => {
    const supportFail = checkSupport();
    if (supportFail) return { ok: false, reason: supportFail };

    const appId = await fetchAppId();
    if (!appId) return { ok: false, reason: 'no_config' };

    try {
      await loadSdk();
    } catch (e) {
      console.error('[OneSignal] loadSdk error', e);
      return { ok: false, reason: 'sdk_load_failed', error: String(e instanceof Error ? e.message : e) };
    }

    window.OneSignalDeferred = window.OneSignalDeferred || [];
    return new Promise<InitResult>((resolve) => {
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
          resolve({ ok: true });
        } catch (e) {
          console.error('OneSignal init error', e);
          resolve({ ok: false, reason: 'init_error', error: String(e instanceof Error ? e.message : e) });
        }
      });
    });
  })().then((res) => {
    if (!res.ok) initPromise = null; // reset così si può ritentare
    return res;
  }).catch((e) => {
    console.error('[OneSignal] init unexpected error', e);
    initPromise = null;
    return { ok: false, reason: 'init_error', error: String(e instanceof Error ? e.message : e) } as InitResult;
  });
  return initPromise;
}

async function safeLogin(OneSignal: any): Promise<void> {
  const userCode = getUserCode();
  if (!userCode) return;
  try {
    await OneSignal.login(userCode);
    console.log('[OneSignal] login() chiamato con alias', userCode);
  } catch (e) {
    console.warn('[OneSignal] login() fallito', e);
  }
}

export async function isPushOptedIn(): Promise<boolean> {
  const res = await initOneSignal();
  if (!res.ok || !window.OneSignal) return false;
  try {
    return Boolean(window.OneSignal.User?.PushSubscription?.optedIn);
  } catch {
    return false;
  }
}

export async function setPushOptIn(opt: boolean): Promise<boolean> {
  console.log('[DEBUG] setPushOptIn chiamato', { opt });
  const res = await initOneSignal();
  console.log('[DEBUG] initOneSignal result:', res);
  if (!res.ok || !window.OneSignal) return false;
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
