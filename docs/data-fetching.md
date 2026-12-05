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
are skipped, not errors). That covers the module pages
(`/mods/[slug]`), the planner (`TimetableApp`, including opened cloud
timetables, via `GET /api/mods`) and `askAI`.

## 5. In the browser

There's no client-side data cache. Pages and requests ask the server, which
answers from the caches above:

- the planner loads module details from `GET /api/mods?codes=A,B`
  (`src/app/api/mods/route.ts`, client helper `src/lib/loadMods.ts`). It's a
  route, not the `fetchMods` server action, because a server action's result
  can be dropped when a navigation happens while it's in flight (this emptied
  the planner when coming back to `/plan` with a timetable open);
- module pages (`/mods/CODE`) are rendered on the server.

`/api/mods` normalises codes (trim, upper-case), returns only the modules that
exist in the selected semester (unknown codes are left out, not errors) and
answers 400 for more than 30 codes. `loadMods` splits longer lists into
requests of 30 and joins the results.

The browser only stores the user's working timetable in `localStorage`
(`timetable-store`: modules and indexes of one semester, plus that semester;
cleared when switching semester). Module colours and blacklist timings are in
memory only. Signed-in users' saved timetables are in Postgres.

## 6. The working timetable: validation and fallbacks

The working timetable is a list of `{courseCode, courseName, index}`
(`modIndexesBasic` in `useTimetableStore`). It can come from places the app
doesn't control — `localStorage` from an older version or edited by hand, a
timetable saved semesters ago, an old "Add to Timetable" link — so it's
treated as untrusted and checked in two layers: **shape** on the way in,
**existence** against the server's data on every load.

### 6.1 Shape: on the way into the store

`sanitizeModIndexes` (`src/types/modtypes.ts`) runs on every write path:
loading `localStorage` (the store's persist `merge`), `setModIndexesBasic`,
and opening a saved timetable.

| Input | Result |
|---|---|
| not an array (string, object, `null`) | `[]` |
| entry missing `courseCode` / `courseName` / `index`, or not strings | entry dropped |
| empty code | entry dropped |
| code with spaces / lower case | trimmed, upper-cased |
| same code twice | first entry kept |
| more than 50 entries | first 50 kept |
| `semester` not a `YYYY_S` key | `null` (then adopted from the server, below) |
| unparseable JSON in `localStorage` | zustand keeps the defaults (empty) |

A damaged saved timetable keeps its valid entries instead of opening empty.
The persist `version` stays 0: bumping it without a `migrate` would make
zustand discard every user's stored timetable.

### 6.2 Existence: checked against the server on every load

`TimetableApp`'s load effect runs on page load and whenever the list changes.
It sends **all** codes to `/api/mods`, then reconciles the list with the reply:

| Server reply for a code | Shown as | Store change |
|---|---|---|
| module with the stored index | normal module, in the grid | none |
| module without the stored index (index removed, or added with none) | normal module with its **first** index | index set to the first index |
| module with **no indexes** | grey, struck-through "not offered this semester" row | none |
| code missing (not offered this semester) | same grey row | none |

Grey rows stay in the timetable (and in a saved one), so they come back if
the module is offered again or the user returns to a semester that has it;
the next load gives them their first index (row 2). They're left out of
everything computed from module data: the grid, AU total, clash and exam
checks, Generate Schedules, and the PDF/PNG/iCal exports. The X removes them.

Everything shown is derived from the current list (`selectedMods` =
the list's codes, in order, that the last reply returned with indexes), so
details from an earlier reply can't outlive the selection — e.g. right after
switching semester, an empty list clears the planner at once without a request.

### 6.3 Adding a module

Search and "Add to Timetable" (`/plan?add=CODE`) both call `addModByCode`:

| Case | Result |
|---|---|
| already in the list | nothing (local check only, so the chosen index isn't reset; the entry itself was checked by 6.2) |
| exists with indexes | added with its first index |
| exists with no indexes | added with no index → grey row |
| doesn't exist this semester | added (name = code, no index) → grey row, shown as just the code |

Adding changes the list, so 6.2 runs again and checks the new entry as well.
For a signed-in user with a timetable in the URL, `?add` waits until that
timetable has loaded so loading it can't overwrite the addition.

### 6.4 When a request fails

A module is only marked "not offered" after a **successful** reply left it
out; a failed request never marks or changes anything.

| Failure | Effect |
|---|---|
| `/api/mods` fails while loading the list | logged to the console; the reply isn't applied, so modules not loaded yet don't show (no message — known gap). Retried on the next list change or reload |
| `/api/mods` fails while adding | logged; nothing is added (the click appears to do nothing) |
| `module_full_data.json` download fails on the server | the cache entry is dropped so the next request retries; `/api/mods` answers with an error |
| `exam_data.json` missing or fails | modules load without exams ("Exam timetable not published yet") until the cache entry expires |
| more than 30 codes in one `/api/mods` request | 400; `loadMods` never sends that many |

### 6.5 Semester fallbacks

The user-facing switching behaviour (warnings, saving, signed in vs out) is
in `semester-switching.md`.

| Situation | Fallback |
|---|---|
| no `semester` cookie, or one not in `semesters.json` | newest semester |
| `semesters.json` missing or invalid | `latest.txt` alone |
| stored `semester` differs from the server's | switch the store to the server's semester (clears the list), **unless** the list has modules and the stored semester is still available: then the cookie is set back to it, so an unchosen semester change (new semester published, cookies cleared) can't wipe the list |
| user switches semester | list cleared, nothing open; an unsaved non-empty list is offered to be saved first |
| URL timetable belongs to another semester | asks to switch; never loaded into the wrong semester |
| `/mods/CODE` not offered in the selected semester | 404 page |

## 7. Consequences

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

## 8. Changing it

- **Lifetime:** `CACHE_TTL_MS` in `src/actions/getMods.ts` (in-memory) and the
  `revalidate: 28800` values in `getMods.ts` / `src/lib/semester.ts`. Keep them
  aligned so a semester's list and details refresh together.
- **Fresher data after a scrape:** the scraper could call a protected
  revalidate endpoint on Why Stars when it finishes (`revalidateTag` for the
  data cache, plus clearing `fullDataCache`). Not implemented.
- **New R2 file per semester:** load it alongside the others in `getModMap` if
  it belongs to the module details (like exams), or with a cached `fetch` if
  it's small and standalone.
