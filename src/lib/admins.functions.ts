import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type AdminInfo =
  | { isSuper: true; allowedSubsetIds: null /* all */ }
  | { isSuper: false; allowedSubsetIds: string[] };

export type AdminMember = {
  user_id: string;
  email: string | null;
  role: "super" | "sub";
  subset_id: string | null;
  subset_code: string | null;
  subset_name: string | null;
  created_at: string;
};

// Verifica il token del chiamante e restituisce l'utente auth, o null.
async function verifyCaller(accessToken: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
  if (error || !data.user) return null;
  return data.user;
}

// Garantisce che l'utente corrente sia in admin_members.
// Se non c'è ancora NESSUN admin nel sistema, lo promuove a super (bootstrap).
async function ensureAdminRow(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing } = await supabaseAdmin
    .from("admin_members")
    .select("user_id, role, subset_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing) return existing as { user_id: string; role: "super" | "sub"; subset_id: string | null };

  // Bootstrap: se non esistono admin, promuovi questo a super.
  const { count } = await supabaseAdmin
    .from("admin_members")
    .select("*", { count: "exact", head: true });
  if ((count ?? 0) === 0) {
    const { data: inserted, error } = await supabaseAdmin
      .from("admin_members")
      .insert({ user_id: userId, role: "super", subset_id: null })
      .select("user_id, role, subset_id")
      .single();
    if (error) throw new Error(error.message);
    return inserted as { user_id: string; role: "super" | "sub"; subset_id: string | null };
  }
  return null;
}

/** Restituisce ruolo e sottoinsiemi permessi dell'admin loggato. */
export const getMyAdminInfo = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ accessToken: z.string().min(10) }).parse(d))
  .handler(async ({ data }): Promise<AdminInfo | null> => {
    const user = await verifyCaller(data.accessToken);
    if (!user) return null;
    const row = await ensureAdminRow(user.id);
    if (!row) return { isSuper: false, allowedSubsetIds: [] };
    if (row.role === "super") return { isSuper: true, allowedSubsetIds: null };
    return { isSuper: false, allowedSubsetIds: row.subset_id ? [row.subset_id] : [] };
  });

/** Elenco completo degli admin. Solo super. */
export const listAdmins = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ accessToken: z.string().min(10) }).parse(d))
  .handler(async ({ data }): Promise<AdminMember[]> => {
    const user = await verifyCaller(data.accessToken);
    if (!user) throw new Error("Non autenticato.");
    const row = await ensureAdminRow(user.id);
    if (!row || row.role !== "super") throw new Error("Solo super admin.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("admin_members")
      .select("user_id, role, subset_id, created_at, subsets(code, name)")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);

    // Recupera email da auth.users
    const ids = (rows ?? []).map((r) => r.user_id);
    const emails = new Map<string, string | null>();
    // Recupero pagine — per pochi admin va bene
    const { data: usersPage } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
    for (const u of usersPage?.users ?? []) {
      if (ids.includes(u.id)) emails.set(u.id, u.email ?? null);
    }

    return (rows ?? []).map((r) => {
      const sub = (r as { subsets: { code: string; name: string } | null }).subsets;
      return {
        user_id: r.user_id,
        email: emails.get(r.user_id) ?? null,
        role: r.role as "super" | "sub",
        subset_id: r.subset_id,
        subset_code: sub?.code ?? null,
        subset_name: sub?.name ?? null,
        created_at: r.created_at,
      };
    });
  });

/** Crea un nuovo admin (super o sub). Solo super. */
export const createAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      accessToken: z.string().min(10),
      email: z.string().trim().email(),
      password: z.string().min(8).max(128),
      role: z.enum(["super", "sub"]),
      subsetId: z.string().uuid().nullable(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const user = await verifyCaller(data.accessToken);
    if (!user) throw new Error("Non autenticato.");
    const row = await ensureAdminRow(user.id);
    if (!row || row.role !== "super") throw new Error("Solo super admin.");

    if (data.role === "sub" && !data.subsetId) throw new Error("I sub admin devono avere un sottoinsieme.");
    if (data.role === "super" && data.subsetId) throw new Error("I super admin non hanno un sottoinsieme.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error: cErr } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });
    if (cErr || !created.user) throw new Error(cErr?.message || "Creazione utente fallita.");

    const { error: mErr } = await supabaseAdmin.from("admin_members").insert({
      user_id: created.user.id,
      role: data.role,
      subset_id: data.role === "sub" ? data.subsetId : null,
    });
    if (mErr) {
      // rollback dell'utente auth
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error(mErr.message);
    }
    return { ok: true, userId: created.user.id };
  });

/** Aggiorna ruolo o sottoinsieme di un admin. Solo super. */
export const updateAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({
      accessToken: z.string().min(10),
      userId: z.string().uuid(),
      role: z.enum(["super", "sub"]),
      subsetId: z.string().uuid().nullable(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const user = await verifyCaller(data.accessToken);
    if (!user) throw new Error("Non autenticato.");
    const row = await ensureAdminRow(user.id);
    if (!row || row.role !== "super") throw new Error("Solo super admin.");
    if (data.userId === user.id) throw new Error("Non puoi modificare il tuo stesso ruolo.");
    if (data.role === "sub" && !data.subsetId) throw new Error("I sub admin devono avere un sottoinsieme.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("admin_members")
      .update({ role: data.role, subset_id: data.role === "sub" ? data.subsetId : null })
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Elimina un admin (utente auth + riga admin_members). Solo super, non se stesso. */
export const deleteAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ accessToken: z.string().min(10), userId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const user = await verifyCaller(data.accessToken);
    if (!user) throw new Error("Non autenticato.");
    const row = await ensureAdminRow(user.id);
    if (!row || row.role !== "super") throw new Error("Solo super admin.");
    if (data.userId === user.id) throw new Error("Non puoi eliminare te stesso.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Cancella prima la riga admin_members, poi l'utente auth.
    const { error: mErr } = await supabaseAdmin.from("admin_members").delete().eq("user_id", data.userId);
    if (mErr) throw new Error(mErr.message);
    const { error: uErr } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (uErr) throw new Error(uErr.message);
    return { ok: true };
  });
