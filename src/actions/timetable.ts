"use server";
import { prisma } from "@/lib/prisma";
import { getUserId } from "@/auth";
import { ModIndexBasic } from "@/types/modtypes";
import { Prisma, timetable } from "@prisma/client";
import { z } from "zod";
import { getSelectedSemester } from "@/lib/semester";

const MAX_MODS_PER_TIMETABLE = 30;

const TimetableNameSchema = z.string().trim().min(1).max(100);
const TimetableIdSchema = z.number().int().positive();
const ModIndexesSchema = z
  .array(
    z.object({
      courseName: z.string().max(200),
      courseCode: z.string().max(20),
      index: z.string().max(20),
    })
  )
  .max(MAX_MODS_PER_TIMETABLE);

async function requireUserId(): Promise<string> {
  const userId = await getUserId();
  if (!userId) {
    throw new Error("User not authenticated");
  }
  return userId;
}

export async function addTimetable(
  timetableName: string,
  modIndexes: ModIndexBasic[]
): Promise<timetable> {
  const userId = await requireUserId();
  const name = TimetableNameSchema.parse(timetableName);
  const data = ModIndexesSchema.parse(modIndexes);
  // tag with the semester the server is serving, never a client-supplied value
  const semester = await getSelectedSemester();
  try {
    return await prisma.timetable.create({
      data: {
        name,
        modindexes: data as Prisma.InputJsonArray,
        userId,
        semester,
      },
    });
  } catch (error) {
    console.error("Error adding timetable:", error);
    throw new Error("Error adding timetable");
  }
}

export async function deleteTimetable(timetableId: number) {
  const userId = await requireUserId();
  const id = TimetableIdSchema.parse(timetableId);
  // deleteMany so a timetable that isn't the user's is a no-op rather than a throw
  const { count } = await prisma.timetable.deleteMany({
    where: { id, userId },
  });
  if (count === 0) {
    throw new Error("Timetable not found");
  }
}

export async function editTimetable(
  timetableId: number,
  modIndexes: ModIndexBasic[]
): Promise<timetable> {
  const userId = await requireUserId();
  const id = TimetableIdSchema.parse(timetableId);
  const data = ModIndexesSchema.parse(modIndexes);
  const semester = await getSelectedSemester();

  const existing = await prisma.timetable.findFirst({
    where: { id, userId },
    select: { semester: true },
  });
  if (!existing) {
    throw new Error("Timetable not found");
  }
  // Mods are only valid for the semester they were picked in. Refuse to write
  // another semester's selection into a tagged timetable.
  if (existing.semester && existing.semester !== semester) {
    throw new Error(
      "This timetable belongs to a different semester. Switch to that semester to edit it."
    );
  }
  try {
    return await prisma.timetable.update({
      where: { id, userId },
      data: {
        modindexes: data as Prisma.InputJsonArray,
        // timetables saved before semesters were tracked get tagged on first save
        semester,
      },
    });
  } catch (error) {
    console.error("Error editing timetable:", error);
    throw new Error("Error editing timetable");
  }
}

export async function getUserTimetables(): Promise<timetable[]> {
  const userId = await requireUserId();
  try {
    return await prisma.timetable.findMany({
      where: { userId },
    });
  } catch (error) {
    console.error("Error fetching user timetables:", error);
    throw new Error("Error fetching user timetables");
  }
}

export async function getTimetableById(
  timetableId: string
): Promise<timetable | null> {
  const userId = await requireUserId();
  const parsed = TimetableIdSchema.safeParse(Number(timetableId));
  if (!parsed.success) return null;
  try {
    return await prisma.timetable.findFirst({
      where: { id: parsed.data, userId },
    });
  } catch (error) {
    console.error("Error fetching timetable by ID:", error);
    throw new Error("Error fetching timetable by ID");
  }
}
