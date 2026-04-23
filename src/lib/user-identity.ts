// Gestione identità anonima utente (solo localStorage, mai inviata al backend salvo come user_code).
const USER_CODE_KEY = 'pulse:user_code';
const USER_ALIAS_KEY = 'pulse:user_alias';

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
