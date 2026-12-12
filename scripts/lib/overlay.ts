// Hand-authored overlays for parsed catalog entries: JSON keyed by catalog id. An overlay's `grants` replace the
// parsed grants and its other fields override the parsed ones; a field set to `null` is removed from the entry (JSON
// has no `undefined`). Shared by the SRD and the pack builder.
import { isLaterBook, SOURCES, type Entry, type Src } from '../../src/catalog/schema.ts';

type Nullable<T> = T extends unknown ? { [K in keyof T]?: T[K] | null } : never;
export type Overlay = Record<string, Nullable<Entry>>;

// Throws on an overlay id with no entry, so a renamed entry can't silently lose its grants.
export function applyOverlay(entries: Entry[], overlay: Overlay): Entry[] {
  const ids = new Set(entries.map((e) => e.id));
  const missing = Object.keys(overlay).filter((id) => !ids.has(id));
  if (missing.length) throw new Error(`overlay ids with no entry: ${missing.join(', ')}`);
  return entries.map((e) => {
    const o = overlay[e.id];
    if (!o) return e;
    const out: Record<string, unknown> = { ...e, ...o };
    for (const [k, v] of Object.entries(o)) if (v === null) delete out[k];
    return out as unknown as Entry;
  });
}
// The pack's overlay files as one overlay. A file belongs to one book, named by its prefix (au-spells.json); without one
// it is the PHB's. A reprint can share its id with the entry that was kept, so a file may change only its own book's
// entries. Only the PHB may replace an SRD entry.
export function bookOverlays(files: [name: string, overlay: Overlay][], entries: Entry[]): Overlay {
  const srcOf = new Map(entries.map((e) => [e.id, e.src])), out: Overlay = {};
  for (const [name, overlay] of files) {
    const book = (Object.keys(SOURCES) as Src[]).find((s) => name.startsWith(`${s}-`)) ?? 'phb';
    for (const [id, o] of Object.entries(overlay)) {
      const src = srcOf.get(id);
      if (src && src !== book) throw new Error(`${name}: ${id} is a ${src} entry`);
      if (o.replace && isLaterBook(book)) throw new Error(`${name}: ${id}: only the PHB may use replace`);
      if (out[id]) throw new Error(`${id} is overlaid twice`);
      out[id] = o;
    }
  }
  return out;
}
