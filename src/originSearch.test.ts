import { describe, expect, it } from 'vitest';
import { entriesOf, mergeCatalog } from './catalog/merge';
import srdEntries from './data/srd/index';
import { backgroundMatches, backgroundProfs, speciesMatches, withPicked } from './originSearch';
import type { Ability } from './types';

const cat = mergeCatalog(srdEntries, null);
const bg = (q: string, abs: Ability[] = []) => entriesOf(cat, 'background').filter((e) => backgroundMatches(cat, e, q, abs)).map((e) => e.name);
const sp = (q: string) => entriesOf(cat, 'species').filter((e) => speciesMatches(cat, e, q)).map((e) => e.name);

describe('origin search', () => {
  it('a background is found by its name, description, feat, skill and tool, in any case', () => {
    expect(bg('SOLDIER')).toEqual(['Soldier']);
    expect(bg('savage att')).toEqual(['Soldier']);
    expect(bg('sleight of hand')).toEqual(['Criminal']);   // only its description has the full name: the grant reads 'Sleight proficiency'
    for (const e of entriesOf(cat, 'background')) { const p = backgroundProfs(e); for (const w of [...p.skills, ...p.tools]) expect(bg(w)).toContain(e.name); }
  });
  it('either kind of apostrophe matches', () => { expect(bg("thieves' tools")).toEqual(bg('thieves’ tools')); expect(bg("thieves' tools").length).toBeGreaterThan(0); });
  it('with several abilities on, a background must offer all of them', () => {
    expect(bg('', ['int', 'wis'])).toContain('Sage');
    expect(bg('', ['int', 'str', 'cha'])).not.toContain('Sage');
  });
  it('search and filter work together', () => { expect(bg('sage', ['str'])).toEqual([]); });
  it('a species is found by a trait and by a lineage option its own text doesn’t name', () => {
    for (const q of ['Drow', 'Wood Elf']) expect(sp(q)).toEqual(['Elf']);
    expect(sp('large form')).toEqual(['Goliath']);
  });
  it('withPicked puts a picked entry that doesn’t match first, and leaves a matching one in its place', () => {
    const all = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(withPicked(all, (e) => e.id !== 'c', 'c').map((e) => e.id)).toEqual(['c', 'a', 'b']);
    expect(withPicked(all, () => true, 'c').map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });
});
