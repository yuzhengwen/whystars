import type { IMod } from "@/lib/models/modModel";
import type { ModIndexBasic } from "@/types/modtypes";
import { mergeWeekVariants } from "@/lib/lessonVenues";

/**
 * Exports one week of the timetable as an iCalendar (.ics) file for Google
 * Calendar, Apple Calendar, Outlook, etc.
 *
 * Each class is one event on its weekday of the export week, repeating
 * weekly with no end date (no semester dates or teaching-week rules): the
 * user ends or edits the series in their calendar app. NTU's week remarks ("Teaching Wk1-9,11-13")
 * are copied into each event's notes. Times are Singapore time.
 */

const TZID = "Asia/Singapore";
const DAY_OFFSET: Record<string, number> = {
  MON: 0,
  TUE: 1,
  WED: 2,
  THU: 3,
  FRI: 4,
  SAT: 5,
  SUN: 6,
};

export type IcalExportInput = {
  mods: IMod[];
  modIndexesBasic: ModIndexBasic[];
  /** Shown as the calendar's name, e.g. "Main plan (AY2026/27 Sem 2)". */
  calendarName: string;
};

/**
 * Monday of the week the events go in: this week's, or next week's on a
 * weekend (so the exported week hasn't already passed).
 */
export function exportWeekMonday(today = new Date()): Date {
  const d = new Date(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  );
  const dow = (d.getUTCDay() + 6) % 7; // Mon = 0 … Sun = 6
  const back = dow >= 5 ? dow - 7 : dow; // Sat/Sun → next Monday
  d.setUTCDate(d.getUTCDate() - back);
  return d;
}

/** Builds the .ics text. Lessons with no day/time are left out. */
export function buildIcal(input: IcalExportInput, today = new Date()): string {
  const monday = exportWeekMonday(today);
  const indexOf = new Map(
    input.modIndexesBasic.map((m) => [m.courseCode, m.index])
  );
  const stamp = today.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Why Stars//Timetable//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(input.calendarName)}`,
    `X-WR-TIMEZONE:${TZID}`,
    "BEGIN:VTIMEZONE",
    `TZID:${TZID}`,
    "BEGIN:STANDARD",
    "DTSTART:19820101T000000",
    "TZOFFSETFROM:+0800",
    "TZOFFSETTO:+0800",
    "TZNAME:SGT",
    "END:STANDARD",
    "END:VTIMEZONE",
  ];

  for (const mod of input.mods) {
    const indexNo = indexOf.get(mod.course_code);
    const index = mod.indexes.find((i) => i.index === indexNo);
    if (!index) continue;
    // rows that only differ by venue/weeks become one event (as on screen)
    for (const lesson of mergeWeekVariants(index.lessons)) {
      const day = DAY_OFFSET[lesson.day];
      const t = lesson.time.match(/^(\d{2})(\d{2})-(\d{2})(\d{2})$/);
      if (day === undefined || !t) continue;
      const date = new Date(monday.getTime() + day * 864e5);
      const venueLines = lesson.venueLines.length
        ? lesson.venueLines
        : [[lesson.venue, lesson.remark].filter(Boolean).join(" ")].filter(
            Boolean
          );
      const uid = [
        mod.course_code,
        index.index,
        lesson.lesson_type,
        lesson.group,
        lesson.day,
        lesson.time,
      ]
        .join("-")
        .replace(/[^A-Za-z0-9-]+/g, "_");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${uid}@whystars`,
        `DTSTAMP:${stamp}`,
        `DTSTART;TZID=${TZID}:${ymd(date)}T${t[1]}${t[2]}00`,
        `DTEND;TZID=${TZID}:${ymd(date)}T${t[3]}${t[4]}00`,
        "RRULE:FREQ=WEEKLY",
        `SUMMARY:${esc(`${mod.course_code} ${lesson.lesson_type}`)}`
      );
      // every venue the class uses (merged rows can differ by week)
      const venues = [
        ...new Set(
          index.lessons
            .filter(
              (l) =>
                l.lesson_type === lesson.lesson_type &&
                l.group === lesson.group &&
                l.day === lesson.day &&
                l.time === lesson.time &&
                l.venue
            )
            .map((l) => l.venue)
        ),
      ];
      if (venues.length) lines.push(`LOCATION:${esc(venues.join(" / "))}`);
      lines.push(
        `DESCRIPTION:${esc(
          [
            mod.course_name,
            `Index ${index.index}${lesson.group ? `, group ${lesson.group}` : ""}`,
            ...venueLines,
          ].join("\n")
        )}`,
        "END:VEVENT"
      );
    }
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
}
function esc(s: string) {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}
/** RFC 5545 line folding: at most 75 octets per line. */
function fold(line: string) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (enc.encode(cur + ch).length > limit) {
      out.push(cur);
      cur = "";
    }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}
