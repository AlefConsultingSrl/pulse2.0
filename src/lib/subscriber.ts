// Tiene allineata la tabella server `subset_subscribers` con la coppia
// (user_code, subset_id) salvata in localStorage. Usato per indirizzare le
// notifiche push per `external_id` quando i tag OneSignal non sono affidabili
// (es. iPhone PWA installate prima di aver impostato il tag subset_code).
import { supabase } from "@/integrations/supabase/client";
import { getUserCode, getUserSubset } from "@/lib/user-identity";

export async function pingSubscriber(): Promise<boolean> {
  try {
    const userCode = getUserCode();
    const subset = getUserSubset();
    if (!userCode || !subset?.id) return false;
    const { error } = await supabase
      .from("subset_subscribers" as never)
      .upsert(
        { user_code: userCode, subset_id: subset.id, last_seen_at: new Date().toISOString() } as never,
        { onConflict: "user_code" } as never,
      );
    if (error) {
      console.warn("[subscriber] upsert error", error);
      return false;
    }
    return true;
  } catch (e) {
    console.warn("[subscriber] error", e);
    return false;
  }
}
