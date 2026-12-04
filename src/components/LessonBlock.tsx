"use client";
import React from "react";
import { ModIndexBasic, ModLesson } from "@/types/modtypes";
import { useShallow } from "zustand/shallow";
import { useInteractivityStore } from "@/stores/useInteractivityStore";

const minLessonBlockWidth = 6; // Minimum width for LessonBlock
const LessonBlock = ({
  lesson,
  top,
  height,
  onClick,
  hovered,
  selected,
  color,
}: {
  lesson: ModLesson;
  top: number;
  height: number;
  onClick: (lesson: ModLesson) => void;
  hovered: boolean;
  selected: ModIndexBasic | null;
  color: string;
}) => {
  const { setHoveredMod } = useInteractivityStore(
    useShallow((state) => ({
      setHoveredMod: state.setHoveredMod,
    }))
  );
  // faded color if selection ongoing & lesson is same course as selected but diff index
  return (
    <div
      className={`${
        selected &&
        selected.courseCode === lesson.courseCode &&
        selected.index !== lesson.index
          ? "opacity-50"
          : ""
      } text-white rounded-md text-center p-1 leading-tight overflow-hidden hover:opacity-80 hover:cursor-pointer transition-all duration-200 z-50`}
      style={
        {
          "--pulse-color": `${color}99`,
          marginTop: `${top}rem`,
          height: `${height}rem`,
          minWidth: `${minLessonBlockWidth}rem`,
          backgroundColor: color,
          animation: hovered ? "pulse 0.8s infinite" : "none",
        } as React.CSSProperties
      }
      data-lesson-block
      data-rowspan={lesson.rowSpan}
      onMouseEnter={() => setHoveredMod(lesson.courseCode)}
      onMouseLeave={() => setHoveredMod("")}
      onClick={() => {
        setHoveredMod("");
        onClick(lesson);
      }}
    >
      {/* measured by TimetableDiv to grow the rows until all text fits */}
      <div data-lesson-content>
      <div className="font-semibold text-xs">
        {lesson.courseCode}
        {lesson.index && lesson.index !== "0" && `(${lesson.index})`}
      </div>
      <div className="text-xs">
        {lesson.lesson_type} {lesson.group && `(${lesson.group})`}
      </div>
      {lesson.venueLines ? (
        lesson.venueLines.map((line) => (
          <div key={line} className="text-xs">
            {line}
          </div>
        ))
      ) : (
        <>
          <div className="text-xs">
            {lesson.venue && lesson.venue !== "TBA" && lesson.venue}
          </div>
          <div className="text-xs">
            {lesson.remark && lesson.remark !== "TBA" && ` - ${lesson.remark}`}
          </div>
        </>
      )}
      </div>
    </div>
  );
};

export default LessonBlock;
