// Exam display and clash helpers (client-safe).
import type { IExam, IMod } from "@/lib/models/modModel";

const BOOK_LABELS: Record<string, string> = {
  open: "Open book",
  restricted_open: "Restricted open book",
};

/** "Open book" / "Restricted open book"; null for closed book. */
export function examBookLabel(exam: IExam): string | null {
  return BOOK_LABELS[exam.book] ?? null;
}

/** "Wed 25 November 2026, 9.00 am (1 hr 30 min)" */
export function formatExam(exam: IExam): string {
  const day = exam.day ? `${exam.day.slice(0, 3)} ` : "";
  const duration = exam.duration ? ` (${exam.duration})` : "";
  return `${day}${exam.date}, ${exam.time}${duration}`;
}

function minutes(hhmm: string) {
  return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2, 4));
}

/** Whether two exams overlap in time (same date, overlapping start..start+duration). */
export function examsOverlap(a: IExam, b: IExam): boolean {
  if (!a.iso_date || a.iso_date !== b.iso_date) {
    // unparsed dates: only treat identical listings as clashing
    return !a.iso_date && a.date === b.date && a.time === b.time;
  }
  if (!a.start_time || !b.start_time) return a.time === b.time;
  const aStart = minutes(a.start_time);
  const bStart = minutes(b.start_time);
  // without a duration, assume the shortest NTU exam (1 hr)
  const aEnd = aStart + (a.duration_minutes ?? 60);
  const bEnd = bStart + (b.duration_minutes ?? 60);
  return aStart < bEnd && bStart < aEnd;
}

export type ExamClash = { a: IMod; b: IMod; exam: IExam };

/** Every pair of modules whose exams overlap. */
export function findExamClashes(mods: IMod[]): ExamClash[] {
  const withExam = mods.filter((m): m is IMod & { exam: IExam } => !!m.exam);
  const clashes: ExamClash[] = [];
  for (let i = 0; i < withExam.length; i++) {
    for (let j = i + 1; j < withExam.length; j++) {
      if (examsOverlap(withExam[i].exam, withExam[j].exam)) {
        clashes.push({ a: withExam[i], b: withExam[j], exam: withExam[i].exam });
      }
    }
  }
  return clashes;
}
