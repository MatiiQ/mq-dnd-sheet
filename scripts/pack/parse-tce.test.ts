import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type FeatureEntry, validateEntry } from '../../src/catalog/schema.ts';
import { parseTceFeatsMd, parseTceItemsMd, parseTceOptionalMd, parseTceOptionsMd, parseTceSpellsMd, parseTceSubclassesMd } from './parse-tce.ts';

// The fixtures are invented text in Tasha's layout, never the book's words.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');

describe('Tasha spells', () => {
  const md = fx('tce-spells.md'), spells = parseTceSpellsMd(md);
  const by = (name: string) => spells.find((e) => e.name === name)!;
  it('emits valid tce entries, one per spell heading, without citations', () => {
    expect(spells.map((e) => e.name)).toEqual(['Kite Blade', 'Kite Tug', 'Rain of Paste', 'Calm Kite', 'Rift Kite', 'Summon Kite']);
    for (const e of spells) {
      expect(e.src).toBe('tce');
      expect(validateEntry(e), e.id).toEqual([]);
      expect(e.desc).not.toMatch(/TCE p\.|\*\*/);
    }
  });
  it('writes level, school and casting time as the catalog does', () => {
    expect(spells.map((e) => [e.lvl, e.school, e.time])).toEqual([[0, 'Evocation', 'Action'], [0, 'Conjuration', 'Action'], [1, 'Evocation', 'Bonus Action'],
      [3, 'Abjuration', '10 minutes'], [9, 'Conjuration', 'Action'], [3, 'Conjuration', 'Action']]);
    expect(by('Rain of Paste')).toMatchObject({ conc: true, ritual: false, dur: 'Concentration, up to 1 minute', range: 'Self (30-foot line)' });
  });
  it('leaves the Artificer out of the class list, and refuses a spell that then has no class', () => {
    expect(by('Kite Blade').classes).toBe('sorcerer,wizard');
    expect(() => parseTceSpellsMd(md.replace('Artificer, Wizard', 'Artificer'))).toThrow('Kite Tug: no class');
  });
  it('reads lower-case damage, saves, attacks and scaling', () => {
    expect(by('Kite Tug')).toMatchObject({ fx: 'damage', dice: '1d6', dtype: 'Lightning', save: 'str', scale: 'cantrip' });
    expect(by('Rain of Paste')).toMatchObject({ fx: 'damage', dice: '2d4', dtype: 'Acid', save: 'dex', scale: '2d4/slot', higher: '+2d4 for each slot level above 1st.' });
    expect(by('Rift Kite')).toMatchObject({ fx: 'damage', dice: '4d12', dtype: 'Force', atk: 'melee' });
    expect(by('Rift Kite').higher).toBeUndefined();
  });
  it('gives a cantrip cast through a weapon no damage, attack, save or scaling of its own', () => {
    const e = by('Kite Blade');
    expect([e.fx, e.dice, e.dtype, e.atk, e.save, e.scale]).toEqual(['other', undefined, undefined, undefined, undefined, undefined]);
    expect(e.desc).toContain('Cantrip Upgrade: At 5th level');
  });
  it('does not read advantage on saves as the spell’s own save', () => {
    expect(by('Calm Kite').save).toBeUndefined();
  });
  it('keeps list lines and a sidebar in the description', () => {
    expect(by('Rain of Paste').desc).toContain('\nThick glue slows.');
    expect(by('Rain of Paste').desc).toContain('Glue lore (sidebar)');
  });
  it('puts the shared summon rules first and the stat block last, and reads no numbers from them', () => {
    const e = by('Summon Kite');
    expect(e.desc).toMatch(/^Every kite spirit follows you on a string\.\nYou call a kite/);
    expect(e.desc).toMatch(/\nKite Spirit\nMedium kite\nArmor Class 11[^]*cold damage\.$/);
    expect(e.fx).toBe('other');
    expect(() => parseTceSpellsMd(md.replace('### Shared summon rules', '### Other rules'))).toThrow('Summon Kite: no "Shared summon rules" paragraph');
  });
  it('names the spell whose layout is broken', () => {
    expect(() => parseTceSpellsMd(md.replace('9th-level conjuration', 'Level 9'))).toThrow('Rift Kite: ');
    expect(() => parseTceSpellsMd(md.replace('- **Level/School:** 9th-level conjuration\n', ''))).toThrow('Rift Kite: ');
  });
});

describe('Tasha feats', () => {
  const md = fx('tce-feats.md'), feats = parseTceFeatsMd(md);
  it('reads every feat but Artificer Initiate as a general feat', () => {
    expect(feats.map((e) => [e.id, e.cat, e.src])).toEqual(['kite-gunner', 'kite-cook', 'kite-squire', 'kite-expert'].map((s) => ['feat/' + s, 'general', 'tce']));
    for (const e of feats) expect(validateEntry(e), e.id).toEqual([]);
  });
  it('takes a single ability’s increase from the table, with the cap of 20', () => {
    expect(feats[0].grants).toEqual([{ id: 'asi', kind: 'abil', name: 'DEX +1', ab: 'dex', val: '1', cap: 20 }]);
    expect(feats[1].grants).toEqual([]);
    expect(feats[3].grants).toEqual([]);
    expect(feats[0].desc).toBe('Increase Dexterity by 1.\nFire paper darts.');
  });
  it('reads the prerequisite line and leaves it out of the text', () => {
    expect(feats[2]).toMatchObject({ prereq: 'prof=martial', desc: 'Learn one way to hold a kite.', grants: [] });
    expect(feats[0].prereq).toBeUndefined();
  });
  it('refuses a feat that only the table or only the headings have', () => {
    expect(() => parseTceFeatsMd(md.replace('| Kite Cook | — | Con or Wis +1 |\n', ''))).toThrow('Kite Cook: not in the summary table');
    expect(() => parseTceFeatsMd(md.replace('## Kite Cook', '## Kite Baker'))).toThrow(/Kite (Cook|Baker): /);
  });
});

describe('Tasha magic items', () => {
  const md = fx('tce-items.md'), items = parseTceItemsMd(md);
  const by = (name: string) => items.find((e) => e.name === name)!;
  it('emits valid magic items, without the Artificer’s', () => {
    expect(items.map((e) => e.name)).toEqual(['Kite Codex', 'Kite Shard', 'Thumb Tattoo', 'Paper Tattoo', 'Kite Hook', 'Kite Orb', 'Kite Flail', 'Kite Engine', 'Bag of Pegs']);
    for (const e of items) {
      expect(e).toMatchObject({ src: 'tce', cat: 'magic' });
      expect(validateEntry(e), e.id).toEqual([]);
      expect(e.desc).not.toMatch(/TCE p\.|\*\*|^\|/m);
    }
  });
  it('reads rarity in the catalog’s spelling, and attunement', () => {
    expect(items.map((e) => [e.rarity, !!e.attune])).toEqual([['Rare', true], ['Uncommon', true], ['Rarity Varies', true], ['Common', false],
      ['Uncommon (+1), Rare (+2), Very Rare (+3)', true], ['Uncommon (+1), Rare (+2), Very Rare (+3)', true], ['Rare', true], ['Artifact', true], ['Artifact', true]]);
    expect(by('Kite Codex').desc).toMatch(/^Requires attunement by a wizard\nSpellbook item/);
    expect(by('Kite Engine').desc).not.toMatch(/^Requires/);
  });
  it('appends each shared paragraph to the items that use it, and to no other', () => {
    const uses = (t: string) => items.filter((e) => e.desc.includes(t)).map((e) => e.name);
    expect(uses('Each codex has')).toEqual(['Kite Codex']);
    expect(uses('Each shard hums')).toEqual(['Kite Shard']);
    expect(uses('press the stamp')).toEqual(['Thumb Tattoo']);
    expect(uses('Common — One thumb')).toEqual(['Thumb Tattoo', 'Paper Tattoo']);
    expect(uses('Ink is wet')).toEqual([]);
  });
  it('reads charges from the item and its shared paragraph, never from a table', () => {
    expect(by('Kite Codex')).toMatchObject({ charges: '3', recharge: 'dawn', regain: '1d3', regainOn: 'dawn' });
    expect(by('Kite Engine')).toMatchObject({ charges: '12', recharge: 'dawn' });
    expect(by('Kite Engine').regain).toBeUndefined();
    expect(by('Bag of Pegs').charges).toBeUndefined();
  });
  it('gives a weapon its base, and asks the bonus of a tiered one only', () => {
    expect(by('Kite Hook')).toMatchObject({ base: 'item/sickle', magicPick: true });
    expect(by('Kite Flail').base).toBe('item/flail');
    for (const n of ['Kite Flail', 'Kite Orb']) expect(by(n).magicPick).toBeUndefined();
    expect(by('Kite Orb').base).toBeUndefined();
  });
  it('keeps a stat block in its item’s text', () => {
    expect(by('Kite Engine').desc).toMatch(/\nHuge kite\nArmor Class 22$/);
  });
  it('refuses a broken type line, a missing shared paragraph and one that nothing uses', () => {
    expect(() => parseTceItemsMd(md.replace('*Weapon (flail), rare', '*Weapon flail, rare'))).toThrow('Kite Flail: ');
    expect(() => parseTceItemsMd(md.replace('## Sorcerer shards', '## Shards'))).toThrow('Kite Shard: no "Sorcerer shards" paragraph');
    expect(() => parseTceItemsMd(md.replace('Sorcerer shard (focus)', 'A shard'))).toThrow('"Sorcerer shards" paragraph: no item uses it');
  });
});

describe('Tasha subclasses', () => {
  const md = fx('tce-subclasses.md'), [subs, feats] = parseTceSubclassesMd(md, 'fighter');
  const by = (name: string) => feats.find((e) => e.name === name)!;
  it('opens a subclass only at a heading that has features with a level', () => {
    expect(subs.map((e) => [e.id, e.name, e.cls, e.src])).toEqual([['subclass/fighter/kite-guard', 'Kite Guard', 'fighter', 'tce'], ['subclass/fighter/rune-knight', 'Rune Knight', 'fighter', 'tce']]);
    expect(feats.map((e) => [e.id.slice('feature/fighter/'.length), e.lvl])).toEqual([['kite-guard/kite-spells', 1], ['kite-guard/summon-kite', 2], ['kite-guard/high-kite', 17],
      ['rune-knight/rune-carver', 3], ['rune-knight/paper-rune', 3], ['rune-knight/glue-rune', 7], ['rune-knight/big-paper', 3]]);
    for (const e of [...subs, ...feats]) {
      expect(validateEntry(e), e.id).toEqual([]);
      expect(e.desc, e.id).not.toMatch(/TCE p\.|\*\*|^\|/m);
    }
  });
  it('skips the optional features under the singular and the plural heading', () => {
    expect(parseTceSubclassesMd(md.replace('## Optional Class Feature ', '## Optional Class Features '), 'fighter')).toEqual([subs, feats]);
  });
  it('describes a subclass by its features, without its prose, deities or runes', () => {
    expect(subs.map((e) => e.desc)).toEqual(['Features: Kite Spells (level 1), Summon Kite (level 2), High Kite (level 17)', 'Features: Rune Carver (level 3), Big Paper (level 3)']);
  });
  it('keeps tables and a stat block in the feature’s text', () => {
    expect(by('Kite Spells').desc).toBe('Fighter Level — Spells\n1st — kite tug');
    expect(by('Summon Kite').desc).toBe('You call a kite.\nGuard Kite\nSmall kite\nArmor Class 13');
  });
  it('turns the rune bullets into options and keeps the text before them', () => {
    expect(by('Rune Carver')).toMatchObject({ desc: expect.stringMatching(/^Learn two paper runes\.\nOn this sheet: /) });
    expect(by('Rune Carver').of).toBeUndefined();
    expect(by('Paper Rune')).toMatchObject({ of: 'rune', sub: 'rune-knight', lvl: 3, desc: 'It folds. Invoke: it unfolds.' });
    expect(by('Paper Rune').prereq).toBeUndefined();
    expect(by('Glue Rune')).toMatchObject({ of: 'rune', lvl: 7, prereq: 'lvl>=7', desc: 'It sticks.' });
  });
  it('names a feature heading without a level, and a Rune Carver without runes', () => {
    expect(() => parseTceSubclassesMd(md.replace('High Kite (17th level)', 'High Kite (17 level)'), 'fighter')).toThrow('High Kite (17 level): no level');
    expect(() => parseTceSubclassesMd(md.replace(/^- \*\*(Paper|Glue) Rune.*\n/gm, ''), 'fighter')).toThrow('Rune Carver (3rd level): no runes');
  });
});

describe('Tasha optional class features', () => {
  const md = fx('tce-subclasses.md'), parse = (text: string, names?: string[]) => parseTceOptionalMd(text, 'fighter', names);
  it('reads the named features only, with and without "replaces"', () => {
    expect(parse(md, ['Kite Bond'])).toEqual([{ id: 'feature/fighter/kite-bond', kind: 'feature', name: 'Kite Bond', src: 'tce', cls: 'fighter', lvl: 2, optional: true,
      desc: 'Bond with one kite.\nFighter Level — Kite\n5th — red', grants: [] }]);
    const both = parse(md, ['Kite Versatility', 'Kite Bond']);
    expect(both.map((e) => [e.name, e.lvl])).toEqual([['Kite Versatility', 4], ['Kite Bond', 2]]);
    expect(both.flatMap(validateEntry)).toEqual([]);
  });
  it('reads the plural heading too', () => {
    expect(parse(md.replace('## Optional Class Feature ', '## Optional Class Features '), ['Kite Bond'])).toEqual(parse(md, ['Kite Bond']));
  });
  it('a class without named features gives none', () => expect(parse(md)).toEqual([]));
  it('stops at a named feature that is missing, sits in another section or has no level', () => {
    expect(() => parse(md, ['Kite Bond', 'Kite Song'])).toThrow('no optional feature Kite Song');
    expect(() => parse(md, ['High Kite'])).toThrow('no optional feature High Kite');
    expect(() => parse(md.replace('Kite Bond (2nd level;', 'Kite Bond (2 level;'), ['Kite Bond'])).toThrow('Kite Bond (2 level; replaces String Bond and works with Loop): no level');
  });
});

describe('Tasha options for existing pools', () => {
  const md = fx('tce-options.md'), INV = ['Pact of the Kite', 'Kite Bond', 'Kite Call', 'Kite Song', 'Kite Sight'];
  it('reads the named maneuvers and fighting styles only', () => {
    const out = parseTceOptionsMd(md, 'fighter', ['Loop', 'Kite Fighting']);
    expect(out).toEqual([
      { id: 'feat/kite-fighting', kind: 'feat', name: 'Kite Fighting', src: 'tce', cat: 'style', prereq: 'feature=fighting-style', desc: 'Fly one kite. Its d6 is back after a nap.', grants: [] },
      { id: 'feature/fighter/battle-master/loop', kind: 'feature', name: 'Loop', src: 'tce', cls: 'fighter', sub: 'battle-master', lvl: 3, of: 'maneuver', desc: 'Fly a loop.', grants: [] }
    ]);
    expect(out.flatMap(validateEntry)).toEqual([]);
  });
  it('reads a pact and the invocations, with the prerequisites of the heading and the table', () => {
    const out = parseTceOptionsMd(md, 'warlock', INV) as FeatureEntry[];
    expect(out.map((e) => [e.id, e.of, e.lvl, e.prereq])).toEqual([
      ['feature/warlock/pact-of-the-kite', 'invocation', 3, 'lvl>=3'], ['feature/warlock/kite-bond', 'invocation', 12, 'lvl>=12;feature=pact-of-the-kite'],
      ['feature/warlock/kite-call', 'invocation', 5, 'lvl>=5'], ['feature/warlock/kite-song', 'invocation', 1, 'feature=pact-of-the-kite'], ['feature/warlock/kite-sight', 'invocation', 1, undefined]]);
    expect(out.map((e) => e.desc)).toEqual(['Your patron gives you a kite.', 'Prerequisite: 12th-level warlock, Pact of the Kite\nSwap places with your kite.',
      'Prerequisite: 5th-level warlock\nYour kite comes.', 'Prerequisite: Pact of the Kite\nYour kite hums.', 'You see string.']);
    expect(out.flatMap(validateEntry)).toEqual([]);
  });
  it('a class without named options gives none', () => expect(parseTceOptionsMd(md, 'bard')).toEqual([]));
  it('stops at an option that is missing, has no table row or has a prerequisite it can’t read', () => {
    expect(() => parseTceOptionsMd(md, 'fighter', ['Loop', 'Spin'])).toThrow('no option Spin');
    expect(() => parseTceOptionsMd(md.replace('| Kite Song | Pact of the Kite |\n', ''), 'warlock', INV)).toThrow('Eldritch Invocation Options: Kite Song: not in the table');
    expect(() => parseTceOptionsMd(md.replace('| 5th-level warlock |', '| a red kite |'), 'warlock', INV)).toThrow('Kite Call: unknown prerequisite "a red kite"');
    expect(() => parseTceOptionsMd(md.replace('(3rd level)', '(3 level)'), 'warlock', INV)).toThrow('no option Pact of the Kite');
  });
});
