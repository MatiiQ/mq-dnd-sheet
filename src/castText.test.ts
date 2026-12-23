import { expect, it } from 'vitest';
import { castText } from './castText';
import { blankCharacter } from './defaults';
import type { Character, Spell } from './types';

const after = (p: Partial<Character> = {}): Character => ({ ...blankCharacter(), ...p });
const sp = (name: string, p: Partial<Spell> = {}): Spell => ({ id: 's', name, lvl: 1, time: 'Action', range: 'Self', ...p });
const slots = after({ slotMax: [0, 4, 0, 0, 0, 0, 0, 0, 0, 0], slotUsed: [0, 2, 0, 0, 0, 0, 0, 0, 0, 0], pactMax: 2, pactLvl: 1, pactUsed: 1 });
const uses = (count: number) => after({ res: [{ id: 'r', name: 'Charm', count, casts: 's' }] });
const wand = (p: object = {}) => after({ inv: [{ id: 'w', name: 'Hat of Disguise', qty: 1, eq: true, ...p }] });

it('says what was cast, how, and what is left after it', () => {
  expect(castText(slots, sp('Shield'), { by: 'slot', lvl: 1 })).toBe('Shield cast · level 1 slot · 2 of 4 left');
  expect(castText(slots, sp('Hex'), { by: 'pact' })).toBe('Hex cast · pact slot · 1 of 2 left');
  expect(castText(slots, sp('Detect Magic'), { by: 'ritual' })).toBe('Detect Magic cast as a Ritual · no slot used');
  expect(castText(uses(2), sp('Disguise Self'), { by: 'free', res: 'r' })).toBe('Disguise Self cast · 2 uses left');
  expect(castText(uses(1), sp('Disguise Self'), { by: 'free', res: 'r' })).toBe('Disguise Self cast · 1 use left');
  expect(castText(slots, sp('Mage Armor'), { by: 'will' })).toBe('Mage Armor cast at will · no slot used');
  expect(castText(wand({ count: 3 }), sp('Fireball', { from: 'item:w' }), { by: 'item', charges: 2 })).toBe('Fireball cast · 3 charges left');
  expect(castText(wand({ count: 1 }), sp('Fireball', { from: 'item:w' }), { by: 'item', charges: 1 })).toBe('Fireball cast · 1 charge left');
  expect(castText(wand(), sp('Disguise Self', { from: 'item:w' }), { by: 'item', charges: 0 })).toBe('Disguise Self cast from Hat of Disguise');
  expect(castText(after(), sp('Fireball', { from: 'item:gone' }), { by: 'scroll' })).toBe('Fireball cast from a scroll');
  expect(castText(slots, sp('Shield'), { by: 'soul', cost: 3 })).toBe('Shield soul cast · 3 HP');
  expect(castText(uses(1), sp('Disguise Self'), { by: 'refund' })).toBe('Disguise Self: 1 use given back');
});
