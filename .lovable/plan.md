## Diagnosi

`recipients ≈ 0` significa che OneSignal accetta la richiesta ma nessun device combacia col filtro `tag subset_code = <codice>`. Le cause probabili sono **due**, ed è meglio risolverle insieme perché si rinforzano:

1. **Il tag `subset_code` non viene mai (ri)scritto sui device iOS già installati**. Su iPhone la PWA è una "app" isolata: se l'utente l'ha installata prima di inserire il codice, oppure se OneSignal aveva già registrato il device in passato, il tag non è mai stato propagato. Oggi `applySubsetTag` viene chiamato solo dentro `safeLogin`, che a sua volta parte solo se c'è già `userCode` al primo init.
2. **Non c'è un canale alternativo al tag**: se il tag salta, perdiamo l'utente del tutto. Il modo più solido di targetizzare un singolo subset è usare la lista di `external_id` (=user_code) realmente registrati a quel subset, salvata lato DB.

## Cosa faccio

### 1. Rafforzare il tagging lato client (`src/lib/onesignal.ts`)
- Chiamare `applySubsetTag` ad **ogni** init, anche senza userCode, leggendo direttamente da `getUserSubset()`.
- Rimuovere la `removeTag('subset_code')` quando il subset è assente: non distrugge un tag valido se la sequenza di init capita prima del CodeEntry.
- Dopo `optIn()` (primo permesso concesso) ri-eseguire `applySubsetTag` e `login(userCode)` in ordine, così il tag esiste prima della prima notifica.

### 2. Registrare gli iscritti a livello server
Creare la tabella `subset_subscribers (user_code, subset_id, last_seen_at)` con `unique(user_code)`, RLS + grant per `anon`/`service_role`.
- Una server function `pingSubscriber({ userCode, subsetCode })` viene chiamata:
  - all'inserimento del codice in `CodeEntry`
  - all'apertura di `/profilo` (riallineamento)
  - all'opt-in delle notifiche
- Così ricostruiamo la mappa utente↔subset per tutti gli iPhone già installati, alla prima volta che riaprono l'app.

### 3. Targeting robusto nella edge function `send-notifications` e in `cron-tick`
Invece di un solo filtro tag, mandare contemporaneamente a entrambi i bacini con `include_aliases.external_id` + fallback tag:
- Leggere da `subset_subscribers` la lista degli `user_code` di quel subset.
- Costruire payload OneSignal con `target_channel: "push"` + `include_aliases: { external_id: [...] }` quando la lista non è vuota; altrimenti fallback all'attuale filtro tag.
- Salvare nel `notification_log` `recipients` ed `external_id` count.

### 4. Strumenti di diagnosi nel pannello admin (`/admin/impostazioni`)
- Mostrare nella tabella "Log notifiche" una colonna **Destinatari** (valore di `recipients`) con badge rosso se 0.
- Pulsante **"Invia test al mio device"**: usa `include_aliases.external_id = [adminUserCode]` per verificare in isolamento se l'iPhone riceve realmente (separa "registrazione rotta" da "targeting rotto").
- Pulsante **"Invia a tutti i sottoscrittori (broadcast)"**: usa `included_segments: ["Subscribed Users"]` per provare un broadcast senza filtri, utile solo come test diagnostico.

### 5. Diagnostica lato utente già pronta
Il pannello "Diagnostica notifiche" su `/profilo` mostra già `optedIn`, `subscriptionId`, `subsetCode`. Aggiungo un pulsante **"Re-sincronizza notifiche"** che forza `applySubsetTag` + `pingSubscriber` + ri-`login(userCode)` su richiesta dell'utente (utile da remoto per testare un iPhone problematico).

## Dettagli tecnici

- Tabella nuova:
  ```sql
  create table public.subset_subscribers(
    user_code text primary key,
    subset_id uuid not null references public.subsets(id) on delete cascade,
    last_seen_at timestamptz not null default now()
  );
  grant select, insert, update on public.subset_subscribers to anon;
  grant all on public.subset_subscribers to service_role;
  alter table public.subset_subscribers enable row level security;
  create policy "anyone can upsert own row" on public.subset_subscribers
    for all using (true) with check (true);
  ```
  (RLS larga perché `user_code` è già il segreto di accesso anonimo, stessa logica di `feedback_responses`.)
- Server function `pingSubscriber` in `src/lib/identity.functions.ts` con `supabaseAdmin` (upsert by `user_code`).
- Nella edge function, batch da max 2000 `external_id` per chiamata (limite OneSignal).
- Mantengo invariato il filtro tag come secondo livello finché non avremo migrato tutti i device.

## Cosa NON cambio

- Schema `feedback_responses`, `notification_schedule`, `subsets`.
- Il flusso di logout / CodeEntry / UI esistenti.
- L'integrazione OneSignal SDK (resta v16 page.js).

## Verifica dopo l'implementazione

1. Apro `/profilo` su un iPhone PWA → premo "Re-sincronizza notifiche" → controllo che compaia una riga in `subset_subscribers` per quel `user_code`.
2. Da `/admin/impostazioni` → "Invia test al mio device" usando il mio userCode → la notifica deve arrivare. Se sì: il problema era il targeting per tag; se no: è registrazione OneSignal lato iOS (allora apriamo un secondo round).
3. Invio manuale al subset → in log devo vedere `Destinatari = N` con N pari al numero di righe in `subset_subscribers` per quel subset.
