## Obiettivo
Lasciare in `/admin/setup` solo il blocco **Domande** del questionario. Tutto il resto (attualmente solo la sezione **Notifiche**) viene rimosso da Setup, perché la pianificazione notifiche è già presente — in versione più completa e persistita su DB — in `/admin/impostazioni`.

## Modifiche

### `src/routes/admin.setup.tsx`
- Rimuovere la sezione `{/* Notifiche */}` (l'intero `<section>` legato a `schedule`, righe ~245–334).
- Rimuovere lo stato e la logica non più usati:
  - `schedule`, `setSchedule`, `notifMessage`, `setNotifMessage`, `savingS`, `setSavingS`
  - la query parallela `notification_schedule` dentro `useEffect` (lasciare solo quella su `questionnaires`)
  - la funzione `saveSchedule`
- Aggiornare il sottotitolo della pagina: da *"Domande, ordine, freeze e configurazione notifiche."* a *"Domande, ordine e freeze."*
- Rimuovere import non più usati (`DAYS`, eventuali icone non più referenziate).

### `src/routes/admin.impostazioni.tsx`
Nessuna modifica: contiene già tutto (stato cron, pianificazione completa con titolo/testo notifica, invio manuale, ricalcolo, log, OneSignal, reset dati).

### Navigazione
Nessuna modifica a `AdminShell` / route tree: le voci di menu "Setup" e "Impostazioni" restano invariate.

## Risultato
- `/admin/setup` → solo gestione domande (drag & drop, freeze, modale editor, salvataggio questionario).
- `/admin/impostazioni` → unica fonte per cron, pianificazione, testo notifica, invio manuale, log, OneSignal e reset.