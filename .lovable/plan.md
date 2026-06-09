# Sottoinsiemi (multi-tenant via codice)

Introduco un'entità `subsets`: ogni sottoinsieme ha un codice univoco, un nome, propri questionari, propria pianificazione notifiche e proprie risposte. Gli utenti inseriscono il codice al primo accesso; gli admin scelgono un sottoinsieme da gestire (e possono crearne di nuovi).

## 1. Database

Nuova tabella `subsets`:
- `id uuid pk`
- `code text unique` (es. "TEAM-A", normalizzato uppercase)
- `name text`
- `created_at timestamptz`

Aggiungo `subset_id uuid not null references subsets(id) on delete cascade` a:
- `questionnaires`
- `notification_schedule` (ora una riga per sottoinsieme; rimuovo il vincolo "una sola schedule")
- `feedback_responses`

Indici su `subset_id` per tutte e tre.

RLS:
- `subsets`: select pubblico (serve per validare il codice), insert/update solo authenticated.
- Gli altri filtri di RLS restano coerenti con quelli attuali.

**Dati esistenti**: creo un sottoinsieme "Legacy" con codice `LEGACY` e ci riassegno i record esistenti, così la migrazione non rompe nulla. Gli utenti però vedranno comunque la schermata di inserimento codice (localStorage svuotato del subset).

## 2. Identità utente

- Aggiungo `pulse:subset_code` e `pulse:subset_id` in localStorage (oltre al `user_code` già presente).
- Nuova route `/`: se subset mancante → schermata "Inserisci codice"; altrimenti carica il questionario attivo **di quel sottoinsieme**.
- Server function pubblica `resolveSubsetByCode({ code })` → ritorna `{ id, name }` o errore.
- `getMyFeedback` accetta anche `subsetId` per filtrare.
- Submit feedback include `subset_id`.

## 3. Admin

- Nuovo contesto `AdminSubsetContext` (selezione persistita in localStorage `pulse:admin_subset_id`).
- In `AdminShell` aggiungo un selettore in alto: dropdown con tutti i sottoinsiemi + bottone "Nuovo sottoinsieme" (apre dialog con campi code + name).
- Se non c'è selezione, redirect a una schermata di scelta sottoinsieme.
- Pagine admin filtrate per il sottoinsieme attivo:
  - `admin.setup`: blocco domande del sottoinsieme.
  - `admin.dashboard`, `admin.risposte`: stats/risposte filtrate.
  - `admin.impostazioni`: pianificazione notifiche del sottoinsieme + sezione "Sottoinsiemi" (lista con codici, crea, rinomina, elimina).

## 4. Notifiche

- `send-notifications` e `cron-tick` iterano su tutti i sottoinsiemi con schedule attiva (non più una sola riga).
- `calculate-next-notification` riceve `subset_id`.

## 5. File toccati

**Nuovi**
- `src/lib/subsets.functions.ts` (resolveSubsetByCode, listSubsets, createSubset, updateSubset, deleteSubset)
- `src/components/admin/AdminSubsetContext.tsx`
- `src/components/admin/SubsetSelector.tsx`
- `src/components/CodeEntry.tsx` (schermata inserimento codice utente)

**Modificati**
- `src/routes/index.tsx` (gate codice)
- `src/routes/storico.tsx`
- `src/routes/admin.*` (tutte le pagine: filtro per subset)
- `src/components/admin/AdminShell.tsx` (selettore)
- `src/lib/storico.functions.ts`, `src/lib/user-identity.ts`
- `supabase/functions/cron-tick/index.ts`, `send-notifications/index.ts`, `calculate-next-notification/index.ts`

## 6. Ordine di esecuzione

1. Migrazione DB (richiede approvazione utente).
2. Server functions sottoinsiemi.
3. Schermata codice utente + integrazione storico/submit.
4. Selettore admin + filtri su tutte le pagine admin.
5. Adattamento edge functions notifiche.

Procedo con la migrazione DB come primo passo?
