## Problema: notifiche push non arrivano su iOS

Su iOS le Web Push hanno requisiti molto più stringenti rispetto ad Android/desktop. Ecco le cause più probabili, in ordine di probabilità, e cosa propongo di verificare/sistemare.

### 1. L'app non è installata come PWA sulla Home (causa #1 su iOS)
Su iOS (Safari 16.4+), le **Web Push funzionano SOLO se l'app è stata aggiunta alla schermata Home** ("Aggiungi a Home") e aperta da quell'icona. In Safari normale il toggle può apparire attivo ma **nessuna notifica verrà mai consegnata**.

**Verifica**: chiedere all'utente se ha aperto Pulse dall'icona sulla Home o dal browser Safari. Se da Safari → spiegare la procedura "Condividi → Aggiungi a Home", poi riattivare le notifiche dall'app installata.

**Azione proposta**: aggiungere in `/profilo` (o un banner dedicato) un rilevamento iOS + `display-mode: standalone` che, se l'utente è su iOS Safari non-installato, mostra istruzioni esplicite invece del semplice toggle.

### 2. iOS 16.4+ richiesto
Su iPhone con iOS < 16.4 le Web Push non esistono proprio. Verificare la versione iOS del dispositivo.

### 3. Focus / Non disturbare / Concentrazione programmata
iOS silenzia le notifiche PWA in base a modalità Focus, Sonno, Non disturbare, riepilogo programmato. La notifica può arrivare ma non essere mostrata/sonora. Verificare:
- Impostazioni → Notifiche → (icona PWA Pulse) → "Consenti notifiche", suoni, badge, banner attivi
- Modalità Concentrazione disattiva o Pulse in whitelist
- "Riepilogo programmato" non in coda

### 4. Permesso "provvisorio" o revocato lato OS
Anche con il toggle in-app spuntato, il permesso a livello browser/OS può essere `denied` o mai concesso davvero. OneSignal `optIn()` può risultare `optedIn=true` lato SDK ma `Notification.permission !== 'granted'`.

**Azione proposta**: in `setPushOptIn` loggare anche `Notification.permission` e l'`id` della subscription; mostrare un avviso in UI se `optedIn=true` ma `permission!=='granted'`.

### 5. Subscription/player non registrato su OneSignal
La push parte da OneSignal solo se esiste un *player id* taggato con `subset_code` corretto. Possibili cause:
- l'utente ha attivato il toggle PRIMA di aver impostato il `subset` → il tag non è mai stato applicato
- `safeLogin` fallisce silenziosamente su iOS standalone (SW non ancora attivo)
- il device è stato considerato "unsubscribed" da OneSignal per inattività

**Verifica diagnostica**: nella OneSignal Dashboard (lato admin), filtrare per l'utente iOS e controllare se esiste un Subscription record con `subset_code` valorizzato e stato "Subscribed". Se manca → il problema è in fase di registrazione, non di invio.

### 6. Targeting per tag che esclude il device
Il `cron-tick` invia con `filters: [{tag: "subset_code", relation:"=", value: subsetCode}]`. Se il device iOS non ha quel tag (vedi punto 5), OneSignal risponde 200 OK ma `recipients: 0` → nei log appare "success" ma nessuno riceve.

**Azione proposta**: nel log salvare anche `osJson.recipients` e `osJson.external_id`/`include_aliases` count, così in `/admin/impostazioni` si vede subito se una notifica "success" aveva 0 destinatari.

### 7. Service Worker non aggiornato
`/OneSignalSDKWorker.js` deve essere servito dalla root e accessibile. Su iOS standalone, se è stato installato un SW vecchio, le push silenziano. Forzare un re-register può aiutare.

---

### Cosa propongo come prossimi passi (in ordine)

1. **Diagnostica** (no code): chiedere all'utente iOS che lamenta il problema:
   - versione iOS
   - se ha aperto Pulse dall'icona Home o da Safari
   - screenshot di Impostazioni iOS → Notifiche → Pulse
2. **Migliorare la diagnostica in-app**: in `src/lib/onesignal.ts` esporre `Notification.permission`, `subscription.id`, `optedIn` in una piccola sezione debug del profilo; in `cron-tick` salvare `recipients` nel log.
3. **UX iOS dedicata**: rilevare iOS Safari non-standalone e mostrare istruzioni "Aggiungi a Home" invece del toggle inutile.
4. Dopo aver capito quale dei 7 punti è il colpevole, applicare il fix mirato.

Vuoi che proceda con i punti 2 e 3 (diagnostica in-app + banner iOS-installa-prima)? Oppure preferisci prima raccogliere le info diagnostiche dall'utente coinvolto?