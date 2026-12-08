import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type PlatformRole = "super_admin" | "sub_admin" | "user";

export type AdminInfo = {
  role: PlatformRole;
  isSuper: boolean;
  allowedSubsetIds: string[] | null;
};

async function verifyCaller(accessToken: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data.user) return null;
  return data.user;
}

async function subsetIdsForTenant(tenantId: string | null): Promise<string[]> {
  if (!tenantId) return [];
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: tenant } = await supabaseAdmin
    .schema("platform")
    .from("tenants")
    .select("code")
    .eq("id", tenantId)
    .maybeSingle();
  const { data: subsets, error } = await supabaseAdmin.from("subsets").select("id, code");
  if (error) throw new Error(error.message);
  const code = tenant?.code?.toLowerCase() ?? null;
  const match = (subsets ?? []).find(
    (row) => row.id === tenantId || (code !== null && row.code.toLowerCase() === code),
  );
  return match ? [match.id] : [];
}

export const getMyAdminInfo = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ accessToken: z.string().min(10) }).parse(d))
  .handler(async ({ data }): Promise<AdminInfo | null> => {
    const user = await verifyCaller(data.accessToken);
    if (!user) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error } = await supabaseAdmin
      .schema("platform")
      .from("profiles")
      .select("role, tenant_id")
      .eq("id", user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!profile || profile.role === "user") {
      return { role: "user", isSuper: false, allowedSubsetIds: [] };
    }
    if (profile.role === "super_admin") {
      return { role: "super_admin", isSuper: true, allowedSubsetIds: null };
    }
    return {
      role: "sub_admin",
      isSuper: false,
      allowedSubsetIds: await subsetIdsForTenant(profile.tenant_id),
    };
  });
