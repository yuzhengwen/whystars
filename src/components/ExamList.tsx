import type { IExam, IMod } from "@/lib/models/modModel";
import { examBookLabel, formatExam } from "@/lib/exams";
import { cn } from "@/lib/utils";
import SectionHeading from "./SectionHeading";

/** Sort key: date then start time; unparsed dates go last. */
const sortKey = (e: IExam) => `${e.iso_date ?? "9999"} ${e.start_time ?? "9999"}`;

/**
 * The selected modules' exams in date order, each with the module it belongs
 * to. Exams that overlap another are shown in red.
 */
export default function ExamList({
  mods,
  clashingCodes,
}: {
  mods: IMod[];
  clashingCodes: Set<string>;
}) {
  // nothing to list when none of the modules has an exam
  if (!mods.some((m) => m.exam !== null)) return null;
  const withExam = mods
    .filter((m): m is IMod & { exam: IExam } => !!m.exam)
    .sort((a, b) => sortKey(a.exam).localeCompare(sortKey(b.exam)));
  const unpublished = mods.filter((m) => m.exam === undefined);

  return (
    <section className="w-full">
      <SectionHeading className="mb-2">Exams</SectionHeading>
      {withExam.length > 0 && (
        <ul className="flex flex-col gap-2">
          {withExam.map((m) => {
            const clash = clashingCodes.has(m.course_code);
            const book = examBookLabel(m.exam);
            return (
              <li
                key={m.course_code}
                className={cn("text-sm", clash && "text-red-600")}
              >
                <div>
                  <span className="font-medium">{m.course_code}</span>{" "}
                  <span className={cn(!clash && "text-muted-foreground")}>
                    {m.course_name.replace(/[\s~*#^]+$/, "")}
                  </span>
                </div>
                <div className={cn(!clash && "text-muted-foreground")}>
                  {formatExam(m.exam)}
                  {m.exam.venue && ` · ${m.exam.venue}`}
                  {book && ` · ${book}`}
                  {clash && " · clashes with another exam"}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {unpublished.length > 0 && (
        <p className="text-sm text-muted-foreground mt-2">
          Exam timetable not published yet
          {unpublished.length < mods.length &&
            `: ${unpublished.map((m) => m.course_code).join(", ")}`}
        </p>
      )}
    </section>
  );
}
