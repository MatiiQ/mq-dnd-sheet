import { describe, expect, it } from 'vitest';
import { blankCharacter } from '../defaults';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';
import { bookOn, booksIn, entryOn, onlyBooks, setBook, visibleCatalog } from './books';
import type { Catalog } from './merge';
import type { Entry } from './schema';

// Invented entries; only the fields the filter reads.
const E = (id: string, src: string, p: object = {}) => ({ id, kind: id.split('/')[0], name: id.split('/').pop()!, src, desc: '', ...p }) as unknown as Entry;
const catOf = (list: Entry[]): Catalog => ({ list, byId: new Map(list.map((e) => [e.id, e])) });
const CORE = ['class/fighter', 'subclass/fighter/champion', 'spell/light'];
const WITCH = ['class/witch', 'subclass/witch/coven', 'feature/witch/hex', 'feature/witch/coven/moon', 'spell/fog'];
const RUNE = ['subclass/fighter/rune', 'feature/fighter/rune/carver'];
const cat = catOf([
  E('class/fighter', 'srd'), E('subclass/fighter/champion', 'srd', { cls: 'fighter' }), E('spell/light', 'phb', { classes: 'fighter' }),
  E('class/witch', 'au', { spellList: 'spell/fog,spell/moth' }), E('subclass/witch/coven', 'au', { cls: 'witch' }),
  E('feature/witch/hex', 'au', { cls: 'witch' }), E('feature/witch/coven/moon', 'au', { cls: 'witch', sub: 'coven' }), E('spell/fog', 'au', { classes: 'witch' }),
  E('feat/au-gift', 'au'),
  E('subclass/fighter/rune', 'tce', { cls: 'fighter' }), E('feature/fighter/rune/carver', 'tce', { cls: 'fighter', sub: 'rune' }),
  E('feature/fighter/champion/shove', 'tce', { cls: 'fighter', sub: 'champion', of: 'maneuver' }), E('spell/moth', 'tce', { classes: 'witch' }),
  E('feat/gunner', 'tce'), E('species/mothfolk', 'tce'), E('trait/mothfolk/wings', 'tce', { species: 'mothfolk' })
]);
const ids = (k: Catalog) => k.list.map((e) => e.id).sort();
const seen = (c: Partial<Character>, row: Parameters<typeof withClass>[1] = { name: 'Fighter', clsId: 'class/fighter' }) => ids(visibleCatalog(cat, withClass({ ...blankCharacter(), ...c }, row)));
const on = (cid: string) => [{ id: 'x', g: 'feat' as const, name: 'X', desc: '', cid }];

describe('defaults and stored values', () => {
  it('2024 books are on, 2014 books are off, a stored value wins', () => {
    expect([bookOn('au'), bookOn('tce'), bookOn('au', { au: false }), bookOn('tce', { tce: true })]).toEqual([true, false, false, true]);
    expect([bookOn('aag'), bookOn('aag', { aag: true })]).toEqual([false, true]);
    expect([bookOn('hof'), bookOn('hof', { hof: false })]).toEqual([true, false]);
    expect([bookOn('mpmm'), bookOn('mpmm', { mpmm: true })]).toEqual([false, true]);
  });
  it('a homebrew book is off by default, even with other books stored', () => {
    expect([bookOn('bhb'), bookOn('bhb', { tce: true }), bookOn('bhb', { bhb: true })]).toEqual([false, false, true]);
    expect(setBook(undefined, 'bhb', true)).toEqual({ bhb: true });
    expect(setBook({ bhb: true }, 'bhb', false)).toBeUndefined();
  });
  it('the SRD and the PHB are always on', () => {
    expect([bookOn('srd', { srd: false }), bookOn('phb', { phb: false })]).toEqual([true, true]);
  });
  it('a book this version does not know is hidden, unless turned on', () => {
    const e = E('feat/later', 'later');
    expect([entryOn(e), entryOn(e, { later: true })]).toEqual([false, true]);
  });
  it('setBook keeps only what differs from the default, and books it does not know', () => {
    expect(setBook(undefined, 'tce', true)).toEqual({ tce: true });
    expect(setBook({ tce: true }, 'tce', false)).toBeUndefined();
    expect(setBook({ tce: true, later: true }, 'tce', false)).toEqual({ later: true });
    expect(setBook({ au: false }, 'tce', true)).toEqual({ au: false, tce: true });
  });
  it('an entry with also is on while any of its books is on', () => {
    const e = E('feat/both', 'au', { also: 'tce' });
    expect([entryOn(e), entryOn(e, { au: false }), entryOn(e, { au: false, tce: true })]).toEqual([true, false, true]);
  });
  it('DMG is on by default and a DMG item printed in TCE stays offered with TCE hidden', () => {
    expect([bookOn('dmg'), bookOn('dmg', {}), bookOn('dmg', { tce: true }), bookOn('dmg', { dmg: false })]).toEqual([true, true, true, false]);
    expect(setBook(undefined, 'dmg', true)).toBeUndefined();
    const mantle = E('item/natures-mantle', 'dmg', { also: 'tce' });
    expect([entryOn(mantle, { tce: false }), entryOn(mantle, { dmg: false }), entryOn(mantle, { dmg: false, tce: true })]).toEqual([true, false, true]);
  });
  it('booksIn lists the later books of the data, also ones named only by also', () => {
    expect(booksIn(cat)).toEqual(['au', 'tce']);
    expect(booksIn(catOf([E('feat/both', 'au', { also: 'tce' })]))).toEqual(['au', 'tce']);
    expect(booksIn(catOf([E('feat/a', 'phb')]))).toEqual([]);
  });
});

describe('visibleCatalog', () => {
  it('hides 2014 entries, keeps byId whole, and returns the catalog itself when nothing is hidden', () => {
    expect(seen({})).toEqual([...CORE, ...WITCH, 'feat/au-gift'].sort());
    const c = blankCharacter();
    expect(visibleCatalog(cat, c).byId).toBe(cat.byId);
    expect(visibleCatalog(cat, { ...c, books: { tce: true } })).toBe(cat);
  });
  it('keeps a hidden book’s entry that is on the sheet', () => {
    expect(seen({ feats: on('feat/gunner') })).toContain('feat/gunner');
    expect(seen({ feats: on('feature/fighter/champion/shove') })).toContain('feature/fighter/champion/shove');
  });
  it('keeps what belongs to a subclass on the sheet, from the same book only', () => {
    const got = seen({}, { name: 'Fighter', clsId: 'class/fighter', sub: 'rune', subId: 'subclass/fighter/rune' });
    expect(got).toEqual(expect.arrayContaining(RUNE));
    expect(got).not.toContain('feature/fighter/champion/shove');
  });
  it('keeps the features, subclasses and spells of a hidden book’s class on the sheet', () => {
    expect(seen({ books: { au: false } }, { name: 'Witch', clsId: 'class/witch' })).toEqual([...CORE, ...WITCH, 'spell/moth'].sort());
  });
  it('finds a class and a subclass that an older save holds only by name', () => {
    expect(seen({ books: { au: false } }, { name: 'Witch', clsId: '' })).toEqual(expect.arrayContaining(WITCH));
    expect(seen({}, { name: 'Fighter', clsId: '', sub: 'Rune', subId: '' })).toEqual(expect.arrayContaining(RUNE));
  });
  it('keeps the traits of a species on the sheet', () => {
    expect(seen({ feats: on('species/mothfolk') })).toEqual(expect.arrayContaining(['species/mothfolk', 'trait/mothfolk/wings']));
  });
  it('hides a homebrew book’s entries until the book is turned on', () => {
    const k = catOf([E('species/kite', 'bhb'), E('feat/kite', 'au')]);
    expect(ids(visibleCatalog(k, blankCharacter()))).toEqual(['feat/kite']);
    expect(ids(visibleCatalog(k, { ...blankCharacter(), books: { bhb: true } }))).toEqual(['feat/kite', 'species/kite']);
  });
  it('keeps a hidden book’s spell on the spell list of a class on the sheet only', () => {
    expect(seen({}, { name: 'Witch', clsId: 'class/witch' })).toContain('spell/moth');
    expect(seen({})).not.toContain('spell/moth');
  });
});

describe('onlyBooks', () => {
  it('takes hidden entries out of byId too', () => {
    const k = onlyBooks(cat, undefined, []);
    expect([k.byId.has('feat/gunner'), k.byId.has('feat/au-gift'), k.byId.size]).toEqual([false, true, k.list.length]);
    expect(onlyBooks(cat, { tce: true }, [])).toBe(cat);
  });
  it('leaves a homebrew book out until it is turned on', () => {
    const k = catOf([E('species/kite', 'bhb'), E('feat/kite', 'au')]);
    const off = onlyBooks(k, undefined, []), on = onlyBooks(k, { bhb: true }, []);
    expect([ids(off).includes('species/kite'), off.byId.has('species/kite')]).toEqual([false, false]);
    expect([ids(on).includes('species/kite'), on.byId.has('species/kite')]).toEqual([true, true]);
  });
  it('keeps the spell list of a picked class while the class’s own book is on', () => {
    expect(onlyBooks(cat, undefined, ['class/witch']).byId.has('spell/moth')).toBe(true);
    expect(onlyBooks(cat, undefined, ['class/fighter']).byId.has('spell/moth')).toBe(false);
    expect(onlyBooks(cat, { au: false }, ['class/witch']).byId.has('spell/moth')).toBe(false);
  });
  it('keeps in byId, but not in list, what a shown entry names in a hidden book, and what that names', () => {
    const k = onlyBooks(catOf([E('background/drifter', 'au', { feat: 'feat/knack:one', grants: [] }),
      E('feat/knack', 'tce', { grants: [{ kind: 'choice', id: 'c', name: 'C', pick: 1, options: [{ id: 'o', kind: 'spell', name: 'Moth', spell: 'spell/moth' }] }] }),
      E('spell/moth', 'tce'), E('spell/other', 'tce')]), undefined, []);
    expect(ids(k)).toEqual(['background/drifter']);
    expect([...k.byId.keys()].sort()).toEqual(['background/drifter', 'feat/knack', 'spell/moth']);
  });
});
