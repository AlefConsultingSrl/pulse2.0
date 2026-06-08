## Problema

`cron-tick` conta tutte le righe di `notification_log` con `status=success` della settimana corrente per confrontarle con `frequency_per_week`. Le notifiche inviate manualmente da `send-notifications` finiscono nello stesso log (con `onesignal_response.manual = true`) e quindi consumano la quota, bloccando le notifiche programmate.

## Soluzione

Distinguere in modo netto le notifiche programmate da quelle manuali e contare solo le programmate ai fini della quota settimanale.

### 1. `supabase/functions/send-notifications/index.ts` (invio manuale)
Marcare l'inserimento in `notification_log` con un flag esplicito a livello top-level:
- `onesignal_response: { ..., manual: true, source: "manual" }`

(il campo `manual: true` è già presente; aggiungiamo `source: "manual"` per chiarezza/consistenza)

### 2. `supabase/functions/cron-tick/index.ts` (invio programmato)
- Quando inserisce in `notification_log`, aggiungere `source: "scheduled"` dentro `onesignal_response`.
- Nella query di conteggio settimanale, filtrare per `onesignal_response->>source = 'scheduled'` usando `.eq("onesignal_response->>source", "scheduled")`. In questo modo le manuali non vengono contate.
- Backward-compatibility: le righe storiche senza `source` non verranno contate (accettabile: si trattava comunque quasi sempre di test manuali; al massimo si "perde" il conteggio della settimana corrente, che è quello che il bug ha già rotto).

### 3. Nessuna modifica DB / frontend
Non servono migrazioni né modifiche all'interfaccia admin: il campo `onesignal_response` è già `jsonb`.

## Out of scope
Aggiungere una colonna dedicata `source` a `notification_log` (più pulito ma richiede migrazione; possiamo farlo in un secondo momento se vuoi).
