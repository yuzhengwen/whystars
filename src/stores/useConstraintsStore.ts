import { create } from "zustand";
import { DayConfig } from "@/components/constraint-inputs/ConstraintsInput";

interface ConstraintsState {
  dayConfigs: DayConfig[];
  /** Adds rules, skipping ones already in the list. */
  addDayConfigs: (configs: DayConfig[]) => void;
  removeDayConfig: (index: number) => void;
  /** Replaces the rule at `index` with `configs` (an edit can pick several days). */
  replaceDayConfig: (index: number, configs: DayConfig[]) => void;
  lockedList: string[];
  toggleLocked: (courseCode: string, toggle: boolean) => void;
}
/*
const sampleDayConfig: DayConfig[] = [
  { day: "Monday", startTime: "09:00", endTime: "17:00", avoidDay: false },
  { day: "Tuesday", startTime: "09:00", endTime: "17:00", avoidDay: false },
];
*/

const withoutDuplicates = (list: DayConfig[]) => {
  const seen = new Set<string>();
  return list.filter((c) => {
    const key = JSON.stringify([c.day, c.avoidDay, c.startTime, c.endTime]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const useConstraintsStore = create<ConstraintsState>()((set) => ({
  dayConfigs: [],
  addDayConfigs: (configs) =>
    set((state) => ({
      dayConfigs: withoutDuplicates([...state.dayConfigs, ...configs]),
    })),
  removeDayConfig: (index) =>
    set((state) => ({
      dayConfigs: state.dayConfigs.filter((_, i) => i !== index),
    })),
  replaceDayConfig: (index, configs) =>
    set((state) => {
      const next = [...state.dayConfigs];
      next.splice(index, 1, ...configs);
      return { dayConfigs: withoutDuplicates(next) };
    }),
  lockedList: [],
  toggleLocked: (courseCode, toggle) =>
    set((state) => {
      const lockedList = new Set(state.lockedList);
      if (toggle) lockedList.add(courseCode);
      else lockedList.delete(courseCode);
      return { lockedList: Array.from(lockedList) };
    }),
}));
