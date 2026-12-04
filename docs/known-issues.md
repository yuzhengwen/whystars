# Known issues

Findings from the December 2026 audit that have **not** been fixed yet. Fixed
items are documented in [2026-12-audit-fixes.md](./2026-12-audit-fixes.md).

## Setup

- **Local `node_modules` is out of date.** `package.json` pins `next@15.3.8`
  (the React Server Components CVE fix), but the installed version is 15.3.3.
  Run `npm install`.
- `eslint-config-next` is 15.2.4 while `next` is 15.3.x.
- `next.config.ts` uses the deprecated `images.domains`; switch to
  `images.remotePatterns`.

## Security

- `askAI` (`src/lib/gemini.ts`) requires sign-in but has no rate limit. It is
  currently unused (`<AiButton />` is commented out).
- `fetchMods` / `fetchModList` in `src/actions/getMods.ts` are public server
  actions, and `GET /api/mods` is a public route (expected — module data is
  public), backed by an in-memory cache.

## Stability

- Lesson data outside the expected shape can crash the timetable page:
  - `getLessonTimeOverlaps` (`src/lib/timetableUtils.ts`) throws when a start
    time isn't on the 30-minute grid (e.g. `0800`, `0845`);
  - `TimetableDiv` indexes `grid[day][startTime]` unguarded (e.g. a `SUN`
    lesson);
  - `parseLessonTiming` crashes on an empty/"TBA" `time`;
  - `extractLessonWeeks` crashes on a `null` remark.
  There is no `error.tsx` boundary to contain these.
- `mod.indexes[0]` is assumed to exist in `checkLecturesClash`,
  `TimetableApp` (default index in the module list) and `useTimetableGrid`
  (adding is now guarded).
- `checkLecturesClash` ignores week patterns, so lectures in alternating weeks
  are reported as clashing.
- `TimetableDiv.tsx`: `endTime[-2]` is always `undefined` in JS, so that
  branch always runs; a lesson ending at `xx50` produces `"0960"` and is
  positioned wrongly.
- Hydration mismatch: the persisted zustand store (`useTimetableStore`) renders
  different content on the server (empty) and the client (localStorage).

## Performance

- `useTimetableGrid` is computed in both `TimetableApp` and `TimetableDiv`;
  `TimetableApp` logs the full grid on every change.
- `parseLessonTiming` is re-run inside sort comparators and `.every()` loops
  (`groupLessonsByColumns`).
- `TimetableApp` refetches all mods whenever any index changes; it only needs
  to fetch newly added courses.
- The in-memory module cache is per server instance; on serverless each cold
  start downloads the 4.5 MB file once. Splitting the data per module (or
  `unstable_cache` with a smaller payload) would help further.

## Bugs / cleanup

- Live data (2026_2) contains lessons with empty `day`/`time` (BS3335, BS3340,
  BS3351, BS3355, BS3356, BS3357) and a module with no indexes (AB5203);
  adding these crashes `/plan` (see Stability).
- Scraper: runs monthly only; parser pairs course headers and index tables by
  position (silent misalignment risk).
- Autosave is last-write-wins: editing the same timetable in two tabs or
  devices at once overwrites the other's changes.
- `PaginatedMods`: `?page=abc` shows "Page NaN"; `query` isn't URL-encoded in
  pagination links.
- Prisma `timetable` model: no `onDelete: Cascade` on the `User` relation and
  no `@@index([userId])`.
- Module colours come from a module-level counter in `ModListItem` and
  reshuffle on remount; lock state is local and lost on remount.
- If a saved index no longer exists for a still-offered course,
  `createModIndexWithString` silently falls back to the first index.
- Dead/debug code: `/api/test/[...slug]`, unused `/api/timetables*` routes,
  `components/Timetable.tsx`, `actions/fetchDataClient.ts`,
  `hooks/useCycle.ts`, `components/AiButton.tsx`.
