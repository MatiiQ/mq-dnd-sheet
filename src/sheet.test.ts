import { describe, expect, it } from 'vitest';
import { formAfterTabChange, saveEntry } from './sheet';
import type { Spell } from './types';

describe('formAfterTabChange', () => {
  it('closes a form that lives in a tab', () => {
    for (const kind of ['spell', 'item', 'feat', 'attack', 'rider', 'pick-spell', 'pick-item', 'pick-feat', 'summon'] as const)
      expect(formAfterTabChange({ kind, id: 'x' })).toBeNull();
  });
  it('keeps a form in the left column open', () => {
    for (const kind of ['res', 'sense', 'acmod', 'creature'] as const)
      expect(formAfterTabChange({ kind, id: null })).toEqual({ kind, id: null });
  });
});

describe('saveEntry', () => {
  const sp: Spell = { id: 's', name: 'Fly', lvl: 3, time: 'Action', range: 'Touch', from: 'feature:f', minSlot: 3 };
  it('clears what only a source gives when an edit clears the source', () => {
    const [x] = saveEntry<Spell>([sp], { name: 'Fly', from: undefined }, 's');
    expect(x.minSlot).toBeUndefined();
  });
  it('keeps it while the source stays', () => {
    expect(saveEntry<Spell>([sp], { name: 'Fly', from: 'feature:f' }, 's')[0].minSlot).toBe(3);
  });
});
