// Edge Function: orchestratore notifiche. Chiamata ogni 10 minuti da pg_cron.
// Orari di notification_schedule interpretati nel fuso Europe/Rome.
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

// Lunedì 00:00 Roma della settimana corrente, restituito come Date UTC.
function startOfWeekRome(now: Date): Date {
  const p = getRomeParts(now);
  const diff = p.weekday === 0 ? -6 : 1 - p.weekday;
  return romeWallClockToUTC(p.year, p.month, p.day + diff, 0, 0);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const log = (decision: string, extra: Record<string, unknown> = {}) =>
    console.log(JSON.stringify({ at: new Date().toISOString(), decision, ...extra }));

  try {
    const { data: schedule, error: schedErr } = await supabase
      .from("notification_schedule")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (schedErr) throw schedErr;
    if (!schedule) {
      log("no_schedule");
      return new Response(JSON.stringify({ decision: "no_schedule" }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const now = new Date();
    const activeDays = (schedule.active_days as DayName[]) ?? [];
    const winStart = String(schedule.time_window_start).slice(0, 5);
    const winEnd = String(schedule.time_window_end).slice(0, 5);

    // Caso 1: nessun next pianificato → inizializza.
    if (!schedule.next_scheduled_at) {
      const next = calculateNextSlot(activeDays, winStart, winEnd, now);
      if (!next) {
        log("init_no_slot");
        return new Response(JSON.stringify({ decision: "init_no_slot" }), {
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      await supabase.from("notification_schedule")
        .update({ next_scheduled_at: next.toISOString() }).eq("id", schedule.id);
      log("initialized", { next_scheduled_at: next.toISOString() });
      return new Response(JSON.stringify({ decision: "initialized", next_scheduled_at: next.toISOString() }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const nextAt = new Date(schedule.next_scheduled_at);

    // Caso 2: ancora nel futuro → no-op.
    if (nextAt > now) {
      log("waiting", { next_scheduled_at: nextAt.toISOString() });
      return new Response(JSON.stringify({ decision: "waiting", next_scheduled_at: nextAt.toISOString() }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Caso 3: slot scaduto. Verifica quota settimanale (settimana Roma).
    const weekStart = startOfWeekRome(now);
    const { count: sentThisWeek, error: cntErr } = await supabase
      .from("notification_log")
      .select("*", { count: "exact", head: true })
      .eq("status", "success")
      .eq("onesignal_response->>source", "scheduled")
      .gte("sent_at", weekStart.toISOString());
    if (cntErr) throw cntErr;

    const quota = schedule.frequency_per_week ?? 0;
    if ((sentThisWeek ?? 0) >= quota) {
      const nextWeekStart = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
      const next = calculateNextSlot(activeDays, winStart, winEnd, nextWeekStart);
      await supabase.from("notification_schedule")
        .update({ next_scheduled_at: next ? next.toISOString() : null }).eq("id", schedule.id);
      log("quota_reached_skip", { sentThisWeek, quota, next_scheduled_at: next?.toISOString() });
      return new Response(JSON.stringify({ decision: "quota_reached_skip", sentThisWeek, quota }), {
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Caso 4: invio push.
    const appId = Deno.env.get("ONESIGNAL_APP_ID") ?? "";
    const apiKey = Deno.env.get("ONESIGNAL_REST_API_KEY") ?? "";
    let effectiveAppId = appId, effectiveApiKey = apiKey;
    if (!effectiveAppId || !effectiveApiKey) {
      const { data: cfg } = await supabase
        .from("onesignal_config").select("app_id, api_key").limit(1).maybeSingle();
      effectiveAppId = effectiveAppId || cfg?.app_id || "";
      effectiveApiKey = effectiveApiKey || cfg?.api_key || "";
    }
    if (!effectiveAppId || !effectiveApiKey) {
      await supabase.from("notification_log").insert({
        status: "failed",
        onesignal_response: { error: "OneSignal not configured" },
      });
      log("onesignal_not_configured");
      return new Response(JSON.stringify({ decision: "onesignal_not_configured" }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    let osStatus = 0;
    let osJson: unknown = null;
    try {
      const res = await fetch("https://onesignal.com/api/v1/notifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Basic ${effectiveApiKey}`,
        },
        body: JSON.stringify({
          app_id: effectiveAppId,
          included_segments: ["Total Subscriptions"],
          headings: { en: schedule.notification_title || DEFAULT_TITLE, it: schedule.notification_title || DEFAULT_TITLE },
          contents: { en: schedule.notification_message || DEFAULT_MSG, it: schedule.notification_message || DEFAULT_MSG },
        }),
      });
      osStatus = res.status;
      osJson = await res.json().catch(() => ({}));
    } catch (e) {
      osJson = { error: String(e instanceof Error ? e.message : e) };
    }

    const success = osStatus === 200;
    await supabase.from("notification_log").insert({
      status: success ? "success" : "failed",
      onesignal_response: { http_status: osStatus, body: osJson, source: "scheduled" },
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

    log(success ? "sent" : "send_failed", { osStatus, next_scheduled_at: next?.toISOString() });
    return new Response(JSON.stringify({
      decision: success ? "sent" : "send_failed",
      osStatus,
      next_scheduled_at: next?.toISOString() ?? null,
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    console.error("cron_tick_error", e);
    return new Response(JSON.stringify({ error: String(e instanceof Error ? e.message : e) }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
