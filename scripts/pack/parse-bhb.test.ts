import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type BackgroundEntry, type ChoiceSpec, type Entry, type FeatEntry, validateEntry } from '../../src/catalog/schema.ts';
import { checkDerived, DERIVED, parseBhbItemsMd, parseBhbMd, parseBhbOriginsMd, parseBhbSpellsMd } from './parse-bhb.ts';

// The fixtures are invented text in the homebrew's layout, never the homebrew's words.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const SPELLS = fx('bhb-spells.md'), ITEMS = fx('bhb-items.md'), ORIGINS = fx('bhb-origins.md');

describe('bHB entries', () => {
  it('are valid and all from bhb', () => {
    const all = parseBhbMd(SPELLS, ITEMS, ORIGINS, {});
    expect(all.flatMap((e) => validateEntry(e))).toEqual([]);
    expect(new Set(all.map((e) => e.src))).toEqual(new Set(['bhb']));
  });
});

describe('bHB spells', () => {
  const spells = parseBhbSpellsMd(SPELLS), by = (n: string) => spells.find((e) => e.name === n)!;
  it('reads the fields, the save and the damage', () => {
    expect(by('Kite Flare')).toMatchObject({ id: 'spell/kite-flare', lvl: 2, school: 'Evocation', time: 'Action', conc: true, save: 'dex', dice: '3d6', dtype: 'Fire', fx: 'damage', classes: 'druid' });
    expect(by('Kite Flare').desc).toContain('A red kite.');
  });
  it('keeps At Higher Levels out of the description', () => {
    expect(by('Kite Flare').higher).toBe('The kites burn brighter with a higher slot.');
    expect(by('Kite Flare').desc).not.toContain('brighter');
  });
  it('a spell without save or damage', () => {
    expect(by('Kite Hall')).toMatchObject({ lvl: 5, school: 'Conjuration', classes: 'bard,wizard', fx: 'other', conc: false });
    expect(by('Kite Hall')).not.toHaveProperty('save');
  });
  it('skips the Witch and stops on another unknown class', () => {
    expect(() => parseBhbSpellsMd(SPELLS.replace('Druid, Witch', 'Druid, Kite'))).toThrow(/unknown class Kite/);
  });
});

describe('bHB items', () => {
  const items = parseBhbItemsMd(ITEMS), by = (n: string) => items.find((e) => e.name === n)!;
  it('reads rarity and attunement', () => {
    expect(by('Kite Bell')).toMatchObject({ cat: 'magic', rarity: 'Rare', attune: true });
    expect(by('Kite Crown')).toMatchObject({ cat: 'magic', rarity: 'Legendary' });
    expect(by('Kite Crown')).not.toHaveProperty('attune');
  });
  it('appends a sub-heading to its item', () => expect(by('Kite Bell').desc).toContain('Curse\nThe string never comes loose.'));
  it('stops on another type line', () => {
    expect(() => parseBhbItemsMd(ITEMS.replace('*Wondrous item, Legendary* (tier: major)', '*Ring, Rare*'))).toThrow(/type line/);
  });
});

describe('bHB origins', () => {
  const all = parseBhbOriginsMd(ORIGINS), by = (id: string) => all.find((e) => e.id === id)!;
  it('reads species and their traits', () => {
    expect(by('species/kitefolk')).toMatchObject({ kind: 'species', sizes: 'medium', speed: 30 });
    expect(by('trait/kitefolk/paper-wings')).toMatchObject({ kind: 'trait', species: 'kitefolk', lvl: 1, desc: 'You glide on paper wings.' });
    expect([by('trait/kitefolk/steady'), by('trait/stringborn/steady')].map((e) => e?.kind)).toEqual(['trait', 'trait']);
    expect(all.filter((e) => e.kind === 'trait')).toHaveLength(5);
  });
  it('reads the background with its feature and without its suggested characteristics', () => {
    const bg = by('background/kite-maker') as BackgroundEntry;
    expect(bg).toMatchObject({ feat: '', equip: '' });
    expect(bg.desc).toContain('Feature: Wind Reader\nYou always know where the wind blows.');
    expect(bg.desc).toContain('Skill Proficiencies: Acrobatics, Nature');
    expect(bg.desc).not.toMatch(/Suggested|hum while/);
  });
  it('reads the Epic Boon', () => {
    const f = by('feat/boon-of-kites') as FeatEntry;
    expect(f).toMatchObject({ cat: 'boon', prereq: 'lvl>=19;feature=spellcasting|pact-magic' });
    const ch = f.grants[0] as ChoiceSpec;
    expect(ch).toMatchObject({ kind: 'choice', id: 'c1', name: 'Ability Score Increase', pick: 1 });
    expect(ch.options!.map((o) => [o.id, o.kind, o.name, o.ab, o.val, o.cap])).toEqual(
      [['o1', 'abil', 'STR +1', 'str', '1', 30], ['o2', 'abil', 'DEX +1', 'dex', '1', 30], ['o3', 'abil', 'CON +1', 'con', '1', 30],
        ['o4', 'abil', 'INT +1', 'int', '1', 30], ['o5', 'abil', 'WIS +1', 'wis', '1', 30], ['o6', 'abil', 'CHA +1', 'cha', '1', 30]]);
    expect(f.desc).toContain('Kite Storm\nA storm of kites fills the sky.');
  });
  it('stops on an unknown group, category or prerequisite', () => {
    expect(() => parseBhbOriginsMd(ORIGINS.replace('\n## Feat\n', '\n## Monsters\n'))).toThrow(/unknown group Monsters/);
    expect(() => parseBhbOriginsMd(ORIGINS.replace('Epic Boon', 'Kite Boon'))).toThrow(/unknown category/);
    expect(() => parseBhbOriginsMd(ORIGINS.replace('level 19, the ability', 'level 19, a kite'))).toThrow(/unknown prerequisite/);
  });
});

describe('derived lines', () => {
  it('appends a derived line to the entry it names', () => {
    const all = parseBhbMd(SPELLS, ITEMS, ORIGINS, { 'spell/kite-hall': 'the hall lasts while you sleep.' });
    expect(all.find((e) => e.id === 'spell/kite-hall')!.desc.split('\n').at(-1)).toBe('Derived: the hall lasts while you sleep.');
  });
  it('checkDerived stops on a key no entry has', () => {
    const stub = (id: string) => ({ id }) as Entry;
    expect(() => checkDerived([stub('spell/kite-hall')])).toThrow(/DERIVED with no entry/);
    expect(() => checkDerived(Object.keys(DERIVED).map(stub))).not.toThrow();
  });
});
