// What the pack and the catalog audit read from reference/, in one place, so they can never read different sets.
// read: a file's text by its path under reference/; list: the file names in a directory under reference/.
import { isLaterBook, SOURCES, validateEntry, type Entry, type ItemEntry, type Src } from '../../src/catalog/schema.ts';
import { copyBase } from '../srd/items.ts';
import { parseClassMd, parseEquipmentMd, parseFeatsMd, parseOriginsMd, parseSpellsMd } from './parse.ts';
import { parseDmgItemsMd } from './parse-dmg.ts';
import { parseBhbMd } from './parse-bhb.ts';
import { parseAuBackgroundsMd, parseAuFeatsMd, parseAuItemsMd, parseAuSpellsMd, parseAuSubclassesMd } from './parse-au.ts';
import { parseXgeFeatsMd, parseXgeInvocationsMd, parseXgeItemsMd, parseXgeSpellsMd, parseXgeSubclassesMd } from './parse-xge.ts';
import { parseTceFeatsMd, parseTceItemsMd, parseTceOptionalMd, parseTceOptionsMd, parseTceSpellsMd, parseTceSubclassesMd } from './parse-tce.ts';

export function parseReference(read: (path: string) => string, list: (dir: string) => string[]): Entry[] {
  return [
    ...parseSpellsMd(read('07-spells-a.md') + '\n' + read('07-spells-b.md')),
    ...parseFeatsMd(read('05-feats.md')),
    ...parseOriginsMd(read('04-origins.md')),
    ...parseEquipmentMd(read('06-equipment.md')),
    ...list('classes/').filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort()
      .flatMap((f) => {
        try { const [c, subs, feats] = parseClassMd(read(`classes/${f}`)); return [c, ...subs, ...feats]; } catch (e) { throw new Error(`${f}: ${e instanceof Error ? e.message : e}`); }
      }),
    // Arcana Unleashed (chapters 1, 2 and 5), after the PHB.
    ...parseAuSubclassesMd(read('arcana-unleashed/01-subclasses.md')).flat(),
    ...parseAuBackgroundsMd(read('arcana-unleashed/02-backgrounds.md')),
    ...parseAuFeatsMd(read('arcana-unleashed/03-feats.md')),
    ...parseAuSpellsMd(read('arcana-unleashed/04-spells.md')),
    ...parseAuItemsMd(read('arcana-unleashed/07-magic-items.md')),
    // Dungeon Master's Guide (chapter 7, Magic Items A–Z).
    ...['a-c', 'd-h', 'i-q', 'r-s', 't-z'].flatMap((p) => parseDmgItemsMd(read(`dmg/01-items-${p}.md`))),
    // Bolo: HomeBrew (homebrew, 2024 rules, off by default): spells, magic items, species, a background, an Epic Boon,
    // subclasses of the PHB's classes, and the Witch with its Covens and its Charms and Curses.
    ...parseBhbMd(read('bolo-homebrew/05-spells.md'), read('bolo-homebrew/06-magic-items.md'), read('bolo-homebrew/07-origins.md'), read('bolo-homebrew/04-other-subclasses.md'),
      { cls: read('bolo-homebrew/01-witch.md'), covens: read('bolo-homebrew/02-witch-covens.md'), hexes: read('bolo-homebrew/03-charms-and-curses.md') }),
    // Tasha's Cauldron of Everything (chapters 1 and 3): spells, feats, magic items, and the optional features,
    // options for existing pools (maneuvers, invocations, a fighting style) and subclasses of the PHB's classes. The Artificer isn't in the app, and its file is never read.
    ...parseTceSpellsMd(read('tasha/03-spells.md')),
    ...parseTceFeatsMd(read('tasha/01-feats.md')),
    ...parseTceItemsMd(read('tasha/04-magic-items.md')),
    ...list('tasha/classes/').filter((f) => f.endsWith('.md') && f !== 'artificer.md').sort().flatMap((f) => {
      const path = `tasha/classes/${f}`, cls = f.slice(0, -'.md'.length);
      try { const md = read(path); return [...parseTceOptionalMd(md, cls), ...parseTceOptionsMd(md, cls), ...parseTceSubclassesMd(md, cls).flat()]; } catch (e) { throw new Error(`${path}: ${e instanceof Error ? e.message : e}`); }
    }),
    // Xanathar's Guide to Everything (chapters 1 to 3): spells, racial feats, common magic items, subclasses, invocations.
    ...parseXgeSpellsMd(read('xanathar/07-spells.md')),
    ...parseXgeFeatsMd(read('xanathar/03-racial-feats.md')),
    ...parseXgeItemsMd(read('xanathar/06-magic-items.md')),
    ...xgeSubclasses(read),
    ...parseXgeInvocationsMd(read('xanathar/01-subclasses-b.md'))
  ];
}

// Xanathar's subclasses (chapter 1), from both files, with the parse error naming its file.
function xgeSubclasses(read: (path: string) => string): Entry[] {
  return ['a', 'b'].flatMap((p) => {
    const path = `xanathar/01-subclasses-${p}.md`;
    try { return parseXgeSubclassesMd(read(path)).flat(); } catch (e) { throw new Error(`${path}: ${e instanceof Error ? e.message : e}`); }
  });
}

// Books whose entries parseReference reads. The audit's coverageChecks counts only these: a book that is all authored
// entries has no parser that could stop working.
export const PARSED: Src[] = ['srd', 'phb', 'au', 'dmg', 'bhb', 'tce', 'xge'];

// A later book's entry that an earlier book or the SRD has under another name: its id → the id that is kept.
const REPRINT_OF: Record<string, string> = {
  'subclass/druid/circle-of-stars': 'subclass/druid/circle-of-the-stars',
  'subclass/monk/way-of-mercy': 'subclass/monk/warrior-of-mercy',
  'subclass/sorcerer/aberrant-mind': 'subclass/sorcerer/aberrant-sorcery',
  'subclass/sorcerer/clockwork-soul': 'subclass/sorcerer/clockwork-sorcery',
  // Xanathar's patron, which the 2024 PHB renamed.
  'subclass/warlock/the-celestial': 'subclass/warlock/celestial-patron',
  // The DMG's magic items that the SRD 5.2.1 prints without the name of their maker.
  'item/apparatus-of-kwalish': 'item/apparatus-of-the-crab',
  'item/daerns-instant-fortress': 'item/instant-fortress',
  'item/deck-of-many-things': 'item/mysterious-deck',
  'item/hewards-handy-haversack': 'item/handy-haversack',
  'item/iron-bands-of-bilarro': 'item/iron-bands',
  'item/nolzurs-marvelous-pigments': 'item/marvelous-pigments',
  'item/orb-of-dragonkind': 'item/dragon-orb',
  'item/quaals-feather-token': 'item/feather-token',
  'item/quiver-of-ehlonna': 'item/efficient-quiver'
};

// The entry that a feature or trait belongs to: its subclass, class or species, as an id.
const ownerOf = (e: Entry) => (e.kind === 'feature' ? (e.sub ? `subclass/${e.cls}/${e.sub}` : `class/${e.cls}`) : e.kind === 'trait' ? `species/${e.species}` : '');
const keyOf = (e: Entry) => `${e.src} ${e.id}`;

export interface Reprint { entry: Entry; of?: string }   // of: the kept id, when REPRINT_OF names it
// The first book in SOURCES that has an entry wins, the SRD and the PHB before all others. Leaves out a later book's
// reprints, by id or by a REPRINT_OF row, each with what belongs to it in the same book: a subclass's features, a class's
// own features, a species's traits. They are found by the dropped entry's own slug; under other names than the kept
// version's, they would otherwise attach to it. A kept entry of a later book gets `also`, the other books that print it
// or the subclass, class or species it belongs to, so that it stays on offer while any of them is shown. The SRD and the
// PHB are never hidden, so their entries need none.
export function dropReprints(entries: Entry[], srdIds: Set<string>, renamed: Record<string, string> = REPRINT_OF): { kept: Entry[]; reprints: Reprint[] } {
  const seen = new Set<string>();
  for (const e of entries) {
    if (!Object.hasOwn(SOURCES, e.src)) throw new Error(`${e.id}: unknown source ${e.src}`);
    if (e.src === 'srd') throw new Error(`${e.id}: SRD entries don't belong in the pack`);
    if (e.replace && isLaterBook(e.src)) throw new Error(`${e.id}: only the PHB may use replace`);
    const key = `${e.src} has ${e.id} twice`;
    if (seen.has(key)) throw new Error(key);
    seen.add(key);
  }
  const have = new Set(srdIds), dropped = new Map<Entry, Reprint>(), unused = new Set(Object.keys(renamed));
  for (const src of Object.keys(SOURCES) as Src[]) {
    const book = entries.filter((e) => e.src === src);
    if (isLaterBook(src)) {
      for (const e of book) {
        const of = Object.hasOwn(renamed, e.id) ? renamed[e.id] : undefined;
        if (of !== undefined && !have.has(of)) throw new Error(`REPRINT_OF: ${e.id} → ${of}, which no earlier book has`);
        if (of !== undefined) { unused.delete(e.id); dropped.set(e, { entry: e, of }); }
        else if (have.has(e.id)) dropped.set(e, { entry: e });
      }
      const gone = new Set(book.filter((e) => dropped.has(e)).map((e) => e.id));
      for (const e of book) {
        if (gone.has(ownerOf(e)) && !dropped.has(e)) dropped.set(e, { entry: e });
      }
    }
    for (const e of book) if (!dropped.has(e)) have.add(e.id);
  }
  if (unused.size) throw new Error(`REPRINT_OF: no book has ${[...unused].join(', ')}`);
  const others = new Map<string, Src[]>();
  for (const { entry, of } of dropped.values()) others.set(of ?? entry.id, [...(others.get(of ?? entry.id) ?? []), entry.src]);
  const kept = entries.filter((e) => !dropped.has(e)), keys = new Set(kept.map(keyOf));
  const withAlso = kept.map((e) => {
    if (!isLaterBook(e.src)) return e;
    const owner = ownerOf(e), books = [...(others.get(e.id) ?? []), ...(keys.has(`${e.src} ${owner}`) ? others.get(owner) ?? [] : [])];
    return books.length ? { ...e, also: Object.keys(SOURCES).filter((src) => books.includes(src as Src)).join(',') } : e;
  });
  return { kept: withAlso, reprints: entries.flatMap((e) => dropped.get(e) ?? []) };
}

// What the pack is built from, before its overlays. entries: the parsed files and the whole entries of
// authored/entries/, without reprints, each magic item with its base's fields. parsed: the same without the authored
// entries, for the audit. read and list as for parseReference; list gives [] for a folder that doesn't exist. renamed:
// the rows of REPRINT_OF, a parameter for tests whose files have none of those reprints.
export function buildReference(read: (path: string) => string, list: (dir: string) => string[], srd: Entry[], renamed: Record<string, string> = REPRINT_OF): { entries: Entry[]; parsed: Entry[]; reprints: Reprint[] } {
  const authored = list('authored/entries/').filter((f) => f.endsWith('.json')).sort().flatMap((f) => JSON.parse(read(`authored/entries/${f}`)) as Entry[]);
  const { kept, reprints } = dropReprints([...parseReference(read, list), ...authored], new Set(srd.map((e) => e.id)), renamed);
  // Only kept entries are validated later: one with another entry's id by mistake would go as its reprint.
  const bad = reprints.flatMap((r) => validateEntry(r.entry));
  if (bad.length) throw new Error(bad.join('\n'));
  // By book and id, not by object: dropReprints and bookBases copy entries.
  const written = new Set(authored.map(keyOf));
  const entries = bookBases(kept, srd);
  return { entries, parsed: entries.filter((e) => !written.has(keyOf(e))), reprints };
}

// What an entry names must be in the SRD or the pack: a class's spell list, the spells its grants add or cast, a
// background's feat. The app skips an unknown id, or shows its name only, without an error.
export function checkRefs(entries: Entry[], srdIds: Set<string>): void {
  const ids = new Set([...srdIds, ...entries.map((e) => e.id)]);
  const errs = entries.flatMap((e) => {
    const grants = 'grants' in e ? (e.grants ?? []).flatMap((s) => (s.kind === 'choice' ? s.options ?? [] : [s])) : [];
    const named: [field: string, ids: string[]][] = [
      ['spellList', e.kind === 'class' && e.spellList ? e.spellList.split(',') : []],
      ['grant', grants.flatMap((g) => [g.spell, g.casts]).filter((id): id is string => !!id?.startsWith('spell/'))],
      ['feat', e.kind === 'background' ? [e.feat.split(':')[0]] : []]
    ];
    return named.flatMap(([field, list]) => {
      const unknown = list.filter((id) => !ids.has(id));
      return unknown.length ? [`${e.id}: ${field} ids in no book: ${unknown.join(', ')}`] : [];
    });
  });
  if (errs.length) throw new Error(errs.join('\n'));
}

// A later book's magic weapon or armor that names its base (Weapon (Dagger)) takes the base's fields from the SRD item, as the
// SRD builder does (copyBase, which also checks every baseOf id).
export function bookBases(entries: Entry[], srdItems: Entry[]): Entry[] {
  const isItem = (e: Entry): e is ItemEntry => e.kind === 'item';
  const later = entries.filter((e): e is ItemEntry => isItem(e) && isLaterBook(e.src));
  const based = new Map(copyBase([...srdItems.filter(isItem), ...later]).filter((e) => isLaterBook(e.src)).map((e) => [e.id, e]));
  return entries.map((e) => (isLaterBook(e.src) && based.get(e.id)) || e);
}

