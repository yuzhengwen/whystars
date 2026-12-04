"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import SemesterSwitchDialog from "./SemesterSwitchDialog";
import { useSemesterSwitch } from "@/hooks/useSemesterSwitch";
import { useCurrentSemester } from "@/context/TimetableContexts";

export type PendingTimetable = { id: number; name: string; semester: string };

/**
 * Shown when /plan?timetableId=… points at a timetable from another semester
 * (e.g. a bookmark or the "My Timetables" page). Confirm switches the site to
 * that semester and the server then loads the timetable; cancel drops the id.
 */
export default function PendingTimetableGate({
  timetable,
}: {
  timetable: PendingTimetable;
}) {
  const router = useRouter();
  const currentSemester = useCurrentSemester();
  const { switchTo, pending } = useSemesterSwitch();
  const [open, setOpen] = useState(true);

  return (
    <SemesterSwitchDialog
      open={open}
      timetableName={timetable.name}
      semester={timetable.semester}
      currentSemester={currentSemester}
      pending={pending}
      // the URL already has ?timetableId, so the refresh loads it
      onConfirm={() => switchTo(timetable.semester)}
      onCancel={() => {
        setOpen(false);
        router.replace("/plan");
      }}
    />
  );
}
