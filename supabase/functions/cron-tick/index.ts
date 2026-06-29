// Edge Function: orchestratore notifiche. Itera tutti i sottoinsiemi.
// Per ciascuno, valuta pianificazione, invia push targettato (OneSignal tag subset_code).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const DEFAULT_MSG = "È il momento del tuo check-in Pulse 📋 Ci vogliono 2 minuti.";
const DEFAULT_TITLE = "Pulse";

type DayName = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
const DAY_INDEX: Record<DayName, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};
const TZ = "Europe/Rome";

function getRomeParts(d: Date) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    weekday: "short", hour12: false,
  });
  const map: Record<string, string> = {};
  for (const p of fmt.formatToParts(d)) if (p.type !== "literal") map[p.type] = p.value;
  const wk: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(map.year), month: Number(map.month), day: Number(map.day),
    hour: Number(map.hour === "24" ? "0" : map.hour),
    minute: Number(map.minute), second: Number(map.second),
    weekday: wk[map.weekday] ?? 0,
  };
}

function romeWallClockToUTC(y: number, m: number, d: number, h: number, mi: number): Date {
  let utc = new Date(Date.UTC(y, m - 1, d, h, mi, 0));
  for (let i = 0; i < 2; i++) {
    const p = getRomeParts(utc);
    const target = ((((y * 12 + (m - 1)) * 31 + (d - 1)) * 24 + h) * 60) + mi;
    const actual = ((((p.year * 12 + (p.month - 1)) * 31 + (p.day - 1)) * 24 + p.hour) * 60) + p.minute;
    const diff = target - actual;
    if (diff === 0) break;
    utc = new Date(utc.getTime() + diff * 60_000);
  }
  return utc;
}

function pickRandomRomeTime(startHHMM: string, endHHMM: string, y: number, m: number, d: number): Date {
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const span = Math.max(1, endMin - startMin);
  const min = startMin + Math.floor(Math.random() * span);
  return romeWallClockToUTC(y, m, d, Math.floor(min / 60), min % 60);
}

function calculateNextSlot(activeDays: DayName[], startHHMM: string, endHHMM: string, from: Date, excludeYMD?: string): Date | null {
  const activeIdx = new Set(activeDays.map((d) => DAY_INDEX[d]));
  const fp = getRomeParts(from);
  for (let offset = 0; offset < 14; offset++) {
    const probe = new Date(Date.UTC(fp.year, fp.month - 1, fp.day + offset, 12, 0, 0));
    const p = getRomeParts(probe);
    if (!activeIdx.has(p.weekday)) continue;
    const ymd = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    if (excludeYMD && ymd === excludeYMD) continue;
    const t = pickRandomRomeTime(startHHMM, endHHMM, p.year, p.month, p.day);
    if (t > from) return t;
  }
  return null;
}

function startOfWeekRome(now: Date): Date {
  const p = getRomeParts(now);
  const diff = p.weekday === 0 ? -6 : 1 - p.weekday;
  return romeWallClockToUTC(p.year, p.month, p.day + diff, 0, 0);
}

async function getOneSignalConfig(supabase: ReturnType<typeof createClient>) {
  let appId = Deno.env.get("ONESIGNAL_APP_ID") ?? "";
  let apiKey = Deno.env.get("ONESIGNAL_REST_API_KEY") ?? "";
  if (!appId || !apiKey) {
    const { data: cfg } = await supabase
      .from("onesignal_config").select("app_id, api_key").limit(1).maybeSingle();
    appId = appId || (cfg?.app_id as string) || "";
    apiKey = apiKey || (cfg?.api_key as string) || "";
  }
  return { appId, apiKey };
}

type ScheduleRow = {
  id: string;
  subset_id: string;
  active_days: DayName[];
  time_window_start: string;
  time_window_end: string;
  frequency_per_week: number;
  next_scheduled_at: string | null;
  notification_title: string;
  notification_message: string;
  subsets: { code: string } | null;
};

async function processSchedule(
  supabase: ReturnType<typeof createClient>,
  schedule: ScheduleRow,
  now: Date,
  appId: string,
  apiKey: string,
): Promise<Record<string, unknown>> {
  const subsetId = schedule.subset_id;
  const subsetCode = schedule.subsets?.code ?? "";
  const activeDays = schedule.active_days ?? [];
  const winStart = String(schedule.time_window_start).slice(0, 5);
  const winEnd = String(schedule.time_window_end).slice(0, 5);

  // Caso 1: nessun next → inizializza.
  if (!schedule.next_scheduled_at) {
    const next = calculateNextSlot(activeDays, winStart, winEnd, now);
    await supabase.from("notification_schedule")
      .update({ next_scheduled_at: next ? next.toISOString() : null })
      .eq("id", schedule.id);
    return { subsetId, subsetCode, decision: "initialized", next: next?.toISOString() ?? null };
  }

  const nextAt = new Date(schedule.next_scheduled_at);
  if (nextAt > now) return { subsetId, subsetCode, decision: "waiting", next: nextAt.toISOString() };

  // Caso 3: quota settimanale per questo subset.
  const weekStart = startOfWeekRome(now);
  const { count: sentThisWeek } = await supabase
    .from("notification_log")
    .select("*", { count: "exact", head: true })
    .eq("status", "success")
    .eq("onesignal_response->>source", "scheduled")
    .eq("onesignal_response->>subset_id", subsetId)
    .gte("sent_at", weekStart.toISOString());

  const quota = schedule.frequency_per_week ?? 0;
  if ((sentThisWeek ?? 0) >= quota) {
    const nextWeekStart = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const next = calculateNextSlot(activeDays, winStart, winEnd, nextWeekStart);
    await supabase.from("notification_schedule")
      .update({ next_scheduled_at: next ? next.toISOString() : null }).eq("id", schedule.id);
    return { subsetId, subsetCode, decision: "quota_reached_skip", sentThisWeek, quota };
  }

  // Caso 4: invio
  if (!appId || !apiKey) {
    await supabase.from("notification_log").insert({
      status: "failed",
      onesignal_response: { error: "OneSignal not configured", subset_id: subsetId, source: "scheduled" },
    });
    return { subsetId, subsetCode, decision: "onesignal_not_configured" };
  }

  // Targeting: preferisci `include_aliases.external_id` (lista subscribers).
  const { data: subs } = await supabase
    .from("subset_subscribers")
    .select("user_code")
    .eq("subset_id", subsetId);
  const ids = ((subs ?? []) as Array<{ user_code: string }>).map((r) => r.user_code).filter(Boolean);
  const payload: Record<string, unknown> = {
    app_id: appId,
    headings: { en: schedule.notification_title || DEFAULT_TITLE, it: schedule.notification_title || DEFAULT_TITLE },
    contents: { en: schedule.notification_message || DEFAULT_MSG, it: schedule.notification_message || DEFAULT_MSG },
  };
  let mode: "external_ids" | "tag_fallback" = "tag_fallback";
  if (ids.length > 0) {
    payload.include_aliases = { external_id: ids.slice(0, 2000) };
    payload.target_channel = "push";
    mode = "external_ids";
  } else {
    payload.filters = [{ field: "tag", key: "subset_code", relation: "=", value: subsetCode }];
  }

  let osStatus = 0;
  let osJson: unknown = null;
  try {
    const res = await fetch("https://onesignal.com/api/v1/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Basic ${apiKey}` },
      body: JSON.stringify(payload),
    });
    osStatus = res.status;
    osJson = await res.json().catch(() => ({}));
  } catch (e) {
    osJson = { error: String(e instanceof Error ? e.message : e) };
  }

  const success = osStatus === 200;
  const recipients = (osJson as { recipients?: number })?.recipients ?? null;
  await supabase.from("notification_log").insert({
    status: success ? "success" : "failed",
    onesignal_response: {
      http_status: osStatus, body: osJson, recipients,
      source: "scheduled", subset_id: subsetId, subset_code: subsetCode,
      targeting_mode: mode, subscribers_count: ids.length,
    },
  });

  const nowParts = getRomeParts(now);
  const todayYMD = success
    ? `${nowParts.year}-${String(nowParts.month).padStart(2, "0")}-${String(nowParts.day).padStart(2, "0")}`
    : undefined;
  const sentAfter = (sentThisWeek ?? 0) + (success ? 1 : 0);
  const fromDate = sentAfter >= quota
    ? new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000)
    : now;
  const next = calculateNextSlot(activeDays, winStart, winEnd, fromDate, todayYMD);
  const update: Record<string, string | null> = {
    next_scheduled_at: next ? next.toISOString() : null,
  };
  if (success) update.last_sent_at = now.toISOString();
  await supabase.from("notification_schedule").update(update).eq("id", schedule.id);

  return { subsetId, subsetCode, decision: success ? "sent" : "send_failed", osStatus, next: next?.toISOString() ?? null };
}

const MONTH_NAMES_IT = [
  "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno",
  "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
];

// Notifica mensile "risultati analisi": il 1° di ogni mese alle 9:00 ora di Roma,
// per ogni sottoinsieme attivo manda una push e logga in notification_log.
// Dedup per (year, month, subset_id) controllando notification_log.
async function processMonthlyResults(
  supabase: ReturnType<typeof createClient>,
  now: Date,
  appId: string,
  apiKey: string,
): Promise<Record<string, unknown>[]> {
  const p = getRomeParts(now);
  if (p.day !== 1 || p.hour !== 9) return [{ decision: "monthly_results_skip", reason: "not_window", romeDay: p.day, romeHour: p.hour }];

  // Etichetta del mese: mese precedente al mese corrente
  // (esempio: il 1° luglio -> "giugno").
  const labelMonthIdx = ((p.month - 1) - 1 + 12) % 12;
  const labelMonthName = MONTH_NAMES_IT[labelMonthIdx];
  const title = "Pulse — Risultati analisi";
  const message = `Sono usciti i risultati delle analisi del mese di ${labelMonthName}.`;

  const { data: subsets, error: subErr } = await supabase
    .from("subsets")
    .select("id, code, name");
  if (subErr) throw subErr;
  if (!subsets || subsets.length === 0) return [{ decision: "monthly_results_skip", reason: "no_subsets" }];

  // Inizio del mese di Roma in UTC, usato per dedup
  const romeMonthStartUTC = romeWallClockToUTC(p.year, p.month, 1, 0, 0);

  const results: Record<string, unknown>[] = [];
  for (const s of subsets as Array<{ id: string; code: string; name: string }>) {
    // Dedup: già inviata questo mese?
    const { count: already } = await supabase
      .from("notification_log")
      .select("*", { count: "exact", head: true })
      .eq("status", "success")
      .eq("onesignal_response->>source", "monthly_results")
      .eq("onesignal_response->>subset_id", s.id)
      .gte("sent_at", romeMonthStartUTC.toISOString());
    if ((already ?? 0) > 0) {
      results.push({ subsetId: s.id, subsetCode: s.code, decision: "monthly_results_already_sent" });
      continue;
    }

    if (!appId || !apiKey) {
      await supabase.from("notification_log").insert({
        status: "failed",
        onesignal_response: { error: "OneSignal not configured", subset_id: s.id, subset_code: s.code, source: "monthly_results" },
      });
      results.push({ subsetId: s.id, subsetCode: s.code, decision: "monthly_results_not_configured" });
      continue;
    }

    const { data: subs2 } = await supabase
      .from("subset_subscribers")
      .select("user_code")
      .eq("subset_id", s.id);
    const ids2 = ((subs2 ?? []) as Array<{ user_code: string }>).map((r) => r.user_code).filter(Boolean);
    const mPayload: Record<string, unknown> = {
      app_id: appId,
      headings: { en: title, it: title },
      contents: { en: message, it: message },
    };
    let mMode: "external_ids" | "tag_fallback" = "tag_fallback";
    if (ids2.length > 0) {
      mPayload.include_aliases = { external_id: ids2.slice(0, 2000) };
      mPayload.target_channel = "push";
      mMode = "external_ids";
    } else {
      mPayload.filters = [{ field: "tag", key: "subset_code", relation: "=", value: s.code }];
    }

    let osStatus = 0;
    let osJson: unknown = null;
    try {
      const res = await fetch("https://onesignal.com/api/v1/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Basic ${apiKey}` },
        body: JSON.stringify(mPayload),
      });
      osStatus = res.status;
      osJson = await res.json().catch(() => ({}));
    } catch (e) {
      osJson = { error: String(e instanceof Error ? e.message : e) };
    }
    const success = osStatus === 200;
    const recipients = (osJson as { recipients?: number })?.recipients ?? null;
    await supabase.from("notification_log").insert({
      status: success ? "success" : "failed",
      onesignal_response: {
        http_status: osStatus, body: osJson, recipients, source: "monthly_results",
        subset_id: s.id, subset_code: s.code, month_label: labelMonthName,
        targeting_mode: mMode, subscribers_count: ids2.length,
      },
    });
    results.push({ subsetId: s.id, subsetCode: s.code, decision: success ? "monthly_results_sent" : "monthly_results_failed", osStatus, recipients });
  }
  return results;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  try {
    const { data: schedules, error: schedErr } = await supabase
      .from("notification_schedule")
      .select("id, subset_id, active_days, time_window_start, time_window_end, frequency_per_week, next_scheduled_at, notification_title, notification_message, subsets:subsets!inner(code)");
    if (schedErr) throw schedErr;

    const { appId, apiKey } = await getOneSignalConfig(supabase);
    const now = new Date();
    const results: Record<string, unknown>[] = [];

    // Notifica mensile "risultati analisi" (1° del mese, 9:00 ora di Roma)
    try {
      const monthly = await processMonthlyResults(supabase, now, appId, apiKey);
      results.push(...monthly);
    } catch (e) {
      results.push({ decision: "monthly_results_error", error: String(e instanceof Error ? e.message : e) });
    }

    if (!schedules || schedules.length === 0) {
      results.push({ decision: "no_schedules" });
    } else {
      for (const s of schedules as unknown as ScheduleRow[]) {
        try {
          results.push(await processSchedule(supabase, s, now, appId, apiKey));
        } catch (e) {
          results.push({ subsetId: s.subset_id, decision: "error", error: String(e instanceof Error ? e.message : e) });
        }
      }
    }
    console.log(JSON.stringify({ at: now.toISOString(), results }));

    return new Response(JSON.stringify({ results }), {
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("cron_tick_error", e);
    return new Response(JSON.stringify({ error: String(e instanceof Error ? e.message : e) }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
