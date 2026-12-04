import { NextRequest, NextResponse } from "next/server";
import { fetchMods } from "@/actions/getMods";

/**
 * GET /api/mods?codes=SC2008,SC2006 — full details of these modules in the
 * selected semester (cookie). Codes not offered that semester are left out.
 *
 * The planner loads module details through this route rather than the
 * fetchMods server action: a server action's result can be dropped when a
 * navigation (e.g. router.replace) happens while it is in flight.
 */
export async function GET(req: NextRequest) {
  const codes = (req.nextUrl.searchParams.get("codes") ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  try {
    const mods = await fetchMods(codes);
    return NextResponse.json(mods, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load modules";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
