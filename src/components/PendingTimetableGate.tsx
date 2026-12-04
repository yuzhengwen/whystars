"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import SemesterSwitchDialog from "./SemesterSwitchDialog";
import SaveCurrentTimetableDialog from "./SaveCurrentTimetableDialog";
import { useSemesterSwitch } from "@/hooks/useSemesterSwitch";
import {
  useUnsavedTimetableCheck,
  type UnsavedTimetable,
} from "@/hooks/useUnsavedTimetableCheck";
import { useCurrentSemester } from "@/context/TimetableContexts";
import { useTimetableStore } from "@/stores/useTimetableStore";
import { addTimetable } from "@/actions/timetable";

export type PendingTimetable = { id: number; name: string; semester: string };

/**
 * Shown when /plan?timetableId=… points at a timetable from another semester
 * (e.g. a bookmark or the "My Timetables" page). Confirm offers to save an
 * unsaved working timetable, then switches the site to that semester and the
 * server loads the timetable; cancel drops the id.
 */
export default function PendingTimetableGate({
  timetable,
}: {
  timetable: PendingTimetable;
}) {
  const router = useRouter();
  const currentSemester = useCurrentSemester();
  const { switchTo, pending } = useSemesterSwitch();
  const checkUnsaved = useUnsavedTimetableCheck();
  const [open, setOpen] = useState(true);
  const [savePrompt, setSavePrompt] = useState<UnsavedTimetable | null>(null);

  // the URL already has ?timetableId, so the refresh after switching loads it
  const doSwitch = () => switchTo(timetable.semester);

  return (
    <>
      <SemesterSwitchDialog
        open={open && !savePrompt}
        timetableName={timetable.name}
        semester={timetable.semester}
        currentSemester={currentSemester}
        pending={pending}
        onConfirm={async () => {
          const unsaved = await checkUnsaved();
          if (unsaved) setSavePrompt(unsaved);
          else doSwitch();
        }}
        onCancel={() => {
          setOpen(false);
          router.replace("/plan");
        }}
      />
      {savePrompt && (
        <SaveCurrentTimetableDialog
          consequence={`Opening “${timetable.name}” will replace it.`}
          then={`open “${timetable.name}”`}
          canSave={savePrompt.canSave}
          moduleCount={savePrompt.moduleCount}
          existingNames={savePrompt.existingNames}
          onCancel={() => setSavePrompt(null)}
          onDiscard={() => {
            setSavePrompt(null);
            doSwitch();
          }}
          onSave={async (name) => {
            await addTimetable(name, useTimetableStore.getState().modIndexesBasic);
            setSavePrompt(null);
            doSwitch();
          }}
        />
      )}
    </>
  );
}
