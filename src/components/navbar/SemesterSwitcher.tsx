"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTimetableStore } from "@/stores/useTimetableStore";
import { useSemesterSwitch } from "@/hooks/useSemesterSwitch";
import {
  useUnsavedTimetableCheck,
  type UnsavedTimetable,
} from "@/hooks/useUnsavedTimetableCheck";
import { addTimetable } from "@/actions/timetable";
import { formatSemester } from "@/lib/semesterFormat";
import SaveCurrentTimetableDialog from "@/components/SaveCurrentTimetableDialog";

type Props = {
  semesters: { value: string; label: string }[];
  /** Semester the server rendered this page with. */
  selected: string;
  /** Runs after a switch went through (e.g. to close the mobile menu). */
  onSwitched?: () => void;
  /** Extra classes for the trigger, e.g. full width in the mobile menu. */
  triggerClassName?: string;
};

/**
 * Header semester picker. Switching clears the working timetable and closes
 * any open timetable (the planner then shows "Select or Create Timetable");
 * an unsaved working timetable is offered to be saved first. Rendered in the
 * header on desktop and in the mobile menu; SemesterSync (rendered once)
 * keeps the working timetable on the server's semester.
 */
export default function SemesterSwitcher({
  semesters,
  selected,
  onSwitched,
  triggerClassName = "",
}: Props) {
  const router = useRouter();
  const { switchTo, pending } = useSemesterSwitch();
  const checkUnsaved = useUnsavedTimetableCheck();
  const [checking, setChecking] = useState(false);
  const [prompt, setPrompt] = useState<
    (UnsavedTimetable & { target: string }) | null
  >(null);

  const doSwitch = (value: string) => {
    switchTo(value, () => {
      // nothing is open after a switch: drop a stale ?timetableId
      if (window.location.pathname === "/plan") router.replace("/plan");
      onSwitched?.();
    });
  };

  const onChange = async (value: string) => {
    if (value === selected) return;
    setChecking(true);
    try {
      const unsaved = await checkUnsaved();
      if (unsaved) setPrompt({ ...unsaved, target: value });
      else doSwitch(value);
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <Select
        value={selected}
        onValueChange={(v) => void onChange(v)}
        disabled={pending || checking}
      >
        <SelectTrigger
          size="sm"
          aria-label="Semester"
          className={`bg-background min-w-0 ${triggerClassName}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {semesters.map((s) => (
            <SelectItem key={s.value} value={s.value}>
              {s.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {prompt && (
        <SaveCurrentTimetableDialog
          consequence={`Switching to ${formatSemester(prompt.target)} will clear it.`}
          then={`switch to ${formatSemester(prompt.target)}`}
          canSave={prompt.canSave}
          moduleCount={prompt.moduleCount}
          existingNames={prompt.existingNames}
          onCancel={() => setPrompt(null)}
          onDiscard={() => {
            setPrompt(null);
            doSwitch(prompt.target);
          }}
          onSave={async (name) => {
            // saved under the current (old) semester, before switching
            await addTimetable(name, useTimetableStore.getState().modIndexesBasic);
            setPrompt(null);
            doSwitch(prompt.target);
          }}
        />
      )}
    </>
  );
}
