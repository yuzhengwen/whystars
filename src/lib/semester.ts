// Server-only: reads cookies via next/headers.
import { cookies } from "next/headers";
import { unstable_cache } from "next/cache";
import { formatSemester, isSemesterKey } from "./semesterFormat";

export { formatSemester, isSemesterKey };

/** Cookie holding the semester the user picked, e.g. "2026_1". */
export const SEMESTER_COOKIE = "semester";

async function fetchLatestSemester(): Promise<string> {
  const res = await fetch(`${process.env.DATA_BASE_URL}/latest.txt`, {
    cache: "force-cache",
    next: { revalidate: 28800 }, // 8 hours
  });
  const sem = (await res.text()).trim();
  if (!res.ok || !isSemesterKey(sem)) {
    throw new Error(`Invalid latest.txt: ${sem.slice(0, 20)}`);
  }
  return sem;
}

/**
 * Every semester with data in the bucket, newest first, read from the
 * semesters.json index the scraper writes after each run (a few bytes; the
 * public R2 URL can't list objects). No semester data is downloaded here.
 * Falls back to latest.txt alone if the index is missing or invalid.
 */
export const getAvailableSemesters = unstable_cache(
  async (): Promise<string[]> => {
    try {
      const res = await fetch(`${process.env.DATA_BASE_URL}/semesters.json`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data: unknown = await res.json();
        if (Array.isArray(data)) {
          const semesters = data
            .filter(isSemesterKey)
            .sort((a, b) => b.localeCompare(a));
          if (semesters.length > 0) return semesters;
        }
      }
    } catch (err) {
      console.error("Failed to read semesters.json:", err);
    }
    return [await fetchLatestSemester()];
  },
  ["available-semesters-index"],
  { revalidate: 28800 } // 8 hours
);

/**
 * The semester to show: the user's cookie choice if it's still available,
 * otherwise the latest one.
 */
export async function getSelectedSemester(): Promise<string> {
  const available = await getAvailableSemesters();
  const chosen = (await cookies()).get(SEMESTER_COOKIE)?.value;
  return chosen && available.includes(chosen) ? chosen : available[0];
}
