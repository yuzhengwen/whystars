"use client";
import React, { useEffect, useState } from "react";
import type { timetable } from "@prisma/client";
import { ComboBoxPro } from "./ComboBoxPro";
import { Button } from "./ui/button";
import { Check, CloudAlert, Loader2, Trash2 } from "lucide-react";
import { addTimetable, deleteTimetable } from "@/actions/timetable";
import { useTimetableStore } from "@/stores/useTimetableStore";
import {
  useCurrentSemester,
  useUserTimetables,
} from "@/context/TimetableContexts";
import { Spinner } from "./ui/spinner";
import { useRouter } from "next/navigation";
import { formatSemester } from "@/lib/semesterFormat";
import { useSemesterSwitch } from "@/hooks/useSemesterSwitch";
import { useAutosave, type AutosaveStatus } from "@/hooks/useAutosave";
import {
  fingerprintModIndexes,
  fingerprintStoredModIndexes,
} from "@/types/modtypes";
import SemesterSwitchDialog from "./SemesterSwitchDialog";
import SaveCurrentTimetableDialog from "./SaveCurrentTimetableDialog";

function AutosaveIndicator({ status }: { status: AutosaveStatus }) {
  if (status === "saving")
    return (
      <span className="flex items-center gap-1 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Saving…
      </span>
    );
  if (status === "saved")
    return (
      <span className="flex items-center gap-1 text-sm text-muted-foreground">
        <Check className="size-4" /> Saved
      </span>
    );
  if (status === "error")
    return (
      <span className="flex items-center gap-1 text-sm text-red-600">
        <CloudAlert className="size-4" /> Couldn&rsquo;t save — will retry on
        your next change
      </span>
    );
  return null;
}

/**
 * Cloud timetables for signed-in users. With nothing selected the planner
 * shows the unsaved working timetable. An opened timetable autosaves, and
 * picking another one in the dropdown opens it immediately — after offering
 * to save the working timetable if it has unsaved modules, and after asking
 * to switch semester if the picked one belongs to another semester.
 */
const UserTimetableSelect = () => {
  const currentTimetable = useTimetableStore((s) => s.currentTimetable);
  const setCurrentTimetable = useTimetableStore((s) => s.setCurrentTimetable);
  const modIndexesBasic = useTimetableStore((s) => s.modIndexesBasic);
  const router = useRouter();
  const currentSemester = useCurrentSemester();
  const { switchTo, pending: switching } = useSemesterSwitch();
  const { status, flush, cancel } = useAutosave();
  const [timetables, setTimetables] = useState<timetable[]>([]);
  const [busy, setBusy] = useState(false);
  // timetable picked while the working timetable has unsaved modules
  const [savePrompt, setSavePrompt] = useState<timetable | null>(null);
  // timetable waiting for the user to confirm a semester switch
  const [confirmOpen, setConfirmOpen] = useState<timetable | null>(null);

  // sync timetable list with userTimetables from cloud
  const userTimetables = useUserTimetables();
  useEffect(() => {
    setTimetables(userTimetables);
  }, [userTimetables]);

  /** Runs a server action with the spinner on, reporting failures. */
  const run = async (action: () => Promise<void>, failMessage: string) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      console.error(failMessage, err);
      alert(failMessage);
    } finally {
      setBusy(false);
    }
  };

  /**
   * The working timetable has modules that would be lost by opening another
   * one: nothing is open, it isn't empty, and no saved timetable of this
   * semester already has exactly these indexes (e.g. after a page reload).
   */
  const hasUnsavedWork = () => {
    if (currentTimetable || modIndexesBasic.length === 0) return false;
    const fp = fingerprintModIndexes(modIndexesBasic);
    return !timetables.some(
      (t) =>
        (!t.semester || t.semester === currentSemester) &&
        fingerprintStoredModIndexes(t.modindexes) === fp
    );
  };

  /** Opens `t`, asking first if it belongs to another semester. */
  const proceedOpen = async (t: timetable) => {
    if (t.semester && currentSemester && t.semester !== currentSemester) {
      setConfirmOpen(t);
      return;
    }
    await flush(); // finish saving the one being left
    router.replace(`/plan?timetableId=${t.id}`);
  };

  const selectTimetable = (t: timetable) => {
    if (t.id === currentTimetable?.id) return;
    if (hasUnsavedWork()) {
      setSavePrompt(t);
      return;
    }
    void proceedOpen(t);
  };

  const deleteCurrent = (t: timetable) => {
    if (!confirm(`Delete “${t.name}”? This can't be undone.`)) return;
    void run(async () => {
      cancel(); // don't save into a timetable that's being deleted
      await deleteTimetable(t.id);
      setTimetables((prev) => prev.filter((x) => x.id !== t.id));
      // its modules stay in the planner as an unsaved working timetable
      setCurrentTimetable(null);
      router.replace("/plan");
    }, "Couldn't delete the timetable.");
  };

  return (
    <>
      <div className="flex flex-col items-start justify-start w-full mt-4 gap-2">
        <div className="flex flex-row items-center gap-2">
          <ComboBoxPro
            className="w-fit min-w-64"
            options={timetables.map((t) => ({
              value: String(t.id),
              label: t.name,
              description: t.semester
                ? formatSemester(t.semester)
                : "No semester",
            }))}
            placeholder="Select or Create Timetable"
            selected={currentTimetable ? String(currentTimetable.id) : ""}
            onChange={(option) => {
              const t = timetables.find((x) => String(x.id) === option.value);
              if (t) selectTimetable(t);
            }}
            onCreate={(name) =>
              run(async () => {
                await flush();
                // saves what's currently in the planner under the new name
                const created = await addTimetable(name, modIndexesBasic);
                setTimetables((prev) => [...prev, created]);
                router.replace(`/plan?timetableId=${created.id}`);
              }, "Couldn't create the timetable.")
            }
          />
          {currentTimetable && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Delete ${currentTimetable.name}`}
              title={`Delete “${currentTimetable.name}”`}
              disabled={busy}
              onClick={() => deleteCurrent(currentTimetable)}
            >
              <Trash2 />
            </Button>
          )}
          {(busy || switching) && <Spinner size="small" />}
        </div>
        {currentTimetable ? (
          <AutosaveIndicator status={status} />
        ) : (
          modIndexesBasic.length > 0 && (
            <span className="text-sm text-muted-foreground">
              Not saved — create a timetable to keep it
            </span>
          )
        )}
      </div>
      {savePrompt && (
        <SaveCurrentTimetableDialog
          consequence={`Opening “${savePrompt.name}” will replace it.`}
          then={`open “${savePrompt.name}”`}
          moduleCount={modIndexesBasic.length}
          existingNames={timetables.map((t) => t.name)}
          onCancel={() => setSavePrompt(null)}
          onDiscard={() => {
            const target = savePrompt;
            setSavePrompt(null);
            void proceedOpen(target);
          }}
          onSave={async (name) => {
            const target = savePrompt;
            const created = await addTimetable(name, modIndexesBasic);
            setTimetables((prev) => [...prev, created]);
            setSavePrompt(null);
            await proceedOpen(target);
          }}
        />
      )}
      {confirmOpen?.semester && (
        <SemesterSwitchDialog
          open
          timetableName={confirmOpen.name}
          semester={confirmOpen.semester}
          currentSemester={currentSemester}
          pending={switching}
          onCancel={() => setConfirmOpen(null)}
          onConfirm={() => {
            const target = confirmOpen;
            // switchTo flushes the pending autosave before switching
            switchTo(target.semester!, () => {
              setConfirmOpen(null);
              router.replace(`/plan?timetableId=${target.id}`);
            });
          }}
        />
      )}
    </>
  );
};

export default UserTimetableSelect;
