import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateEntry } from '../../src/catalog/schema.ts';
import { parseDmgItemsMd } from './parse-dmg.ts';

// The fixtures are invented text in the DMG's layout, never the book's words.
const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const one = (type: string, body: string) => parseDmgItemsMd(`### Test (DMG p.1)\n${type}\n${body}`)[0];
const MELEE = 'item/battleaxe,item/club,item/dagger,item/flail,item/glaive,item/greataxe,item/greatclub,item/greatsword,item/halberd,item/handaxe,item/javelin,item/lance,item/light-hammer,item/longsword,item/mace,item/maul,item/morningstar,item/pike,item/quarterstaff,item/rapier,item/scimitar,item/shortsword,item/sickle,item/spear,item/trident,item/war-pick,item/warhammer,item/whip';
const AMMO = 'item/arrows,item/bolts,item/firearm-bullets,item/needles,item/sling-bullets';

describe('DMG magic items', () => {
  const items = parseDmgItemsMd(fx('dmg-items.md'));
  it('emits valid dmg items without citations', () => {
    expect(items.map((e) => e.name)).toEqual(['Kite Blade', 'Paste Pot', 'Glue Staff', 'Potion of Sticky Fingers']);
    for (const e of items) {
      expect(e).toMatchObject({ src: 'dmg', cat: 'magic', kind: 'item' });
      expect(validateEntry(e), e.id).toEqual([]);
      expect(e.desc).not.toMatch(/DMG p\.|\*|^(Weapon|Wondrous|Staff|Potion)/);
    }
    expect(items[2].desc).toMatch(/^Requires Attunement by a Druid\nMagic Quarterstaff/);
    expect(items[1]).toMatchObject({ id: 'item/paste-pot', name: 'Paste Pot' });
    expect(items[1].desc).toContain('1 — Blue');
  });
  it('reads base phrases', () => {
    expect(one('*Weapon (Any Simple or Martial), Rare*', 'x')).toMatchObject({ base: 'weapon' });
    expect(one('*Weapon (Any Simple or Martial), Rare*', 'x').baseOf).toBeUndefined();
    expect(one('*Weapon (Any Melee Weapon), Rare*', 'x')).toMatchObject({ base: 'weapon', baseOf: MELEE });
    expect(one('*Weapon (Any Ammunition), Rare*', 'x')).toMatchObject({ base: 'ammo', baseOf: AMMO });
    expect(one('*Weapon (Any Ammunition or Melee Weapon), Uncommon*', 'x')).toMatchObject({ base: 'weapon', baseOf: MELEE + ',' + AMMO });
    for (const p of ['Any Light, Medium, or Heavy', 'Any Heavy, Medium, or Light']) {
      const e = one(`*Armor (${p}), Rare*`, 'x');
      expect(e.base).toBe('armor');
      expect(e.baseOf).toBeUndefined();
    }
    expect(one('*Armor (Any Medium or Heavy, Except Hide Armor), Rare*', 'x')).toMatchObject({ base: 'armor',
      baseOf: 'item/breastplate,item/chain-mail,item/chain-shirt,item/half-plate-armor,item/plate-armor,item/ring-mail,item/scale-mail,item/splint-armor' });
    expect(one('*Armor (Half Plate or Plate Armor), Rare*', 'x')).toMatchObject({ base: 'armor', baseOf: 'item/half-plate-armor,item/plate-armor' });
    expect(one('*Armor (Half Plate Armor or Plate Armor), Rare*', 'x')).toMatchObject({ base: 'armor', baseOf: 'item/half-plate-armor,item/plate-armor' });
    expect(one('*Weapon (Dagger, Rapier, or Spear), Rare*', 'x')).toMatchObject({ base: 'weapon', baseOf: 'item/dagger,item/rapier,item/spear' });
    expect(one('*Weapon (Javelin), Uncommon*', 'x')).toMatchObject({ base: 'item/javelin' });
    expect(one('*Armor (Shield), Rare*', 'x')).toMatchObject({ base: 'item/shield' });
  });
  it('reads rarity, attunement and the +N pick', () => {
    expect(one('*Rod, Uncommon (+1), Rare (+2), or Very Rare (+3) (Requires Attunement by a Warlock)*', 'x'))
      .toMatchObject({ rarity: 'Uncommon (+1), Rare (+2), or Very Rare (+3)', attune: true, magicPick: true });
    const v = one('*Wondrous Item, Rarity Varies*', 'x');
    expect(v).toMatchObject({ rarity: 'Rarity Varies' });
    expect([v.attune, v.magicPick]).toEqual([undefined, undefined]);
  });
  it('reads charge counts and dawn regains', () => {
    expect(one('*Wand, Rare*', 'It has 3 charges; regains 1d3 daily at dawn.')).toMatchObject({ charges: '3', recharge: 'dawn', regain: '1d3', regainOn: 'dawn' });
    for (const s of ['It has 4 charges and regains all daily at dawn.', 'It has 1 charge and regains it daily at dawn.']) {
      const e = one('*Wondrous Item, Rare*', s);
      expect(e.recharge).toBe('dawn');
      expect([e.regain, e.regainOn]).toEqual([undefined, undefined]);
    }
    expect(one('*Wand, Rare*', '10 charges.\n**Regaining Charges.** 1d6 + 1 daily at dawn.')).toMatchObject({ charges: '10', recharge: 'dawn', regain: '1d6+1', regainOn: 'dawn' });
    const all = one('*Wand, Rare*', '7 charges.\n**Regaining Charges.** All daily at dawn. After the last charge, roll 1d20; on a 1 it melts.');
    expect([all.charges, all.recharge, all.regain]).toEqual(['7', 'dawn', undefined]);
    expect(one('*Wondrous Item, Rare*', 'It has 5 charges. Regains 1d4 + 1 charges daily at dawn.')).toMatchObject({ charges: '5', recharge: 'dawn', regain: '1d4+1' });
    expect(one('*Wondrous Item, Rare*', 'Regains 1d4 + 1 charges daily at dawn. Has 5 charges.')).toMatchObject({ charges: '5', regain: '1d4+1' });
    expect(one('*Wondrous Item, Rare*', 'The jar holds 1d4 + 1 doses.')).toMatchObject({ charges: '1d4+1', recharge: 'none' });
  });
  it('takes the count before later costs', () => {
    expect(one('*Wondrous Item, Rare*', 'Has 3 charges. Magic action, 1 charge: it hums.')).toMatchObject({ charges: '3', recharge: 'none' });
  });
  it('the dawn regain wins over a roll-a-20 regain', () => {
    expect(one('*Staff, Very Rare*', 'Has 20 charges.\n**Regaining Charges.** 2d8 + 4 daily at dawn. After the last charge, roll 1d20; on a 20 it regains 1d8 + 2 charges.'))
      .toMatchObject({ charges: '20', recharge: 'dawn', regain: '2d8+4' });
  });
  it('ignores HP and spell-slot regains', () => {
    const hp = one('*Potion, Rare*', 'You regains 2d8 + 2 HP when you drink it.');
    expect([hp.charges, hp.recharge, hp.regain]).toEqual([undefined, undefined, undefined]);
    expect(() => one('*Rod, Rare*', 'Has 2 charges. As a Magic action you regain one spell slot.')).not.toThrow();
  });
  it('a staff, rod or wand wielded as a magic Quarterstaff or Mace gets its base', () => {
    expect(one('*Staff, Rare*', 'A magic Quarterstaff. It adds +2 to attack and damage rolls.')).toMatchObject({ base: 'item/quarterstaff', magic: 2 });
    expect(one('*Wondrous Item, Rare*', 'A +1 bonus to attack and damage rolls with it.')).toMatchObject({ magic: 1 });
    expect(one('*Wondrous Item, Rare*', 'A +3 to attack and damage rolls with it.')).toMatchObject({ magic: 3 });
    expect(one('*Wondrous Item, Rare*', 'It is a magic Quarterstaff.').base).toBeUndefined();
    expect(one('*Wand, Artifact*', 'Magic Mace with +3 to attack and damage rolls.')).toMatchObject({ base: 'item/mace', magic: 3 });
    expect(one('*Rod, Legendary*', 'Works as a magic Mace with +3 to attack and damage rolls. A button makes it a magic Battleaxe.')).toMatchObject({ base: 'item/mace' });
  });
  it('stops on what it doesn’t know', () => {
    expect(() => one('*Weapon (Any Exotic Weapon), Rare*', 'x')).toThrow(/Test: unknown base/);
    expect(() => one('*Wand, Rare*', 'It has 5 charges. It regains its charges when the moon is full.')).toThrow(/Test: unknown regain/);
    expect(() => parseDmgItemsMd('### Test (DMG p.1)\nNo type here.')).toThrow(/Test: no type line/);
  });
});
