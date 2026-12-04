import { IIndex, ILesson, IMod } from "@/lib/models/modModel";
import { z } from "zod";

export const ModBasicInfoSchema = z.array(
  z.object({
    course_code: z.string(),
    course_name: z.string(),
    aus: z.number(),
  })
);
export type ModInfoBasic = {
  course_code: string;
  course_name: string;
  aus: number;
};
export interface ModIndexBasic {
  courseName: string;
  courseCode: string;
  index: string;
}
// load timetable from url params (timetableId)
const ModIndexBasicSchema = z.object({
  courseName: z.string(),
  courseCode: z.string(),
  index: z.string(),
});
export const ModIndexBasicArraySchema = z.array(ModIndexBasicSchema);
// Represents the CHOSEN mod + index
export type ModIndex = ModIndexBasic & {
  lessons: ILesson[];
};
// Represents the specific lesson of each mod + index
export type ModLesson = ModIndexBasic &
  ILesson & {
    rowSpan: number;
    /** venue + remark of each listed row merged into this block (see lessonVenues) */
    venueLines?: string[];
  };

// helper functions to convert between the types
export function modIndexToSimple(modIndex: ModIndex): ModIndexBasic {
  return {
    courseName: modIndex.courseName,
    courseCode: modIndex.courseCode,
    index: modIndex.index,
  };
}
export function createModLesson(
  modIndex: ModIndexBasic,
  lesson: ILesson,
  rowSpan?: number
): ModLesson {
  return {
    ...lesson,
    courseName: modIndex.courseName,
    courseCode: modIndex.courseCode,
    index: modIndex.index,
    rowSpan: rowSpan || 1,
  };
}
export function createModIndex(mod: IMod, index: IIndex): ModIndex {
  return {
    courseName: mod.course_name,
    courseCode: mod.course_code,
    index: index.index,
    lessons: index.lessons,
  };
}
export function createModIndexWithString(mod: IMod, index: string) {
  let foundIndex = mod.indexes.find((i) => i.index === index);
  if (!foundIndex) {
    foundIndex = mod.indexes[0]; // default to the first index if not found
  }
  return createModIndex(mod, foundIndex);
}

/** Comparison key for a list of mod indexes (ignores names and key order). */
export function fingerprintModIndexes(list: ModIndexBasic[]): string {
  return JSON.stringify(list.map((m) => [m.courseCode, m.index]));
}

/** Fingerprint of a timetable's stored `modindexes` JSON ("" if malformed). */
export function fingerprintStoredModIndexes(json: unknown): string {
  const parsed = ModIndexBasicArraySchema.safeParse(json);
  return parsed.success ? fingerprintModIndexes(parsed.data) : "";
}
