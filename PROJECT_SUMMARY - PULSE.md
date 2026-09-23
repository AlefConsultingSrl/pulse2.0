# Pulse — Summary funzionale

**Pulse** è una PWA per la raccolta periodica di feedback interni. I partecipanti compilano un check-in anonimo di pochi minuti; gli amministratori gestiscono questionari, notifiche e analisi per gruppo.

Destinatari: team interni (es. Alef Consulting). Operatori: referenti di team e super admin di piattaforma.

---

## Cosa fa

Risolve il bisogno di ascoltare il clima interno in modo continuo, senza account utente e senza sondaggi one-shot.

- I partecipanti entrano con un **codice di accesso** del proprio gruppo.
- Compilano il **questionario attivo** quando è disponibile.
- Ricevono **promemoria push** per il check-in e, a inizio mese, un avviso sui risultati.
- Gli admin vedono **KPI, trend e risposte** per sottoinsieme, con export e pianificazione automatica.

Identità utente: codice anonimo locale (`USR-XXXXXX`) + codice gruppo. Nessun login per i partecipanti.

---

## Funzionalità per i partecipanti

### Accesso al gruppo
All’apertura, se manca il gruppo, l’app chiede il **codice di accesso**. Il codice identifica il **sottoinsieme** (gruppo attivo). Viene generato o ripreso un **codice anonimo** sul device.

### Questionario
Wizard domanda per domanda sul questionario attivo del gruppo.

- **Scala** (2–10 step, etichette min/max)
- **Chiusa** (scelta singola)
- **Aperta** (testo libero, opzionale)

Scale e chiuse avanzano dopo la selezione. All’invio: conferma e messaggio di ringraziamento. Le risposte restano anonime e salvano lo snapshot del testo domanda (leggibile anche se il questionario cambia).

Se non c’è un questionario attivo, l’utente vede che arriverà una notifica.

### I miei feedback
Storico personale: elenco cronologico, dettaglio domande/risposte, grafico trend mensile e export CSV dei propri dati.

### Profilo
- Codice anonimo (copiabile)
- Alias solo locale, mai inviato al server
- Toggle notifiche push
- Gruppo attivo e uscita per inserire un altro codice (anonimo e storico restano sul device)
- Re-sincronizzazione e diagnostica notifiche (utile su iOS/PWA)

### App installabile
Banner e pulsante di installazione. Su iPhone le push richiedono **Aggiungi alla schermata Home**.

---

## Funzionalità per gli admin

Accesso da `/admin/login` (email e password).

| Ruolo | Ambito |
|--------|--------|
| **Super admin** | Tutti i sottoinsiemi; crea/elimina gruppi; gestisce altri admin |
| **Sub admin** | Solo il sottoinsieme assegnato |

Il primo admin che accede, se la tabella è vuota, diventa super admin. Sessione con timeout dopo 8 ore di inattività.

### Dashboard
KPI (feedback totali, device unici, ultimo feedback, prossima notifica), trend ultimi 30 giorni, analisi per domanda del questionario attivo.

### Setup questionario
Un questionario attivo per sottoinsieme. CRUD domande con drag-and-drop, tipi scala/chiusa/aperta, **freeze** (domanda ritirata dalla somministrazione ma conservata in storico).

### Risposte
Tabella filtrabile (utente, date), ordinamento, paginazione, export CSV/Excel, eliminazione singola.

Analisi: medie mensili pesate per utente, filtro **risposte dovute dalle notifiche** (un sondaggio per utente nei giorni con notifica inviata), confronto per mese.

### Impostazioni
- **Cron automatico**: stato, prossima notifica, quota settimanale, invio immediato o test sul proprio device
- **Pianificazione**: 1–7 notifiche/settimana, giorni, finestra oraria, titolo e testo push
- **Log** degli ultimi invii
- **Credenziali OneSignal** e test connessione
- **Reset dati** del sottoinsieme (feedback e schedule; domande intatte)
- Solo super admin: anagrafica sottoinsiemi e amministratori

---

## Concetti di dominio

| Concetto | Ruolo |
|----------|--------|
| **Sottoinsieme / Gruppo** | Team isolato: questionario, schedule, risposte e iscritti propri |
| **Codice di accesso** | Chiave del gruppo per i partecipanti |
| **Codice anonimo** | ID device, non un account |
| **Questionario attivo** | Uno per sottoinsieme |
| **Feedback** | Invio di risposte, con testo domanda denormalizzato |
| **Freeze** | Domanda non più somministrata, storico conservato |
| **Pianificazione notifiche** | Frequenza, giorni, fascia oraria, testi |
| **Iscritto** | Device associato a un sottoinsieme per il targeting push |

Un device è associato a un solo sottoinsieme alla volta. Cambiare codice gruppo aggiorna l’associazione.

---

## Notifiche

Promemoria di check-in via OneSignal, mirati al gruppo (preferenza per codice anonimo; fallback sul tag di gruppo).

| Tipo | Quando |
|------|--------|
| Programmato | Secondo frequenza, giorni e finestra oraria (fuso Europe/Rome) |
| Manuale | Invio immediato dall’admin |
| Test | Solo sul device dell’admin |
| Risultati mensili | 1° del mese alle 9:00 — avviso sui risultati del mese precedente |

Quota settimanale: non si superano le notifiche programmate impostate. Il cron gira a intervalli regolari e può essere messo in pausa.

---

## Flussi principali

```
Partecipante          Admin
────────────          ─────
Codice gruppo    →    Crea sottoinsieme e questionario
Check-in         →    Dashboard e analisi
Storico/export   →    Export CSV/Excel
Push opt-in      ←    Pianifica e invia notifiche
Cambio gruppo    →    Gestisce admin e reset dati
```

---

## Stack e architettura

App **TypeScript** su **TanStack Start** (React 19 + Vite): routing file-based, SSR e deploy su **Cloudflare**. UI con **Tailwind 4** e componenti **Radix/shadcn**. Dati e grafici via **TanStack Query** e Recharts.

Backend **Supabase**: Postgres, Auth solo per gli admin, RLS per isolare anonimi e ruoli, Edge Functions per gli invii push, **pg_cron** per lo scheduler. Push con **OneSignal**. PWA (manifest + service worker minimale).

Scelte principali:

- **Due mondi di identità**: partecipanti anonimi (localStorage + RLS insert/read limitati); admin autenticati con RBAC super/sub e scope per sottoinsieme.
- **Multi-tenant per sottoinsieme**: questionario, schedule, risposte e subscriber isolati per gruppo.
- **Questionario e risposte in JSONB**: schema flessibile; le risposte denormalizzano il testo domanda per non perdere lo storico.
- **Push orchestrato lato server**: targeting per `user_code`, fallback sul tag di gruppo; cron ogni 10 minuti, quota settimanale, fuso Europe/Rome.

---

## In una frase

Pulse è l’app di **check-in interno anonimo**: i team entrano con un codice, compilano un questionario periodico, ricevono promemoria push; gli admin monitorano trend e risposte per sottoinsieme, con export e pianificazione automatica.
