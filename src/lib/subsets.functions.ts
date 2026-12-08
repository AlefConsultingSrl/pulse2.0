import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type Subset = { id: string; code: string; name: string; created_at: string };

type TenantRow = { id: string; code: string; name: string; created_at: string };

const codeSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/, "Solo lettere, numeri, _ e -");

function toSubset(row: TenantRow): Subset {
  return { id: row.id, code: row.code, name: row.name, created_at: row.created_at };
}

/** Allinea la riga Pulse allo spazio Alta Studio, stesso id. I questionari nuovi vi si agganciano. */
async function mirrorSubset(row: TenantRow): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin
    .from("subsets")
    .upsert({ id: row.id, code: row.code, name: row.name }, { onConflict: "id" });
  if (error) console.error("[subsets] mirror", error.message);
}

async function callerProfile(accessToken: string): Promise<{ role: string; tenant_id: string | null } | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data.user) return null;
  const { data: profile, error: profileError } = await supabaseAdmin
    .schema("platform")
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  return profile;
}

/** Risolve il codice dello spazio Alta Studio. Usato da chi risponde in anonimo. */
export const resolveSubsetByCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ code: codeSchema }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .schema("platform")
      .from("tenants")
      .select("id, code, name, created_at")
      .ilike("code", data.code);
    if (error) throw new Error(error.message);
    const row = (rows ?? [])[0] as TenantRow | undefined;
    if (!row) return null;
    await mirrorSubset(row);
    return toSubset(row);
  });

/** Spazi visibili a chi ha aperto Pulse da Alta Studio. */
export const listSubsets = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ accessToken: z.string().min(10) }).parse(data))
  .handler(async ({ data }) => {
    const profile = await callerProfile(data.accessToken);
    if (!profile || profile.role === "user") return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .schema("platform")
      .from("tenants")
      .select("id, code, name, created_at")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const tenants = (rows ?? []) as TenantRow[];
    const visible =
      profile.role === "super_admin"
        ? tenants
        : tenants.filter((row) => row.id === profile.tenant_id);
    await Promise.all(visible.map((row) => mirrorSubset(row)));
    return visible.map(toSubset);
  });
