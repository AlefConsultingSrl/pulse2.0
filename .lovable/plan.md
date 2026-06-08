# Vista Calendario per Risposte

Aggiungo una nuova vista "Calendario" alla pagina `/admin/risposte`, alternabile tramite tabs in alto con le viste già esistenti.

## Struttura tabs

In cima alla pagina, sopra i filtri attuali:

```text
[ Calendario ]  [ Tabella ]  [ Analisi ]
```

- **Calendario** (nuova): calendario mensile navigabile + pannello laterale.
- **Tabella**: tutta la sezione attuale (filtri + tabella + paginazione).
- **Analisi**: la sezione "Analisi statistica" attuale.

I filtri data/utente restano nella tab Tabella (sono pensati per quella vista). Il calendario ha la sua navigazione mese per mese.

## Vista Calendario

Layout a due colonne (su desktop, stacked su mobile):

- **Sinistra — Calendario mensile**
  - Componente `Calendar` di shadcn (`src/components/ui/calendar.tsx`), `mode="single"`.
  - Header con `‹ Mese Anno ›` per navigare avanti/indietro tra i mesi.
  - Ogni giorno mostra un badge col numero di risposte ricevute (es. pallino con conteggio sotto la data) — implementato via `components.DayButton` custom o `modifiers` + `modifiersClassNames`.
  - I giorni senza risposte restano normali; quelli con risposte hanno evidenziazione (sfondo `bg-secondary/15`) + badge conteggio.
  - Click su un giorno → apre pannello laterale (Sheet) con le risposte di quel giorno.
  - Sotto il calendario: riepilogo del mese visualizzato (es. "Maggio 2026 · 42 risposte · 18 utenti unici").

- **Destra — Sheet laterale (al click su un giorno)**
  - Componente `Sheet` di shadcn (`side="right"`).
  - Header: data formattata (`lunedì 8 giugno 2026`) + conteggio risposte.
  - Lista verticale delle risposte del giorno, ordinate per ora discendente:
    - Codice utente (font mono)
    - Ora invio
    - Anteprima compatta delle risposte (prima domanda chiusa/scala + eventuale prima risposta aperta troncata)
    - Click sulla riga → espande inline tutte le domande/risposte di quella submission.
  - Stato vuoto se il giorno selezionato non ha risposte.

## Dettagli tecnici

- File modificato: `src/routes/admin.risposte.tsx`.
- Aggiungo `Tabs / TabsList / TabsTrigger / TabsContent` da `@/components/ui/tabs`.
- Aggiungo `Sheet / SheetContent / SheetHeader / SheetTitle` da `@/components/ui/sheet` (file già presente).
- Riutilizzo `Calendar` da `@/components/ui/calendar` con `pointer-events-auto`.
- Conteggio per giorno: derivato con `useMemo` da `rows`, raggruppando per `YYYY-MM-DD` in fuso `Europe/Rome` (uso `toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" })` per ottenere `YYYY-MM-DD` deterministico).
- Stato locale: `view: "calendar" | "table" | "analysis"`, `month: Date`, `selectedDay: Date | null`, `sheetOpen: boolean`.
- Nessuna nuova dipendenza, nessuna modifica al backend o alle query Supabase: si riusano gli stessi `rows` già caricati una volta sola.
- Nessuna modifica a `questions` o alla logica di filtro/export esistenti.

## Fuori scope

- Nessuna modifica alla logica notifiche / cron.
- Nessuna nuova vista oltre il calendario (lista cronologica scartata dalla selezione utente).
- Nessuna modifica al backend.
