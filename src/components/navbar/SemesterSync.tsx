"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTimetableStore } from "@/stores/useTimetableStore";
import { setSemester } from "@/actions/semester";

type Props = {
  /** Semesters that have data. */
  semesters: string[];
  /** Semester the server rendered this page with. */
  selected: string;
};

/**
 * Renders nothing. Rendered once in the header, separately from the semester
 * switcher (which appears twice: header on desktop, menu on mobile).
 */
export default function SemesterSync({ semesters, selected }: Props) {
  const router = useRouter();
  const switchSemester = useTimetableStore((s) => s.switchSemester);
  // Keep the local working timetable on the same semester as the server data.
  // If the server moved semester without the user choosing it (no cookie yet
  // and a newer semester was published, or the cookie was cleared) and there
  // are modules in the working timetable, stay on the user's semester instead
  // of silently clearing them.
  const restoreTried = useRef(false);
  useEffect(() => {
    const { semester: local, modIndexesBasic } = useTimetableStore.getState();
    const canRestore =
      local !== null &&
      local !== selected &&
      modIndexesBasic.length > 0 &&
      semesters.includes(local) &&
      !restoreTried.current;
    if (!canRestore) {
      switchSemester(selected);
      return;
    }
    restoreTried.current = true;
    setSemester(local)
      .then(() => router.refresh())
      .catch(() => switchSemester(selected));
  }, [selected, semesters, switchSemester, router]);

  return null;
}
