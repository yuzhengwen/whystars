"use client";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { days, times } from "@/lib/constants";
import type { DayConfig } from "./ConstraintsInput";

/** "0830" -> "08:30" */
export const formatTime = (t: string) =>
  t.length === 4 ? `${t.slice(0, 2)}:${t.slice(2)}` : t;

type Props = {
  /** Rule being edited; omitted when adding. */
  initial?: DayConfig;
  onSave: (configs: DayConfig[]) => void;
  onClose: () => void;
};

/**
 * Add or edit a blacklisted time: pick one or more days, then either the
 * whole day or a from/to range in 30-minute steps (the timetable's grid).
 * Saving gives one rule per selected day. Only complete, valid rules can be
 * saved.
 */
export default function BlacklistDialog({ initial, onSave, onClose }: Props) {
  const [selectedDays, setSelectedDays] = useState<string[]>(
    initial?.day ? [initial.day] : []
  );
  const [allDay, setAllDay] = useState(initial?.avoidDay ?? false);
  const [start, setStart] = useState(
    initial?.startTime.replace(":", "") ?? ""
  );
  const [end, setEnd] = useState(initial?.endTime.replace(":", "") ?? "");

  const validRange = start !== "" && end !== "" && end > start;
  const canSave = selectedDays.length > 0 && (allDay || validRange);

  const toggleDay = (day: string) =>
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );

  const save = () => {
    if (!canSave) return;
    onSave(
      days
        .filter((d) => selectedDays.includes(d)) // in week order
        .map((day) => ({
          day,
          avoidDay: allDay,
          startTime: allDay ? "" : start,
          endTime: allDay ? "" : end,
        }))
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="flex flex-col gap-5"
        >
          <DialogHeader>
            <DialogTitle>
              {initial ? "Edit blacklist timing" : "Add blacklist timing"}
            </DialogTitle>
            <DialogDescription>
              Generated timetables won&rsquo;t have classes at this time.
            </DialogDescription>
          </DialogHeader>

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium mb-2">Days</legend>
            <div className="grid grid-cols-6 gap-1.5">
              {days.map((day) => {
                const on = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day)}
                    className={`rounded-md border py-2 text-xs font-medium transition-colors cursor-pointer ${
                      on
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background hover:bg-accent"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={allDay}
              onChange={(e) => setAllDay(e.target.checked)}
            />
            All day
          </label>

          <div
            className={`grid grid-cols-2 gap-3 ${allDay ? "opacity-50" : ""}`}
          >
            <TimeSelect
              label="From"
              value={start}
              disabled={allDay}
              options={times.slice(0, -1)}
              onChange={(v) => {
                setStart(v);
                if (end && end <= v) setEnd(""); // keep the range valid
              }}
            />
            <TimeSelect
              label="To"
              value={end}
              disabled={allDay}
              options={times.filter((t) => !start || t > start)}
              onChange={setEnd}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canSave}>
              {initial ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TimeSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue placeholder="--:--" />
        </SelectTrigger>
        <SelectContent className="max-h-64">
          {options.map((t) => (
            <SelectItem key={t} value={t}>
              {formatTime(t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
