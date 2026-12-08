import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical, Plus, Pencil, Trash2, Snowflake, Sun, Save, Loader2, X, Sliders, ListChecks, Type,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Question } from "@/lib/questionnaire-types";
import { makeEmptyQuestion } from "@/lib/questionnaire-types";
import { cn } from "@/lib/utils";
import { useAdminSubset } from "@/components/admin/AdminSubsetContext";


export const Route = createFileRoute("/admin/setup")({
  head: () => ({ meta: [{ title: "Pulse — Setup" }] }),
  component: SetupPage,
});




function SetupPage() {
  const { current: subset } = useAdminSubset();
  const subsetId = subset?.id ?? null;
  const [loading, setLoading] = useState(true);
  const [questionnaireId, setQuestionnaireId] = useState<string | null>(null);
  const [questionnaireName, setQuestionnaireName] = useState("Questionario principale");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [editing, setEditing] = useState<Question | null>(null);
  const [creating, setCreating] = useState(false);
  const [savingQ, setSavingQ] = useState(false);

  useEffect(() => {
    if (!subsetId) return;
    let cancel = false;
    setLoading(true);
    setQuestionnaireId(null);
    setQuestions([]);
    (async () => {
      const qRes = await supabase.from("questionnaires")
        .select("id, name, questions")
        .eq("subset_id", subsetId)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancel) return;
      if (qRes.data) {
        setQuestionnaireId(qRes.data.id);
        setQuestionnaireName(qRes.data.name);
        setQuestions((qRes.data.questions as unknown as Question[]) ?? []);
      } else {
        setQuestionnaireName("Questionario principale");
      }
      setLoading(false);
    })();
    return () => { cancel = true; };
  }, [subsetId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = useCallback((e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    setQuestions((prev) => {
      const oldIdx = prev.findIndex((q) => q.id === active.id);
      const newIdx = prev.findIndex((q) => q.id === over.id);
      return arrayMove(prev, oldIdx, newIdx);
    });
  }, []);

  const toggleFreeze = (id: string) => {
    setQuestions((prev) => prev.map((q) => (q.id === id ? { ...q, frozen: !q.frozen } : q)));
  };

  const removeQuestion = (id: string) => {
    if (!confirm("Eliminare questa domanda? L'azione non sarà reversibile.")) return;
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const upsertQuestion = (q: Question) => {
    setQuestions((prev) => {
      const i = prev.findIndex((x) => x.id === q.id);
      if (i === -1) return [...prev, q];
      const next = [...prev];
      next[i] = q;
      return next;
    });
    setEditing(null);
    setCreating(false);
  };

  const saveQuestionnaire = async () => {
    if (!subsetId) return;
    setSavingQ(true);
    let res;
    if (questionnaireId) {
      res = await supabase.from("questionnaires").update({
        name: questionnaireName,
        questions: questions as unknown as never,
        is_active: true,
      }).eq("id", questionnaireId).select().maybeSingle();
    } else {
      res = await supabase.from("questionnaires").insert({
        name: questionnaireName,
        subset_id: subsetId,
        questions: questions as unknown as never,
        is_active: true,
      }).select().maybeSingle();
    }
    setSavingQ(false);
    if (res.error) { alert("Errore: " + res.error.message); return; }
    if (res.data) setQuestionnaireId(res.data.id);
    alert("Questionario salvato.");
  };




  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-10">
      <div>
        <h2 className="font-serif text-3xl text-foreground">Setup questionario</h2>
        <p className="mt-1 text-sm text-muted-foreground">Domande, ordine e freeze.</p>
      </div>

      {/* Domande */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl text-foreground">Domande</h3>
            <p className="text-xs text-muted-foreground">Trascina per riordinare. Le domande "freeze" non vengono più somministrate.</p>
          </div>
          <button
            onClick={() => setCreating(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Aggiungi
          </button>
        </div>

        <div className="mb-3">
          <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Nome questionario</label>
          <input
            value={questionnaireName}
            onChange={(e) => setQuestionnaireName(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm focus:outline-none focus:border-foreground/40 focus:outline-none"
          />
        </div>

        {questions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            Nessuna domanda. Aggiungi la prima con il pulsante in alto.
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-2">
                {questions.map((q, i) => (
                  <SortableQuestionRow
                    key={q.id} q={q} index={i + 1}
                    onEdit={() => setEditing(q)}
                    onRemove={() => removeQuestion(q.id)}
                    onFreeze={() => toggleFreeze(q.id)}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        )}

        <div className="mt-5 flex justify-end">
          <button
            onClick={saveQuestionnaire}
            disabled={savingQ}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent/90 disabled:opacity-60"
          >
            {savingQ ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salva questionario
          </button>
        </div>
      </section>




      {(creating || editing) && (
        <QuestionEditorModal
          initial={creating ? null : editing}
          onClose={() => { setEditing(null); setCreating(false); }}
          onSave={upsertQuestion}
        />
      )}
    </div>
  );
}

function SortableQuestionRow({
  q, index, onEdit, onRemove, onFreeze,
}: {
  q: Question; index: number;
  onEdit: () => void; onRemove: () => void; onFreeze: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };
  const Icon = q.type === "scale" ? Sliders : q.type === "closed" ? ListChecks : Type;

  return (
    <li
      ref={setNodeRef} style={style}
      className={cn(
        "flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-sm",
        q.frozen && "opacity-60",
      )}
    >
      <button {...attributes} {...listeners} aria-label="Trascina" className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing">
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="text-xs font-mono text-muted-foreground">#{index}</span>
      <Icon className="h-4 w-4 text-muted-foreground" />
      <span className="flex-1 truncate text-sm font-medium text-foreground">
        {q.text || <span className="italic text-muted-foreground">(senza testo)</span>}
        {q.frozen && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">freeze</span>}
      </span>
      <div className="flex items-center gap-1">
        <button onClick={onFreeze} title={q.frozen ? "Riattiva" : "Freeze"} className="rounded p-1.5 text-muted-foreground hover:bg-muted">
          {q.frozen ? <Sun className="h-4 w-4" /> : <Snowflake className="h-4 w-4" />}
        </button>
        <button onClick={onEdit} title="Modifica" className="rounded p-1.5 text-muted-foreground hover:bg-muted">
          <Pencil className="h-4 w-4" />
        </button>
        <button onClick={onRemove} title="Elimina" className="rounded p-1.5 text-destructive hover:bg-destructive/10">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}

function QuestionEditorModal({
  initial, onClose, onSave,
}: { initial: Question | null; onClose: () => void; onSave: (q: Question) => void }) {
  const [draft, setDraft] = useState<Question>(initial ?? makeEmptyQuestion("scale"));
  const isEdit = !!initial;

  const setType = (t: Question["type"]) => {
    if (t === draft.type) return;
    const empty = makeEmptyQuestion(t);
    setDraft({ ...empty, id: draft.id, text: draft.text });
  };

  const handleSave = () => {
    if (!draft.text.trim()) { alert("Inserisci il testo della domanda"); return; }
    if (draft.type === "closed" && draft.options.filter((o) => o.trim()).length < 2) {
      alert("Servono almeno 2 opzioni"); return;
    }
    onSave(draft);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-xl bg-card p-5 shadow-elegant sm:max-w-lg sm:rounded-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-xl text-foreground">{isEdit ? "Modifica domanda" : "Nuova domanda"}</h3>
          <button onClick={onClose} aria-label="Chiudi"><X className="h-5 w-5 text-muted-foreground" /></button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Testo</label>
            <textarea
              rows={2} value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Tipo</label>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {(["scale", "closed", "open"] as const).map((t) => (
                <button
                  key={t} type="button" onClick={() => setType(t)}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                    draft.type === t ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-foreground/40",
                  )}
                >
                  {t === "scale" ? "Scala" : t === "closed" ? "Chiusa" : "Aperta"}
                </button>
              ))}
            </div>
          </div>

          {draft.type === "scale" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground">Etichetta sinistra</label>
                  <input value={draft.labelMin} onChange={(e) => setDraft({ ...draft, labelMin: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">Etichetta destra</label>
                  <input value={draft.labelMax} onChange={(e) => setDraft({ ...draft, labelMax: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Numero scatti: {draft.steps}</label>
                <input type="range" min={2} max={10} value={draft.steps}
                  onChange={(e) => setDraft({ ...draft, steps: Number(e.target.value) })}
                  className="mt-1 w-full" />
              </div>
            </div>
          )}

          {draft.type === "closed" && (
            <ClosedOptionsEditor
              options={draft.options}
              onChange={(opts) => setDraft({ ...draft, options: opts })}
            />
          )}

          {draft.type === "open" && (
            <div>
              <label className="text-xs text-muted-foreground">Placeholder</label>
              <input value={draft.placeholder ?? ""} onChange={(e) => setDraft({ ...draft, placeholder: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm" />
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm hover:bg-muted">Annulla</button>
          <button onClick={handleSave} className="rounded-xl border border-primary bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            {isEdit ? "Salva modifiche" : "Aggiungi"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ClosedOptionsEditor({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const update = (i: number, v: string) => {
    const next = [...options]; next[i] = v; onChange(next);
  };
  const add = () => { if (options.length < 8) onChange([...options, `Opzione ${options.length + 1}`]); };
  const remove = (i: number) => { if (options.length > 2) onChange(options.filter((_, x) => x !== i)); };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir; if (j < 0 || j >= options.length) return;
    const next = [...options]; [next[i], next[j]] = [next[j], next[i]]; onChange(next);
  };
  return (
    <div>
      <label className="text-xs text-muted-foreground">Opzioni (min 2, max 8)</label>
      <ul className="mt-1 space-y-2">
        {options.map((o, i) => (
          <li key={i} className="flex items-center gap-2">
            <input value={o} onChange={(e) => update(i, e.target.value)}
              className="flex-1 rounded-xl border border-border bg-card px-3 py-2 text-sm" />
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 text-xs text-muted-foreground hover:bg-muted disabled:opacity-30">↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === options.length - 1} className="rounded p-1 text-xs text-muted-foreground hover:bg-muted disabled:opacity-30">↓</button>
            <button type="button" onClick={() => remove(i)} disabled={options.length <= 2} className="rounded p-1 text-destructive hover:bg-destructive/10 disabled:opacity-30">
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={add} disabled={options.length >= 8}
        className="mt-2 inline-flex items-center gap-1 rounded-xl border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted disabled:opacity-40">
        <Plus className="h-3 w-3" /> Aggiungi opzione
      </button>
    </div>
  );
}
