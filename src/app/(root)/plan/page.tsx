import { auth } from "@/auth";
import { timetable } from "@prisma/client";
import { redirect } from "next/navigation";
import TimetableContextWrapper from "@/components/TimetableContextWrapper";
import { getTimetableById, getUserTimetables } from "@/actions/timetable";
import { Suspense } from "react";
import { fetchModList } from "@/actions/getMods";
import { getSelectedSemester } from "@/lib/semester";
import type { PendingTimetable } from "@/components/PendingTimetableGate";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ timetableId?: string }>;
}) {
  const session = await auth();
  const userId = session?.user?.id;
  const { timetableId } = await searchParams;
  const semester = await getSelectedSemester();

  let userTimetables: timetable[] = [];
  let timetable: timetable | null = null;
  let pendingTimetable: PendingTimetable | null = null;

  if (userId) userTimetables = await getUserTimetables();

  if (timetableId) {
    if (!userId) redirect("/plan");
    timetable = await getTimetableById(timetableId);
    if (!timetable) redirect("/plan"); // not found / deleted: show the working timetable
    // Timetable from another semester: don't load it (its mods don't exist in
    // this semester's data); ask the user to switch first.
    if (timetable.semester && timetable.semester !== semester) {
      pendingTimetable = {
        id: timetable.id,
        name: timetable.name,
        semester: timetable.semester,
      };
      timetable = null;
    }
  }

  const modListData = await fetchModList();

  return (
    <Suspense>
      <TimetableContextWrapper
        initialTimetable={timetable}
        pendingTimetable={pendingTimetable}
        semester={semester}
        userTimetables={userTimetables}
        modListData={modListData}
      />
    </Suspense>
  );
}
