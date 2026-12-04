"use client";
import ModListItem from "@/components/ModListItem";
import TimetableDiv from "@/components/TimetableDiv";
import { IMod } from "@/lib/models/modModel";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ModSearchBar from "@/components/ModSearchBar";
import {
  ModInfoBasic,
  ModIndexBasic,
  sanitizeModIndexes,
} from "@/types/modtypes";
import { useTimetableStore } from "@/stores/useTimetableStore";
import { loadMods } from "@/lib/loadMods";
import { useSession } from "next-auth/react";
import UserTimetableSelect from "./UserTimetableSelect";
import GenerateSchedule from "./GenerateSchedule";
import { useInitialTimetable } from "@/context/TimetableContexts";
import DownloadButton from "./DownloadButton";
import { useModColorStore } from "@/stores/useModColorStore";
import { useTimetableGrid } from "@/hooks/useTimetableGrid";
import { X } from "lucide-react";
import { findExamClashes } from "@/lib/exams";
import ExamList from "./ExamList";
import SectionHeading from "./SectionHeading";

export default function TimetableApp() {
  const session = useSession();
  const {
    modIndexesBasic,
    setModIndexesBasic,
    setCourseIndex,
    removeCourse,
    setCurrentTimetable,
    currentTimetable,
  } = useTimetableStore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const modColors = useModColorStore((state) => state.modColors);
  const [mods, setMods] = useState<IMod[]>([]); // contains full mod details
  // mods list with full details automatically updated
  // this has some delay, which means if any component is relying on this, there will be some delay

  // course codes covered by the last completed fetch
  const [fetchedCodes, setFetchedCodes] = useState<Set<string>>(new Set());
  useEffect(() => {
    let cancelled = false; // ignore responses from superseded requests
    const codes = modIndexesBasic.map((m) => m.courseCode);
    if (codes.length === 0) {
      // e.g. right after switching semester: clear at once, nothing to fetch
      setMods([]);
      setFetchedCodes(new Set());
      return;
    }
    loadMods(codes)
      .then((loaded) => {
        if (cancelled) return;
        // a module with no indexes can't be placed: list it as unavailable
        const newMods = loaded.filter((m) => m.indexes.length > 0);
        setMods(newMods);
        setFetchedCodes(new Set(codes));
        // A stored index the module no longer has (old data, edited storage)
        // would be drawn as the first index while the picker shows the stale
        // one: store the first index so both agree.
        const byCode = new Map(newMods.map((m) => [m.course_code, m]));
        let changed = false;
        const repaired = modIndexesBasic.map((m) => {
          const mod = byCode.get(m.courseCode);
          if (!mod || mod.indexes.some((i) => i.index === m.index)) return m;
          changed = true;
          return { ...m, index: mod.indexes[0].index };
        });
        if (changed) setModIndexesBasic(repaired);
      })
      .catch((err) => console.error("Failed to load mods:", err));
    return () => {
      cancelled = true;
    };
  }, [modIndexesBasic, setModIndexesBasic]);

  // courses saved in the timetable that aren't in the current semester's data
  // (only codes a completed fetch asked for, so newly added mods don't flash here)
  const unavailableMods = useMemo(() => {
    const loaded = new Set(mods.map((m) => m.course_code));
    return modIndexesBasic.filter(
      (m) => fetchedCodes.has(m.courseCode) && !loaded.has(m.courseCode)
    );
  }, [mods, modIndexesBasic, fetchedCodes]);

  // Details of the modules currently in the working timetable, in its order.
  // `mods` holds the last fetched details and can lag behind (or outlive) the
  // selection, e.g. right after switching semester, so everything shown is
  // derived from the selection instead.
  const selectedMods = useMemo(() => {
    const byCode = new Map(mods.map((m) => [m.course_code, m]));
    return modIndexesBasic
      .map((m) => byCode.get(m.courseCode))
      .filter((m): m is IMod => m !== undefined);
  }, [mods, modIndexesBasic]);

  // for the input fields to sync with the selected mod indexes
  const selectedIndexes = useMemo(() => {
    if (!modIndexesBasic) return {};
    const map: Record<string, string> = {};
    modIndexesBasic.forEach(({ courseCode, index }) => {
      map[courseCode] = index;
    });
    return map;
  }, [modIndexesBasic]);

  const selectedStrings = useMemo(() => {
    return modIndexesBasic ? modIndexesBasic.map((m) => m.courseCode) : [];
  }, [modIndexesBasic]);

  // set initial timetable (if any)
  const initialTimetable = useInitialTimetable();
  // id of the timetable from the URL that was last handled; reset when the URL
  // has no timetable, so opening the same one again later still loads it
  const handledInitialId = useRef<number | null>(null);
  useEffect(() => {
    if (!initialTimetable) {
      handledInitialId.current = null;
      return;
    }
    // Only load a timetable when it's newly opened. A refresh can hand the same
    // one back, e.g. while switching semester away from it (the store was just
    // cleared and the URL still has its id) — loading it then would bring its
    // modules back into the new semester.
    if (handledInitialId.current === initialTimetable.id) return;
    handledInitialId.current = initialTimetable.id;
    const { currentTimetable: open, semester } = useTimetableStore.getState();
    if (
      initialTimetable.semester &&
      semester &&
      initialTimetable.semester !== semester
    )
      return;
    // Already open (e.g. came back from another page, or the URL was just
    // tidied): the local copy is the newest and is being autosaved, so keep it.
    if (open?.id === initialTimetable.id) return;
    setCurrentTimetable(initialTimetable);
    // keep the valid entries of an old or damaged saved list
    setModIndexesBasic(sanitizeModIndexes(initialTimetable.modindexes));
  }, [setModIndexesBasic, initialTimetable, setCurrentTimetable]);

  // Came back to /plan (e.g. via the nav link) while a cloud timetable is
  // open in this session: put its id back in the URL instead of dropping it.
  const urlTimetableId = searchParams.get("timetableId");
  useEffect(() => {
    if (session.status !== "authenticated") return;
    if (urlTimetableId || initialTimetable || !currentTimetable) return;
    // Only the address changes: the timetable is already loaded locally, and a
    // navigation here would re-render the page from the server mid-load.
    const params = new URLSearchParams(window.location.search);
    params.set("timetableId", String(currentTimetable.id));
    window.history.replaceState(null, "", `/plan?${params.toString()}`);
  }, [
    session.status,
    urlTimetableId,
    initialTimetable,
    currentTimetable,
  ]);

  // Adds a module with its first index. A module that isn't offered this
  // semester (or has no indexes) is still added: like any such module already
  // in the timetable, it's listed greyed out and left out of the grid.
  const addModByCode = useCallback(
    async (courseCode: string) => {
      const code = courseCode.trim().toUpperCase();
      if (!code) return;
      // already in the timetable: keep its chosen index
      const { modIndexesBasic: current } = useTimetableStore.getState();
      if (current.some((m) => m.courseCode === code)) return;
      const [mod] = await loadMods([code]);
      setCourseIndex(
        code,
        mod?.course_name ?? code,
        mod?.indexes[0]?.index ?? ""
      );
    },
    [setCourseIndex]
  );
  const handleAddMod = (selected: ModInfoBasic) =>
    addModByCode(selected.course_code).catch((err) =>
      console.error("Failed to add mod:", err)
    );

  // "/plan?add=CODE" (from a module page's "Add to Timetable"): add it once the
  // timetable is loaded, so loading the cloud timetable can't overwrite it.
  const addCode = searchParams.get("add");
  const handledAdd = useRef<string | null>(null);
  useEffect(() => {
    if (!addCode || handledAdd.current === addCode) return;
    if (session.status === "loading") return;
    if (session.status === "authenticated") {
      // wait until the timetable in the URL is loaded (an already-open one
      // stays as it is, see the initial-timetable effect)
      if (initialTimetable && currentTimetable?.id !== initialTimetable.id)
        return;
    }
    handledAdd.current = addCode;
    addModByCode(addCode)
      .catch((err) => console.error("Failed to add mod:", err))
      .finally(() => {
        const params = new URLSearchParams(window.location.search);
        params.delete("add");
        const qs = params.toString();
        router.replace(qs ? `/plan?${qs}` : "/plan");
      });
  }, [
    addCode,
    addModByCode,
    currentTimetable,
    initialTimetable,
    router,
    session.status,
  ]);

  // show validity of timetable
  const [valid, setValid] = useState(true);
  const [clashingModIndexes, setClashingModIndexes] = useState<ModIndexBasic[]>(
    []
  );
  const {
    grid: timetableGrid,
    earliestStartTime,
    latestEndTime,
  } = useTimetableGrid(selectedMods, modIndexesBasic);
  useEffect(() => {
    async function checkValidity() {
      console.log("Timetable grid updated", timetableGrid);
      const { isValid, clashingModIndexes } = await timetableGrid.isValid();
      setClashingModIndexes(Array.from(clashingModIndexes.values()));
      setValid(isValid);
    }
    checkValidity();
  }, [timetableGrid]);

  // exams of the selected modules must not overlap either (independent of index)
  const examClashes = useMemo(() => findExamClashes(selectedMods), [selectedMods]);
  const examClashCodes = useMemo(
    () => new Set(examClashes.flatMap((c) => [c.a.course_code, c.b.course_code])),
    [examClashes]
  );

  // calculate total aus
  const aus: number = useMemo(() => {
    return selectedMods.reduce((total, mod) => {
      return total + mod.academic_units;
    }, 0);
  }, [selectedMods]);
  return (
    // same padding on both sides of the page; the gap separates the two columns
    <div className="flex flex-col md:flex-row w-full justify-center items-start gap-6 md:gap-10 px-5 md:px-10">
      <div className="flex flex-col w-full md:w-1/3 justify-start items-start">
        <DownloadButton
          mods={selectedMods}
          modIndexesBasic={modIndexesBasic}
          modColors={modColors}
          title={currentTimetable?.name ?? "My Timetable"}
        />
        {session.status === "authenticated" && <UserTimetableSelect />}
        <GenerateSchedule mods={selectedMods} />
        {/* <AiButton /> */}
        <ModSearchBar
          selectedStrings={selectedStrings}
          onSelect={handleAddMod}
        />
        <span>Modules Count: {modIndexesBasic.length} <span className="ml-5 text-gray-500">{aus} AU{aus>1?"s":""}</span></span><br />
        Earliest Start Time: {earliestStartTime} <br />
        Latest End Time: {latestEndTime} <br />
        <div>
          Timetable Shown:{" "}
          {valid && examClashes.length === 0 ? (
            <span className="text-green-500">Valid</span>
          ) : (
            <span className="text-red-600">Contains Clashes</span>
          )}
          {clashingModIndexes.length > 0 && (
            <div className="text-red-600">
              {clashingModIndexes.map((modIndex) => (
                <div key={modIndex.index}>
                  {
                    mods.find((m) => m.course_code === modIndex.courseCode)
                      ?.course_name
                  }{" "}
                  {modIndex.index}
                </div>
              ))}
            </div>
          )}
          {examClashes.length > 0 && (
            <div className="text-red-600">
              {examClashes.map(({ a, b, exam }) => (
                <div key={`${a.course_code}-${b.course_code}`}>
                  Exam clash: {a.course_code} &amp; {b.course_code} ({exam.date},{" "}
                  {exam.time})
                </div>
              ))}
            </div>
          )}
        </div>
        {modIndexesBasic.length > 0 && <SectionHeading>Modules</SectionHeading>}
        {unavailableMods.map((m) => (
          <div
            key={m.courseCode}
            className="flex w-full items-start justify-between gap-2 p-4 border-b-2 text-muted-foreground"
          >
            <div className="flex flex-col">
              <span className="line-through">{m.courseName}</span>
              <span className="text-sm">
                {[
                  // a module added without data has its code as its name
                  m.courseName !== m.courseCode ? m.courseCode : null,
                  m.index ? `index ${m.index}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {m.courseName !== m.courseCode || m.index ? " — " : ""}not
                offered this semester
              </span>
            </div>
            <button
              type="button"
              aria-label={`Remove ${m.courseCode}`}
              className="cursor-pointer flex-shrink-0 rounded-md p-1 -m-1 transition-colors hover:bg-black/10 dark:hover:bg-white/15"
              onClick={() => removeCourse(m.courseCode)}
            >
              <X />
            </button>
          </div>
        ))}
        {selectedMods.map((mod: IMod) => (
          <ModListItem
            key={mod.course_code}
            mod={mod}
            onIndexChange={(mod, newIndex) => {
              setCourseIndex(mod.course_code, mod.course_name, newIndex);
            }}
            onRemove={(mod) => {
              removeCourse(mod.course_code);
            }}
            defaultIndex={
              selectedIndexes[mod.course_code] || mod.indexes[0].index
            }
          />
        ))}
        <ExamList mods={selectedMods} clashingCodes={examClashCodes} />
      </div>
      <TimetableDiv
        mods={selectedMods}
        modIndexesBasic={modIndexesBasic}
        modColors={modColors}
      />
    </div>
  );
}
