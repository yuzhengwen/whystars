// NTU lists one class several times when its venue changes by week, e.g.
//   LEC/STUDIO SCL2  MON 1630-1720  LT2A    Teaching Wk1-9,11-13
//   LEC/STUDIO SCL2  MON 1630-1720  ONLINE  Teaching Wk10
// Rows that are the same class (type, group, day, time) are merged into one
// lesson. The parts that differ between rows (venue and remark) are copied
// as-is, one line per row, without interpreting them:
//   LT2A Teaching Wk1-9,11-13
//   ONLINE Teaching Wk10
// Used by both the on-screen timetable and the PDF/PNG export.

import type { ILesson } from "@/lib/models/modModel";

export type MergedLesson = ILesson & {
  /** "venue remark" of each source row, in original order, duplicates removed */
  venueLines: string[];
};

/** A row's venue and remark exactly as listed, e.g. "LT2A Teaching Wk1-9,11-13". */
function rowLine(lesson: ILesson): string {
  return [lesson.venue, lesson.remark]
    .map((s) => s?.trim() ?? "")
    .filter(Boolean)
    .join(" ");
}

export function mergeWeekVariants(lessons: ILesson[]): MergedLesson[] {
  const merged = new Map<string, MergedLesson>();
  for (const lesson of lessons) {
    const key = [lesson.lesson_type, lesson.group, lesson.day, lesson.time].join("|");
    let entry = merged.get(key);
    if (!entry) {
      entry = { ...lesson, venueLines: [] };
      merged.set(key, entry);
    }
    const line = rowLine(lesson);
    if (line && !entry.venueLines.includes(line)) entry.venueLines.push(line);
  }
  return Array.from(merged.values());
}
