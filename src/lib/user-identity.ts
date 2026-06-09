// Gestione identità anonima utente (solo localStorage, mai inviata al backend salvo come user_code).
const USER_CODE_KEY = 'pulse:user_code';
const USER_ALIAS_KEY = 'pulse:user_alias';
const SUBSET_ID_KEY = 'pulse:subset_id';
const SUBSET_CODE_KEY = 'pulse:subset_code';
const SUBSET_NAME_KEY = 'pulse:subset_name';

function generateUserCode(): string {
  // USR-XXXXXX (6 hex chars)
  const arr = new Uint8Array(3);
  crypto.getRandomValues(arr);
  const hex = Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `USR-${hex.toUpperCase()}`;
}

export function getUserCode(): string {
  if (typeof window === 'undefined') return '';
  let code = localStorage.getItem(USER_CODE_KEY);
  if (!code) {
    code = generateUserCode();
    localStorage.setItem(USER_CODE_KEY, code);
  }
  return code;
}

export function getUserAlias(): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(USER_ALIAS_KEY) ?? '';
}

export function setUserAlias(alias: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(USER_ALIAS_KEY, alias);
}

export type UserSubset = { id: string; code: string; name: string };

export function getUserSubset(): UserSubset | null {
  if (typeof window === 'undefined') return null;
  const id = localStorage.getItem(SUBSET_ID_KEY);
  const code = localStorage.getItem(SUBSET_CODE_KEY);
  const name = localStorage.getItem(SUBSET_NAME_KEY);
  if (!id || !code) return null;
  return { id, code, name: name ?? code };
}

export function setUserSubset(s: UserSubset): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SUBSET_ID_KEY, s.id);
  localStorage.setItem(SUBSET_CODE_KEY, s.code);
  localStorage.setItem(SUBSET_NAME_KEY, s.name);
}

export function clearUserSubset(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SUBSET_ID_KEY);
  localStorage.removeItem(SUBSET_CODE_KEY);
  localStorage.removeItem(SUBSET_NAME_KEY);
}
