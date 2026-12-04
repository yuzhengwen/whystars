import AddModButton from "@/components/AddModButton";
import { fetchMods } from "@/actions/getMods";
import Link from "next/link";
import { notFound } from "next/navigation";
import { examBookLabel } from "@/lib/exams";

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [data] = await fetchMods([slug]);
  if (!data) notFound();
  return (
      <div className="flex flex-col items-start justify-center w-5/6 md:w-2xl m-5">
        <Link href="/mods" className="text-blue-600 mb-4">
          Back to Module List
        </Link>
        <h1 className="text-3xl font-bold mb-4">{data.course_name}</h1>
        <div className="flex flex-row gap-5">
          <p className="text-lg mb-2">Course Code: {data.course_code}</p>
          <p className="text-lg mb-2">AUs: {data.academic_units}</p>
        </div>
        <section className="mb-4">
          <h2 className="text-lg font-semibold">Exam</h2>
          {data.exam ? (
            <div>
              <p>
                {data.exam.day}, {data.exam.date} · {data.exam.time} ·{" "}
                {data.exam.duration}
              </p>
              <p className="text-muted-foreground">
                {data.exam.venue ? `Venue: ${data.exam.venue}` : "Venue not published yet"}
                {" · "}
                {examBookLabel(data.exam) ?? "Closed book"}
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">
              {data.exam === null
                ? "No exam"
                : "Exam timetable not published yet"}
            </p>
          )}
        </section>
        <AddModButton mod={data} />
        <table className="min-w-full border-collapse border border-gray-200 mt-5">
          <thead>
            <tr>
              <th className="border border-gray-200 px-4 py-2">Index</th>
              <th className="border border-gray-200 px-4 py-2">Lessons</th>
            </tr>
          </thead>
          <tbody>
            {data.indexes.map((index) => (
              <tr key={index.index}>
                <td className="border border-gray-200 px-4 py-2">
                  {index.index}
                </td>
                <td className="border border-gray-200 px-4 py-2">
                  {index.lessons.map((lesson, idx) => (
                    <div key={idx}>
                      {lesson.lesson_type} - {lesson.group} - {lesson.day} -{" "}
                      {lesson.time} - {lesson.venue}
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="border border-gray-200 px-4 py-2">
                Total Indexes: {data.indexes.length}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
  );
}
