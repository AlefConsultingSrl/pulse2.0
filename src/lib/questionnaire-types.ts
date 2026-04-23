// Tipi condivisi per le domande del questionario.
// I record sono memorizzati come jsonb in questionnaires.questions e feedback_responses.answers.

export type ScaleQuestion = {
  id: string;
  type: 'scale';
  text: string;
  steps: number; // 2..10
  labelMin: string;
  labelMax: string;
};

export type ClosedQuestion = {
  id: string;
  type: 'closed';
  text: string;
  options: string[]; // 2..8
};

export type OpenQuestion = {
  id: string;
  type: 'open';
  text: string;
  placeholder?: string;
};

export type Question = ScaleQuestion | ClosedQuestion | OpenQuestion;

export type Answer = {
  questionId: string;
  type: Question['type'];
  // Per scale: numero step (1..steps). Per closed: opzione scelta. Per open: testo libero.
  value: number | string | null;
};

export function isAnswered(q: Question, a: Answer | undefined): boolean {
  if (q.type === 'open') return true; // opzionale
  if (!a || a.value === null || a.value === '') return false;
  return true;
}
