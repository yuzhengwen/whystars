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
  ModIndexBasicArraySchema,
} from "@/types/modtypes";
import { useTimetableStore } from "@/stores/useTimetableStore";
import { fetchMod, fetchMods } from "@/actions/getMods";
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
    fetchMods(codes)
      .then((newMods) => {
        if (cancelled) return;
        setMods(newMods);
        setFetchedCodes(new Set(codes));
      })
      .catch((err) => console.error("Failed to load mods:", err));
    return () => {
      cancelled = true;
    };
  }, [modIndexesBasic]);

  // courses saved in the timetable that aren't in the current semester's data
  // (only codes a completed fetch asked for, so newly added mods don't flash here)
  const unavailableMods = useMemo(() => {
    const loaded = new Set(mods.map((m) => m.course_code));
    return modIndexesBasic.filter(
      (m) => fetchedCodes.has(m.courseCode) && !loaded.has(m.courseCode)
    );
  }, [mods, modIndexesBasic, fetchedCodes]);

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
  useEffect(() => {
    if (!initialTimetable) return;
    // Already open (e.g. came back from another page, or the URL was just
    // tidied): the local copy is the newest and is being autosaved, so keep it.
    if (useTimetableStore.getState().currentTimetable?.id === initialTimetable.id)
      return;
    setCurrentTimetable(initialTimetable);
    const parsed = ModIndexBasicArraySchema.safeParse(
      initialTimetable.modindexes
    );
    setModIndexesBasic(parsed.success ? parsed.data : []);
  }, [setModIndexesBasic, initialTimetable, setCurrentTimetable]);

  // Came back to /plan (e.g. via the nav link) while a cloud timetable is
  // open in this session: put its id back in the URL instead of dropping it.
  const urlTimetableId = searchParams.get("timetableId");
  useEffect(() => {
    if (session.status !== "authenticated") return;
    if (urlTimetableId || initialTimetable || !currentTimetable) return;
    const params = new URLSearchParams(window.location.search);
    params.set("timetableId", String(currentTimetable.id));
    router.replace(`/plan?${params.toString()}`);
  }, [
    session.status,
    urlTimetableId,
    initialTimetable,
    currentTimetable,
    router,
  ]);

  const addModByCode = useCallback(
    async (courseCode: string) => {
      const newMod = await fetchMod(courseCode);
      if (newMod.indexes.length === 0) {
        alert(`${courseCode} has no indexes this semester.`);
        return;
      }
      setCourseIndex(
        newMod.course_code,
        newMod.course_name,
        newMod.indexes[0].index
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
      // wait until the timetable in the URL is loaded, or until the URL has
      // been pointed at the already-open one (effect above)
      if (initialTimetable && currentTimetable?.id !== initialTimetable.id)
        return;
      if (!initialTimetable && currentTimetable) return;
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
  } = useTimetableGrid(mods, modIndexesBasic);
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
  const selectedMods = useMemo(() => {
    const selected = new Set(modIndexesBasic.map((m) => m.courseCode));
    return mods.filter((m) => selected.has(m.course_code));
  }, [mods, modIndexesBasic]);
  const examClashes = useMemo(() => findExamClashes(selectedMods), [selectedMods]);
  const examClashCodes = useMemo(
    () => new Set(examClashes.flatMap((c) => [c.a.course_code, c.b.course_code])),
    [examClashes]
  );

  // calculate total aus
  const aus: number = useMemo(() => {
    return mods.reduce((total, mod) => {
      return total + mod.academic_units;
    }, 0);
  }, [mods]);
  return (
    // same padding on both sides of the page; the gap separates the two columns
    <div className="flex flex-col md:flex-row w-full justify-center items-start gap-6 md:gap-10 px-5 md:px-10">
      <div className="flex flex-col w-full md:w-1/3 justify-start items-start">
        <DownloadButton
          mods={mods}
          modIndexesBasic={modIndexesBasic}
          modColors={modColors}
          title={currentTimetable?.name ?? "My Timetable"}
        />
        {session.status === "authenticated" && <UserTimetableSelect />}
        <GenerateSchedule mods={mods} />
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
                {m.courseCode} · index {m.index} — not offered this semester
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
        {mods.map((mod: IMod) => (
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
        mods={mods}
        modIndexesBasic={modIndexesBasic}
        modColors={modColors}
      />
    </div>
  );
}
