import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Answer, Question } from "@/lib/questionnaire-types";

export type MyFeedbackItem = {
  id: string;
  submitted_at: string;
  questionnaire_id: string;
  answers: Answer[];
  questionnaire: { name: string; questions: Question[] } | null;
  user_code?: string;
};

const inputSchema = z.object({
  userCode: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  subsetId: z.string().uuid().optional(),
});

export const getMyFeedback = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let q = supabaseAdmin
      .from("feedback_responses")
      .select("id, submitted_at, questionnaire_id, answers")
      .eq("user_code", data.userCode)
      .order("submitted_at", { ascending: false });
    if (data.subsetId) q = q.eq("subset_id", data.subsetId);

    const { data: feedbacks, error } = await q;
    if (error) throw new Error(error.message);

    const list = feedbacks ?? [];
    const ids = Array.from(new Set(list.map((r) => r.questionnaire_id)));

    const questionnaires = new Map<string, { name: string; questions: Question[] }>();
    if (ids.length > 0) {
      const { data: qs, error: qErr } = await supabaseAdmin
        .from("questionnaires")
        .select("id, name, questions")
        .in("id", ids);
      if (qErr) throw new Error(qErr.message);
      for (const q of qs ?? []) {
        questionnaires.set(q.id, {
          name: q.name,
          questions: (q.questions as unknown as Question[]) ?? [],
        });
      }
    }

    const result: MyFeedbackItem[] = list.map((r) => ({
      id: r.id,
      submitted_at: r.submitted_at,
      questionnaire_id: r.questionnaire_id,
      answers: (r.answers as unknown as Answer[]) ?? [],
      questionnaire: questionnaires.get(r.questionnaire_id) ?? null,
    }));
    return result;
  });
