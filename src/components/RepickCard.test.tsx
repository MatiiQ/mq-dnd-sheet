// @vitest-environment happy-dom
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import srdEntries from '../data/srd/index';
import { addFromCatalog } from '../catalog/copy';
import { mergeCatalog } from '../catalog/merge';
import type { Entry } from '../catalog/schema';
import { blankCharacter } from '../defaults';
import { longRest } from '../logic';
import { applyPatch } from '../storage';
import { Sheet } from '../sheet';
import { btn, mount, tap } from '../test-dom';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';

const ward = { id: 'feature/wizard/ward', kind: 'feature', name: 'Ward', src: 'srd', desc: '', cls: 'wizard', lvl: 1, grants: [
  { id: 'g1', kind: 'repick', name: 'Ward spell', pool: 'spell:list=wizard;school=abjuration;lvl>=1;lvl<=slot-wizard', opens: 'long' }] } as Entry;
const cat = mergeCatalog([...srdEntries, ward], null);
const asked = vi.hoisted(() => ({ active: [] as boolean[], cat: null as unknown }));
vi.mock('../catalog/useCatalog', () => ({ useCatalog: (active: boolean) => { asked.active.push(active); return active ? { status: 'ready', cat: asked.cat } : { status: 'idle' }; } }));
import { FeaturesTab } from './tabs/FeaturesTab';

describe('RepickCard', () => {
  it('Choose opens the options, a pick closes and locks it, a Long Rest opens it again', () => {
    asked.cat = cat;
    let cur = addFromCatalog(withClass(blankCharacter(), { clsId: 'class/wizard', lvl: 3 }), cat, ward, { picks: {}, counted: {}, links: {} });
    let rest = () => {};
    function Live() {
      const [c, setC] = useState(cur);
      cur = c;
      rest = () => setC((p) => applyPatch(p, longRest));
      const update = (patch: Partial<Character> | ((p: Character) => Partial<Character>)) => setC((p) => applyPatch(p, patch));
      return (
        <Sheet.Provider value={{ c, update, edit: false, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} } as never}>
          <FeaturesTab /><button type="button" onClick={() => rest()}>Rest</button>
        </Sheet.Provider>);
    }
    mount(<Live />);
    const tile = (n: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.querySelector('.tile-title')?.textContent === n);
    expect(document.body.textContent).toContain('Nothing chosen');
    expect(tile('Shield')).toBeUndefined();
    expect(asked.active.some(Boolean)).toBe(false);   // the catalog loads only when asked
    tap(btn('Choose'));
    expect(document.querySelector('input[type="search"]')).toBeNull();   // 12 options or fewer
    tap(tile('Shield'));
    expect(cur.spells.map((s) => s.name)).toEqual(['Shield']);
    expect(tile('Shield')).toBeUndefined();
    expect(document.body.textContent).toContain('Locked until a Long Rest');
    expect(btn('Change')).toBeFalsy();
    tap(btn('Rest'));
    expect(document.body.textContent).not.toContain('Locked until a Long Rest');
    tap(btn('Change'));
    expect(tile('Shield')!.getAttribute('aria-pressed')).toBe('true');
    tap(tile('Alarm'));
    expect(cur.spells.map((s) => s.name)).toEqual(['Alarm']);
  });
});
