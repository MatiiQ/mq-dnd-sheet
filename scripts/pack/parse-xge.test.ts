import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type ChoiceSpec, type FeatEntry, validateEntry } from '../../src/catalog/schema.ts';
import { checkSheetNotes, increaseOf, parseXgeInvocationsMd, parseXgeFeatsMd, parseXgeItemsMd, parseXgeSubclassesMd, parseXgeSpellsMd, RACE_PREREQ } from './parse-xge.ts';

// The fixtures are invented text in Xanathar's layout, never the book's words.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

describe('XGE spells', () => {
  const spells = parseXgeSpellsMd(fx('xge-spells.md')), by = (n: string) => spells.find((e) => e.name === n)!;
  const NO_CLASS = '## Spell Descriptions\n\n### Kite Gap\n- **Level/School:** 2 Transmutation\n- **Classes:** \n- **Casting Time:** 1 action\n- **Range:** Self\n'
    + '- **Components:** V\n- **Duration:** Instantaneous\n- **Effect:** Nothing.\n- **Higher Levels / Cantrip Upgrade:** —\n';
  it('reads only the spells under Spell Descriptions', () => expect(spells.map((e) => e.name)).toEqual(['Kite Spark', 'Kite Ward', 'Kite Fist']));
  it('emits valid entries', () => expect(spells.flatMap((e) => validateEntry(e))).toEqual([]));
  it('reads level, school, ritual and casting time in the catalog spelling', () => {
    expect([by('Kite Spark').lvl, by('Kite Spark').school, by('Kite Spark').time]).toEqual([0, 'Evocation', 'Action']);
    expect([by('Kite Ward').lvl, by('Kite Ward').ritual, by('Kite Ward').time]).toEqual([1, true, '1 hour']);
    expect(by('Kite Fist').time).toBe('Bonus Action');
  });
  it('reads damage in any case, saves, attacks and scaling', () => {
    expect(by('Kite Spark')).toMatchObject({ fx: 'damage', dice: '1d8', dtype: 'Thunder', save: 'dex', scale: 'cantrip' });
    expect(by('Kite Fist')).toMatchObject({ fx: 'damage', dice: '3d6', dtype: 'Force', atk: 'melee', scale: '1d6/slot', conc: true });
    expect(by('Kite Ward')).toMatchObject({ fx: 'other' });
    expect(by('Kite Ward').higher).toBeUndefined();
  });
  it('keeps the indented lines and the upgrade in the description', () => {
    expect(by('Kite Ward').desc).toBe('A paper kite circles a willing creature and warns it of rain.\nIt also hums softly.');
    expect(by('Kite Spark').desc).toMatch(/\nCantrip Upgrade: Damage \+1d8/);
    expect(by('Kite Fist').desc).toMatch(/\nHigher Levels: \+1d6 per slot level above 3rd\.$/);
  });
  it('slugs the classes, every spell src xge', () => {
    expect(by('Kite Spark').classes).toBe('sorcerer,wizard');
    expect(spells.every((e) => e.src === 'xge')).toBe(true);
  });
  it('stops on a spell with no class', () => expect(() => parseXgeSpellsMd(NO_CLASS)).toThrow('no class'));
});

describe('XGE racial feats', () => {
  const feats = parseXgeFeatsMd(fx('xge-feats.md')), by = (n: string) => feats.find((e) => e.name === n)! as FeatEntry;
  it('maps every race the book prints to a species term (XGE p.73–75)', () => {
    expect(RACE_PREREQ['Elf or half-elf']).toBe('species=elf|eladrin|sea-elf|shadar-kai|astral-elf');
    expect(RACE_PREREQ['Dwarf or a Small race']).toBe('species=dwarf|duergar|small');
    expect(RACE_PREREQ['Half-elf, half-orc or human']).toBe('species=human|orc');
    expect(RACE_PREREQ['Elf (wood)']).toBe('feature=wood-elf');
    expect(Object.keys(RACE_PREREQ)).toHaveLength(12);
  });
  it('reads an increase bullet', () => {
    expect(increaseOf('+1 Constitution.')).toEqual({ id: 'asi', kind: 'abil', name: 'CON +1', ab: 'con', val: '1', cap: 20 });
    const ch = increaseOf('+1 Strength, Constitution or Charisma.') as ChoiceSpec;
    expect([ch.kind, ch.id, ch.pick, ch.options!.map((o) => o.ab)]).toEqual(['choice', 'asi', 1, ['str', 'con', 'cha']]);
    expect(ch.options![0]).toEqual({ id: 'o1', kind: 'abil', name: 'STR +1', ab: 'str', val: '1', cap: 20 });
    expect(increaseOf('+1 Dexterity or Intelligence.')).toMatchObject({ kind: 'choice' });
    expect(increaseOf('Something else.')).toBeUndefined();
  });
  it('builds general feats with the prerequisite and the increase', () => {
    expect(feats.map((e) => e.name)).toEqual(['Kite Sight', 'Stout Kite', 'Dark Kite', 'Kin Kite']);
    expect(feats.every((e) => e.cat === 'general' && e.src === 'xge')).toBe(true);
    expect(feats.flatMap((e) => validateEntry(e))).toEqual([]);
    expect([by('Kite Sight').prereq, by('Dark Kite').prereq]).toEqual(['species=elf|eladrin|sea-elf|shadar-kai|astral-elf', 'feature=drow']);
    expect(by('Stout Kite').grants).toEqual([{ id: 'asi', kind: 'abil', name: 'CON +1', ab: 'con', val: '1', cap: 20 }]);
    expect(by('Dark Kite').grants).toEqual([]);
    expect(by('Kite Sight').desc).toBe('+1 Dexterity or Intelligence.\nYou see kites from far away.');
  });
  it('stops on a race the table does not know', () =>
    expect(() => parseXgeFeatsMd('### Odd Kite\n*Prerequisite: Kenku*\n- Hm.\n')).toThrow('unknown race'));
});

describe('XGE common items', () => {
  const items = parseXgeItemsMd(fx('xge-items.md'));
  it('reads the common items table only', () => expect(items.map((e) => e.name)).toEqual(['Kite Arrow', 'Wand of Kites', 'Kite Cloak']));
  it('every row is a common magic item, attunement from its column', () => {
    expect(items.every((e) => e.cat === 'magic' && e.rarity === 'Common' && e.src === 'xge')).toBe(true);
    expect(items.map((e) => !!e.attune)).toEqual([false, false, true]);
    expect(items.flatMap((e) => validateEntry(e))).toEqual([]);
  });
  it('an arrow row takes the arrows as its base', () => expect([items[0].base, items[0].baseOf]).toEqual(['ammo', 'item/arrows']));
  it('the description is the Effect cell, with who may attune', () => {
    expect(items[1].desc).toBe('3 charges. Action, 1 charge: a kite appears. Regains all at dawn.');
    expect(items[2].desc).toBe('Requires attunement by a wizard.\nYou float a little.');
  });
});

describe('XGE subclasses', () => {
  const [subs, feats] = parseXgeSubclassesMd(fx('xge-subclasses.md'));
  it('reads each subclass under its class, and skips the headings that are not subclasses', () =>
    expect(subs.map((s) => s.id)).toEqual(['subclass/cleric/kite-domain', 'subclass/paladin/oath-of-kites', 'subclass/druid/circle-of-kites', 'subclass/fighter/kite-lancer']));
  it('emits valid entries tied to class and subclass', () => {
    expect([...subs, ...feats].flatMap((e) => validateEntry(e))).toEqual([]);
    expect(feats.find((f) => f.name === 'Kite Shot')).toMatchObject({ id: 'feature/fighter/kite-lancer/kite-shot', cls: 'fighter', sub: 'kite-lancer', lvl: 3, src: 'xge' });
  });
  it('Domain and Oath Spells are the first feature: 1 for a domain, 3 for an oath', () => {
    expect(feats.find((f) => f.id === 'feature/cleric/kite-domain/domain-spells')?.lvl).toBe(1);
    expect(feats.find((f) => f.id === 'feature/paladin/oath-of-kites/oath-spells')?.lvl).toBe(3);
  });
  it('a feature named "Channel Divinity: X" keeps the whole name', () => expect(feats.some((f) => f.name === "Channel Divinity: Kite's Blessing")).toBe(true));
  it('Arcane Shot Options and Learning Beast Shapes add no feature', () => {
    expect(feats.filter((f) => /arcane-shot|beast-shapes/.test(f.id))).toEqual([]);
    expect(feats.filter((f) => f.sub === 'kite-lancer').map((f) => f.desc)).toEqual(['A shot that flies like a kite.']);
    expect(feats.filter((f) => f.sub === 'circle-of-kites').map((f) => f.desc)).toEqual(['You turn into a kite.']);
  });
  it('a subclass description lists its features', () => expect(subs[0].desc).toBe("Features: Domain Spells (level 1), Kite Training (level 1), Channel Divinity: Kite's Blessing (level 2)"));
  it('a sheet note that names no feature stops the build', () => expect(() => checkSheetNotes(feats)).toThrow('SHEET_NOTES with no feature'));
  it('an empty file gives nothing, a heading without a level stops the build', () => {
    expect(parseXgeSubclassesMd('')).toEqual([[], []]);
    expect(() => parseXgeSubclassesMd('## Monk: Ways\n### Way of Kites\n#### Kite Step\n- x\n')).toThrow('no level');
  });
});

describe('XGE invocations', () => {
  const inv = parseXgeInvocationsMd(fx('xge-subclasses.md')), by = (n: string) => inv.find((e) => e.name === n)!;
  it('reads levels and pacts into prereq terms; spells and curses stay text (XGE p.56–57)', () => {
    expect(by('Kite Gaze').prereq).toBeUndefined();
    expect(by('Kite Tome').prereq).toBe('feature=pact-of-the-tome');
    expect([by('Kite Leap').prereq, by('Kite Leap').lvl]).toEqual(['lvl>=5', 5]);
    expect(by('Kite Blade').prereq).toBe('lvl>=5;feature=pact-of-the-blade');
    expect(by('Kite Blast').prereq).toBeUndefined();
    expect(by('Kite Blast').desc).toBe('Your blast pulls like a kite string.\nPrerequisite: eldritch blast.');
    expect(by('Kite Hex').prereq).toBe('lvl>=7');
    expect(by('Kite Hex').desc).toMatch(/Prerequisite: 7th level, hex spell or a warlock feature that curses/);
    expect(by('Kite Leap').desc).toBe('You leap like a kite.');
  });
  it('every invocation is a valid warlock option', () => {
    expect(inv.map((e) => e.id)).toContain('feature/warlock/kite-gaze');
    expect(inv.every((e) => e.of === 'invocation' && e.cls === 'warlock' && e.src === 'xge')).toBe(true);
    expect(inv.flatMap((e) => validateEntry(e))).toEqual([]);
  });
  it('stops on a prerequisite it cannot read, and gives nothing without the table', () => {
    expect(() => parseXgeInvocationsMd('### Eldritch Invocations\n| Invocation | Prerequisite | Effect |\n|---|---|---|\n| Kite Rot | a kite | x |\n')).toThrow('unknown prerequisite');
    expect(parseXgeInvocationsMd('')).toEqual([]);
  });
});
