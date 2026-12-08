import { supabase } from "@/integrations/supabase/client";
import { readLaunchSession } from "@/lib/studio-handoff";

let pending: Promise<void> | null = null;

export function consumeStudioLaunch(): Promise<void> {
  if (pending) return pending;
  pending = applyLaunchSession();
  return pending;
}

async function applyLaunchSession(): Promise<void> {
  if (typeof window === "undefined") return;
  const launched = readLaunchSession(window.location.hash);
  if (!launched) return;
  const { error } = await supabase.auth.setSession(launched);
  if (error) return;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}
