"use client";
import { IMod } from "@/lib/models/modModel";
import React from "react";
import { Button } from "./ui/button";
import { useRouter } from "next/navigation";

const AddModButton = ({ mod }: { mod: IMod }) => {
  const router = useRouter();
  const handleClick = () => {
    // the planner adds it after loading the open timetable
    router.push(`/plan?add=${encodeURIComponent(mod.course_code)}`);
  };
  return (
    <Button
      className="w-fit"
      onClick={handleClick}
      disabled={mod.indexes.length === 0}
    >
      Add to Timetable
    </Button>
  );
};

export default AddModButton;
