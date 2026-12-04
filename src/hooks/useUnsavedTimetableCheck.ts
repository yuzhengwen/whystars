"use client";
import { useSession } from "next-auth/react";
import { getUserTimetables } from "@/actions/timetable";
import { useTimetableStore } from "@/stores/useTimetableStore";
import {
  fingerprintModIndexes,
  fingerprintStoredModIndexes,
} from "@/types/modtypes";

export type UnsavedTimetable = {
  moduleCount: number;
  /** names already used, for the create form's duplicate check */
  existingNames: string[];
  /** false when not signed in: the user can only confirm losing it */
  canSave: boolean;
};

/**
 * Returns a function that checks whether the working timetable would be lost
 * by leaving it (switching semester or opening another timetable): nothing is
 * open, it has modules, and no saved timetable of its semester already has
 * exactly these indexes. Resolves to null when there's nothing to lose.
 */
export function useUnsavedTimetableCheck() {
  const { status } = useSession();
  return async (): Promise<UnsavedTimetable | null> => {
    const { currentTimetable, modIndexesBasic, semester } =
      useTimetableStore.getState();
    // an open timetable autosaves; an empty one has nothing to lose
    if (currentTimetable || modIndexesBasic.length === 0) return null;
    const moduleCount = modIndexesBasic.length;
    if (status !== "authenticated") {
      return { moduleCount, existingNames: [], canSave: false };
    }
    let saved: Awaited<ReturnType<typeof getUserTimetables>> = [];
    try {
      saved = await getUserTimetables();
    } catch (err) {
      console.error("Couldn't load saved timetables:", err);
    }
    const fp = fingerprintModIndexes(modIndexesBasic);
    const alreadySaved = saved.some(
      (t) =>
        (!t.semester || t.semester === semester) &&
        fingerprintStoredModIndexes(t.modindexes) === fp
    );
    if (alreadySaved) return null;
    return { moduleCount, existingNames: saved.map((t) => t.name), canSave: true };
  };
}
