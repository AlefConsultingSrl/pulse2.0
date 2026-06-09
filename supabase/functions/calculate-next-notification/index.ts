// Edge Function: calcola e aggiorna next_scheduled_at per un sottoinsieme.
// Body: { subsetId: string }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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

function calculateNextSlotRome(activeDays: DayName[], startHHMM: string, endHHMM: string, from: Date): Date | null {
  const activeIdx = new Set(activeDays.map((d) => DAY_INDEX[d]));
  const fp = getRomeParts(from);
  for (let offset = 0; offset < 14; offset++) {
    const probe = new Date(Date.UTC(fp.year, fp.month - 1, fp.day + offset, 12, 0, 0));
    const p = getRomeParts(probe);
    if (!activeIdx.has(p.weekday)) continue;
    const t = pickRandomRomeTime(startHHMM, endHHMM, p.year, p.month, p.day);
    if (t > from) return t;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const subsetId = (body.subsetId as string) ?? "";
    if (!subsetId) {
      return new Response(JSON.stringify({ error: "missing_subsetId" }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: schedule, error } = await supabase
      .from("notification_schedule")
      .select("*")
      .eq("subset_id", subsetId)
      .maybeSingle();
    if (error) throw error;
    if (!schedule) {
      return new Response(JSON.stringify({ error: "no_schedule" }), {
        status: 404, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const activeDays = (schedule.active_days as DayName[]) ?? [];
    const now = new Date();
    const candidate = calculateNextSlotRome(
      activeDays,
      String(schedule.time_window_start).slice(0, 5),
      String(schedule.time_window_end).slice(0, 5),
      now,
    );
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
