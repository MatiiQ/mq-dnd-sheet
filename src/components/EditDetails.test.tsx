// @vitest-environment happy-dom
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { mergeCatalog } from '../catalog/merge';
import srdEntries from '../data/srd/index';
import { blankCharacter } from '../defaults';
import { Sheet } from '../sheet';
import { applyPatch } from '../storage';
import { label, mount, tap, type } from '../test-dom';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';

const state = vi.hoisted(() => ({ current: { status: 'loading' } as unknown }));
vi.mock('../catalog/useCatalog', () => ({ useCatalog: () => state.current }));
import { EditDetails } from './EditDetails';

it('keeps the class link while the catalog loads, then matches what was typed', () => {
  let now: Character;
  function Host() {
    const [c, setC] = useState(() => withClass(blankCharacter(), { name: 'Fighter', clsId: 'class/fighter', lvl: 3 }));
    now = c;
    return (
      <Sheet.Provider value={{ c, update: (p) => setC((x) => applyPatch(x, p)), edit: true, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} }}>
        <EditDetails onReset={() => {}} />
        <button type="button" aria-label="again" onClick={() => setC((x) => ({ ...x }))} />
      </Sheet.Provider>
    );
  }
  mount(<Host />);
  type(label('Subclass, Fighter'), 'Champion');
  expect(now!.classes[0]).toMatchObject({ clsId: 'class/fighter', sub: 'Champion' });
  state.current = { status: 'ready', cat: mergeCatalog(srdEntries, null) };
  tap(label('again'));
  expect(now!.classes[0]).toMatchObject({ clsId: 'class/fighter', subId: 'subclass/fighter/champion' });
});
