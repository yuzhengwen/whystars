import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ModIndexBasic, sanitizeModIndexes } from "@/types/modtypes";
import { isSemesterKey } from "@/lib/semesterFormat";
import { timetable } from "@prisma/client";

interface TimetableState {
  /** The working timetable for the active semester. */
  modIndexesBasic: ModIndexBasic[];
  setModIndexesBasic: (modIndexSimple: ModIndexBasic[]) => void;
  setCourseIndex: (
    courseCode: string,
    courseName: string,
    index: string
  ) => void;
  removeCourse: (courseCode: string) => void;
  currentTimetable: timetable | null;
  setCurrentTimetable: (timetable: timetable | null) => void;
  /** Semester the working timetable belongs to, e.g. "2026_2". */
  semester: string | null;
  /**
   * Make `semester` active. The working timetable belongs to the previous
   * semester, so it is cleared and no timetable is open afterwards (callers
   * offer to save it first, see useUnsavedTimetableCheck).
   */
  switchSemester: (semester: string) => void;
}

export const useTimetableStore = create<TimetableState>()(
  persist(
    (set, get) => ({
      modIndexesBasic: [],
      setModIndexesBasic: (data) =>
        set({ modIndexesBasic: sanitizeModIndexes(data) }),

      setCourseIndex: (courseCode, courseName, index) => {
        const current = get().modIndexesBasic;
        const exists = current.find((m) => m.courseCode === courseCode);
        const updated = exists
          ? // if the courseCode exists, update the index
            current.map((m) =>
              m.courseCode === courseCode ? { ...m, index: index } : m
            )
          : // if the courseCode does not exist, add it to the array
            [...current, { courseCode, courseName, index }];
        set({ modIndexesBasic: updated });
      },

      removeCourse: (courseCode) => {
        const current = get().modIndexesBasic;
        set({
          modIndexesBasic: current.filter((m) => m.courseCode !== courseCode),
        });
      },
      currentTimetable: null,
      setCurrentTimetable: (timetable) => {
        set({ currentTimetable: timetable });
      },

      semester: null,
      switchSemester: (semester) => {
        const { semester: prev } = get();
        if (prev === semester) return;
        if (prev === null) {
          // first run (or data persisted before semesters existed):
          // adopt the existing working timetable as this semester's
          set({ semester });
          return;
        }
        set({ semester, modIndexesBasic: [], currentTimetable: null });
      },
    }),
    {
      name: "timetable-store", // localStorage key
      partialize: (state) => ({
        modIndexesBasic: state.modIndexesBasic,
        semester: state.semester,
      }),
      // localStorage can hold anything (old app versions, manual edits):
      // validate instead of spreading it over the state as-is. Unparseable
      // JSON never gets here (zustand keeps the defaults).
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Record<string, unknown>;
        return {
          ...current,
          modIndexesBasic: sanitizeModIndexes(p.modIndexesBasic),
          semester: isSemesterKey(p.semester) ? p.semester : null,
        };
      },
    }
  )
);
