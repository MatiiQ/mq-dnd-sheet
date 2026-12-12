// @vitest-environment happy-dom
// The three pickers offer no entry of a hidden book.
import { describe, expect, it, vi } from 'vitest';
import { mergeCatalog } from '../../catalog/merge';
import type { Entry } from '../../catalog/schema';
import { blankCharacter } from '../../defaults';
import { Sheet } from '../../sheet';
import { btn, mount, tap, unmount } from '../../test-dom';

const E = (id: string, src: string, p: object) => ({ id, kind: id.split('/')[0], name: id.split('/')[1], src, desc: '', ...p }) as unknown as Entry;
const spell = { lvl: 0, school: 'x', classes: 'wizard', time: 'Action', range: 'Self', comp: 'V', dur: 'x', conc: false, ritual: false, fx: 'other' };
const cat = mergeCatalog([E('class/wizard', 'srd', { hd: 6, saves: 'int,wis', armor: '', weapons: '', skills: { kind: 'choice', id: 's', name: 'S', pick: 1, pool: 'skill:any' } }),
  E('spell/coreglow', 'srd', spell), E('spell/mothglow', 'tce', spell), E('item/corering', 'srd', { cat: 'magic' }), E('item/mothring', 'tce', { cat: 'magic' }),
  E('feat/coregift', 'srd', { cat: 'general', grants: [] }), E('feat/mothgift', 'tce', { cat: 'general', grants: [] })], null);
vi.mock('../../catalog/useCatalog', () => ({ useCatalog: () => ({ status: 'ready', cat }) }));
import { FeaturePicker } from './FeaturePicker';
import { ItemPicker } from './ItemPicker';
import { SpellPicker } from './SpellPicker';

const none = () => {};
const CASES: [string, React.ReactElement, string[], string][] = [
  ['spells', <SpellPicker onClose={none} />, [], 'glow'],
  ['items', <ItemPicker onClose={none} />, ['Magic items'], 'ring'],
  ['features', <FeaturePicker onClose={none} onCustom={none} />, ['Feat', 'General'], 'gift']
];
describe('pickers and hidden books', () => {
  it.each(CASES)('%s', (_name, el, taps, word) => {
    const show = (books?: Record<string, boolean>) => {
      const c = { ...blankCharacter(), ...(books ? { books } : {}) };
      mount(<Sheet.Provider value={{ c, update: none, edit: false, form: null, setForm: none, focus: null, reveal: none, markFocusUsed: none }}>{el}</Sheet.Provider>);
      for (const t of taps) tap(btn(t));
      return document.body.textContent!;
    };
    const off = show();
    expect(off).toContain('core' + word);
    expect(off).not.toContain('moth' + word);
    unmount();
    expect(show({ tce: true })).toContain('moth' + word);
  });
});
