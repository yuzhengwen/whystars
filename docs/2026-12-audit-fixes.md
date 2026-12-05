# Audit fixes — December 2026

Changes made after a full audit of the codebase. Grouped by problem, each with
the cause, the fix, and the files touched. Remaining audit findings that were
**not** fixed are tracked in [known-issues.md](./known-issues.md).

Verification: `tsc --noEmit` passes, `next lint` is clean (one pre-existing
warning in `ui/colourful-text.tsx`), and the dev server was smoke-tested with
`curl` on `/`, `/plan`, `/mods`, `/mytimetables`, `/mods/[slug]` and the
`/api/timetables` routes. Signed-in flows (save / open / delete a timetable)
need to be checked manually in a browser.

---

## 1. `session.user.id` was always `undefined` (data leak + broken saving)

**Cause.** `auth.ts` uses the JWT session strategy with no callbacks. By
default Auth.js only puts `name`, `email` and `image` on the session, so
`session.user.id` was `undefined`. Prisma treats `where: { userId: undefined }`
as *no filter*, so:

- `/mytimetables` queried **every user's** timetables, and its delete button
  could delete any timetable by id;
- `addTimetable` failed (`userId` is required), so saving didn't work;
- `/plan` never loaded saved timetables (it checks `session.user.id`).

**Fix.**

- `src/auth.ts` — added a `session` callback that copies `token.sub` (the
  adapter's `User.id`) to `session.user.id`.
- `src/auth.ts` — new `getUserId()` helper that returns the id or `null`,
  never `undefined`. All user-scoped queries go through it.
- `src/actions/timetable.ts` — every action calls `requireUserId()` and throws
  if there is no user.
- `src/app/(root)/mytimetables/page.tsx` — only queries when a user id exists;
  removed leftover `console.time` calls.
- `src/app/api/timetables/route.ts`, `src/app/api/timetables/[id]/route.ts` —
  use `getUserId()`; `[id]` now returns `400` for a non-numeric id and `404`
  when nothing is found (previously a Prisma error / `null`).
- `deleteTimetable` now uses `deleteMany({ where: { id, userId } })`, so it
  can only ever remove the caller's own rows.

> Existing logged-in sessions pick up the id on the next session refresh; if
> not, sign out and back in.

## 2. GitHub login failed with `unexpected "iss" response parameter value`

**Cause.** GitHub now returns an `iss` parameter on the OAuth callback. The
installed `@auth/core` (0.41.0, via `next-auth@5.0.0-beta.30`) doesn't know
GitHub's issuer and compares against its placeholder `https://authjs.dev`, so
every GitHub login ended at `/api/auth/error?error=Configuration`. This affects
production too, not only local dev.

**Fix.** `src/auth.ts` — configure the provider with its real issuer:

```ts
GitHub({ issuer: "https://github.com/login/oauth" })
```

Google (OIDC, issuer already known) is unaffected. Upgrading to a newer
`next-auth` beta may also fix this; the config change was chosen as the
smaller, lower-risk fix.

## 3. Schedule generation ran as a public, unbounded server action

**Cause.** `generateSchedules` was a `"use server"` action. Anyone could POST
arbitrary module data to it, and the backtracking search only capped the number
of *results* (100), not the work done — a crafted input could pin the server
CPU. It also logged on every search step, flooding the server logs.

**Fix.**

- Moved `src/actions/scheduler.ts` → `src/lib/scheduler.ts` and removed
  `"use server"`. It now runs in the browser; the module data it needs is
  already loaded on the page, so no extra network calls.
- Added a search budget (`maxSearchSteps = 200_000`). If it's hit with no
  results, the user is told to lock some indexes or loosen constraints.
- The recursion is now synchronous (it was an un-awaited `async` function);
  the function yields once before searching so the loading spinner can paint.
- Removed per-step `console.log`s from the scheduler and from
  `TimetableGrid.addIndex` / `removeIndex` (`src/types/TimetableGrid.ts`).
- `src/components/GenerateSchedule.tsx` — imports from the new location and
  wraps the call in `try/catch/finally`, so the spinner always clears.

## 4. Exported server actions that shouldn't be public

Every export from a `"use server"` file is a callable HTTP endpoint.

- `src/actions/timetable.ts` — **removed `getAllUsers`**, which returned every
  user record (including emails) to any signed-in user.
- `src/lib/gemini.ts` — `askAI` now requires a signed-in user, accepts at most
  10 course codes matching `^[A-Za-z0-9]{2,10}$`, and no longer logs the full
  prompt. (No rate limit yet — see known issues.)

## 5. No validation on saved timetables

**Fix.** `src/actions/timetable.ts` validates with zod before writing:

- name: trimmed, 1–100 characters;
- `modIndexes`: array of at most 30 `{ courseName, courseCode, index }` with
  capped string lengths;
- timetable id: positive integer. `getTimetableById` returns `null` for an
  invalid id instead of throwing a Prisma error.

## 6. Nested `<button>` warning / "Add Blacklist Timing" submitted the form

**Cause.** In `ConstraintsInput`, `TooltipTrigger` renders its own `<button>`
and was wrapped around the `<Button>`, giving `<button>` inside `<button>`
(React `validateDOMNesting` error). The button also had no `type`, so inside the
"Generate Schedules" `<form>` every click also ran schedule generation.

**Fix.**

- `src/components/constraint-inputs/ConstraintsInput.tsx` — `TooltipTrigger
  asChild`, and `type="button"` on both the add and remove buttons.
- `src/components/ModListItem.tsx` — same pattern for the lock icon: it is now
  a real `<button type="button">` used as the trigger via `asChild`, with an
  `aria-label`.

## 7. Couldn't remove mods that are no longer offered

**Cause.** `fetchMods` used `Promise.all` over `fetchMod`, which throws for a
course missing from the current semester's data. One outdated course in a saved
timetable rejected the whole batch, so `mods` never updated: the sidebar only
renders items (and their remove button) for loaded mods, and `TimetableDiv`
waited forever for the counts to match (and would `throw` if they matched with
different courses).

**Fix.**

- `src/actions/getMods.ts` — `fetchMods` skips unknown course codes instead of
  throwing; capped at 30 codes per call.
- `src/components/TimetableApp.tsx` — outdated courses are listed struck
  through, labelled "not offered this semester", with a remove (X) button. Only
  codes covered by a completed fetch are flagged, so a just-added module
  doesn't flash as unavailable while it loads.
- `src/components/TimetableApp.tsx` — the mods fetch ignores stale responses
  (cancel flag in the effect cleanup), fixing a race where a slow older
  response could overwrite a newer one.
- `src/components/TimetableDiv.tsx` — renders whichever mods have details
  instead of waiting for all of them; no longer throws on a missing mod.

## 8. Module data re-downloaded for every lookup

**Cause.** `module_full_data.json` is ~4.5 MB. Next's data cache refuses items
over 2 MB (`Failed to set Next.js data cache, items over 2MB can not be
cached`), so `fetchMod` downloaded and parsed the whole file for **each**
module, and `fetchMods` did that N times in parallel.

**Fix.** `src/actions/getMods.ts` — the parsed data is held in memory as a
`Map<course_code, IMod>` per semester for 8 hours (one download per server
instance). A failed download is not cached. `getSem()` now trims the
semester string.

## 9. Unknown module page crashed with a server error

**Fix.** `src/app/(root)/mods/[slug]/page.tsx` — uses `fetchMods([slug])` and
calls `notFound()` when the module doesn't exist, rendering the standard "This
page could not be found" page (with `noindex`). Note: the HTTP status is still
200 because `(root)/loading.tsx` starts streaming before `notFound()` runs.

## 10. Semester switcher

**Why.** The scraper moves `latest.txt` to the next semester as soon as NTU
publishes it, so the site used to jump to the new semester and older saved
timetables lost their courses. Older semesters are still in R2.

**What.**

- `src/lib/semester.ts` (new) — `getAvailableSemesters()` reads
  `semesters.json` from the bucket root: an index of **every** semester
  folder, written by the scraper (see §11). It's a few bytes, cached 8 h via
  `unstable_cache`; no semester data is downloaded to build the list. If the
  index is missing it falls back to `latest.txt` alone.
  `getSelectedSemester()` returns the `semester` cookie if it's in the index,
  otherwise the newest. `formatSemester("2026_2")` → `AY2026/27 Sem 2`.
- `src/actions/semester.ts` (new) — `setSemester()` server action; validates
  against the available list and sets the cookie (1 year).
- `src/actions/getMods.ts` — `fetchModList` / `fetchMod` / `fetchMods` use the
  selected semester. The in-memory full-data cache is now keyed per semester.
- `src/components/navbar/SemesterSwitcher.tsx` (new) + `NavBar.tsx` — dropdown
  in the header. The header still renders if semesters can't be loaded.
- `src/stores/useTimetableStore.ts` — the local working timetable belongs to
  one semester (`semester`, `switchSemester`). **Switching semester clears it**
  and closes any open timetable, so the planner shows "Select or Create
  Timetable". (An earlier version kept a list per semester; replaced, see §16.)
  Existing local data is adopted as the current semester's on first load.
- `/mods` shows the selected semester instead of the hardcoded "AY2025/26";
  `/mods/[slug]` dropped `generateStaticParams` (it hardcoded `2025_2` and
  would bake one semester into static pages).

Because the choice is a cookie read on the server, `/plan`, `/mods` and
`/mods/[slug]` always use the same semester. Verified by setting the cookie:
`/mods?query=SC` gives 7 pages for 2025_2 and 8 for 2026_2, matching R2.
Invalid cookie values (`../etc`, `2019_1`) fall back to the latest.

Data is only downloaded for the selected semester. With fetch logging on,
`/mods` fetched only `semesters.json` and `<selected>/module_list.json`; a
module page with `semester=2025_2` fetched only
`2025_2/module_full_data.json`.

## 11. Scraper (`vercel-scraper` repo)

Changes in `api/parse.ts` of the sibling repo that produces the data:

- **Auth:** the endpoint now requires `Authorization: Bearer $CRON_SECRET`
  (what Vercel Cron sends) and refuses to run if `CRON_SECRET` is unset.
  Removed the log line that printed the R2 endpoint (contains the account id).
  **Set `CRON_SECRET` in the scraper's Vercel project before deploying**, or
  the monthly cron will return 500. Manual run:
  `curl -H "Authorization: Bearer $CRON_SECRET" https://<scraper>/api/parse`.
- **Ordering:** `latest.txt` is written only after `mods.html`,
  `module_full_data.json` and `module_list.json` have all uploaded, so it can
  never point at a semester with missing files.
- **Semester index:** `lib/semester_config.ts` adds `listSemesters()` (lists
  the bucket's `YYYY_S/` folders that contain `module_list.json`, newest first)
  and `saveSemesterIndex()`, which writes `semesters.json`. `api/parse.ts`
  rebuilds it after every successful upload and returns it in the response.
  `scripts/update-semester-index.ts` rebuilds it without scraping:
  `node --env-file=.env scripts/update-semester-index.ts` (Node ≥ 23.6). It was
  run once to backfill the bucket: `["2026_2","2026_1","2025_2"]`.
- **Minified JSON:** uploads use `JSON.stringify(x)` without indentation
  (`module_full_data.json` ~3.4 MB → ~1.75 MB). why-stars' in-memory cache is
  unchanged. Existing files stay pretty-printed until the next scrape.

## 12. Timetables are tagged to a semester

**Why.** A timetable's indexes only exist in one semester's data. Opening it
under another semester showed every course as "not offered", and saving could
write one semester's selection into another's timetable.

**Database.** New nullable column `timetable.semester` (e.g. `"2026_2"`),
migration `prisma/migrations/20261205000000_add_timetable_semester`
(`ALTER TABLE "timetable" ADD COLUMN "semester" TEXT`, additive only). Applied
to `neondb` with `prisma migrate deploy` on 2026-12-05; the table was empty at
the time. `null` means "saved before semesters were tracked".

**Server** (`src/actions/timetable.ts`)

- `addTimetable` tags the new timetable with the server's selected semester
  (from the cookie, never a client value).
- `editTimetable` refuses to save into a timetable tagged with a different
  semester; an untagged one is tagged with the current semester on first save.

**Opening a timetable from another semester** shows a confirmation dialog
(`src/components/SemesterSwitchDialog.tsx`): "Switch to AY… Sem …?". Confirm
switches the whole site (cookie + local working timetable), then opens it;
cancel leaves everything as it was.

- From the planner's dropdown (`UserTimetableSelect.tsx`): picking one asks
  first (see §13). Options are matched by id (duplicate names no longer
  collide), and create/delete clear the spinner and show an alert on failure.
- From a URL (`/plan?timetableId=…`, bookmarks, My Timetables): `plan/page.tsx`
  doesn't load a mismatched timetable into the planner (that would overwrite
  the current semester's working list) and instead renders
  `PendingTimetableGate.tsx`, which shows the same dialog. Cancel goes to
  `/plan`.
- `src/hooks/useSemesterSwitch.ts` (new) holds the switch logic, shared by the
  header switcher and both dialogs.
- `src/lib/semesterFormat.ts` (new) — `formatSemester` / `isSemesterKey`,
  importable from client components (`lib/semester.ts` re-exports them).
- `SemesterContext` (`context/TimetableContexts.tsx`) passes the server's
  semester to the planner.

**Picker display.** `ComboBoxPro` options take an optional `description`,
rendered right-aligned in lighter text; the picker uses it to show every
timetable's semester. Options are keyed by id; search still matches name and
semester (cmdk `keywords`).

## 13. Autosave, instant switching, and the unsaved working timetable

Signed-in users no longer save or open timetables manually.

- **Working timetable.** `/plan` without `?timetableId` shows the unsaved
  working timetable (the local list) and the dropdown reads "Select or Create
  Timetable". Nothing is created automatically. A hint under the dropdown says
  it isn't saved when it has modules.
- **Autosave.** With a cloud timetable open, `src/hooks/useAutosave.ts` saves
  the working list to it 600 ms after any change (adding/removing mods,
  changing indexes, browsing generated schedules). It compares against what the
  server last had, so opening a timetable doesn't trigger a save. Pending saves
  are flushed before opening another timetable, before a semester switch
  (`useSemesterSwitch` → `flushAutosave()` via `src/lib/autosave.ts`, so the
  save lands while its semester is still active), and on `pagehide`. Status
  under the dropdown: Saving… / Saved / Couldn't save.
- **Dropdown switches instantly.** Picking a timetable opens it.
  - If no timetable is open and the working timetable has modules that aren't
    already saved, `SaveCurrentTimetableDialog.tsx` asks **"Do you want to save
    current timetable?"**. *No* opens the picked one (replacing the working
    list). *Yes* turns the dialog into a create form (name, duplicate check,
    Create); the working timetable is saved under that name, then the picked
    one opens. "Already saved" = a timetable of this semester has exactly the
    same indexes (typical after a reload), in which case there's no prompt.
  - If the picked timetable is from another semester, the semester-switch
    dialog follows.
  - Creating from the dropdown saves the current planner contents under the
    new name and opens it.
  - The trash button deletes the open timetable (with a confirm); its modules
    stay in the planner as the unsaved working timetable.
- **Returning to /plan** (e.g. via the nav link) while a timetable is open in
  this session puts its id back into the URL rather than dropping to the
  working timetable. If the timetable in the URL is already the open one, the
  local (autosaved) state is kept instead of reloading the server copy.
- **"Add to Timetable" from a module page** now navigates to `/plan?add=CODE`;
  the planner adds the module once the right timetable is loaded (previously it
  edited the local list and loading the cloud timetable then overwrote it). The
  param is removed afterwards. The button is disabled for modules with no
  indexes (e.g. AB5203), and adding such a module from search shows a message
  instead of crashing.
- Removed: the Open/Save buttons and `saveDefaultTimetable`.

**My Timetables** (`UserTimetableListItem.tsx`, part of §12): shows each timetable's
semester, and "View Timetable" now links to `/plan?timetableId=…` (it used
`?name=…&id=…`, which `/plan` ignored), so it goes through the same dialog.

---

## Files changed

| File | Change |
|---|---|
| `src/auth.ts` | session callback, `getUserId()`, GitHub issuer |
| `src/actions/timetable.ts` | auth guard, zod validation, removed `getAllUsers` |
| `src/actions/getMods.ts` | in-memory module cache, tolerant `fetchMods` |
| `src/actions/scheduler.ts` → `src/lib/scheduler.ts` | client-side, search budget, no logging |
| `src/lib/gemini.ts` | auth + input checks, no prompt logging |
| `src/types/TimetableGrid.ts` | removed hot-path logging |
| `src/app/(root)/mytimetables/page.tsx` | user-scoped query |
| `src/app/(root)/mods/[slug]/page.tsx` | `notFound()` for unknown modules; no `generateStaticParams` |
| `src/app/api/timetables/route.ts` | `getUserId()` |
| `src/app/api/timetables/[id]/route.ts` | `getUserId()`, 400/404 handling |
| `src/components/GenerateSchedule.tsx` | new import, error handling |
| `src/components/TimetableApp.tsx` | unavailable-mod list, fetch race fix |
| `src/components/TimetableDiv.tsx` | no throw / no wait on missing mods |
| `src/components/ModListItem.tsx` | lock button as proper tooltip trigger |
| `src/components/constraint-inputs/ConstraintsInput.tsx` | `asChild`, `type="button"` |
| `src/lib/semester.ts` (new) | available/selected semester, labels |
| `src/actions/semester.ts` (new) | `setSemester` server action |
| `src/components/navbar/SemesterSwitcher.tsx` (new) | header dropdown |
| `src/components/navbar/NavBar.tsx` | renders the switcher |
| `src/stores/useTimetableStore.ts` | per-semester working timetable |
| `src/app/(root)/mods/page.tsx` | selected-semester label |
| `prisma/schema.prisma`, `prisma/migrations/20261205000000_add_timetable_semester/` | `timetable.semester` column |
| `src/app/(root)/plan/page.tsx` | withhold other-semester timetable, pass semester |
| `src/lib/exportTimetable.ts` (new), `src/components/DownloadButton.tsx` | data-driven PDF/PNG export |
| `src/components/UserTimetableSelect.tsx` | instant switching, save prompt, autosave status, delete, semester labels |
| `src/components/ComboBoxPro.tsx` | optional lighter `description`, id-keyed options |
| `src/hooks/useAutosave.ts` (new) | debounced autosave + status |
| `src/types/modtypes.ts` | `fingerprintModIndexes`, `fingerprintStoredModIndexes` |
| `src/lib/autosave.ts` (new) | flush pending autosave from anywhere |
| `src/components/SaveCurrentTimetableDialog.tsx` (new) | "save current timetable?" + create form |
| `src/components/TimetableApp.tsx` | keep local state on re-entry, restore open id, `?add=` |
| `src/components/AddModButton.tsx` | navigate with `?add=`, disabled without indexes |
| `src/components/SemesterSwitchDialog.tsx` (new) | confirmation dialog |
| `src/components/PendingTimetableGate.tsx` (new) | dialog for `?timetableId=` from another semester |
| `src/components/TimetableContextWrapper.tsx` | semester context, gate |
| `src/components/UserTimetableListItem.tsx` | semester label, fixed link |
| `src/hooks/useSemesterSwitch.ts` (new) | shared switch logic |
| `src/lib/semesterFormat.ts` (new) | client-safe semester helpers |
| `src/context/TimetableContexts.tsx` | `SemesterContext` |
| `vercel-scraper/api/parse.ts` | cron auth, write `latest.txt` last, minified JSON, rebuild index |
| `vercel-scraper/lib/semester_config.ts` | `listSemesters`, `saveSemesterIndex` |
| `vercel-scraper/scripts/update-semester-index.ts` (new) | rebuild `semesters.json` manually |

## 14. Timetable download rebuilt (data-driven, not a screenshot)

The old Download button screenshotted the `#timetable-app` element with
html2canvas and pasted the image into a PDF. The result depended on window
width, zoom, dark mode and scroll position, and often came out cropped or
squashed.

`src/lib/exportTimetable.ts` now builds the page from the timetable data:

- One layout in millimetres on an **A4 portrait** page (210 × 297 mm, so the
  grid gets the full page height) drawn by two renderers: a **vector PDF**
  (jsPDF; selectable text, sharp when printed) and a **PNG** (offscreen canvas,
  1260×1782). Both look the same on every device.
- No page header: each page starts straight with the table. Below the table,
  a "N modules · X AUs" line, then a legend with each module's colour, name,
  index and AUs. (The timetable name is still used for the file name.)
- The time axis fits the lessons (rounded to the half hour); Saturday appears
  only when used. Overlapping lessons sit side by side.
- One class listed several times by NTU because its venue changes by week
  (same type, group, day and time) becomes one block. The venue and remark of
  each listed row are copied as-is, one line per row, e.g.
  "LT2A Teaching Wk1-9,11-13" then "ONLINE Teaching Wk10" (weeks are not
  parsed or rewritten; exact duplicate rows are dropped).
- **Text is never shrunk to nothing or cut off; the timetable grows instead.**
  Lesson text is word-wrapped to the block width using real font metrics
  (breaking after spaces, commas and slashes). Each block uses the largest font
  (8/7 pt, down to 5/4.5 pt in very narrow columns) at which its longest word
  fits, so words are never split. The time axis is then stretched until every
  block's lines fit. A normal timetable fills one A4 page; a taller one
  continues on further A4 pages (day headers repeated), breaking
  at the half-hour that cuts the fewest classes. A class cut by the break
  repeats its text on the next page. The legend goes after the grid, on a new
  page if needed. The PNG is one continuous image (1260 px wide, as tall as
  needed). Text colour is picked for contrast with the module colour. Lessons
  with no fixed day/time are listed in a note.
- `DownloadButton.tsx` offers PDF, PNG and JSON (the module/index list), names
  files after the timetable and semester (e.g. `main-plan-2026_2.pdf`), and is
  disabled when there's nothing to export.

### Same merging on screen

`src/lib/lessonVenues.ts` (`mergeWeekVariants`) is shared by the export and the
planner (`TimetableDiv.tsx` → `LessonBlock.tsx`). The planner used to draw such
a class as two or three side-by-side blocks at the same time (e.g. LT26 and
ONLINE); it is now one block listing each row's venue and remark as-is
("LT26 Teaching Wk1-9,11-13", "ONLINE Teaching Wk10").
This also cuts the number of blocks drawn when a module's indexes are expanded.

### Planner rows grow to fit

`TimetableDiv.tsx` measures each lesson block's content (`data-lesson-content`
in `LessonBlock.tsx`) after rendering and on resize, and raises the height of
the 30-minute rows (minimum 3rem) until the most text-heavy block fits. The
time labels and hourly shading follow the row height.

## 15. Exams

The scraper now uploads `{YYYY_S}/exam_data.json` (NTU exam timetable) next to
the module data.

- `src/actions/getMods.ts` loads the selected semester's exams with the module
  data and attaches each module's exam as `mod.exam` (`IExam`; `null` = no exam
  for that module; `undefined` = no exam timetable for the semester yet, or it
  couldn't be fetched — modules still load).
- **Module page** (`mods/[slug]`): an Exam section with day, date, time,
  duration, venue (or "not published yet") and open-book marking.
- **Planner**: an "Exams" list below the module list (`ExamList.tsx`) shows
  the selected modules' exams in date order, each with its module code and
  name. Modules without an exam are left out.
- **Exam clashes** (`src/lib/exams.ts`, `findExamClashes`): two exams clash if
  they're on the same date and their start..start+duration overlap. A clash
  makes the timetable "Contains Clashes", is listed ("Exam clash: A & B …"),
  and shows both exams in red in the Exams list. Schedule generation refuses up front
  when the selected modules' exams clash, since no choice of index can fix it.

## 16. Switching semester clears the working timetable

- Changing semester (header switcher, or opening a timetable from another
  semester) empties the working timetable and closes the open timetable; the
  planner lands on "Select or Create Timetable".
- Before switching, `useUnsavedTimetableCheck` checks whether anything would be
  lost: no timetable open (an open one autosaves) and the working timetable
  has modules. (An earlier version also skipped the prompt when a saved
  timetable had exactly the same indexes; removed, so matching a saved
  timetable still prompts. Same rule in the timetable dropdown.)
  - Signed in: `SaveCurrentTimetableDialog` asks "Do you want to save current
    timetable?". Yes → name → saved under the **current** semester, then
    switch. No → switch. Closing the dialog cancels.
  - Signed out: "Clear current timetable?" with Cancel / Continue.
- Used by the header `SemesterSwitcher`, `PendingTimetableGate` (a
  `?timetableId` link to another semester) and, as before, the timetable
  dropdown.
- If the server's semester changes without the user choosing it (e.g. a new
  semester is published and the user never picked one, or cookies were
  cleared) while the working timetable has modules, the switcher sets the
  cookie back to the working timetable's semester instead of silently clearing
  it.

## 17. Calendar (iCal) export

- Download → "Calendar (iCal)" saves `{timetable}-{semester}.ics`
  (`src/lib/exportIcal.ts`).
- Each class starts in the current week (next week's on a weekend) and
  **repeats weekly with no end date** (`RRULE:FREQ=WEEKLY`). No semester dates
  or teaching-week rules: the user ends or edits the series in their calendar
  app.
- One event per class (rows that only differ by venue/weeks are merged, as on
  screen). Title "SC2008 LEC/STUDIO"; location lists all its venues
  ("LT2A / ONLINE"); notes hold the module name, index, group and NTU's
  venue/week lines as-is. Times are Asia/Singapore.
- Classes with no day/time are left out; exams aren't included.

## 18. Validating the stored working timetable

zustand's `persist` merges whatever is in `localStorage["timetable-store"]`
over the initial state without checking it. A `modIndexesBasic` that wasn't an
array (old app version, manual edit) crashed the planner
(`modIndexesBasic.filter is not a function`).

- `useTimetableStore` now has a `merge` that validates on load:
  `sanitizeModIndexes` (`src/types/modtypes.ts`) keeps only
  `{courseCode, courseName, index}` string entries with a non-empty code,
  trims/upper-cases codes, keeps the first entry per module and caps the list
  at 50; anything not an array becomes `[]`. `semester` must be a `YYYY_S`
  key, else `null`. Unparseable JSON already fell back to the defaults.
- `setModIndexesBasic` and opening a saved timetable use the same sanitizer
  (a damaged saved list keeps its valid entries instead of becoming empty).
- After module details load, a stored index the module no longer has is
  replaced with its first index (before, the grid drew the first index while
  the picker showed the stale one). Modules with no indexes are listed as
  "not offered this semester" instead of crashing the grid.
- `loadMods` splits requests into 30 codes each (the API limit), so a list
  longer than 30 no longer fails to load entirely.
- The persist `version` stays 0: changing it without a `migrate` would make
  zustand discard every user's stored timetable.

Tested in Chrome by writing bad values to localStorage: non-array, mixed
valid/invalid/duplicate entries with a non-existent index, bad semester,
invalid JSON, `state: null`. All load without errors; the old code crashed on
the non-array case.

## 19. Modules that no longer exist

A stored or saved module code missing from the selected semester's data:

- Planner: listed under Modules as "not offered this semester" with a remove
  button; it's kept in the timetable (and in a saved one) but left out of the
  grid, AUs, clash checks, exams, Generate Schedules and every export.
  `fetchMods` skips unknown codes instead of failing the whole list.
- `/mods/CODE`: 404 page.
- Adding (search or "Add to Timetable" / `/plan?add=CODE`) is unified with
  the above: the module is always added. If it exists it gets its first index;
  if it doesn't exist or has no indexes it's added anyway (no index) and shows
  as the same greyed, struck-through "not offered this semester" row, left out
  of the grid. Adding a module already in the timetable keeps its chosen index.
  (Before: a missing code was silently logged; one with no indexes alerted.)
- Adding goes through `/api/mods`; the `fetchMod` server action was removed.
- A module with no indexes this semester is treated as not offered.
- A stored index the module doesn't have is replaced with its first index.

## 20. Blacklist timings: chips and a dialog

The blacklist used one long row of inputs per timing (day select, two native
time inputs, "Avoid Day" checkbox), which overflowed on phones.

- Each timing is now a chip ("MON 09:00–10:30 ×", "FRI All day ×") in a
  wrapping list under "Blacklisted timings". Click a chip to edit it; × removes
  it (`ConstraintsInput.tsx`).
- "Add Blacklist Timing" opens `BlacklistDialog.tsx`: day toggles (pick
  several days at once → one rule per day), "All day", and From/To selects in
  30-minute steps matching the timetable grid. Add is disabled until at least
  one day and a valid range (To after From) or All day are chosen, so
  incomplete rules can't exist. Identical rules are skipped
  (`useConstraintsStore`: `addDayConfigs`, `replaceDayConfig`).
- Fixed: the scheduler applied only the **first** rule per day (`find`); it
  now checks every rule for the day. Rules with no times are ignored.
- Fixed: the old row's day select wasn't bound to the stored value, so after
  removing a row the shown day could be wrong. `DayConfig.tsx` was removed.
- Times are stored as "0830" (the old "08:30" form is still accepted).
