import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type Subset = { id: string; code: string; name: string; created_at: string };

const codeSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/, "Solo lettere, numeri, _ e -");

const nameSchema = z.string().trim().min(1).max(80);

/** Risolve un codice sottoinsieme (case-insensitive). Pubblica. */
export const resolveSubsetByCode = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ code: codeSchema }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = data.code.toUpperCase();
    const { data: row, error } = await supabaseAdmin
      .from("subsets")
      .select("id, code, name, created_at")
      .eq("code", code)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (row as Subset | null) ?? null;
  });

/** Elenco di tutti i sottoinsiemi. Pubblica (usata anche dall'admin). */
export const listSubsets = createServerFn({ method: "POST" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("subsets")
    .select("id, code, name, created_at")
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Subset[];
});

/** Crea un nuovo sottoinsieme e la sua riga di pianificazione default. */
export const createSubset = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ code: codeSchema, name: nameSchema }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const code = data.code.toUpperCase();
    const { data: row, error } = await supabaseAdmin
      .from("subsets")
      .insert({ code, name: data.name })
      .select("id, code, name, created_at")
      .single();
    if (error) throw new Error(error.message);

    // Crea la pianificazione notifiche di default per il nuovo sottoinsieme.
    const { error: schedErr } = await supabaseAdmin
      .from("notification_schedule")
      .insert({ subset_id: row.id });
    if (schedErr) throw new Error(schedErr.message);

    return row as Subset;
  });

export const updateSubset = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({ id: z.string().uuid(), code: codeSchema, name: nameSchema })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("subsets")
      .update({ code: data.code.toUpperCase(), name: data.name })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteSubset = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("subsets").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
