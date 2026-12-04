// Lets code outside the planner (e.g. the header's semester switcher) wait for
// a pending autosave to be written before it changes what's open.
let flusher: (() => Promise<void>) | null = null;

export function registerAutosaveFlush(fn: () => Promise<void>): () => void {
  flusher = fn;
  return () => {
    if (flusher === fn) flusher = null;
  };
}

export async function flushAutosave(): Promise<void> {
  await flusher?.();
}
