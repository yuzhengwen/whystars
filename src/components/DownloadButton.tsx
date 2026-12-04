"use client";
import React, { useState } from "react";
import {
  CalendarDays,
  Download,
  FileImage,
  FileJson,
  FileText,
  Loader2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Button } from "./ui/button";
import { IMod } from "@/lib/models/modModel";
import { ModIndexBasic } from "@/types/modtypes";
import { useCurrentSemester } from "@/context/TimetableContexts";
import { formatSemester } from "@/lib/semesterFormat";
import {
  downloadBlob,
  downloadTimetablePdf,
  downloadTimetablePng,
  exportFileBase,
  hasExportableLessons,
  type TimetableExportInput,
} from "@/lib/exportTimetable";
import { buildIcal } from "@/lib/exportIcal";

type Props = {
  mods: IMod[];
  modIndexesBasic: ModIndexBasic[];
  modColors: Record<string, string>;
  /** Name of the open timetable, used as the title and file name. */
  title: string;
};

/**
 * Exports the timetable from its data (not a screenshot), so the file looks
 * the same regardless of window size, theme or what's expanded on screen.
 */
const DownloadButton = ({ mods, modIndexesBasic, modColors, title }: Props) => {
  const semester = useCurrentSemester();
  const [busy, setBusy] = useState(false);

  const input: TimetableExportInput = {
    mods,
    modIndexesBasic,
    modColors,
    title,
    semesterLabel: semester ? formatSemester(semester) : undefined,
  };
  const base = exportFileBase(title, semester);
  const disabled = busy || !hasExportableLessons(input);

  const run = async (fn: () => Promise<void> | void) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      console.error("Export failed:", err);
      alert("Couldn't export the timetable. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title={
            disabled && !busy ? "Add modules to download" : "Download timetable"
          }
        >
          {busy ? <Loader2 className="animate-spin" /> : <Download />}
          Download
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem
          onClick={() => run(() => downloadTimetablePdf(input, `${base}.pdf`))}
        >
          <FileText /> PDF (A4)
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => run(() => downloadTimetablePng(input, `${base}.png`))}
        >
          <FileImage /> Image (PNG)
        </DropdownMenuItem>
        <DropdownMenuItem
          title="One week of classes; set them to repeat in your calendar app"
          onClick={() =>
            run(() =>
              downloadBlob(
                new Blob(
                  [
                    buildIcal({
                      mods,
                      modIndexesBasic,
                      calendarName: input.semesterLabel
                        ? `${title} (${input.semesterLabel})`
                        : title,
                    }),
                  ],
                  { type: "text/calendar;charset=utf-8" }
                ),
                `${base}.ics`
              )
            )
          }
        >
          <CalendarDays /> Calendar (iCal)
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            run(() =>
              downloadBlob(
                new Blob([JSON.stringify(modIndexesBasic, null, 2)], {
                  type: "application/json",
                }),
                `${base}.json`
              )
            )
          }
        >
          <FileJson /> Data (JSON)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default DownloadButton;
