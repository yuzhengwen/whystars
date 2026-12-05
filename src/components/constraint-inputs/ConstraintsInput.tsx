"use client";
import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { useConstraintsStore } from "@/stores/useConstraintsStore";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import BlacklistDialog, { formatTime } from "./BlacklistDialog";

export type DayConfig = {
  /** "MON" … "SAT" */
  day: string;
  /** "0830" (24h; a colon is also accepted). Empty when avoidDay. */
  startTime: string;
  endTime: string;
  /** Block the whole day. */
  avoidDay: boolean;
};

/** "MON 08:30–10:30" or "MON All day" */
export const describeDayConfig = (c: DayConfig) =>
  `${c.day} ${
    c.avoidDay
      ? "All day"
      : `${formatTime(c.startTime.replace(":", ""))}–${formatTime(
          c.endTime.replace(":", "")
        )}`
  }`;

/** Opens the dialog to add blacklist timings (listed by ConstraintsInput). */
export const AddBlacklistButton = () => {
  const addDayConfigs = useConstraintsStore((s) => s.addDayConfigs);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            className="w-fit"
            variant={"outline"}
            onClick={() => setOpen(true)}
          >
            Add Blacklist Timing
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          <p>Timetables generated will not have lessons in these timings</p>
        </TooltipContent>
      </Tooltip>
      {open && (
        <BlacklistDialog
          onClose={() => setOpen(false)}
          onSave={(configs) => {
            addDayConfigs(configs);
            setOpen(false);
          }}
        />
      )}
    </>
  );
};

/** The blacklist timings as chips: click one to edit it, × to remove it. */
const ConstraintsInput = () => {
  const { dayConfigs, removeDayConfig, replaceDayConfig } =
    useConstraintsStore();
  const [editing, setEditing] = useState<number | null>(null);
  if (dayConfigs.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 mt-3">
      <span className="text-sm text-muted-foreground">
        Blacklisted timings
      </span>
      <ul className="flex flex-wrap gap-2">
        {dayConfigs.map((config, index) => {
          const label = describeDayConfig(config);
          return (
            <li
              key={`${label}-${index}`}
              className="flex items-center rounded-full border bg-muted text-sm"
            >
              <button
                type="button"
                className="pl-3 pr-1 py-1 cursor-pointer hover:underline"
                aria-label={`Edit ${label}`}
                onClick={() => setEditing(index)}
              >
                {label}
              </button>
              <button
                type="button"
                className="mr-1 rounded-full p-1 cursor-pointer transition-colors hover:bg-black/10 dark:hover:bg-white/15"
                aria-label={`Remove ${label}`}
                onClick={() => removeDayConfig(index)}
              >
                <X className="size-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      {editing !== null && dayConfigs[editing] && (
        <BlacklistDialog
          initial={dayConfigs[editing]}
          onClose={() => setEditing(null)}
          onSave={(configs) => {
            replaceDayConfig(editing, configs);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};

export default ConstraintsInput;
