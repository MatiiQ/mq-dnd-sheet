// @vitest-environment happy-dom
import { useState } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { blankCharacter } from '../defaults';
import { Sheet, type FormState } from '../sheet';
import { btn, label, mount, tap, type } from '../test-dom';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';
import { Senses } from './Senses';

const render = (c: Character) => renderToString(<Sheet.Provider value={{ c, update: () => {}, edit: false, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} }}><Senses /></Sheet.Provider>);

// A closed row doesn't mount RuleNotes, so this only pins the rows; RuleNotes.test.tsx covers the catalog states.
it('renders known and typed sense rows', () => {
  const html = render({ ...blankCharacter(), senses: [{ id: 's', name: 'Darkvision', range: '60 ft' }, { id: 't', name: 'Keen Hearing', range: '—' }] });
  expect(html).toContain('Darkvision');
  expect(html).toContain('Keen Hearing');
});

it('makes each passive score a button that opens its breakdown', () => {
  const html = render(blankCharacter()).replace(/<!-- -->/g, '');
  for (const label of ['Passive Perception', 'Passive Investigation', 'Passive Insight']) expect(html).toMatch(new RegExp('<button[^>]*aria-expanded="false"[^>]*>(?:(?!</button>).)*' + label + '(?:(?!</button>).)*>10<'));
});

// The sheet's state in a host, so the edit form saves through update.
function Host({ init, out }: { init: Character; out: { c: Character } }) {
  const [c, setC] = useState(init), [form, setForm] = useState<FormState>(null);
  const update = (p: Partial<Character> | ((c: Character) => Partial<Character>)) => setC((x) => (out.c = { ...x, ...(typeof p === 'function' ? p(x) : p) }));
  return <Sheet.Provider value={{ c, update, edit: true, form, setForm, focus: null, reveal: () => {}, markFocusUsed: () => {} }}><Senses /></Sheet.Provider>;
}
const live = () => withClass({ ...blankCharacter(), feats: [{ id: 'f', g: 'other', name: 'Gift', desc: '' }],
  senses: [{ id: 's', name: 'Tremorsense', range: '20 ft', rangeV: '1:20,5:30', from: 'feature:f', srcKind: 'other' }] }, { lvl: 5 });

it('keeps the live range when the edit form is saved unchanged, and drops it when the range is typed', () => {
  const out = { c: live() };
  mount(<Host init={out.c} out={out} />);
  tap(label('Edit Tremorsense'));
  expect((label('Sense value') as HTMLInputElement).value).toBe('30 ft');
  tap(btn('Save changes'));
  expect(out.c.senses[0]).toMatchObject({ range: '30 ft', rangeV: '1:20,5:30' });
  tap(label('Edit Tremorsense'));
  type(label('Sense value'), '45');
  tap(btn('Save changes'));
  expect(out.c.senses[0].range).toBe('45 ft');
  expect(out.c.senses[0].rangeV).toBeUndefined();
});
