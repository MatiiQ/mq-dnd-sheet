import { describe, expect, it } from 'vitest';
import { entriesOf, mergeCatalog } from './catalog/merge';
import type { FeatEntry } from './catalog/schema';
import srdEntries from './data/srd/index';
import { backgroundMatches, backgroundProfs, featAbilities, featMatches, speciesMatches, withPicked } from './originSearch';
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

describe('feat search', () => {
  const up = (id: string, ab: string) => ({ id, kind: 'abil' as const, name: ab + ' +1', ab, val: '1', cap: 20 });
  const pickAb = (id: string, pool: string) => ({ kind: 'choice' as const, id, name: 'Ability', pick: 1, pool });
  const ft = (grants: unknown[], p: object = {}) => ({ id: 'feat/x', kind: 'feat', name: 'Mimic', src: 'srd', desc: 'Copies voices.', cat: 'general', grants, ...p }) as FeatEntry;
  const abs = (...grants: unknown[]) => featAbilities(ft(grants)).sort();

  it('a fixed increase', () => { expect(abs(up('g', 'cha'))).toEqual(['cha']); });
  it('a choice of increases', () => { expect(abs({ kind: 'choice', id: 'c', name: 'C', pick: 1, options: [up('o1', 'str'), up('o2', 'dex')] })).toEqual(['dex', 'str']); });
  it('a choice of an ability that an increase uses', () => { expect(abs(pickAb('asi', 'ability:int|wis|cha'), up('g', '$asi'))).toEqual(['cha', 'int', 'wis']); });
  it('an ability used only for its spells doesn’t count, alone or next to a raised one', () => {
    const spell = { id: 's', kind: 'spell', name: 'Fog', spell: 'spell/fog', castAb: '$ab' };
    expect(abs(pickAb('ab', 'ability:int|wis|cha'), spell)).toEqual([]);
    expect(abs(pickAb('asi', 'ability:str|con'), up('g', '$asi'), pickAb('ab', 'ability:int|wis'), spell)).toEqual(['con', 'str']);
  });
  it('an option that names an ability without raising it doesn’t count', () => {
    const save = { id: 'o2', kind: 'prof', name: 'WIS saves', cat: 'save', target: 'wis', opt: 'A' }, check = { id: 'o3', kind: 'checkBonus', name: 'INT checks', ab: 'int', val: '1', opt: 'A' };
    expect(abs({ kind: 'choice', id: 'c', name: 'C', pick: 1, options: [{ ...up('o1', 'con'), opt: 'A' }, save, check] })).toEqual(['con']);
  });
  it('a feat without grants offers none', () => { expect(featAbilities(ft([], { grants: undefined }))).toEqual([]); });
  it('matches by name and description in any case; every pressed ability must be offered', () => {
    const e = ft([up('g', 'cha'), up('h', 'dex')]);
    expect([featMatches(e, 'MIMIC', []), featMatches(e, 'voices', []), featMatches(e, 'zzz', [])]).toEqual([true, true, false]);
    expect([featMatches(e, '', ['cha', 'dex']), featMatches(e, '', ['cha', 'str']), featMatches(e, 'zzz', ['cha'])]).toEqual([true, false, false]);
  });
});
