"use client";
import React from "react";
import { Button } from "./ui/button";
import { Trash2 } from "lucide-react";
import { deleteTimetable } from "@/actions/timetable";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatSemester } from "@/lib/semesterFormat";

interface Timetable {
  id: number;
  name: string;
  userId: string;
  semester: string | null;
}
const UserTimetableListItem = ({ timetable }: { timetable: Timetable }) => {
  const router = useRouter();
  return (
    <div className="p-4 rounded-lg shadow-md mb-4 w-full max-w-md bg-card flex items-center">
      <div className="flex flex-col">
        <span className="text-lg">{timetable.name}</span>
        <span className="text-sm text-muted-foreground">
          {timetable.semester
            ? formatSemester(timetable.semester)
            : "Semester not recorded"}
        </span>
      </div>
      <div className="flex gap-2 ml-auto">
        <Button variant="outline" asChild>
          <Link href={`/plan?timetableId=${timetable.id}`}>View Timetable</Link>
        </Button>
        <Button
          type="button"
          aria-label="Delete timetable"
          variant="destructive"
          onClick={async () => {
            await deleteTimetable(timetable.id);
            router.refresh();
          }}
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
};

export default UserTimetableListItem;
