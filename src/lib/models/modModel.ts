export interface ILesson {
  lesson_type: string;
  group: string;
  day: string;
  time: string;
  venue: string;
  remark: string;
}

export interface IIndex {
  index: string;
  lessons: ILesson[];
}

export interface IMod {
  course_code: string;
  course_name: string;
  academic_units: number;
  indexes: IIndex[];
  /**
   * Added by the server: the module's exam; null when the exam timetable has
   * no exam for it; undefined when there's no exam timetable for the semester.
   */
  exam?: IExam | null;
}

/** A module's exam, from the semester's exam_data.json (see the scraper). */
export interface IExam {
  course_code: string;
  course_title: string;
  /** "closed" | "open" | "restricted_open" */
  book: string;
  /** as listed by NTU, e.g. "25 November 2026", "Wednesday", "9.00 am", "1 hr 30 min" */
  date: string;
  day: string;
  time: string;
  duration: string;
  /** null until NTU publishes venues */
  venue: string | null;
  /** parsed: "2026-11-25", "0900", 90 (null if unreadable) */
  iso_date: string | null;
  start_time: string | null;
  duration_minutes: number | null;
}
