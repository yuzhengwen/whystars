// Builds a printable timetable straight from the timetable data (not a screenshot
// of the page), so exports look the same on every screen size and theme.
// One layout in millimetres on A4-width pages, two renderers: a vector PDF
// (jsPDF, A4 pages) and a PNG (offscreen canvas, one tall image). Lesson text is
// never shrunk or cut: the time axis stretches until every block's text fits.

import { IMod, ILesson } from "@/lib/models/modModel";
import { parseLessonTiming } from "@/lib/dates";
import { createModIndexWithString, ModIndexBasic } from "@/types/modtypes";
import { solids } from "@/lib/constants";
import { mergeWeekVariants } from "@/lib/lessonVenues";

export type TimetableExportInput = {
  mods: IMod[];
  modIndexesBasic: ModIndexBasic[];
  modColors: Record<string, string>;
  title: string;
  /** e.g. "AY2026/27 Sem 2" */
  semesterLabel?: string;
};

// ---- layout primitives (all units mm, font sizes pt) ----------------------

type RectOp = {
  kind: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  radius?: number;
};
type LineOp = {
  kind: "line";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
};
type TextOp = {
  kind: "text";
  x: number;
  /** top of the text */
  y: number;
  text: string;
  size: number;
  bold?: boolean;
  color: string;
  align?: "left" | "center" | "right";
  /** truncated with "..." to fit */
  maxWidth?: number;
};
type Op = RectOp | LineOp | TextOp;

export const PAGE_W = 210;
export const PAGE_H = 297;
const MARGIN = 10;
const MM_PER_PT = 0.3528;
const ALL_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAY_NAMES: Record<string, string> = {
  MON: "Monday",
  TUE: "Tuesday",
  WED: "Wednesday",
  THU: "Thursday",
  FRI: "Friday",
  SAT: "Saturday",
};

const INK = "#0f172a";
const MUTED = "#64748b";
const GRID = "#e2e8f0";
const HEADER_FILL = "#f1f5f9";
const STRIPE_FILL = "#f8fafc";

type PlacedLesson = {
  lesson: ILesson;
  /** venue + remark of each listed row, as-is, e.g. ["LT2A Teaching Wk1-9,11-13", "ONLINE Teaching Wk10"] */
  venueLines: string[];
  courseCode: string;
  dayIndex: number;
  start: number; // minutes since midnight
  end: number;
  lane: number;
  lanes: number; // lanes in its overlap cluster
  color: string;
};

const HEX_RE = /^#([0-9a-f]{6})$/i;

function colorFor(courseCode: string, i: number, colors: Record<string, string>) {
  const c = colors[courseCode];
  return c && HEX_RE.test(c) ? c : solids[i % solids.length];
}

/** Black or white, whichever reads better on `hex`. */
function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? INK : "#ffffff";
}

function hhmm(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** NTU marks some course names with trailing symbols, e.g. "OPERATING SYSTEMS~". */
function cleanName(name: string) {
  return name.replace(/[\s~*#^]+$/, "");
}

/** Assigns side-by-side lanes to overlapping lessons within one day. */
function assignLanes(items: Omit<PlacedLesson, "lane" | "lanes">[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const placed: PlacedLesson[] = [];
  let cluster: PlacedLesson[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const closeCluster = () => {
    for (const p of cluster) p.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const it of sorted) {
    if (it.start >= clusterEnd) closeCluster();
    let lane = laneEnds.findIndex((end) => end <= it.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(it.end);
    } else {
      laneEnds[lane] = it.end;
    }
    const p: PlacedLesson = { ...it, lane, lanes: 1 };
    cluster.push(p);
    placed.push(p);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  closeCluster();
  return placed;
}

export function hasExportableLessons(input: TimetableExportInput) {
  return input.mods.length > 0 && input.modIndexesBasic.length > 0;
}

/** Width in mm of `text` at `size` pt (Helvetica). */
type Measure = (text: string, size: number, bold?: boolean) => number;

/** Word-wraps `text` to `maxWidth`, breaking after spaces, commas and slashes. */
function wrap(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const tokens = text.match(/[^\s,/]+[,/]?\s*|\s+/g) ?? [text];
  const lines: string[] = [];
  let cur = "";
  for (const tok of tokens) {
    const next = cur + tok;
    if (!cur.trim() || measure(next.trimEnd()) <= maxWidth) {
      cur = next;
    } else {
      lines.push(cur.trimEnd());
      cur = tok.trimStart();
    }
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  // a single token wider than the box: break it by characters
  return lines.flatMap((line) => {
    if (measure(line) <= maxWidth) return [line];
    const parts: string[] = [];
    let part = "";
    for (const ch of line) {
      if (part && measure(part + ch) > maxWidth) {
        parts.push(part);
        part = "";
      }
      part += ch;
    }
    if (part) parts.push(part);
    return parts;
  });
}

const LINE_HEIGHT = 1.18;
/**
 * Font sizes [code, details] for lesson blocks, largest first. A block uses the
 * largest size at which every word fits its width (so words are never split);
 * the grid then grows until all of its lines fit.
 */
const BLOCK_SIZES: [number, number][] = [
  [8, 7],
  [7, 6],
  [6, 5],
  [5, 4.5],
];
const BLOCK_PAD = 0.9;
/** Gap between a block and its time slot edges (top + bottom). */
const BLOCK_INSET = 0.6;

type TextLine = { t: string; size: number; bold?: boolean };

/** All lines of a lesson block, wrapped to `width`. */
function blockLines(p: PlacedLesson, width: number, measure: Measure): TextLine[] {
  const sourceAt = ([code, detail]: [number, number]): TextLine[] =>
    [
      { t: p.courseCode, size: code, bold: true },
      { t: `${p.lesson.lesson_type} ${p.lesson.group}`.trim(), size: detail },
      ...p.venueLines.map((t) => ({ t, size: detail })),
    ].filter((l) => l.t);
  const wordsFit = (ls: TextLine[]) =>
    ls.every((l) => l.t.split(/[\s,/]+/).every((w) => measure(w, l.size, l.bold) <= width));
  const source =
    BLOCK_SIZES.map(sourceAt).find(wordsFit) ?? sourceAt(BLOCK_SIZES[BLOCK_SIZES.length - 1]);
  return source.flatMap((l) =>
    wrap(l.t, width, (s) => measure(s, l.size, l.bold)).map((t) => ({ ...l, t }))
  );
}

const linesHeight = (ls: TextLine[]) =>
  ls.reduce((sum, l) => sum + l.size * MM_PER_PT * LINE_HEIGHT, 0);

type Page = { ops: Op[]; height: number };

/**
 * Lays the timetable out on A4-width pages: the table first (no page header),
 * then the module count / total AUs and the legend. The time axis is stretched so the
 * text of every lesson block fits at full size. With `paginate`, a timetable
 * taller than one A4 page continues on further A4 pages (split at a time where
 * no lesson is running, when possible); without it, everything goes on one
 * page that is as tall as needed (at least A4).
 */
function buildLayout(input: TimetableExportInput, measure: Measure, paginate: boolean): Page[] {
  // ---- collect lessons --------------------------------------------------
  const selected = input.modIndexesBasic
    .map((m) => ({ basic: m, mod: input.mods.find((x) => x.course_code === m.courseCode) }))
    .filter((x): x is { basic: ModIndexBasic; mod: IMod } => !!x.mod && x.mod.indexes.length > 0);

  type RawLesson = Omit<PlacedLesson, "lane" | "lanes" | "dayIndex"> & { day: string };
  const raw: RawLesson[] = [];
  const unscheduled: string[] = [];
  selected.forEach(({ basic, mod }, i) => {
    const color = colorFor(mod.course_code, i, input.modColors);
    const modIndex = createModIndexWithString(mod, basic.index);
    for (const lesson of mergeWeekVariants(modIndex.lessons)) {
      try {
        const { day, timeRange } = parseLessonTiming(lesson);
        const { startMinutes: start, endMinutes: end } = timeRange;
        if (!ALL_DAYS.includes(day) || !(end > start)) throw new Error("no time");
        raw.push({ lesson, courseCode: mod.course_code, start, end, color, day, venueLines: lesson.venueLines });
      } catch {
        unscheduled.push(`${mod.course_code} ${lesson.lesson_type}`.trim());
      }
    }
  });

  const days = ALL_DAYS.filter((d) => d !== "SAT" || raw.some((l) => l.day === "SAT"));
  const placed = days.flatMap((d, dayIndex) =>
    assignLanes(raw.filter((l) => l.day === d).map((l) => ({ ...l, dayIndex })))
  );

  // time range: snap to the half hour around the lessons (default 0830-1830)
  const starts = raw.map((l) => l.start);
  const ends = raw.map((l) => l.end);
  const rangeStart = starts.length ? Math.floor(Math.min(...starts) / 30) * 30 : 510;
  const rangeEnd = Math.max(
    ends.length ? Math.ceil(Math.max(...ends) / 30) * 30 : 1110,
    rangeStart + 120
  );

  // ---- fixed geometry ---------------------------------------------------
  const timeColW = 12;
  const headerRowH = 7;
  const gridLeft = MARGIN + timeColW;
  const gridRight = PAGE_W - MARGIN;
  const dayW = (gridRight - gridLeft) / days.length;
  // no page header: every page starts straight with the table
  const firstGridTop = MARGIN;
  const contGridTop = MARGIN;

  const legendRowH = 4.6;
  const footerGap = 4; // between grid and legend
  const summaryH = 6; // "N modules · X AUs" above the legend
  const footerH =
    footerGap + summaryH + selected.length * legendRowH + (unscheduled.length ? 5 : 0);

  // ---- lesson geometry + vertical scale ---------------------------------
  const blocks = placed.map((p) => {
    const laneW = dayW / p.lanes;
    const x = gridLeft + p.dayIndex * dayW + p.lane * laneW + 0.4;
    const w = laneW - 0.8;
    const lines = blockLines(p, w - 2 * BLOCK_PAD, measure);
    return { p, x, w, lines, needH: linesHeight(lines) + 2 * BLOCK_PAD + BLOCK_INSET };
  });
  // the smallest scale at which every block's text fits
  const neededMmPerMin = Math.max(0, ...blocks.map((b) => b.needH / (b.p.end - b.p.start)));
  const onePageBody = PAGE_H - MARGIN - footerH - (firstGridTop + headerRowH);
  // fill one A4 page when the text allows; stretch beyond it when it doesn't
  const mmPerMin = Math.max(neededMmPerMin, onePageBody / (rangeEnd - rangeStart));

  // ---- split the time range into pages ----------------------------------
  const runningAt = (t: number) => placed.filter((p) => p.start < t && t < p.end).length;
  const segments: { from: number; to: number }[] = [];
  if (!paginate || (rangeEnd - rangeStart) * mmPerMin <= onePageBody + 0.01) {
    segments.push({ from: rangeStart, to: rangeEnd });
  } else {
    let from = rangeStart;
    while (from < rangeEnd) {
      const top = segments.length === 0 ? firstGridTop : contGridTop;
      const cap = PAGE_H - MARGIN - (top + headerRowH);
      const fitsTo = from + Math.max(30, Math.floor(cap / mmPerMin / 30) * 30);
      if (fitsTo >= rangeEnd) {
        segments.push({ from, to: rangeEnd });
        break;
      }
      // break at the half-hour mark (in the part that fits) cutting the fewest
      // lessons; among equals, the latest. Ideally none is cut.
      let to = fitsTo;
      for (let t = fitsTo - 30; t > from; t -= 30) {
        if (runningAt(t) < runningAt(to)) to = t;
      }
      segments.push({ from, to });
      from = to;
    }
  }

  // ---- draw each page -----------------------------------------------------
  const pages: Page[] = [];
  const aus = selected.reduce((t, { mod }) => t + (mod.academic_units || 0), 0);

  segments.forEach((seg, pageIndex) => {
    const ops: Op[] = [];
    const text = (t: Omit<TextOp, "kind">) => ops.push({ kind: "text", ...t });
    const gridTop = pageIndex === 0 ? firstGridTop : contGridTop;
    const bodyTop = gridTop + headerRowH;
    const bodyBottom = bodyTop + (seg.to - seg.from) * mmPerMin;
    const yAt = (min: number) => bodyTop + (min - seg.from) * mmPerMin;

    // hourly stripes, slot lines and labels
    for (let t = seg.from; t < seg.to; t += 30) {
      if (((t - rangeStart) / 30) % 2 === 1) {
        ops.push({ kind: "rect", x: gridLeft, y: yAt(t), w: gridRight - gridLeft, h: 30 * mmPerMin, fill: STRIPE_FILL });
      }
    }
    for (let t = seg.from; t <= seg.to; t += 30) {
      ops.push({ kind: "line", x1: gridLeft, y1: yAt(t), x2: gridRight, y2: yAt(t), color: GRID, width: 0.2 });
      if (t < seg.to) {
        text({ x: gridLeft - 1.5, y: yAt(t) + 0.6, text: hhmm(t), size: 7, color: MUTED, align: "right" });
      }
    }

    // day headers + column separators
    days.forEach((d, i) => {
      const x = gridLeft + i * dayW;
      ops.push({ kind: "rect", x, y: gridTop, w: dayW, h: headerRowH, fill: HEADER_FILL });
      text({ x: x + dayW / 2, y: gridTop + 1.9, text: dayW > 40 ? DAY_NAMES[d] : d, size: 9, bold: true, color: INK, align: "center" });
      if (i > 0) ops.push({ kind: "line", x1: x, y1: gridTop, x2: x, y2: bodyBottom, color: GRID, width: 0.3 });
    });
    ops.push({ kind: "rect", x: gridLeft, y: gridTop, w: gridRight - gridLeft, h: bodyBottom - gridTop, stroke: "#cbd5e1", lineWidth: 0.3 });

    // lesson blocks; one cut by a page break repeats its text on each part
    for (const b of blocks) {
      const from = Math.max(b.p.start, seg.from);
      const to = Math.min(b.p.end, seg.to);
      if (to <= from) continue;
      const y = yAt(from) + BLOCK_INSET / 2;
      const h = (to - from) * mmPerMin - BLOCK_INSET;
      ops.push({ kind: "rect", x: b.x, y, w: b.w, h, fill: b.p.color, radius: 1 });
      const fg = textOn(b.p.color);
      let ty = y + BLOCK_PAD;
      for (const l of b.lines) {
        const lh = l.size * MM_PER_PT * LINE_HEIGHT;
        if (ty + lh > y + h - BLOCK_PAD + 0.5) break;
        text({ x: b.x + BLOCK_PAD, y: ty, text: l.t, size: l.size, bold: l.bold, color: fg, maxWidth: b.w - 2 * BLOCK_PAD });
        ty += lh;
      }
    }

    pages.push({ ops, height: bodyBottom });
  });

  // ---- footer: legend + unscheduled note on the last page (or a new one) --
  let last = pages[pages.length - 1];
  if (paginate && last.height + footerH > PAGE_H - MARGIN + 0.01) {
    last = { ops: [], height: MARGIN - footerGap };
    pages.push(last);
  }
  const fops = last.ops;
  const ftext = (t: Omit<TextOp, "kind">) => fops.push({ kind: "text", ...t });
  let fy = last.height + footerGap;
  const colW = PAGE_W - 2 * MARGIN;
  ftext({
    x: MARGIN,
    y: fy,
    text: `${selected.length} module${selected.length === 1 ? "" : "s"}  ·  ${aus} AU${aus === 1 ? "" : "s"}`,
    size: 9,
    bold: true,
    color: INK,
  });
  fy += summaryH;
  selected.forEach(({ basic, mod }, i) => {
    const y = fy + i * legendRowH;
    fops.push({ kind: "rect", x: MARGIN, y: y + 0.4, w: 3, h: 3, fill: colorFor(mod.course_code, i, input.modColors), radius: 0.6 });
    ftext({ x: MARGIN + 5, y, text: mod.course_code, size: 8, bold: true, color: INK });
    ftext({ x: MARGIN + 20, y, text: cleanName(mod.course_name), size: 8, color: INK, maxWidth: colW - 20 - 36 });
    ftext({
      x: MARGIN + colW,
      y,
      text: `Index ${createModIndexWithString(mod, basic.index).index}  ·  ${mod.academic_units} AU`,
      size: 8,
      color: MUTED,
      align: "right",
    });
  });
  fy += selected.length * legendRowH;
  if (unscheduled.length) {
    ftext({
      x: MARGIN,
      y: fy + 0.5,
      text: `Not shown (no fixed day/time): ${Array.from(new Set(unscheduled)).join(", ")}`,
      size: 7,
      color: MUTED,
      maxWidth: colW,
    });
    fy += 5;
  }
  last.height = fy;
  return pages;
}

/** Truncates `text` with "..." until `measure(text) <= maxWidth`. */
function fit(text: string, maxWidth: number | undefined, measure: (s: string) => number) {
  if (!maxWidth || measure(text) <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(text.slice(0, mid).trimEnd() + "...") <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + "..." : "";
}

// ---- renderers -------------------------------------------------------------

/** A4 portrait PDF; continues on extra A4 pages when the timetable is tall. */
export async function downloadTimetablePdf(input: TimetableExportInput, filename: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  doc.setProperties({ title: input.title });
  const measure: Measure = (t, size, bold) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    return doc.getTextWidth(t);
  };

  buildLayout(input, measure, true).forEach((page, i) => {
    if (i > 0) doc.addPage("a4", "portrait");
    for (const op of page.ops) {
      if (op.kind === "rect") {
        if (op.fill) doc.setFillColor(op.fill);
        if (op.stroke) {
          doc.setDrawColor(op.stroke);
          doc.setLineWidth(op.lineWidth ?? 0.2);
        }
        const style = op.fill && op.stroke ? "FD" : op.fill ? "F" : "S";
        if (op.radius) doc.roundedRect(op.x, op.y, op.w, op.h, op.radius, op.radius, style);
        else doc.rect(op.x, op.y, op.w, op.h, style);
      } else if (op.kind === "line") {
        doc.setDrawColor(op.color);
        doc.setLineWidth(op.width);
        doc.line(op.x1, op.y1, op.x2, op.y2);
      } else {
        doc.setFont("helvetica", op.bold ? "bold" : "normal");
        doc.setFontSize(op.size);
        doc.setTextColor(op.color);
        const t = fit(op.text, op.maxWidth, (s) => doc.getTextWidth(s));
        if (t) doc.text(t, op.x, op.y, { align: op.align ?? "left", baseline: "top" });
      }
    }
  });
  doc.save(filename);
}

/** Pixels per mm: 6 ≈ 152 dpi (1260 px wide; at least 1782 px tall, taller when needed). */
const PNG_SCALE = 6;

export function renderTimetableCanvas(input: TimetableExportInput): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported");
  const fontFor = (size: number, bold?: boolean) =>
    `${bold ? "bold " : ""}${size * MM_PER_PT}px Helvetica, Arial, sans-serif`;
  const measure: Measure = (t, size, bold) => {
    ctx.font = fontFor(size, bold);
    return ctx.measureText(t).width;
  };

  // one continuous page, as tall as the timetable needs
  const [page] = buildLayout(input, measure, false);
  const pageH = Math.max(PAGE_H, page.height + MARGIN);
  canvas.width = Math.round(PAGE_W * PNG_SCALE); // resets the context state
  canvas.height = Math.round(pageH * PNG_SCALE);
  ctx.scale(PNG_SCALE, PNG_SCALE); // draw in mm
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE_W, pageH);
  ctx.textBaseline = "top";

  for (const op of page.ops) {
    if (op.kind === "rect") {
      ctx.beginPath();
      if (op.radius && typeof ctx.roundRect === "function") {
        ctx.roundRect(op.x, op.y, op.w, op.h, op.radius);
      } else {
        ctx.rect(op.x, op.y, op.w, op.h);
      }
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.lineWidth ?? 0.2;
        ctx.stroke();
      }
    } else if (op.kind === "line") {
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.width;
      ctx.stroke();
    } else {
      ctx.font = fontFor(op.size, op.bold);
      ctx.fillStyle = op.color;
      ctx.textAlign = op.align ?? "left";
      const t = fit(op.text, op.maxWidth, (s) => ctx.measureText(s).width);
      if (t) ctx.fillText(t, op.x, op.y);
    }
  }
  return canvas;
}

export async function downloadTimetablePng(input: TimetableExportInput, filename: string) {
  const canvas = renderTimetableCanvas(input);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Couldn't create the image");
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** "My Plan!" + "2026_2" -> "my-plan-2026_2" */
export function exportFileBase(title: string, semester?: string | null) {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "timetable";
  return semester ? `${slug}-${semester}` : slug;
}
