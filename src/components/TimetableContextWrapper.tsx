"use client";

import TimetableApp from "./TimetableApp";
import {
  InitialTimetableContext,
  ModListContext,
  SemesterContext,
} from "@/context/TimetableContexts";
import PendingTimetableGate, {
  type PendingTimetable,
} from "./PendingTimetableGate";
import { UserTimetablesContext } from "@/context/TimetableContexts";
import { ModInfoBasic } from "@/types/modtypes";
import { timetable } from "@prisma/client";
import { TooltipProvider } from "./ui/tooltip";

interface TimetableAppWrapperProps {
  initialTimetable: timetable | null;
  userTimetables?: timetable[];
  modListData?: ModInfoBasic[];
  /** Timetable from another semester the URL asked for; needs confirmation. */
  pendingTimetable?: PendingTimetable | null;
  semester: string;
}

export default function TimetableAppWrapper({
  initialTimetable,
  userTimetables = [],
  modListData = [],
  pendingTimetable = null,
  semester,
}: TimetableAppWrapperProps) {
  return (
    <SemesterContext.Provider value={semester}>
    <InitialTimetableContext.Provider value={initialTimetable}>
      <UserTimetablesContext.Provider value={userTimetables}>
        <ModListContext.Provider value={modListData}>
          <TooltipProvider>
            <TimetableApp />
            {pendingTimetable && (
              <PendingTimetableGate
                key={pendingTimetable.id}
                timetable={pendingTimetable}
              />
            )}
          </TooltipProvider>
        </ModListContext.Provider>
      </UserTimetablesContext.Provider>
    </InitialTimetableContext.Provider>
    </SemesterContext.Provider>
  );
}
