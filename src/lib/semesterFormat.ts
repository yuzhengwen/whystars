// Semester helpers safe to import from client and server code.

const SEMESTER_RE = /^\d{4}_[12]$/;

export function isSemesterKey(value: unknown): value is string {
  return typeof value === "string" && SEMESTER_RE.test(value);
}

/** "2026_2" -> "AY2026/27 Sem 2" (NTU academic year starts in August). */
export function formatSemester(sem: string): string {
  const [year, s] = sem.split("_");
  const next = String((Number(year) + 1) % 100).padStart(2, "0");
  return `AY${year}/${next} Sem ${s}`;
}

