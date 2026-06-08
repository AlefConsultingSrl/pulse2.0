# Diagnosi e fix notifiche su /profilo

## Cosa ho verificato
- **OneSignal è configurato lato admin**: la tabella `onesignal_config` contiene `app_id = cc940569-…` e la API key. La view `onesignal_public_config` espone correttamente l'`app_id`.
- **L'admin HA già l'UI per la configurazione**: `src/routes/admin.impostazioni.tsx` (righe 90–125) salva/aggiorna `app_id` e `api_key` in `onesignal_config`. Quindi la frase "non sono ancora configurate dall'amministratore" è già falsa adesso.
- **Worker presente**: `public/OneSignalSDKWorker.js` esiste.

## Qual è davvero il problema
Nel file `src/lib/onesignal.ts` la funzione `initOneSignal()` ritorna `false` in **tre casi diversi**:
1. `app_id` mancante nella view
2. Caricamento dello script SDK fallito
3. `OneSignal.init()` lancia un'eccezione (es. registrazione del Service Worker fallita → era proprio l'errore 404 visto qualche turno fa)

Su `/profilo` invece controlliamo solo il booleano `pushAvailable` e mostriamo SEMPRE lo stesso messaggio "non configurate dall'admin". Risultato: anche un errore di init lato browser appare come "colpa dell'admin", come ti sta succedendo ora.

## Piano

### 1. Distinguere i motivi del fallimento init
Modificare `src/lib/onesignal.ts` perché `initOneSignal()` ritorni un oggetto:
```ts
{ ok: boolean; reason?: 'no_config' | 'sdk_load_failed' | 'init_error' | 'unsupported'; error?: string }
```
e aggiungere un check iniziale per browser non supportati (no `serviceWorker` / no `Notification` / contesto non sicuro → reason `unsupported`, tipico di iOS Safari < 16.4 o di pagine non-HTTPS).

### 2. Messaggio corretto su /profilo
In `src/routes/profilo.tsx` mostrare un testo coerente con `reason`:
- `no_config` → "Le notifiche non sono ancora configurate dall'amministratore."
- `sdk_load_failed` → "Impossibile caricare il servizio notifiche. Riprova più tardi."
- `init_error` → "Errore nell'inizializzazione delle notifiche. Riprova ricaricando la pagina."
- `unsupported` → "Il tuo browser non supporta le notifiche push (su iPhone serve installare l'app dalla home con 'Aggiungi a schermata Home')."

### 3. Pannello diagnostica nell'admin (Impostazioni)
Aggiungere in `admin.impostazioni.tsx` una piccola sezione **"Stato sistema notifiche"** che mostra:
- ✅/❌ `app_id` presente in `onesignal_config`
- ✅/❌ `api_key` presente
- Ultima notifica inviata (`notification_log` più recente con status)
- Stato cron (`pulse_cron_is_active()`)
- Pulsante **"Test invio ora"** che chiama l'edge function `send-notifications` con un titolo/messaggio di test e mostra il risultato OneSignal.

Questo ti dà autodiagnosi senza dover guardare console/log.

### 4. Verifica finale
Dopo le modifiche, apriamo `/profilo` in preview: dal nuovo messaggio capiremo se è davvero un problema di init SDK lato browser (probabile dato lo storico worker 404) o altro, e potremo agire mirato.

## File toccati
- `src/lib/onesignal.ts` — refactor return type di `initOneSignal()`, check supporto browser
- `src/routes/profilo.tsx` — messaggi differenziati per reason
- `src/routes/admin.impostazioni.tsx` — sezione "Stato sistema notifiche" + pulsante test

Nessuna modifica al DB, nessuna nuova edge function.
