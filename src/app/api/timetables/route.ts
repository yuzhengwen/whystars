import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getUserId } from "@/auth";

export async function GET() {
  // only authenticated users can access this route
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const timetables = await prisma.timetable.findMany({
    where: { userId },
  });
  return NextResponse.json(timetables);
}
