"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDebouncedCallback } from "use-debounce";
import { editTimetable } from "@/actions/timetable";
import { useTimetableStore } from "@/stores/useTimetableStore";
import {
  fingerprintModIndexes,
  fingerprintStoredModIndexes,
  ModIndexBasic,
} from "@/types/modtypes";
import { registerAutosaveFlush } from "@/lib/autosave";

export type AutosaveStatus = "idle" | "saving" | "saved" | "error";

const AUTOSAVE_DELAY_MS = 600;

const fingerprint = fingerprintModIndexes;
const storedFingerprint = fingerprintStoredModIndexes;

/**
 * Saves the working timetable to the open cloud timetable whenever it changes
 * (debounced). Pending saves are flushed before another timetable is opened,
 * when the semester switches, and when the page is hidden.
 */
export function useAutosave() {
  const current = useTimetableStore((s) => s.currentTimetable);
  const mods = useTimetableStore((s) => s.modIndexesBasic);
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  // what the open timetable holds on the server, as far as we know
  const lastSaved = useRef<{ id: number; fp: string } | null>(null);

  const save = useCallback(async (id: number, list: ModIndexBasic[]) => {
    try {
      await editTimetable(id, list);
      if (lastSaved.current?.id === id) {
        lastSaved.current = { id, fp: fingerprint(list) };
      }
      setStatus("saved");
    } catch (err) {
      console.error("Autosave failed:", err);
      setStatus("error");
    }
  }, []);

  const debounced = useDebouncedCallback(save, AUTOSAVE_DELAY_MS);

  const flush = useCallback(async () => {
    await debounced.flush();
  }, [debounced]);

  useEffect(() => registerAutosaveFlush(flush), [flush]);

  useEffect(() => {
    const onHide = () => void debounced.flush();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [debounced]);

  useEffect(() => {
    if (!current) {
      void debounced.flush();
      lastSaved.current = null;
      return;
    }
    if (lastSaved.current?.id !== current.id) {
      // a different timetable was opened: write out the previous one's pending
      // change first, then take the new one's stored content as the baseline
      if (debounced.isPending()) void debounced.flush();
      lastSaved.current = {
        id: current.id,
        fp: storedFingerprint(current.modindexes),
      };
      setStatus("idle");
    }
    if (fingerprint(mods) === lastSaved.current.fp) return;
    setStatus("saving");
    debounced(current.id, mods);
  }, [current, mods, debounced]);

  return { status, flush, cancel: debounced.cancel };
}
