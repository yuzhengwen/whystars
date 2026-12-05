"use client";
import { useSession } from "next-auth/react";
import { getUserTimetables } from "@/actions/timetable";
import { useTimetableStore } from "@/stores/useTimetableStore";

export type UnsavedTimetable = {
  moduleCount: number;
  /** names already used, for the create form's duplicate check */
  existingNames: string[];
  /** false when not signed in: the user can only confirm losing it */
  canSave: boolean;
};

/**
 * Returns a function that checks whether the working timetable would be lost
 * by leaving it (switching semester or opening another timetable): no saved
 * timetable is open (an open one autosaves) and it has modules. Resolves to
 * null when there's nothing to lose. A working timetable that happens to match
 * a saved one still counts: it isn't that timetable, so leaving clears it.
 */
export function useUnsavedTimetableCheck() {
  const { status } = useSession();
  return async (): Promise<UnsavedTimetable | null> => {
    const { currentTimetable, modIndexesBasic } = useTimetableStore.getState();
    if (currentTimetable || modIndexesBasic.length === 0) return null;
    const moduleCount = modIndexesBasic.length;
    if (status !== "authenticated") {
      return { moduleCount, existingNames: [], canSave: false };
    }
    let existingNames: string[] = [];
    try {
      existingNames = (await getUserTimetables()).map((t) => t.name);
    } catch (err) {
      // saving still works; the form just can't warn about a duplicate name
      console.error("Couldn't load saved timetables:", err);
    }
    return { moduleCount, existingNames, canSave: true };
  };
}
