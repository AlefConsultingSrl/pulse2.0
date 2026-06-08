// Edge Function: orchestratore notifiche.
// Chiamata ogni 10 minuti da pg_cron.
// Logica:
// 1. Legge notification_schedule.
// 2. Se next_scheduled_at è NULL → calcola e esce.
// 3. Se next_scheduled_at è nel futuro → esce (no-op).
// 4. Se next_scheduled_at è nel passato:
//    a. Verifica frequency_per_week: conta righe in notification_log con
//       status='success' tra lunedì 00:00 e domenica 23:59:59 della settimana corrente.
//       Se >= frequency_per_week → skip + ricalcola (no spam).
//    b. Altrimenti invia push via OneSignal.
//    c. Logga sempre in notification_log (success/failed + risposta raw).
//    d. Aggiorna last_sent_at (se success) e ricalcola next_scheduled_at.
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

function pickRandomTime(startHHMM: string, endHHMM: string, baseDate: Date): Date {
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const min = startMin + Math.floor(Math.random() * Math.max(1, endMin - startMin));
  const d = new Date(baseDate);
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d;
}

function calculateNextSlot(
  activeDays: DayName[],
  startHHMM: string,
  endHHMM: string,
  from: Date,
): Date | null {
  const activeIdx = new Set(activeDays.map((d) => DAY_INDEX[d]));
  for (let offset = 0; offset < 14; offset++) {
    const day = new Date(from);
    day.setDate(from.getDate() + offset);
    if (!activeIdx.has(day.getDay())) continue;
    const t = pickRandomTime(startHHMM, endHHMM, day);
    if (t > from) return t;
  }
  return null;
}

// Lunedì 00:00 della settimana corrente (locale UTC, sufficiente per conteggio rolling).
function startOfWeek(now: Date): Date {
  const d = new Date(now);
  const day = d.getUTCDay(); // 0=dom, 1=lun
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  d.setUTCHours(0, 0, 0, 0);
  return d;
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

    // Caso 1: nessun next pianificato → inizializza.
    if (!schedule.next_scheduled_at) {
      const next = calculateNextSlot(activeDays, schedule.time_window_start, schedule.time_window_end, now);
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

    // Caso 3: slot scaduto. Verifica quota settimanale.
    const weekStart = startOfWeek(now);
    const { count: sentThisWeek, error: cntErr } = await supabase
      .from("notification_log")
      .select("*", { count: "exact", head: true })
      .eq("status", "success")
      .gte("sent_at", weekStart.toISOString());
    if (cntErr) throw cntErr;

    const quota = schedule.frequency_per_week ?? 0;
    if ((sentThisWeek ?? 0) >= quota) {
      // Quota raggiunta → ricalcola dopo la fine della settimana corrente.
      const nextWeekStart = new Date(weekStart);
      nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + 7);
      const next = calculateNextSlot(activeDays, schedule.time_window_start, schedule.time_window_end, nextWeekStart);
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
      onesignal_response: { http_status: osStatus, body: osJson },
    });

    // Aggiorna schedule: last_sent_at solo se success, ricalcola sempre.
    const next = calculateNextSlot(activeDays, schedule.time_window_start, schedule.time_window_end, now);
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
