"use client";
import { useState } from "react";
import { CirclePlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

type Props = {
  /** What happens to the working timetable, e.g. "Opening “Plan B” will replace it." */
  consequence: string;
  /** What happens after saving, e.g. "open “Plan B”" or "switch to AY2026/27 Sem 1". */
  then: string;
  /** False when the user can't save (not signed in): only confirm or cancel. */
  canSave?: boolean;
  /** Number of modules in the unsaved working timetable. */
  moduleCount: number;
  /** Names already used, to stop duplicates (same rule as the dropdown). */
  existingNames: string[];
  /** Save the working timetable under `name`. Throws on failure. */
  onSave: (name: string) => Promise<void>;
  /** Continue without saving. */
  onDiscard: () => void;
  /** Close without doing anything. */
  onCancel: () => void;
};

/**
 * Asked when switching away from an unsaved, non-empty working timetable:
 * "Do you want to save current timetable?" Yes turns the dialog into the
 * create-timetable form; No continues without saving.
 */
export default function SaveCurrentTimetableDialog({
  consequence,
  then,
  canSave = true,
  moduleCount,
  existingNames,
  onSave,
  onDiscard,
  onCancel,
}: Props) {
  const [step, setStep] = useState<"ask" | "name">("ask");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = name.trim();
  const duplicate = existingNames.includes(trimmed);
  const canCreate = trimmed.length > 0 && trimmed.length <= 100 && !duplicate;

  const create = async () => {
    if (!canCreate || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(trimmed);
    } catch (err) {
      console.error("Couldn't save the timetable:", err);
      setError("Couldn't save the timetable. Please try again.");
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onCancel();
      }}
    >
      <DialogContent>
        {!canSave ? (
          <>
            <DialogHeader>
              <DialogTitle>Clear current timetable?</DialogTitle>
              <DialogDescription>
                Your current timetable ({moduleCount} module
                {moduleCount === 1 ? "" : "s"}) will be cleared. {consequence}{" "}
                Sign in to save timetables.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="button" onClick={onDiscard}>
                Continue
              </Button>
            </DialogFooter>
          </>
        ) : step === "ask" ? (
          <>
            <DialogHeader>
              <DialogTitle>Do you want to save current timetable?</DialogTitle>
              <DialogDescription>
                Your current timetable ({moduleCount} module
                {moduleCount === 1 ? "" : "s"}) isn&rsquo;t saved. {consequence}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onDiscard}>
                No
              </Button>
              <Button type="button" onClick={() => setStep("name")}>
                Yes
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <DialogHeader>
              <DialogTitle>Create timetable</DialogTitle>
              <DialogDescription>
                Save your current timetable under a new name, then {then}.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1 py-4">
              <Input
                autoFocus
                placeholder="Timetable name"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={duplicate || undefined}
              />
              {duplicate && (
                <p className="text-sm text-red-600">
                  A timetable with this name already exists.
                </p>
              )}
              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep("ask")}
                disabled={saving}
              >
                Back
              </Button>
              <Button type="submit" disabled={!canCreate || saving}>
                {saving ? (
                  <Spinner size="small" className="size-4" />
                ) : (
                  <CirclePlus />
                )}
                Create &ldquo;{trimmed || "…"}&rdquo;
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
