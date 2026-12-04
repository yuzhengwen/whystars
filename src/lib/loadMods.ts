import type { IMod } from "@/lib/models/modModel";

/** Client-side: full details of `codes` in the selected semester (via /api/mods). */
export async function loadMods(codes: string[]): Promise<IMod[]> {
  if (codes.length === 0) return [];
  const res = await fetch(
    `/api/mods?codes=${encodeURIComponent(codes.join(","))}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`Failed to load modules (${res.status})`);
  return res.json();
}
