// Helpers per il calcolo degli slot notifiche nel fuso Europe/Rome.
// Le colonne time_window_start/end di notification_schedule sono
// `time without time zone` e si interpretano come ora di Roma.
// active_days usa nomi di giorni (monday..sunday) in fuso Roma.

export type DayName = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

const DAY_INDEX: Record<DayName, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};

const TZ = "Europe/Rome";

// Estrae componenti year/month/day/hour/minute/second/weekday di una Date UTC visti nel fuso Roma.
function getRomeParts(d: Date) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    weekday: "short", hour12: false,
  });
  const parts = fmt.formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) if (p.type !== "literal") map[p.type] = p.value;
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour === "24" ? "0" : map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: weekdayMap[map.weekday] ?? 0,
  };
}

// Costruisce un Date UTC che corrisponde a Y-M-D h:m:s ora di Roma.
// Gestisce DST iterando 2 volte (approssimazione → correzione con offset effettivo).
function romeWallClockToUTC(year: number, month: number, day: number, hour: number, minute: number): Date {
  // Prima stima: tratta i componenti come UTC.
  let utc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  // Calcola di quanto i parti Roma differiscono dal target e correggi.
  for (let i = 0; i < 2; i++) {
    const p = getRomeParts(utc);
    const targetMin = ((((year * 12 + (month - 1)) * 31 + (day - 1)) * 24 + hour) * 60) + minute;
    const actualMin = ((((p.year * 12 + (p.month - 1)) * 31 + (p.day - 1)) * 24 + p.hour) * 60) + p.minute;
    const diffMin = targetMin - actualMin;
    if (diffMin === 0) break;
    utc = new Date(utc.getTime() + diffMin * 60_000);
  }
  return utc;
}

// Day-of-week 0..6 (dom..sab) nel fuso Roma per una Date UTC.
export function getRomeDayOfWeek(d: Date): number {
  return getRomeParts(d).weekday;
}

// Sceglie un istante UTC casuale tra startHHMM e endHHMM (ora Roma) del giorno civile Roma
// indicato dai componenti (year, month, day).
function pickRandomRomeTime(
  startHHMM: string, endHHMM: string,
  year: number, month: number, day: number,
): Date {
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const span = Math.max(1, endMin - startMin);
  const min = startMin + Math.floor(Math.random() * span);
  return romeWallClockToUTC(year, month, day, Math.floor(min / 60), min % 60);
}

// Cerca nei prossimi 14 giorni Roma il primo slot valido > from.
export function calculateNextSlotRome(
  activeDays: DayName[],
  startHHMM: string,
  endHHMM: string,
  from: Date,
): Date | null {
  const activeIdx = new Set(activeDays.map((d) => DAY_INDEX[d]));
  const fromParts = getRomeParts(from);
  for (let offset = 0; offset < 14; offset++) {
    // Calcola Y-M-D Roma a `offset` giorni da `from` usando un punto a mezzogiorno per evitare bordi DST.
    const probe = new Date(Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day + offset, 12, 0, 0));
    const p = getRomeParts(probe);
    if (!activeIdx.has(p.weekday)) continue;
    const t = pickRandomRomeTime(startHHMM, endHHMM, p.year, p.month, p.day);
    if (t > from) return t;
  }
  return null;
}

// Lunedì 00:00 ora Roma della settimana corrente (di `now`), restituito come Date UTC.
export function startOfWeekRome(now: Date): Date {
  const p = getRomeParts(now);
  // p.weekday: 0=dom, 1=lun, ..., 6=sab. Vogliamo lunedì.
  const diff = p.weekday === 0 ? -6 : 1 - p.weekday;
  return romeWallClockToUTC(p.year, p.month, p.day + diff, 0, 0);
}
