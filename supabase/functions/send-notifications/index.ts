// Edge Function: invia push tramite OneSignal.
// Body supportato:
//   { subsetId, subsetCode, message?, title?, testUserCode? }
// Se `testUserCode` è valorizzato, la notifica viene indirizzata SOLO a quel
// singolo external_id (per testare un device specifico, p.es. un iPhone PWA).
// Altrimenti viene indirizzata a tutti gli iscritti del subset, preferendo
// `include_aliases.external_id` (lista da `subset_subscribers`) e cadendo sul
// filtro tag `subset_code` come fallback.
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

    const testUserCode: string | null = typeof body.testUserCode === "string" && body.testUserCode.trim()
      ? body.testUserCode.trim()
      : null;

    let subsetId: string | null = (body.subsetId as string) ?? null;
    let subsetCode: string | null = (body.subsetCode as string) ?? null;
    if (subsetId && !subsetCode) {
      const { data: sub } = await supabase.from("subsets").select("code").eq("id", subsetId).maybeSingle();
      subsetCode = (sub?.code as string | undefined) ?? null;
    }
    if (!testUserCode && (!subsetId || !subsetCode)) {
      return new Response(JSON.stringify({ error: "missing_subset" }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const appIdEnv = Deno.env.get("ONESIGNAL_APP_ID");
    const apiKeyEnv = Deno.env.get("ONESIGNAL_REST_API_KEY");
    let appId = appIdEnv ?? "";
    let apiKey = apiKeyEnv ?? "";
    if (!appId || !apiKey) {
      const { data: cfg } = await supabase
        .from("onesignal_config").select("app_id, api_key").limit(1).maybeSingle();
      appId = appId || (cfg?.app_id as string) || "";
      apiKey = apiKey || (cfg?.api_key as string) || "";
    }
    if (!appId || !apiKey) {
      return new Response(JSON.stringify({ error: "OneSignal not configured" }), {
        status: 400, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    let sched: { id: string; notification_title: string | null; notification_message: string | null } | null = null;
    if (subsetId) {
      const { data } = await supabase
        .from("notification_schedule")
        .select("id, notification_title, notification_message")
        .eq("subset_id", subsetId)
        .maybeSingle();
      sched = (data as typeof sched) ?? null;
    }
    const message = (body.message as string) || sched?.notification_message || DEFAULT_MSG;
    const title = (body.title as string) || sched?.notification_title || "Pulse";

    // Costruisci il payload OneSignal in base alla modalità.
    const basePayload: Record<string, unknown> = {
      app_id: appId,
      headings: { en: title, it: title },
      contents: { en: message, it: message },
    };

    let subscribersCount = 0;
    let mode: "test_user" | "external_ids" | "tag_fallback" = "tag_fallback";

    if (testUserCode) {
      basePayload.include_aliases = { external_id: [testUserCode] };
      basePayload.target_channel = "push";
      mode = "test_user";
    } else if (subsetId) {
      // Raccogli tutti gli external_id iscritti a questo subset.
      const { data: subs } = await supabase
        .from("subset_subscribers")
        .select("user_code")
        .eq("subset_id", subsetId);
      const ids = ((subs ?? []) as Array<{ user_code: string }>).map((r) => r.user_code).filter(Boolean);
      subscribersCount = ids.length;
      if (ids.length > 0) {
        basePayload.include_aliases = { external_id: ids.slice(0, 2000) };
        basePayload.target_channel = "push";
        mode = "external_ids";
      } else if (subsetCode) {
        basePayload.filters = [{ field: "tag", key: "subset_code", relation: "=", value: subsetCode }];
        mode = "tag_fallback";
      }
    }

    const res = await fetch("https://onesignal.com/api/v1/notifications", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Basic ${apiKey}`,
      },
      body: JSON.stringify(basePayload),
    });
    const json = await res.json().catch(() => ({}));
    const success = res.ok && Boolean((json as { id?: string })?.id);
    const recipients = (json as { recipients?: number })?.recipients ?? null;

    await supabase.from("notification_log").insert({
      status: success ? "success" : "failed",
      onesignal_response: {
        http_status: res.status,
        body: json,
        recipients,
        source: testUserCode ? "manual_test" : "manual",
        subset_id: subsetId,
        subset_code: subsetCode,
        targeting_mode: mode,
        subscribers_count: subscribersCount,
        test_user_code: testUserCode,
      },
    });

    if (!success) {
      return new Response(JSON.stringify({ error: "onesignal_error", details: json }), {
        status: 502, headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    if (sched?.id && !testUserCode) {
      await supabase.from("notification_schedule")
        .update({ last_sent_at: new Date().toISOString() })
        .eq("id", sched.id);
    }

    return new Response(JSON.stringify({ ok: true, onesignal: json, recipients, mode, subscribers: subscribersCount }), {
      headers: { ...cors, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e instanceof Error ? e.message : e) }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
