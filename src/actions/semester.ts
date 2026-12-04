"use server";
import { cookies } from "next/headers";
import { getAvailableSemesters, SEMESTER_COOKIE } from "@/lib/semester";

/** Persist the user's semester choice. Only semesters that exist are accepted. */
export async function setSemester(semester: string): Promise<void> {
  const available = await getAvailableSemesters();
  if (!available.includes(semester)) {
    throw new Error("Unknown semester");
  }
  (await cookies()).set(SEMESTER_COOKIE, semester, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
}
