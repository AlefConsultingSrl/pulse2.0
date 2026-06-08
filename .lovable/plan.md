## Problema

Le edge functions `cron-tick` e `calculate-next-notification` calcolano lo slot della prossima notifica usando `Date.setHours()` e `Date.getDay()`, che in Deno Deploy operano in **UTC**. Gli orari (`time_window_start/end`) e i giorni (`active_days`) salvati in DB vengono quindi interpretati come UTC invece che come ora italiana.

Conseguenza visibile: con finestra 15:33–15:36 e giorno "monday", `next_scheduled_at` è stato calcolato a `15:35 UTC` = 17:35 ora di Roma, fuori dalla finestra desiderata.

## Soluzione

Interpretare orari e giorni di `notification_schedule` nel fuso **Europe/Rome** (con gestione automatica DST).

### Modifiche

**`supabase/functions/cron-tick/index.ts`** e **`supabase/functions/calculate-next-notification/index.ts`**

Sostituire `pickRandomTime` e la logica di iterazione giorni con una versione timezone-aware basata su `Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", ... })`:

1. **Determinare l'offset Roma↔UTC** per una data target via `Intl.DateTimeFormat` (gestisce automaticamente CET/CEST).
2. **`getRomeDayOfWeek(date)`**: ritorna 0–6 nel fuso Roma, da confrontare con `active_days`.
3. **`pickRandomTimeInRome(startHHMM, endHHMM, romeDate)`**: costruisce un `Date` UTC che corrisponde a `HH:MM` ora di Roma in quel giorno.
4. **`calculateNextSlot`**: itera sui prossimi 14 giorni "civili Roma" (non UTC), controlla il day-of-week Roma, genera lo slot e lo confronta con `now` (UTC, OK perché entrambi assoluti).

Anche `startOfWeek` in `cron-tick` deve essere calcolato sul lunedì Roma 00:00 (convertito in UTC) per allinearsi al conteggio settimanale che l'admin vede.

**Nessuna modifica al DB** (le colonne `time_window_start/end` restano `time without time zone` interpretate come ora Roma; convenzione documentata in commento).

**Nessuna modifica al frontend** (`admin.impostazioni.tsx` già mostra/edita orari come ora locale del browser, che per l'admin italiano coincide con Roma).

### Verifica

1. Deploy delle due edge functions.
2. Chiamata diretta a `calculate-next-notification` e controllo che `next_scheduled_at` cada dentro `time_window_start/end` quando convertito in ora italiana.
3. Test con finestra ristretta (es. 15:33–15:36 Lun) → slot deve essere nel range Roma corretto.

## Out of scope

- Aggiungere un selettore di timezone configurabile dall'admin (potrà essere aggiunto in futuro modificando lo stesso modulo helper).
- Rifattorizzare in un modulo condiviso tra le due funzioni (Deno edge functions hanno limiti di import locali; per ora duplico le helper, brevi).
