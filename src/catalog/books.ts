// Which books a character is offered. Hiding a book takes its entries out of the catalog's list only: what is on the
// sheet stays, works and keeps its description.
import type { Character } from '../types';
import { classIdOf, subclassIdOf } from './copy';
import type { Catalog } from './merge';
import { isLaterBook, SOURCES, type Entry, type Src } from './schema';

export type Books = Record<string, boolean>;

// A 2024 book is on unless its row says off. A pack stored by a newer app can hold a book that an older offline copy has
// no row for: it counts as hidden.
const byDefault = (src: Src) => { const row = SOURCES[src]; return row?.rules === 2024 && !('off' in row); };
// The SRD and the PHB can't be hidden, whatever is stored.
export const bookOn = (src: Src, books?: Books): boolean => !isLaterBook(src) || (books?.[src] ?? byDefault(src));
const booksOf = (e: Entry) => [e.src, ...(e.also ? (e.also.split(',') as Src[]) : [])];
// A reprint is on while any book that prints it is.
export const entryOn = (e: Entry, books?: Books): boolean => booksOf(e).some((src) => bookOn(src, books));

// Only what differs from the default is stored.
export function setBook(books: Books | undefined, src: Src, on: boolean): Books | undefined {
  const { [src]: _, ...rest } = books ?? {};
  const next = on === byDefault(src) ? rest : { ...rest, [src]: on };
  return Object.keys(next).length ? next : undefined;
}

// The later books the loaded data has entries of, in the order of SOURCES.
export function booksIn(cat: Catalog): Src[] {
  const found = new Set(cat.list.flatMap(booksOf));
  return (Object.keys(SOURCES) as Src[]).filter((src) => isLaterBook(src) && found.has(src));
}

const spellListOf = (e: Entry | undefined) => (e?.kind === 'class' && e.spellList ? e.spellList.split(',') : []);
// The classes, subclass and species an entry belongs to, as ids.
function ownersOf(e: Entry): string[] {
  switch (e.kind) {
    case 'subclass': return ['class/' + e.cls];
    case 'feature': return ['class/' + e.cls, ...(e.sub ? [`subclass/${e.cls}/${e.sub}`] : [])];
    case 'spell': return e.classes.split(',').map((c) => 'class/' + c);
    case 'trait': return ['species/' + e.species];
    default: return [];
  }
}

// The catalog a sheet's pickers and level-up offer: byId whole, list without the entries of hidden books. Three kinds of
// hidden entry stay in the list: one on the sheet (the level engine finds the options a feature holds in its pool), one
// that belongs to a class, subclass or species on the sheet from the same book (a Witch still gains Witch features), and
// a spell on the spellList of a class on the sheet. A species typed by hand, without its catalog entry, doesn't count.
export function visibleCatalog(cat: Catalog, c: Character): Catalog {
  const held = new Set([...c.feats, ...c.spells, ...c.inv].flatMap((x) => x.cid ?? []));
  for (const row of c.classes) held.add(classIdOf(cat, c, row)).add(subclassIdOf(cat, c, row));
  const spells = new Set(c.classes.flatMap((row) => spellListOf(cat.byId.get(classIdOf(cat, c, row)))));
  const list = cat.list.filter((e) => entryOn(e, c.books) || held.has(e.id) || spells.has(e.id)
    || ownersOf(e).some((id) => held.has(id) && cat.byId.get(id)?.src === e.src));
  return list.length === cat.list.length ? cat : { list, byId: cat.byId };
}

// The catalog ids an entry names: the spells its grants add or cast, a background's feat.
function namedIn(e: Entry): string[] {
  const grants = 'grants' in e ? (e.grants ?? []).flatMap((s) => (s.kind === 'choice' ? s.options ?? [] : [s])) : [];
  return [...grants.flatMap((g) => [g.spell ?? '', g.casts ?? '']), ...(e.kind === 'background' ? [e.feat.split(':')[0]] : [])];
}

// The creator's catalog, for a character that has no sheet yet: hidden entries leave byId too, so an answer that names one
// no longer resolves. classes: the class ids picked so far; the spellList of one whose own book is on stays. byId also
// keeps what a shown entry names in a hidden book, and what that names in turn: it is gained, though not offered.
export function onlyBooks(cat: Catalog, books: Books | undefined, classes: string[]): Catalog {
  const spells = new Set(classes.flatMap((id) => { const e = cat.byId.get(id); return e && entryOn(e, books) ? spellListOf(e) : []; }));
  const list = cat.list.filter((e) => entryOn(e, books) || spells.has(e.id));
  if (list.length === cat.list.length) return cat;
  const byId = new Map(list.map((e) => [e.id, e]));
  for (const e of byId.values()) { // a Map's iteration also reaches the entries added on the way
    for (const id of namedIn(e)) { const x = cat.byId.get(id); if (x) byId.set(id, x); }
  }
  return { list, byId };
}
