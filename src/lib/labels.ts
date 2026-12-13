// Review labels, kept in the browser. Reading or writing storage can throw (private mode, storage
// turned off, quota full), and saved data can be anything, so every path here is guarded.

export type Labels = Record<string, boolean>;
export type GetStorage = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Only true/false labels for runs in the current sample survive a load.
export function clean(raw: unknown, ids: ReadonlySet<string>): Labels {
  const out: Labels = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (ids.has(id) && typeof v === "boolean") out[id] = v;
  }
  return out;
}

export function load(storage: GetStorage, key: string, ids: ReadonlySet<string>): { labels: Labels; ok: boolean } {
  try {
    const text = storage().getItem(key);
    return { labels: text ? clean(JSON.parse(text), ids) : {}, ok: true };
  } catch {
    return { labels: {}, ok: false };
  }
}

// Returns false when the labels could not be saved; the page keeps them in memory and says so.
export function save(storage: GetStorage, key: string, labels: Labels): boolean {
  try {
    const s = storage();
    if (Object.keys(labels).length === 0) s.removeItem(key);
    else s.setItem(key, JSON.stringify(labels));
    return true;
  } catch {
    return false;
  }
}
