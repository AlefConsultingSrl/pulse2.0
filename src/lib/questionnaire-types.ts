// Tipi condivisi per le domande del questionario.
// I record sono memorizzati come jsonb in questionnaires.questions e feedback_responses.answers.

export type ScaleQuestion = {
  id: string;
  type: 'scale';
  text: string;
  steps: number; // 2..10
  labelMin: string;
  labelMax: string;
  /** Se true: la domanda non viene più somministrata ma resta in storico. */
  frozen?: boolean;
};

export type ClosedQuestion = {
  id: string;
  type: 'closed';
  text: string;
  options: string[]; // 2..8
  frozen?: boolean;
};

export type OpenQuestion = {
  id: string;
  type: 'open';
  text: string;
  placeholder?: string;
  frozen?: boolean;
};

export type Question = ScaleQuestion | ClosedQuestion | OpenQuestion;

/**
 * Risposta denormalizzata: contiene anche il testo della domanda al momento del submit,
 * così lo storico resta leggibile anche dopo modifiche al questionario.
 */
export type Answer = {
  questionId: string;
  type: Question['type'];
  questionText: string;
  // Per scale: numero step (1..steps). Per closed: opzione scelta. Per open: testo libero.
  value: number | string | null;
  // Snapshot opzionale di etichette/opzioni per ricostruire il contesto.
  scaleSteps?: number;
  scaleLabels?: { min: string; max: string };
  options?: string[];
};

export function isAnswered(q: Question, a: Answer | undefined): boolean {
  if (q.type === 'open') return true; // opzionale
  if (!a || a.value === null || a.value === '') return false;
  return true;
}

/** Crea una nuova domanda vuota del tipo richiesto. */
export function makeEmptyQuestion(type: Question['type']): Question {
  const id = (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  if (type === 'scale') {
    return { id, type: 'scale', text: '', steps: 5, labelMin: 'Per niente', labelMax: 'Moltissimo' };
  }
  if (type === 'closed') {
    return { id, type: 'closed', text: '', options: ['Opzione 1', 'Opzione 2'] };
  }
  return { id, type: 'open', text: '', placeholder: 'Scrivi la tua risposta…' };
}
