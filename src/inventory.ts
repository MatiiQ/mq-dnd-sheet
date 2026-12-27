// The item list in sections: sections the player names and orders, and moving items between them.
// Pure functions (Character → Character), each returning c itself when nothing changes. Imported by components and
// tests only; logic.ts never imports this file.
import { itemOf, setHands } from './hands';
import { removeRef, COINS, coinWeight, isContainer, newId, removalSummary, withoutKeys } from './logic';
import type { Character, Item, Section } from './types';

// The list for items with no section (or one that is gone): always last, never renamed or removed.
export const DEFAULT_SECTION = 'Other items';

const hasSection = (c: Character, id: string) => c.sections.some((s) => s.id === id);

// bagId: a section inside that container; refused when it names no container.
export function addSection(c: Character, name: string, bagId?: string): Character {
  const n = name.trim(), bag = bagId === undefined ? undefined : itemOf(c, bagId);
  if (!n || (bagId !== undefined && (!bag || !isContainer(bag)))) return c;
  return { ...c, sections: [...c.sections, { id: newId(), name: n, ...(bagId !== undefined ? { in: bagId } : {}) }] };
}

// A blank name is refused: migrate() drops blank-named sections, so the section would be lost on reload.
export function renameSection(c: Character, id: string, name: string): Character {
  const n = name.trim();
  if (!n || !hasSection(c, id)) return c;
  return { ...c, sections: c.sections.map((s) => (s.id === id ? { ...s, name: n } : s)) };
}

// Swaps an entry with the nearest one in that direction that is beside it (in the same place). Returns list itself when there is none.
function swapNear<E extends { id: string }>(list: E[], id: string, dir: -1 | 1, beside: (a: E, b: E) => boolean): E[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return list;
  let j = i + dir;
  while (j >= 0 && j < list.length && !beside(list[i], list[j])) j += dir;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// Swaps with the nearest section in that direction in the same place (the main list or the same bag).
export function moveSection(c: Character, id: string, dir: -1 | 1): Character {
  const sections = swapNear(c.sections, id, dir, (a, b) => a.in === b.in);
  return sections === c.sections ? c : { ...c, sections };
}

// Its items go back to the default list (a bag section's items stay in the bag, unsectioned).
export function removeSection(c: Character, id: string): Character {
  if (!hasSection(c, id)) return c;
  return { ...c, sections: c.sections.filter((s) => s.id !== id), inv: c.inv.map((i) => (i.sec === id ? withoutKeys(i, ['sec']) : i)) };
}

// Puts an item in a section (null: the default list). A main-list section takes the item out of its container; a
// bag's section puts it in that bag (refused when moveInto refuses).
export function setItemSection(c: Character, itemId: string, sec: string | null): Character {
  const s = sec === null ? undefined : c.sections.find((x) => x.id === sec);
  if (!itemOf(c, itemId) || (sec !== null && !s)) return c;
  if (s?.in) {
    const inside = itemOf(c, itemId)!.in === s.in ? c : moveInto(c, itemId, s.in);
    if (inside === c && itemOf(c, itemId)!.in !== s.in) return c;
    return { ...inside, inv: inside.inv.map((i) => (i.id === itemId ? { ...i, sec: s.id } : i)) };
  }
  return { ...c, inv: c.inv.map((i) => (i.id !== itemId ? i : sec === null ? withoutKeys(i, ['in', 'sec']) : { ...withoutKeys(i, ['in']), sec })) };
}

const ownSec = (c: Character, i: Item) => (i.sec !== undefined && hasSection(c, i.sec) ? i.sec : null);
// The main list's sections in order, then the default list (sec null) last, each with its items in list order.
export function inventoryGroups(c: Character): { sec: Section | null; items: Item[] }[] {
  return [...c.sections.filter((s) => !s.in), null].map((sec) => ({ sec, items: c.inv.filter((i) => !i.in && ownSec(c, i) === (sec?.id ?? null)) }));
}
// A bag's sections in order, then its unsectioned contents (sec null).
export function bagGroups(c: Character, bagId: string): { sec: Section | null; items: Item[] }[] {
  return [...c.sections.filter((s) => s.in === bagId), null].map((sec) => ({ sec, items: c.inv.filter((i) => i.in === bagId && ownSec(c, i) === (sec?.id ?? null)) }));
}

// Swaps an item with the nearest one in that direction in the same list (its section, the default list or its bag).
export function moveItem(c: Character, id: string, dir: -1 | 1): Character {
  const inv = swapNear(c.inv, id, dir, (a, b) => a.in === b.in && ownSec(c, a) === ownSec(c, b));
  return inv === c.inv ? c : { ...c, inv };
}

// Puts an item into an extradimensional container (straight across from another one). The item is no longer equipped
// or in hand, and leaves its section (a section belongs to one place); an attunement slot keeps it and shows "not equipped". The whole row moves (no partial-quantity split).
// Refused (c itself) for a missing item or container, a container target that isn't one, a container item, or itself.
export function moveInto(c: Character, itemId: string, bagId: string): Character {
  const it = itemOf(c, itemId), bag = itemOf(c, bagId);
  if (!it || !bag || !isContainer(bag) || isContainer(it) || itemId === bagId) return c;
  const next = { ...c, inv: c.inv.map((i) => (i.id === itemId ? { ...withoutKeys(i, ['sec']), in: bagId, eq: false } : i)) };
  return setHands(next, next.hands.filter((id) => id !== itemId));
}

// Takes an item out of its container, to the default list (its bag section stays in the bag).
export function takeOut(c: Character, itemId: string): Character {
  const it = itemOf(c, itemId);
  return it?.in ? { ...c, inv: c.inv.map((i) => (i.id === itemId ? withoutKeys(i, ['in', 'sec']) : i)) } : c;
}

const contentsOf = (c: Character, bagId: string) => c.inv.filter((i) => i.in === bagId);

// Removes a container. 'out' is the plain item removal: its contents come out and its coins go to the purse. 'remove'
// removes each content item through the same removal, then the bag with its coins.
export function removeContainer(c: Character, bagId: string, contents: 'out' | 'remove'): Character {
  if (contents === 'out') return removeRef(c, { kind: 'item', id: bagId });
  const emptied = contentsOf(c, bagId).reduce((x, i) => removeRef(x, { kind: 'item', id: i.id }), c);
  return removeRef({ ...emptied, inv: emptied.inv.map((i) => (i.id === bagId ? withoutKeys(i, COINS) : i)) }, { kind: 'item', id: bagId });
}

// What the removal confirm shows: the bag's removalSummary, plus with 'remove' each content item (by name) and its own
// removalSummary, once each.
export function removeContainerSummary(c: Character, bagId: string, contents: 'out' | 'remove'): { goes: string[]; keep: string[] } {
  const own = removalSummary(c, { kind: 'item', id: bagId });
  if (contents === 'out') return own;
  const parts = contentsOf(c, bagId).map((i) => { const s = removalSummary(c, { kind: 'item', id: i.id }); return { goes: [i.name, ...s.goes], keep: s.keep }; });
  const once = (xs: string[]) => [...new Set(xs)];
  return { goes: once([...own.goes, ...parts.flatMap((p) => p.goes)]), keep: once([...own.keep, ...parts.flatMap((p) => p.keep)]) };
}

// A container's load in lb: its contents (weight × quantity) and its coins (fifty to the pound, PHB p.213), against its
// capacity (null: none given, as for a Portable Hole). One row is one container whatever its quantity: one block, one
// set of coins, one capacity (not multiplied); its own weight counts wt × qty toward the character like any item. The
// Handy Haversack's 900 lb is its central pouch (500 lb) and two side pouches (200 lb each) as one total; the
// per-pouch limits are not modelled (a deliberate simplification).
export function containerLoad(c: Character, bagId: string): { items: number; coins: number; total: number; cap: number | null } {
  const bag = itemOf(c, bagId);
  const items = contentsOf(c, bagId).reduce((t, i) => t + (i.wt || 0) * i.qty, 0);
  const coins = coinWeight(bag ?? {});
  return { items, coins, total: items + coins, cap: bag?.cap ?? null };
}
