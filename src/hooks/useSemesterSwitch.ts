"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setSemester } from "@/actions/semester";
import { useTimetableStore } from "@/stores/useTimetableStore";
import { flushAutosave } from "@/lib/autosave";

/**
 * Switches the whole site to another semester: sets the server-side cookie,
 * swaps the local working timetable, then re-renders server data.
 * `afterSwitch` runs before the refresh, e.g. to navigate somewhere.
 */
export function useSemesterSwitch() {
  const router = useRouter();
  const switchSemester = useTimetableStore((s) => s.switchSemester);
  const [pending, startTransition] = useTransition();

  const switchTo = (semester: string, afterSwitch?: () => void) => {
    startTransition(async () => {
      try {
        // write any pending autosave while its semester is still the active one
        await flushAutosave();
        await setSemester(semester);
      } catch (err) {
        console.error("Failed to switch semester:", err);
        alert("Couldn't switch semester. Please try again.");
        return;
      }
      switchSemester(semester);
      afterSwitch?.();
      router.refresh();
    });
  };

  return { switchTo, pending };
}
