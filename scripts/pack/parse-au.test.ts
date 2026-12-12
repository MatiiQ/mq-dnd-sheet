import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateEntry, type Entry } from '../../src/catalog/schema.ts';
import { parseAuBackgroundsMd, parseAuFeatsMd, parseAuItemsMd, parseAuSpellsMd, parseAuSubclassesMd } from './parse-au.ts';

// The fixtures are invented text in Arcana Unleashed's layout, never the book's words.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const [subs, feats] = parseAuSubclassesMd(fx('au-subclasses.md'));
const featList = parseAuFeatsMd(fx('au-feats.md')), bgs = parseAuBackgroundsMd(fx('au-backgrounds.md'));
const spells = parseAuSpellsMd(fx('au-spells.md')), items = parseAuItemsMd(fx('au-items.md'));
const all: Entry[] = [...subs, ...feats, ...featList, ...bgs, ...spells, ...items];
const byName = (name: string) => all.find((e) => e.name === name)!;

describe('every AU parser', () => {
  it('emits valid src au entries', () => {
    for (const e of all) {
      expect(e.src).toBe('au');
      expect(validateEntry(e), e.id).toEqual([]);
    }
  });
  it('strips <!-- AU p.N --> markers and the (AU p.N) heading suffix from names and descriptions', () => {
    for (const e of all) {
      expect(e.name).not.toMatch(/AU p\.|<!--/);
      expect(e.desc).not.toMatch(/AU p\.|<!--/);
    }
  });
  it('drops > blockquote lines, the subclass tagline and intro prose', () => {
    const text = all.map((e) => e.desc).join('\n');
    for (const t of ['only flavour', 'Turn Every Wheel', 'Intro prose', 'Arrows On Strings']) expect(text).not.toContain(t);
  });
});

describe('subclasses', () => {
  it('### X (Cleric) is a subclass of that class; a stat block at that level is not', () => {
    expect(subs.map((s) => [s.id, s.cls])).toEqual([['subclass/cleric/gear-domain', 'cleric'], ['subclass/fighter/kite-archer', 'fighter'],
      ['subclass/monk/warrior-of-the-hum', 'monk'], ['subclass/warlock/bell-patron', 'warlock']]);
  });
  it('#### Level N: Name is a feature of the subclass at that level', () => {
    expect(byName('Oil Change')).toMatchObject({ id: 'feature/cleric/gear-domain/oil-change', kind: 'feature', cls: 'cleric', sub: 'gear-domain', lvl: 6, desc: 'You can oil a wheel as a Bonus Action.' });
    expect(byName('Bell Power')).toMatchObject({ sub: 'bell-patron', lvl: 6 });
  });
  it('a table or Recovering heading without Level N: folds into the feature before; so does a stat block', () => {
    expect(byName('Gear Domain Spells').desc).toContain('3 — Mend Gear, Spin Wheel');
    expect(byName('Hum Focus').desc).toContain('Recovering Hum Slots');
    expect(byName('Bell Companion').desc).toContain('Tiny Construct; Neutral');
    expect(all.some((e) => e.name === 'Recovering Hum Slots' || e.name === 'Warrior of the Hum Spellcasting')).toBe(false);
  });
  it('drops the transcriber\'s *(Extraction note…)* lines', () => {
    expect(all.some((e) => e.desc.includes('Extraction note'))).toBe(false);
  });
  it('**Name.** paragraphs under an Options heading are options of the subclass at level 3', () => {
    const opts = feats.filter((f) => f.of);
    expect(opts.map((f) => [f.id, f.of, f.lvl])).toEqual([['feature/fighter/kite-archer/gusty-shot', 'arcane-shot', 3], ['feature/fighter/kite-archer/tangled-shot', 'arcane-shot', 3]]);
    expect(byName('Gusty Shot').desc).toBe('The target makes a Strength saving throw or is pushed 10 feet.\nA second paragraph of the gusty shot.');
  });
  it('skips the slot-level header row the extraction put in the first data row', () => {
    expect(byName('Spellcasting').desc).not.toMatch(/^1 — 2 — 3 — 4/m);
    expect(byName('Spellcasting').desc).toContain('3 — 3 — 2');
  });
});

describe('feats', () => {
  it('the category line gives cat and prereq; the Feat List is skipped', () => {
    expect(byName('Tin Friend')).toMatchObject({ id: 'feat/tin-friend', cat: 'origin' });
    expect(byName('Cog Adept')).toMatchObject({ cat: 'general', prereq: 'lvl>=4;feature=spellcasting|pact-magic' });
    expect(byName('Wheel Warrior')).toMatchObject({ cat: 'style', prereq: 'feature=fighting-style' });
    expect(byName('Boon of Many Cogs')).toMatchObject({ cat: 'boon', prereq: 'lvl>=19;feature=spellcasting|pact-magic', repeat: true });
    expect(featList.map((f) => f.name)).toEqual(['Tin Friend', 'Cog Adept', 'Wheel Warrior', 'Boon of Many Cogs']);
  });
  it('an Adept Spells table is no feat; it ends up in its feat\'s desc', () => {
    expect(byName('Cog Adept').desc).toContain('Cog Adept Spells\nSpell Slot Level — Spell\n1 — Mend Gear\n2 — Spin Wheel');
  });
});

describe('spells', () => {
  it('reads the level line, the bold fields, conc and higher', () => {
    expect(byName('Cog Ward')).toMatchObject({ id: 'spell/cog-ward', lvl: 7, school: 'Abjuration', classes: 'sorcerer,warlock,wizard', time: 'Action', range: 'Self',
      comp: 'V, S', dur: 'Concentration, up to 1 minute', conc: true, ritual: false, fx: 'damage', dice: '4d8', dtype: 'Force', save: 'dex', scale: '1d8/slot',
      higher: 'The damage increases by 1d8 for each spell slot level above 7.' });
    expect(byName('Cog Ward').desc).not.toContain('Using a Higher-Level');
  });
  it('a cantrip line gives level 0; "or Ritual" a ritual; a stat block after a spell is no spell', () => {
    expect(byName('Cog Spark')).toMatchObject({ lvl: 0, school: 'Evocation', classes: 'sorcerer,wizard' });
    expect(byName('Tin Spirit')).toMatchObject({ lvl: 2, ritual: true, time: '10 minutes' });
    expect(spells.map((s) => s.name)).toEqual(['Cog Ward', 'Tin Spirit', 'Cog Spark']);
    expect(byName('Tin Spirit').desc).toContain('Tiny Construct; Neutral');
  });
});

describe('backgrounds', () => {
  it('reads the bold field lines, equipment A and B with their coins, and drops the faction prose', () => {
    expect(byName('Cog Runner')).toMatchObject({ id: 'background/cog-runner', feat: 'feat/tin-friend', equip: 'A: Dagger, Rope, 8 Candles, 17 GP; B: 50 GP', gpA: 17, gpB: 50 });
    expect(byName('Cog Runner').desc).toContain('Ability Scores: Dexterity, Intelligence, Charisma');
    expect(byName('Cog Runner').desc).not.toContain('only flavour');
  });
});

describe('items', () => {
  it('the type line gives cat, rarity and attunement; a restriction stays in the text', () => {
    expect(byName('Cog Charm')).toMatchObject({ id: 'item/cog-charm', cat: 'magic', rarity: 'Rare', attune: true, charges: '3', recharge: 'dawn', regain: '1d3', regainOn: 'dawn' });
    expect(byName('Cog Charm').desc).toMatch(/^Requires Attunement by a Wizard/);
  });
  it('splits a type line that shares its line with the first sentence; skips a marker before it; a typed base', () => {
    expect(byName('Tin Knife')).toMatchObject({ cat: 'magic', rarity: 'Uncommon', base: 'item/dagger', magic: 1, desc: 'You have a +1 bonus to attack rolls and damage rolls made with this magic weapon.' });
    expect(byName('Tin Shot')).toMatchObject({ base: 'ammo' });
    expect(byName('Tin Plate')).toMatchObject({ base: 'armor', rarity: 'Very Rare', attune: true });
  });
  it('group headings and the item table are no items; under Evolving only items with a type line parse', () => {
    expect(items.map((i) => i.name)).toEqual(['Cog Charm', 'Tin Knife', 'Gem Collar (Opal)', 'Gem Collar (Fire ruby)', 'Tin Shot', 'Tin Plate', 'Small Cog Blade', 'Big Cog Blade', 'Huge Cog Blade']);
  });
  it('a per-gem table makes one entry per gem with its rarity', () => {
    expect(byName('Gem Collar (Opal)')).toMatchObject({ id: 'item/gem-collar-opal', rarity: 'Uncommon', attune: true });
    expect(byName('Gem Collar (Fire ruby)')).toMatchObject({ rarity: 'Legendary' });
    expect(byName('Gem Collar (Opal)').desc).toContain('Beast: Giant Crab');
    expect(byName('Gem Collar (Opal)').desc).not.toContain('Giant Ape');
  });
  it('an evolving item makes one entry per stage: the intro and stages 1..n, with stage n\'s rarity and bonus', () => {
    expect(byName('Small Cog Blade')).toMatchObject({ rarity: 'Uncommon', magic: 1, base: 'item/dagger', attune: true });
    expect(byName('Huge Cog Blade')).toMatchObject({ rarity: 'Very Rare', magic: 3 });
    const big = byName('Big Cog Blade').desc;
    expect(big).toContain('The hilt has cogs.');
    expect(big).toContain('Small (Uncommon). One cog turns.');
    expect(big).toContain('Big (Rare). Two cogs turn.');
    expect(big).not.toContain('Huge');
    expect(byName('Huge Cog Blade').desc).toContain('More text of the huge stage.');
  });
});
