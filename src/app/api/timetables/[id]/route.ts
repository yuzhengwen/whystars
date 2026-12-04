import { NextResponse } from "next/server";
import { getUserId } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  // only authenticated users can access this route
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const timetableId = Number(id);
  if (!Number.isInteger(timetableId) || timetableId <= 0) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  const timetable = await prisma.timetable.findFirst({
    where: { userId, id: timetableId },
    select: {
      name: true,
      modindexes: true,
    },
  });
  if (!timetable) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(timetable);
}
