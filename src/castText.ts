// The message a cast shows: what was cast, how, and what is left after it.
import { itemOfSpell, pactLeft, slotsLeft } from './logic';
import type { Character, Spell } from './types';

export type CastHow = { by: 'slot'; lvl: number } | { by: 'pact' } | { by: 'ritual' } | { by: 'free'; res: string } | { by: 'refund' }
  | { by: 'will' } | { by: 'item'; charges: number } | { by: 'scroll' } | { by: 'soul'; cost: number };

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

// after: the character with the cast applied.
export function castText(after: Character, sp: Spell, how: CastHow): string {
  switch (how.by) {
    case 'slot': return `${sp.name} cast · level ${how.lvl} slot · ${slotsLeft(after, how.lvl)} of ${after.slotMax[how.lvl]} left`;
    case 'pact': return `${sp.name} cast · pact slot · ${pactLeft(after)} of ${after.pactMax} left`;
    case 'ritual': return sp.name + ' cast as a Ritual · no slot used';
    case 'free': return `${sp.name} cast · ${count(after.res.find((r) => r.id === how.res)?.count ?? 0, 'use')} left`;
    case 'refund': return sp.name + ': 1 use given back';
    case 'will': return sp.name + ' cast at will · no slot used';
    case 'item': {
      const item = itemOfSpell(after, sp);
      return how.charges ? `${sp.name} cast · ${count(item?.count ?? 0, 'charge')} left` : `${sp.name} cast from ${item?.name ?? 'an item'}`;
    }
    case 'scroll': return sp.name + ' cast from a scroll';
    case 'soul': return `${sp.name} soul cast · ${how.cost} HP`;
  }
}
