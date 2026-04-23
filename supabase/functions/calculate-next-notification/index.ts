// Edge Function: calcola e aggiorna next_scheduled_at in notification_schedule.
// Input: nessuno (legge la riga corrente di schedule).
// Output: { next_scheduled_at }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: schedule, error } = await supabase
      .from("notification_schedule")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!schedule) {
      return new Response(JSON.stringify({ error: "no_schedule" }), {
        status: 404, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const activeDays = (schedule.active_days as DayName[]) ?? [];
    const activeIdx = new Set(activeDays.map((d) => DAY_INDEX[d]));
    const now = new Date();

    // Cerca nei prossimi 14 giorni il prossimo slot valido.
    let candidate: Date | null = null;
    for (let offset = 0; offset < 14; offset++) {
      const day = new Date(now);
      day.setDate(now.getDate() + offset);
      if (!activeIdx.has(day.getDay())) continue;
      const t = pickRandomTime(schedule.time_window_start, schedule.time_window_end, day);
      if (t > now) { candidate = t; break; }
    }
    if (!candidate) {
      return new Response(JSON.stringify({ error: "no_valid_slot" }), {
        status: 422, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const { error: updErr } = await supabase
      .from("notification_schedule")
      .update({ next_scheduled_at: candidate.toISOString() })
      .eq("id", schedule.id);
    if (updErr) throw updErr;

    return new Response(JSON.stringify({ next_scheduled_at: candidate.toISOString() }), {
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e instanceof Error ? e.message : e) }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
