"use server";
import { IMod } from "@/lib/models/modModel";
import { ModBasicInfoSchema, ModInfoBasic } from "@/types/modtypes";
import { getSelectedSemester } from "@/lib/semester";

const CACHE_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MAX_MODS_PER_REQUEST = 30;

// module_full_data.json can exceed Next's 2MB data-cache limit, so keep the
// parsed data in memory per semester instead: downloaded and parsed once per
// server instance rather than once per module lookup.
type CacheEntry = { expires: number; mods: Promise<Map<string, IMod>> };
const fullDataCache = new Map<string, CacheEntry>();

async function getModMap(): Promise<Map<string, IMod>> {
  const sem = await getSelectedSemester();
  const cached = fullDataCache.get(sem);
  if (cached && cached.expires > Date.now()) {
    return cached.mods;
  }
  const mods = (async () => {
    const res = await fetch(
      `${process.env.DATA_BASE_URL}/${sem}/module_full_data.json`,
      { cache: "no-store" }
    );
    if (!res.ok) {
      throw new Error("Failed to fetch data");
    }
    const data: IMod[] = await res.json();
    return new Map(data.map((mod) => [mod.course_code, mod]));
  })();
  const entry = { expires: Date.now() + CACHE_TTL_MS, mods };
  fullDataCache.set(sem, entry);
  // don't keep a failed download cached
  mods.catch(() => {
    if (fullDataCache.get(sem) === entry) fullDataCache.delete(sem);
  });
  return mods;
}

export const fetchMod = async (courseCode: string): Promise<IMod> => {
  const mod = (await getModMap()).get(courseCode);
  if (!mod) {
    throw new Error("No mod found");
  }
  return mod;
};

/**
 * Returns the mods that exist in the current semester's data.
 * Course codes that aren't offered this semester are skipped, not thrown on,
 * so one outdated course can't break loading the rest of a timetable.
 */
export const fetchMods = async (courseCodes: string[]): Promise<IMod[]> => {
  if (courseCodes.length > MAX_MODS_PER_REQUEST) {
    throw new Error("Too many mods requested");
  }
  const modMap = await getModMap();
  return courseCodes
    .map((code) => modMap.get(code))
    .filter((mod): mod is IMod => mod !== undefined);
};

export async function fetchModList(): Promise<ModInfoBasic[]> {
  try {
    const sem = await getSelectedSemester();
    const res = await fetch(
      `${process.env.DATA_BASE_URL}/${sem}/module_list.json`,
      {
        cache: "force-cache",
        next: { revalidate: 28800 }, // 8 hours
      }
    );
    const rawData = await res.json();
    const data = ModBasicInfoSchema.parse(rawData);
    return data;
  } catch (error) {
    console.error("Error fetching mod list:", error);
    throw new Error("Failed to fetch mod list");
  }
}
