import { describe, expect, it } from 'vitest';
import { blankCharacter } from '../defaults';
import srdEntries from '../data/srd/index';
import { castSpell, longRest, preparedCount, removeRef, skillLevel, spellUsable } from '../logic';
import { applyPatch } from '../storage';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';
import { addFromCatalog } from './copy';
import { mergeCatalog } from './merge';
import { applyRepick, clearHighPicks, highPicks, pickReads, repickOptions, repicksOf, type Repick } from './repick';
import type { Entry, GrantSpec } from './schema';

const repick = (p: Partial<GrantSpec>): GrantSpec => ({ id: 'g1', kind: 'repick', name: 'Ward', ...p } as GrantSpec);
const feature = (slug: string, grants: GrantSpec[], p: object = {}): Entry => ({ id: 'feature/wizard/' + slug, kind: 'feature', name: slug, src: 'srd', desc: '', cls: 'wizard', lvl: 1, grants, ...p } as Entry);
const cat = mergeCatalog([...srdEntries,
  feature('ward', [repick({ pool: 'spell:list=wizard;school=abjuration;lvl>=1;lvl<=slot-wizard', opens: 'long', castAb: 'int' })]),
  feature('boon', [repick({ pool: 'spell:list=cleric;school=abjuration;lvl=2', opens: 'any' })]),
  feature('fixed', [{ id: 'g0', kind: 'spell', name: 'Shield', spell: 'spell/shield', always: true }, repick({ pool: 'spell:list=wizard;lvl=1', opens: 'any' })]),
  feature('knack', [repick({ pool: 'skill:any', opens: 'any' })], { repeat: true })], null);
const wizard = withClass({ ...blankCharacter(), usePrep: true }, { clsId: 'class/wizard', lvl: 3, castAb: 'int', prep: 6 });
const add = (slug: string, c: Character = wizard) => addFromCatalog(c, cat, cat.byId.get('feature/wizard/' + slug)!, { picks: {}, counted: {}, links: {} });
const one = (c: Character): Repick => repicksOf(c)[0];
const names = (c: Character) => c.spells.map((s) => s.name);
const pick = (c: Character, value: string) => applyPatch(c, (p) => applyRepick(p, cat, one(p), value));

describe('a pick changed on the sheet', () => {
  const c = add('ward');
  it('long: open when learned, locked after a pick, open again after a Long Rest', () => {
    expect(one(c)).toMatchObject({ open: true });
    expect(one(c).current).toBeUndefined();
    const a = applyRepick(c, cat, one(c), 'spell/shield');
    expect(one(a)).toMatchObject({ open: false, current: 'spell/shield' });
    expect(applyRepick(a, cat, one(a), 'spell/alarm')).toBe(a);
    const b = longRest(a), d = applyRepick(b, cat, one(b), 'spell/alarm');
    expect(names(b)).toContain('Shield');   // the old pick stays until it is changed
    expect(names(d)).toEqual(['Alarm']);
    expect(one(d).open).toBe(false);
  });
  it('offers the pool up to the class’s own slots, and refuses what it doesn’t offer', () => {
    const opts = repickOptions(cat, c, one(c)).map((o) => o.value);
    expect(opts).toContain('spell/arcane-lock');          // level 2
    expect(opts).not.toContain('spell/counterspell');     // level 3
    expect(applyRepick(c, cat, one(c), 'spell/counterspell')).toBe(c);
  });
  it('the spell is always prepared, casts with the ability, comes from the feature and counts nowhere', () => {
    const a = pick(c, 'spell/shield'), sp = a.spells[0];
    expect(sp).toMatchObject({ always: true, castAb: 'int', from: 'feature:' + c.feats[0].id });
    expect(spellUsable(a, sp)).toBe(true);
    expect(preparedCount(a, a.classes[0])).toBe(0);
  });
  it('a spell known from elsewhere is marked and refused', () => {
    const k = add('ward', addFromCatalog(wizard, cat, cat.byId.get('spell/shield')!, { picks: {}, counted: {}, links: {} }));
    expect(repickOptions(cat, k, one(k)).find((o) => o.value === 'spell/shield')!.taken).toBe(true);
    expect(applyRepick(k, cat, one(k), 'spell/shield')).toBe(k);
  });
  it('any: a skill, always open; the old proficiency goes, and the current one is offered', () => {
    const a = pick(add('knack'), 'arcana');
    expect(one(a)).toMatchObject({ open: true, current: 'arcana' });
    expect(repickOptions(cat, a, one(a)).find((o) => o.value === 'arcana')!.taken).toBeUndefined();
    const b = pick(a, 'stealth');
    expect([skillLevel(b, 'arcana').level, skillLevel(b, 'stealth').level]).toEqual([0, 1]);
    expect(b.grants.filter((g) => g.kind === 'prof')).toHaveLength(1);
  });
  it('two copies of the feature each keep their own skill', () => {
    const both = add('knack', add('knack')), [x, y] = repicksOf(both);
    const a = applyRepick(both, cat, x, 'arcana'), b = applyRepick(a, cat, y, 'stealth');
    expect(applyRepick(a, cat, y, 'arcana')).toBe(a);
    expect(repicksOf(b).map((r) => r.current)).toEqual(['arcana', 'stealth']);
    expect(repicksOf(applyRepick(b, cat, x, 'nature')).map((r) => r.current)).toEqual(['nature', 'stealth']);
  });
  it('a picked spell brings its own effects', () => {
    const own = (c0: Character) => c0.grants.filter((g) => g.from?.startsWith('spell:'));
    const a = pick(add('boon'), 'spell/aid');
    expect(own(a).length).toBeGreaterThan(0);
    const b = pick(a, 'spell/lesser-restoration');
    expect(names(b)).toEqual(['Lesser Restoration']);
    expect(own(b)).toEqual([]);
  });
  it('a fixed spell of the feature, or one linked to it by hand, is never the pick', () => {
    const f = add('fixed');
    expect(one(f).current).toBeUndefined();
    const linked: Character = { ...f, spells: [...f.spells, { id: 'hand', name: 'Homemade', lvl: 1, time: 'Action', range: '', from: 'feature:' + f.feats[0].id, linked: true }] };
    const a = pick(pick(linked, 'spell/alarm'), 'spell/sleep');
    expect(names(a)).toEqual(['Shield', 'Homemade', 'Sleep']);
    expect(one(a).current).toBe('spell/sleep');
  });
  it('a pick whose entry was removed by hand is no pick, and another can be made at once', () => {
    const a = pick(c, 'spell/shield'), gone = removeRef(a, { kind: 'spell', id: a.spells[0].id });
    expect(one(gone).current).toBeUndefined();
    const b = pick(gone, 'spell/alarm');
    expect(names(b)).toEqual(['Alarm']);
    expect(one(b).open).toBe(false);
  });
  it('changing or removing the feature ends the old spell’s Concentration', () => {
    const k = { ...add('ward'), slotMax: [0, 4, 2, 0, 0, 0, 0, 0, 0, 0] };
    const a = pick(k, 'spell/protection-from-evil-and-good');
    const cast = applyPatch(a, (p) => castSpell(p, p.spells[0], 1)!), id = a.spells[0].id;
    expect(cast.conc?.id).toBe(id);
    expect(cast.castFx).toEqual({ ['spell:' + id]: { lvl: 1 } });
    const open = { ...cast, feats: cast.feats.map((f) => ({ ...f, locked: undefined })) };
    for (const x of [pick(open, 'spell/alarm'), applyPatch(cast, (p) => removeRef(p, { kind: 'feature', id: p.feats[0].id }))]) {
      expect(x.conc).toBeNull();
      expect(x.castFx).toBeUndefined();
      expect(x.spells.some((s) => s.id === id)).toBe(false);
    }
  });
});

describe('a pick above the class’s slots', () => {
  const lvl = (c: Character, n: number): Character => ({ ...c, classes: c.classes.map((r) => ({ ...r, lvl: n })) });
  const high = pick(add('ward'), 'spell/arcane-lock');
  it('pickReads names the class whose slots the pool reads', () => {
    expect([pickReads(one(high)), pickReads(one(add('boon')))]).toEqual(['wizard', undefined]);
  });
  it('highPicks: level 2 or higher, of that class', () => {
    expect(highPicks(high, 'wizard').map((r) => r.name)).toEqual(['Arcane Lock']);
    expect([highPicks(high, 'cleric'), highPicks(pick(add('ward'), 'spell/shield'), 'wizard'), highPicks(pick(add('boon'), 'spell/aid'), 'wizard')]).toEqual([[], [], []]);
  });
  it('clearHighPicks takes away only a pick above the slots, and opens it', () => {
    expect(clearHighPicks(high, cat, 'wizard')).toEqual({ c: high, cleared: [] });
    const { c, cleared } = clearHighPicks(lvl(high, 2), cat, 'wizard');
    expect(cleared).toEqual([{ spell: 'Arcane Lock', hex: 'ward' }]);
    expect(c.spells).toEqual([]);
    expect([one(c).open, 'locked' in c.feats[0], 'pickId' in c.feats[0]]).toEqual([true, false, false]);
  });
});
