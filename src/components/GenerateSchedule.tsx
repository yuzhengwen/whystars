"use client";
import { generateSchedules } from "@/lib/scheduler";
import { IMod } from "@/lib/models/modModel";
import { useTimetableStore } from "@/stores/useTimetableStore";
import React, { useCallback, useEffect, useState } from "react";
import { Button } from "./ui/button";
import { ModIndexBasic } from "@/types/modtypes";
import { Spinner } from "./ui/spinner";
import ConstraintsInput, {
  AddBlacklistButton,
} from "./constraint-inputs/ConstraintsInput";
import { useConstraintsStore } from "@/stores/useConstraintsStore";

type Props = {
  mods: IMod[];
};

const GenerateSchedule = ({ mods }: Props) => {
  const [loading, setLoading] = useState(false);
  const { setCourseIndex, currentTimetable, modIndexesBasic } =
    useTimetableStore();
  const [schedules, setSchedules] = useState<ModIndexBasic[][]>([]);
  const [index, setIndex] = useState<number>(0);
  const [indexInput, setIndexInput] = useState<string>("");
  const { dayConfigs, lockedList: lockedList } = useConstraintsStore();

  // without schedules as dependency it can use old value due to function closure
  const setIndexHelper = useCallback(
    (index: number) => {
      setIndex(index);
      setIndexInput((index + 1).toString());
      schedules[index].forEach((schedule) => {
        setCourseIndex(
          schedule.courseCode,
          schedule.courseName,
          schedule.index
        );
      });
    },
    [schedules, setCourseIndex]
  );
  const handleGenerateSchedule = async () => {
    setLoading(true);
    try {
      const { generatedSchedules, error } = await generateSchedules(
        mods,
        dayConfigs,
        modIndexesBasic.filter((mod) => lockedList.includes(mod.courseCode))
      );
      if (!generatedSchedules || generatedSchedules.length === 0) {
        setSchedules([]); //clear out schedules
        alert(error);
        return;
      }
      setSchedules(generatedSchedules);
    } catch (err) {
      console.error("Schedule generation failed:", err);
      setSchedules([]);
      alert("Something went wrong while generating schedules.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    if (schedules.length > 0) {
      setIndexHelper(0);
    }
  }, [schedules, setIndexHelper]);
  // when we open another timetable or add/remove mods, reset the schedules
  useEffect(() => {
    setSchedules([]);
  }, [currentTimetable, modIndexesBasic.length]);
  return (
    <div className="flex flex-col items-start justify-center w-full mt-4 gap-2 mb-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleGenerateSchedule();
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">Generate Schedules</Button>
          <AddBlacklistButton />
          {loading && <Spinner />}
        </div>
        <ConstraintsInput />
      </form>
      {schedules.length > 0 && (
        <div className="flex flex-col gap-2">
          <div>Valid Schedules Found: {schedules.length}</div>
          <div className="flex items-center justify-between w-full gap-2">
            <Button
              variant={"secondary"}
              onClick={() => {
                if (index > 0) setIndexHelper(index - 1);
                else setIndexHelper(schedules.length - 1);
              }}
            >
              Prev
            </Button>

            {
              <>
                <input
                  className="w-8 text-center p-1"
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    const inputStr = e.currentTarget.value.trim();
                    const inputIndex = parseInt(e.currentTarget.value, 10) - 1;
                    if (!inputStr || inputStr === "" || isNaN(inputIndex)) {
                      alert("Please enter a valid number");
                      return;
                    }
                    if (inputIndex >= 0 && inputIndex < schedules.length)
                      setIndexHelper(inputIndex);
                    else alert("Index out of range");
                  }}
                  onChange={(e) => {
                    setIndexInput(e.currentTarget.value);
                  }}
                  type="text"
                  value={indexInput}
                />
                {`/ ${schedules.length}`}
              </>
            }
            <Button
              variant={"secondary"}
              onClick={() => {
                if (index < schedules.length - 1) setIndexHelper(index + 1);
                else setIndexHelper(0);
              }}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default GenerateSchedule;
