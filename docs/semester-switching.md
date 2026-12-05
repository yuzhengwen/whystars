# Semester switching

What happens when the user changes semester, on the planner and on the module
list, signed in or not, and whether the current timetable is saved.

## The model

- The whole site shows **one semester at a time**: the `semester` cookie
  (fallbacks in `data-fetching.md` §6.5). The header switcher
  (`src/components/navbar/SemesterSwitcher.tsx`; in the hamburger menu on
  mobile) is on every page and changes
  it for every page at once.
- There is **one working timetable** (`useTimetableStore`, kept in
  `localStorage`, shared by all tabs). It belongs to one semester.
- **Switching semester always empties the working timetable and closes any
  open saved timetable**, whichever page the switch is made from. Before that,
  the user is warned if something would be lost (below).
- After the switch the server data is re-rendered for the new semester
  (`router.refresh()`).

Terms used below:

- **Working timetable**: the modules and indexes in the planner.
- **Open timetable**: a saved (cloud) timetable loaded into the planner
  (`/plan?timetableId=…`). Signed-in only; changes to it autosave.
- **Unsaved**: no timetable is open and the working timetable has modules
  (`useUnsavedTimetableCheck`). A working timetable that happens to match a
  saved timetable still counts as unsaved: it isn't that timetable, so
  leaving it clears it.

## Switching from the header

The same rules apply on every page (planner, module list, module page, …).

### Signed in

| Current state | Warning | After switching |
|---|---|---|
| Working timetable **empty** | none | empty planner |
| **Unsaved** working timetable | **"Do you want to save current timetable?"** — "Your current timetable (N modules) isn't saved. Switching to X will clear it." | see below |
| A saved timetable is **open** | none | any pending autosave is written first, then it's closed and the planner cleared; reopen it from the dropdown or My Timetables |

Save dialog choices:

- **Yes** → name it (duplicate names refused) → saved as a new timetable under
  the semester being **left**, then switch. If saving fails, the dialog shows
  an error and nothing is switched.
- **No** → switch; the working timetable is lost.
- **Close (Esc / outside click)** → nothing happens; still on the old
  semester.

If the list of saved timetables can't be loaded, the save dialog is still
shown; only its duplicate-name warning is missing.

### Signed out

There is nothing to save to, so open timetables and saved copies don't exist.

| Current state | Warning | After switching |
|---|---|---|
| Working timetable **empty** | none | empty planner |
| Working timetable **has modules** | **"Clear current timetable?"** — "You have N modules in your current timetable. Switching to X will clear it. Sign in to save timetables." Cancel / Continue | **Continue**: cleared. **Cancel**: nothing happens |

## Planner (`/plan`)

After any switch:

- the working timetable is empty and nothing is open; the timetable dropdown
  shows "Select or Create Timetable";
- the URL becomes plain `/plan` (a `?timetableId` of the old semester is
  dropped);
- the module list, AUs, clash checks, exams and grid are empty at once (no
  stale modules from the old semester);
- the dropdown lists saved timetables of every semester, labelled with their
  semester.

### Opening a timetable from another semester

From the dropdown, My Timetables or a `/plan?timetableId=…` link to a
timetable saved for a different semester:

1. If the working timetable is **unsaved**, the save dialog comes first
   ("Opening "Plan B" will replace it." — Yes saves it under the current
   semester; No continues; close cancels). Signed-out users never get here
   (saved timetables need sign-in).
2. **"Switch to X?"** — "…Opening it switches the whole site (planner and
   module list) to X and replaces your current timetable." Switch and open /
   Cancel. Cancel from a link drops the `?timetableId`.
3. The site switches semester and the timetable opens.

(From a link the order is 2 then 1: the switch dialog is shown on arrival and
the save dialog after confirming.)

Opening a timetable of the **same** semester only asks step 1.

### Semester changed without the user choosing it

If the server's semester differs from the working timetable's without a
switch (no cookie yet and a newer semester was published, or cookies were
cleared) and the working timetable has modules, the cookie is set back to the
working timetable's semester instead of clearing it. If that semester is no
longer available, the store follows the server and the working timetable is
cleared.

## Module list (`/mods`) and module pages (`/mods/CODE`)

- Switching from these pages uses **the same warnings as above** and clears
  the working timetable too: the planner is global, so switching anywhere
  switches it. A user browsing modules with an unsaved planner gets the save
  (or clear) prompt.
- `/mods` re-renders for the new semester: the heading shows it, the list is
  reloaded (loading spinner), the search query and page number in the URL are
  kept.
- `/mods/CODE` re-renders with the new semester's data (indexes, lessons,
  exam). If the module isn't offered in the new semester, it shows the 404
  page.
- "Add to Timetable" always adds to the current semester's working timetable.
  A module not offered in it is added as a grey "not offered this semester"
  row (`data-fetching.md` §6.3).

## Where it lives

| Piece | File |
|---|---|
| Switcher and prompts (header on desktop, hamburger menu on mobile) | `src/components/navbar/SemesterSwitcher.tsx`, `src/components/MobileNav.tsx` |
| Keeping the store on the server's semester, unchosen-switch restore | `src/components/navbar/SemesterSync.tsx` |
| Cookie + store switch + refresh | `src/hooks/useSemesterSwitch.ts` |
| "Would anything be lost?" check | `src/hooks/useUnsavedTimetableCheck.ts` |
| Save / clear dialog | `src/components/SaveCurrentTimetableDialog.tsx` |
| "Switch to X?" dialog | `src/components/SemesterSwitchDialog.tsx` |
| Timetable link to another semester | `src/components/PendingTimetableGate.tsx` |
| Dropdown (open, save prompt, cross-semester) | `src/components/UserTimetableSelect.tsx` |
| Clearing the store | `switchSemester` in `src/stores/useTimetableStore.ts` |
