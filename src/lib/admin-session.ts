// Gestione scadenza sessione admin (8 ore di inattività).
import { supabase } from '@/integrations/supabase/client';

const LAST_ACTIVITY_KEY = 'pulse:admin_last_activity';
const SESSION_TIMEOUT_MS = 8 * 60 * 60 * 1000; // 8h

export function touchAdminActivity() {
  if (typeof window === 'undefined') return;
  localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
}

export function isAdminSessionExpired(): boolean {
  if (typeof window === 'undefined') return false;
  const last = localStorage.getItem(LAST_ACTIVITY_KEY);
  if (!last) return true;
  return Date.now() - parseInt(last, 10) > SESSION_TIMEOUT_MS;
}

export async function ensureAdminSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return false;
  // Se non c'è ancora un timestamp di attività (es. prima visita in nuova tab),
  // inizializzalo invece di sloggiare l'utente.
  const hasActivity = typeof window !== 'undefined' && !!localStorage.getItem(LAST_ACTIVITY_KEY);
  if (hasActivity && isAdminSessionExpired()) {
    await supabase.auth.signOut();
    return false;
  }
  touchAdminActivity();
  return true;
}
