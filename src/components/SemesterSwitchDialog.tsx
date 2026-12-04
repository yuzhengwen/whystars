"use client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { formatSemester } from "@/lib/semesterFormat";

type Props = {
  open: boolean;
  /** Timetable the user is trying to open. */
  timetableName: string;
  /** Semester the timetable belongs to. */
  semester: string;
  /** Semester the site is currently showing. */
  currentSemester: string | null;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Asks before switching the whole site to another semester to open a timetable. */
export default function SemesterSwitchDialog({
  open,
  timetableName,
  semester,
  currentSemester,
  pending = false,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Switch to {formatSemester(semester)}?</DialogTitle>
          <DialogDescription>
            &ldquo;{timetableName}&rdquo; was made for{" "}
            <strong>{formatSemester(semester)}</strong>
            {currentSemester && (
              <>
                , but you&rsquo;re viewing{" "}
                <strong>{formatSemester(currentSemester)}</strong>
              </>
            )}
            . Opening it switches the whole site (planner and module list) to{" "}
            {formatSemester(semester)}. Your unsaved{" "}
            {currentSemester ? formatSemester(currentSemester) : "current"}{" "}
            timetable is kept and comes back when you switch back.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="button" onClick={onConfirm} disabled={pending}>
            {pending && <Spinner size="small" className="size-4" />}
            Switch and open
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
