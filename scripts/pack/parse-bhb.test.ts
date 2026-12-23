import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type BackgroundEntry, type ChoiceSpec, type Entry, type FeatEntry, validateEntry } from '../../src/catalog/schema.ts';
import { checkDerived, DERIVED, parseBhbClassMd, parseBhbHexesMd, parseBhbItemsMd, parseBhbMd, parseBhbOriginsMd, parseBhbSpellsMd, parseBhbSubclassesMd } from './parse-bhb.ts';
import { checkSheetNotes } from './parse-xge.ts';

// The fixtures are invented text in the homebrew's layout, never the homebrew's words.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const SPELLS = fx('bhb-spells.md'), ITEMS = fx('bhb-items.md'), ORIGINS = fx('bhb-origins.md'), SUBCLASSES = fx('bhb-subclasses.md');
const CLASS = fx('bhb-class.md'), COVENS = fx('bhb-covens.md'), HEXES = fx('bhb-hexes.md');
const WITCH = { cls: CLASS, covens: COVENS, hexes: HEXES };

describe('bHB entries', () => {
  it('are valid and all from bhb', () => {
    const all = parseBhbMd(SPELLS, ITEMS, ORIGINS, SUBCLASSES, WITCH, {});
    expect(all.flatMap((e) => validateEntry(e))).toEqual([]);
    expect(new Set(all.map((e) => e.src))).toEqual(new Set(['bhb']));
  });
});

describe('bHB spells', () => {
  const spells = parseBhbSpellsMd(SPELLS), by = (n: string) => spells.find((e) => e.name === n)!;
  it('reads the fields, the save and the damage', () => {
    expect(by('Kite Flare')).toMatchObject({ id: 'spell/kite-flare', lvl: 2, school: 'Evocation', time: 'Action', conc: true, save: 'dex', dice: '3d6', dtype: 'Fire', fx: 'damage', classes: 'druid,witch' });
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
  it('stops on an unknown class', () => {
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

describe('bHB subclasses', () => {
  const [subs, feats] = parseBhbSubclassesMd(SUBCLASSES, {}), by = (id: string) => feats.find((e) => e.id === id)!;
  it('one subclass per class section, named by its introduction; the Artificer skipped', () =>
    expect(subs.map((s) => [s.id, s.cls, s.name])).toEqual([['subclass/fighter/kite-warden', 'fighter', 'Kite Warden'], ['subclass/wizard/school-of-moths', 'wizard', 'School of Moths']]));
  it('features under the full name, with their levels', () =>
    expect(feats.map((f) => [f.id, f.lvl, f.sub])).toEqual([
      ['feature/fighter/kite-warden/kite-warden', 3, 'kite-warden'], ['feature/fighter/kite-warden/kite-spells', 3, 'kite-warden'],
      ['feature/fighter/kite-warden/kite-guard', 7, 'kite-warden'], ['feature/wizard/school-of-moths/school-of-moths', 3, 'school-of-moths'],
      ['feature/wizard/school-of-moths/dust', 6, 'school-of-moths']]));
  it('a spell table stays text in its feature', () => {
    const d = by('feature/fighter/kite-warden/kite-spells').desc;
    expect(d).toMatch(/3rd.*Kite Flare/);
    expect(d).toMatch(/5.*Kite Hall/);
  });
  it('a sub-heading and a bold line belong to the feature above', () => {
    const d = by('feature/fighter/kite-warden/kite-guard').desc;
    expect(d).toContain('Gale\nThe string hums in the gale.');
    expect(d).toContain('Bold Line.');
  });
  it('the title and its paragraph are skipped', () => expect(feats.some((f) => /lantern market|Kites for Every/.test(f.desc))).toBe(false));
  it('lists the features in the subclass description', () =>
    expect(subs[1].desc).toBe('Features: School of Moths (level 3), Dust (level 6)'));
  it('an unknown class stops the build', () =>
    expect(() => parseBhbSubclassesMd('## Kite (Kiter subclass)\n\n### Level 3: Kite\n\nText.\n', {})).toThrow(/unknown class Kiter/));
  it('a first feature not at level 3 stops the build', () =>
    expect(() => parseBhbSubclassesMd('## Kite (Monk subclass)\n\n### Level 6: Kite\n\nText.\n', {})).toThrow(/no introduction/));
  it('a heading without the subclass suffix, or a feature before any level, stops the build', () => {
    expect(() => parseBhbSubclassesMd('## Kite\n\n### Level 3: Kite\n', {})).toThrow(/bad subclass heading/);
    expect(() => parseBhbSubclassesMd('## Kite (Monk subclass)\n\n### Kite\n\nText.\n', {})).toThrow(/no level/);
  });
  it('appends a sheet note, and a note with no feature stops the build', () => {
    const notes = { 'wizard/school-of-moths/dust': 'tracked by hand.' };
    expect(parseBhbSubclassesMd(SUBCLASSES, notes)[1].at(-1)!.desc.endsWith('On this sheet: tracked by hand.')).toBe(true);
    expect(() => checkSheetNotes(feats, notes)).not.toThrow();
    expect(() => checkSheetNotes(feats, { 'wizard/school-of-moths/kite': 'x' })).toThrow(/SHEET_NOTES with no feature: wizard\/school-of-moths\/kite/);
  });
});

describe('the bHB class', () => {
  const [cls, feats] = parseBhbClassMd(CLASS), end = (s: string) => feats.find((f) => f.id.endsWith(s));
  it('is valid', () => expect([cls, ...feats].flatMap((e) => validateEntry(e))).toEqual([]));
  it('reads the traits and the table', () => {
    expect(cls).toMatchObject({ id: 'class/witch', src: 'bhb', hd: 6, saves: 'int,cha', castAb: 'int', primary: 'int', multi: {}, armor: '',
      weapons: 'Simple weapons', tools: 'Herbalism Kit', cantrips: '1:2,4:3,10:4', gpA: 5, gpB: 55,
      equipA: 'item/dagger*2;item/arcane-focus-staff;item/robe;item/dungeoneers-pack' });
    expect(cls.skills).toMatchObject({ pick: 3, pool: 'skill:animal|arcana|nature|survival' });
    expect(cls.slots).toHaveLength(20);
    expect(cls.slots![2]).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0]);
    expect(cls.prepared).toMatch(/^1:2,2:3,3:4,/);
    expect(cls.desc).toContain('Starting Equipment: Choose A or B: (A) 2 Daggers');
  });
  it('merges the ASIs, renames the Coven pick and drops the placeholders', () => {
    expect(feats.map((f) => f.id.slice('feature/witch/'.length))).toEqual(
      ['spellcasting', 'kite-sight', 'charms-and-curses', 'witch-subclass', 'ability-score-improvement', 'kite-of-magic', 'epic-boon']);
    expect(end('-subclass')).toMatchObject({ name: 'Witch Subclass', cls: 'witch', lvl: 3, desc: 'Coven\nThree kites fly as one coven.' });
    expect(end('/ability-score-improvement')).toMatchObject({ lvl: 4, again: '8,12,16', desc: 'Your kite grows a longer tail.' });
    expect(end('/epic-boon')).toMatchObject({ lvl: 19 });
  });
  it('a sub-heading and a table belong to the feature above', () => {
    expect(end('/spellcasting')!.desc).toContain('Cantrips\nTwo short tails hold your cantrips.');
    expect(end('/kite-of-magic')!.desc).toContain('1st — a short one');
  });
  it('the spell list: ids without suffixes, no double', () =>
    expect(cls.spellList!.split(',').map((i) => i.slice('spell/'.length))).toEqual(
      ['druidcraft', 'gust', 'bane', 'create-or-destroy-water', 'hideous-laughter', 'befuddlement', 'maze']));
  it('stops on an unknown or wrong part of the class', () => {
    const rows: [string, string, string, RegExp][] = [
      ['trait row', '| Subclass |', '| Familiar | none |\n| Subclass |', /unknown trait Familiar/],
      ['missing trait', '| Hit Point die | D6 per Witch level |\n', '', /no trait Hit Point die/],
      ['table column', '| Cantrips | Spells Known |', '| Kites | Spells Known |', /unknown column Kites/],
      ['feature without a heading', '| Kite of Magic |', '| Kite of Moths |', /level 10 has no heading Kite of Moths/],
      ['piece of equipment', 'Robe', 'Kite', /unknown equipment Kite/],
      ['multiclass prerequisite', 'Intelligence 13', 'Wisdom 13', /bad Multiclass prerequisite/],
      ['spell count', '### 1st level (3)', '### 1st level (4)', /3 spells/]
    ];
    for (const [what, from, to, error] of rows) {
      expect(CLASS, what).toContain(from);
      expect(() => parseBhbClassMd(CLASS.replace(from, to)), what).toThrow(error);
    }
  });
});

describe('bHB Covens and hexes', () => {
  const hexes = parseBhbHexesMd(HEXES, {});
  it('a hex is a Witch option with its level', () => {
    expect(hexes[0]).toMatchObject({ id: 'feature/witch/kite-charm', kind: 'feature', src: 'bhb', cls: 'witch', of: 'hex', lvl: 7, prereq: 'lvl>=7' });
    expect(hexes[1]).toMatchObject({ id: 'feature/witch/curse-of-moths', lvl: 2, prereq: 'lvl>=2' });
    expect(hexes).toHaveLength(2);
  });
  it('the prerequisite is the first line of the description', () =>
    expect(hexes[0].desc).toBe('Prerequisite: Level 7+ Witch\nA kite follows you home.\nIt lands when you sleep.'));
  it('another prerequisite, or none, stops the build', () => {
    const line = '- **Prerequisite:** level 7 Witch\n';
    expect(HEXES).toContain(line);
    for (const to of ['- **Prerequisite:** the Kite feature\n', '- **Prerequisite:** level 5 Wizard\n', ''])
      expect(() => parseBhbHexesMd(HEXES.replace(line, to), {}), to).toThrow(/Kite Charm: bad prerequisite/);
  });
  it('appends a sheet note to a hex', () =>
    expect(parseBhbHexesMd(HEXES, { 'witch/kite-charm': 'land it by hand.' })[0].desc.split('\n').at(-1)).toBe('On this sheet: land it by hand.'));
  it('a Coven is a Witch subclass', () => {
    const [subs, feats] = parseBhbSubclassesMd(COVENS, {});
    expect(subs.map((s) => s.id)).toEqual(['subclass/witch/lantern', 'subclass/witch/ribbon']);
    expect(subs[0]).toMatchObject({ cls: 'witch', src: 'bhb' });
    expect(feats.map((f) => [f.id, f.lvl])).toEqual([['feature/witch/lantern/lantern', 3], ['feature/witch/lantern/lantern-spells', 3], ['feature/witch/lantern/wick', 6], ['feature/witch/ribbon/ribbon', 3]]);
  });
  it('the whole book has the class, its Covens and its hexes', () => {
    const ids = parseBhbMd(SPELLS, ITEMS, ORIGINS, SUBCLASSES, WITCH, {}).map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['class/witch', 'feature/witch/witch-subclass', 'subclass/witch/lantern', 'feature/witch/kite-charm']));
  });
});

describe('derived lines', () => {
  it('appends a derived line to the entry it names', () => {
    const all = parseBhbMd(SPELLS, ITEMS, ORIGINS, SUBCLASSES, WITCH, { 'spell/kite-hall': 'the hall lasts while you sleep.' });
    expect(all.find((e) => e.id === 'spell/kite-hall')!.desc.split('\n').at(-1)).toBe('Derived: the hall lasts while you sleep.');
  });
  it('checkDerived stops on a key no entry has', () => {
    const stub = (id: string) => ({ id }) as Entry;
    expect(() => checkDerived([stub('spell/kite-hall')])).toThrow(/DERIVED with no entry/);
    expect(() => checkDerived(Object.keys(DERIVED).map(stub))).not.toThrow();
  });
});
