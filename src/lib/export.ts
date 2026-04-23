import type { Answer, Question } from "@/lib/questionnaire-types";

export type FeedbackRow = {
  id: string;
  user_code: string;
  submitted_at: string;
  answers: Answer[];
};

/** Costruisce header e righe per export tabellare. */
export function buildExportRows(rows: FeedbackRow[], questions: Question[]) {
  const header = [
    "Codice utente",
    "Data",
    "Ora",
    ...questions.map((q) => q.text),
  ];
  const data = rows.map((r) => {
    const dt = new Date(r.submitted_at);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    const hh = String(dt.getHours()).padStart(2, "0");
    const min = String(dt.getMinutes()).padStart(2, "0");
    const date = `${yyyy}-${mm}-${dd}`;
    const time = `${hh}:${min}`;
    const cells: (string | number)[] = [r.user_code, date, time];
    for (const q of questions) {
      const a = r.answers.find((x) => x.questionId === q.id);
      cells.push(a?.value ?? "");
    }
    return cells;
  });
  return { header, data };
}

export function downloadCSV(filename: string, header: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => {
    const s = String(v ?? "");
    if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [header.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))];
  const csv = "\uFEFF" + lines.join("\n"); // BOM UTF-8 per Excel
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  triggerDownload(blob, filename);
}

export async function downloadXLSX(filename: string, header: string[], rows: (string | number)[][]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Risposte");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  triggerDownload(blob, filename);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
