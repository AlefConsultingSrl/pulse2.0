## Situazione attuale

Ho controllato la tabella `subset_subscribers` (il registro server-side usato per targetizzare le notifiche via OneSignal `external_id`):

- **Alef Consulting Srl** (`ALEF_TEAM26`): **0 sottoscrittori registrati**.
- Legacy: 3 sottoscrittori.

Però nello storico delle risposte (`feedback_responses`) per il subset Alef risultano **4 user_code distinti** che hanno usato l'app in passato:
- `USR-0DB7B5`
- `USR-200442`
- `USR-59B57A`
- `USR-DDAD47`

Quindi sì: ho uno "storico" affidabile da cui ripopolare la lista dei sottoscrittori. Sono gli stessi codici utente che gli iPhone già installati hanno in `localStorage`, quindi anche `external_id` lato OneSignal dovrebbe combaciare.

## Piano

1. **Ripopolare `subset_subscribers` per Alef** facendo un `INSERT … ON CONFLICT DO NOTHING` con i 4 `user_code` ricavati dalle risposte storiche, associati al subset `ALEF_TEAM26`.
2. **Verifica immediata in admin**: dal pannello `/admin/impostazioni` selezionare il subset Alef e usare "Invia test al mio device" / un invio manuale; nel log delle notifiche la colonna "Destinatari" dovrà mostrare un numero > 0 e la modalità `external_ids` (non più `tag_fallback`).
3. **Auto-riparazione futura**: i prossimi accessi/aperture di `/profilo` chiamano già `pingSubscriber`, quindi il registro si manterrà aggiornato senza altre azioni.

## Cosa NON faccio

- Non tocco lo schema, le RLS o le edge function.
- Non promuovo subscription "vecchie" lato OneSignal (non esiste un concetto di subscription "scaduta" da ripromuovere: l'unica cosa mancante era la mappa `user_code → subset_id` lato nostro DB, che è proprio `subset_subscribers`).
- Se uno di quei 4 user_code non corrisponde più a un device installato (utente ha disinstallato o cambiato telefono), la notifica per lui semplicemente non avrà recapito — ma non rompe gli altri.

## Avvertenza

Ripopolo basandomi sui `user_code` che hanno risposto almeno una volta a un sondaggio Alef. Se ci sono utenti Alef che hanno installato l'app **senza mai inviare un sondaggio**, quei codici non sono ricostruibili dallo storico: per loro serve un'apertura dell'app (basta aprire `/profilo` una volta) per ripopolarsi automaticamente.
