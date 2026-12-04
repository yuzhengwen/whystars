# Data fetching and caching

How module and exam data gets from NTU to the Why Stars pages, and how each
piece is cached on the way.

```
NTU websites ──(monthly cron)──▶ vercel-scraper ──(upload)──▶ Cloudflare R2 (public)
                                                                     │
                       Why Stars server (Next.js) ◀──(fetch + cache)─┘
                                   │
                      Browser ◀────┘  (server actions / pages)
```

## 1. Source: the scraper (`vercel-scraper` repo)

`api/parse.ts` runs on a Vercel cron (`0 0 1 * *`, monthly) and only accepts
requests carrying `Authorization: Bearer $CRON_SECRET`. One run does two
independent jobs in parallel; a failure in one never fails the other.

**Modules** (`lib/scraper.ts`, `lib/parser.ts`)

1. Reads `latest.txt` (e.g. `2026_2`) and tries the *next* semester first.
   If NTU has its class schedule, that semester is scraped and `latest.txt`
   moves forward; otherwise the current one is re-scraped.
2. Uploads `{sem}/mods.html`, `{sem}/module_full_data.json` and
   `{sem}/module_list.json` (minified).
3. Only after those uploads succeed: updates `latest.txt` (if it moved) and
   rebuilds `semesters.json` from the semester folders that have a
   `module_list.json`.

**Exams** (`lib/exams.ts`, `lib/exam_scraper.ts`, `lib/exam_parser.ts`)

1. Fetches NTU's list of published exam timetables and scrapes **every one
   listed** (usually the current and next semester), because published
   timetables still get revised. It doesn't use `latest.txt`.
2. Uploads `{sem}/exams.html` and `{sem}/exam_data.json` next to that
   semester's module data. A semester that fails or parses to zero exams is
   left unchanged (never overwritten with nothing). Semesters NTU stops
   listing are no longer scraped; their files stay in R2.

## 2. Storage: R2 layout

Public base URL: `DATA_BASE_URL` (env), currently
`https://pub-7e084933c2904d04a3eb181c6e9bd76f.r2.dev`.

```
latest.txt                       "2026_2" — newest semester with module data
semesters.json                   ["2026_2","2026_1","2025_2"] — all semesters, newest first
{sem}/module_full_data.json      ~3.4 MB  IMod[] — every module with indexes and lessons
{sem}/module_list.json           small    code + name per module (search, module list)
{sem}/mods.html                           raw NTU page (not used by the site)
{sem}/exam_data.json             ~97 KB   IExam[] (may be missing for a semester)
{sem}/exams.html                          raw NTU page (not used by the site)
```

`{sem}` is `YYYY_S` with `YYYY` the academic-year start: `2026_2` =
AY2026/27 Semester 2.

## 3. Which semester a request uses

`getSelectedSemester()` (`src/lib/semester.ts`) reads the `semester` cookie set
by the header's semester switcher (`setSemester`, `src/actions/semester.ts`).
The value is only accepted if it's in `semesters.json`; otherwise (no cookie,
or an old/invalid one) the newest semester is used. Every fetch below is per
semester, so only the selected semester's files are ever downloaded.

## 4. Caching on the Why Stars server

All caches expire after **8 hours**.

| R2 file | Loaded by | Cache | Lifetime |
|---|---|---|---|
| `semesters.json` | `getAvailableSemesters` (`src/lib/semester.ts`) | `unstable_cache` (Next.js data cache) | 8 h |
| `latest.txt` | fallback when `semesters.json` is missing/invalid | `fetch` with `revalidate: 28800` | 8 h |
| `{sem}/module_list.json` | `fetchModList` (`src/actions/getMods.ts`) | `fetch` with `force-cache`, `revalidate: 28800` | 8 h |
| `{sem}/module_full_data.json` | `getModMap` (`src/actions/getMods.ts`) | in-memory `Map`, per semester | 8 h |
| `{sem}/exam_data.json` | `fetchExamMap`, inside `getModMap` | part of the same in-memory entry | 8 h |

### Small files: the Next.js data cache

`semesters.json`, `latest.txt` and `module_list.json` are small, so they use
Next.js's own data cache. It is shared between server instances and survives
redeploys. After 8 hours the next request still gets the cached copy while
Next.js refreshes it in the background (stale-while-revalidate), so no visitor
waits for R2.

### Full module data and exams: in memory

`module_full_data.json` is larger than the data cache's **2 MB per-entry
limit**, so it can't go there (it used to be re-downloaded on every lookup).
Instead `getModMap()` keeps a per-semester entry in memory:

```ts
fullDataCache: Map<semester, { expires: number; mods: Promise<Map<course_code, IMod>> }>
```

1. On the first lookup for a semester (or after its entry expires), it
   downloads `module_full_data.json` and `exam_data.json` with
   `cache: "no-store"` (the in-memory entry is the cache).
2. Each module gets its exam attached as `mod.exam`:
   - an `IExam` when the exam timetable lists the module,
   - `null` when there's an exam timetable but no exam for the module,
   - `undefined` when there's no exam timetable for the semester (missing file
     or failed fetch). Modules still load without exams.
3. The result is stored as a **promise**, so concurrent requests during a
   download share it instead of each downloading the file.
4. If the module download fails, the entry is removed so the next request
   retries. (A failed *exam* fetch doesn't remove it: the modules are cached
   without exams until the entry expires.)

Everything that needs module details goes through this map:
`fetchMods(codes)` (at most 30 codes per call; codes missing from the semester
are skipped, not errors) and `fetchMod(code)`. That covers the module pages
(`/mods/[slug]`), the planner (`TimetableApp`, including opened cloud
timetables, via `GET /api/mods`) and `askAI`.

## 5. In the browser

There's no client-side data cache. Pages and server actions ask the server,
which answers from the caches above:

- the planner loads the working timetable's modules from `GET /api/mods?codes=…`
  (`src/app/api/mods/route.ts`, client helper `src/lib/loadMods.ts`), again
  whenever the selection changes. It's a route, not the `fetchMods` server
  action, because a server action's result can be dropped when a navigation
  happens while it's in flight (this emptied the planner when coming back to
  `/plan` with a timetable open). Adding one module uses the `fetchMod` action;
- module pages are rendered on the server.

The browser only stores the user's working timetable in `localStorage`
(`timetable-store`: modules and indexes of one semester; cleared when switching
semester). Module colours and
blacklist timings are in memory only. Signed-in users' saved timetables are in
Postgres.

## 6. Consequences

- **New data appears within 8 hours of a scrape**, sooner only if the server
  restarts or redeploys (which empties the in-memory cache).
- **Instances can briefly disagree.** On Vercel each server instance has its own
  in-memory copy of the full module data, expiring at different times; right
  after a scrape one request may see new data while another still sees the old.
  The data-cache files (small ones) are shared, so they don't have this issue.
- **Memory:** each instance holds the parsed full data of every semester it has
  served in the last 8 hours (roughly the size of the JSON per semester).
- **Missing exams never break modules**; they just don't show until the next
  refresh after the exam file appears.

## 7. Changing it

- **Lifetime:** `CACHE_TTL_MS` in `src/actions/getMods.ts` (in-memory) and the
  `revalidate: 28800` values in `getMods.ts` / `src/lib/semester.ts`. Keep them
  aligned so a semester's list and details refresh together.
- **Fresher data after a scrape:** the scraper could call a protected
  revalidate endpoint on Why Stars when it finishes (`revalidateTag` for the
  data cache, plus clearing `fullDataCache`). Not implemented.
- **New R2 file per semester:** load it alongside the others in `getModMap` if
  it belongs to the module details (like exams), or with a cached `fetch` if
  it's small and standalone.
