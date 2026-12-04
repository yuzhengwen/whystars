"use client";
import { useEffect } from "react";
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

type Props = {
  semesters: { value: string; label: string }[];
  /** Semester the server rendered this page with. */
  selected: string;
};

export default function SemesterSwitcher({ semesters, selected }: Props) {
  const router = useRouter();
  const switchSemester = useTimetableStore((s) => s.switchSemester);
  const { switchTo, pending } = useSemesterSwitch();

  // Keep the local working timetable on the same semester as the server data
  // (covers first visits, other tabs, and a stale cookie falling back to latest).
  useEffect(() => {
    switchSemester(selected);
  }, [selected, switchSemester]);

  const onChange = (value: string) => {
    if (value === selected) return;
    switchTo(value, () => {
      // A saved timetable open in the planner belongs to the old semester.
      if (
        window.location.pathname === "/plan" &&
        new URLSearchParams(window.location.search).has("timetableId")
      ) {
        router.replace("/plan");
      }
    });
  };

  return (
    <Select value={selected} onValueChange={onChange} disabled={pending}>
      <SelectTrigger
        size="sm"
        aria-label="Semester"
        className="bg-background min-w-0"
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
  );
}
