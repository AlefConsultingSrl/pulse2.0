// Edge Function: invia push tramite OneSignal.
// Body: { subsetId: string, subsetCode: string, message?: string, title?: string }
// Aggiorna last_sent_at sul sottoinsieme indicato.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const DEFAULT_MSG = "È il momento del tuo check-in Pulse 📋 Ci vogliono 2 minuti.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    let subsetId: string | null = (body.subsetId as string) ?? null;
    let subsetCode: string | null = (body.subsetCode as string) ?? null;
    if (subsetId && !subsetCode) {
      const { data: sub } = await supabase.from("subsets").select("code").eq("id", subsetId).maybeSingle();
      subsetCode = sub?.code ?? null;
    }
    if (!subsetId || !subsetCode) {
      return new Response(JSON.stringify({ error: "missing_subset" }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    // Config OneSignal: secret env, fallback su tabella.
    const appIdEnv = Deno.env.get("ONESIGNAL_APP_ID");
    const apiKeyEnv = Deno.env.get("ONESIGNAL_REST_API_KEY");
    let appId = appIdEnv ?? "";
    let apiKey = apiKeyEnv ?? "";
    if (!appId || !apiKey) {
      const { data: cfg } = await supabase
        .from("onesignal_config").select("app_id, api_key").limit(1).maybeSingle();
      appId = appId || cfg?.app_id || "";
      apiKey = apiKey || cfg?.api_key || "";
    }
    if (!appId || !apiKey) {
      return new Response(JSON.stringify({ error: "OneSignal not configured" }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const { data: sched } = await supabase
      .from("notification_schedule")
      .select("id, notification_title, notification_message")
      .eq("subset_id", subsetId)
      .maybeSingle();
    const message = (body.message as string) || sched?.notification_message || DEFAULT_MSG;
    const title = (body.title as string) || sched?.notification_title || "Pulse";

    // Targeting: utenti con tag subset_code == <code>.
    const res = await fetch("https://onesignal.com/api/v1/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Basic ${apiKey}`,
      },
      body: JSON.stringify({
        app_id: appId,
        filters: [{ field: "tag", key: "subset_code", relation: "=", value: subsetCode }],
        headings: { en: title, it: title },
        contents: { en: message, it: message },
      }),
    });
    const json = await res.json().catch(() => ({}));
    const success = res.ok && Boolean(json?.id);

    const success = res.ok && Boolean(json?.id);
    const recipients = (json as any)?.recipients ?? null;

    await supabase.from("notification_log").insert({
      status: success ? "success" : "failed",
      onesignal_response: { http_status: res.status, body: json, recipients, source: "manual", subset_id: subsetId, subset_code: subsetCode },
    });

    if (!success) {
      return new Response(JSON.stringify({ error: "onesignal_error", details: json }), {
        status: 502, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    if (sched?.id) {
      await supabase.from("notification_schedule")
        .update({ last_sent_at: new Date().toISOString() })
        .eq("id", sched.id);
    }

    return new Response(JSON.stringify({ ok: true, onesignal: json }), {
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e instanceof Error ? e.message : e) }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
