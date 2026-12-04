import type { IMod } from "@/lib/models/modModel";

/** /api/mods accepts at most this many codes per request. */
const CODES_PER_REQUEST = 30;

/**
 * Client-side: full details of `codes` in the selected semester (via
 * /api/mods), split into requests of at most 30 codes.
 */
export async function loadMods(codes: string[]): Promise<IMod[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < codes.length; i += CODES_PER_REQUEST)
    chunks.push(codes.slice(i, i + CODES_PER_REQUEST));
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const res = await fetch(
        `/api/mods?codes=${encodeURIComponent(chunk.join(","))}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(`Failed to load modules (${res.status})`);
      return (await res.json()) as IMod[];
    })
  );
  return results.flat();
}
