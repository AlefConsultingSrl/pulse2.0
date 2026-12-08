import { supabase } from "@/integrations/supabase/client";

export async function publishPulseFeedback(subsetId: string): Promise<boolean> {
  const { error } = await supabase.schema("platform").rpc("save_pulse_feedback", {
    target_subset: subsetId,
  });
  if (error) console.error("[pulse] knowledge", error.message);
  return !error;
}
