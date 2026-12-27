// @vitest-environment happy-dom
// Server-render smoke tests for the Actions tab (its sections render from both samples), and taps on its Hit Point Dice rows.
import { act, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { blankCharacter, druidSample, sampleCharacter } from '../../defaults';
import { putInHand } from '../../hands';
import { Sheet, type FormState } from '../../sheet';
import { applyPatch, type Patch } from '../../storage';
import { btn, label, mount, tap, type, unmount } from '../../test-dom';
import { dagger, handCrossbow, longsword, withClasses } from '../../test-fixtures';
import type { Character, ClassRow, Grant, Item } from '../../types';
import { ActionsTab, Section } from './ActionsTab';

const render = (c: Character) =>
  renderToString(<Sheet.Provider value={{ c, update: () => {}, edit: false, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} }}><ActionsTab /></Sheet.Provider>).replace(/<!-- -->/g, '');

describe('ActionsTab', () => {
  it('hides a section whose rows the filter all hid, even with its header lines', () => {
    expect(renderToString(<Section title="Weapon attacks" aside={<span>Mastery: Longbow</span>}>{[false, false]}</Section>)).toBe('');
    expect(renderToString(<Section title="Weapon attacks">{[<span key="a">Row</span>]}</Section>)).toContain('Weapon attacks');
  });
  it('renders Ilyra’s sections in order', () => {
    const html = render(sampleCharacter());
    const at = (s: string) => { const i = html.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    const order = ['Weapon attacks', 'Attack</strong> · 2 attacks', 'Longbow', 'Unarmed Strike', 'Spells · damage', 'Spells · save', 'Spells · healing', 'Extra damage on a hit', 'Actions in combat', 'Opportunity Attack'];
    order.map(at).reduce((a, b) => { expect(b).toBeGreaterThan(a); return b; });
    expect(html).toContain('Mastery: Longbow (Slow), Shortsword (Vex)');
    expect(html).toContain('Ammunition, Heavy, Two-Handed');
  });
  it('disables two hands on Seren’s Quarterstaff while her Shield is on', () => {
    const html = render({ ...druidSample(), hands: ['i3'] });
    expect(html).toMatch(/aria-disabled="true"[^>]*>2 hands</);
    expect(html).toContain('Take off the Shield first');
    expect(html).toContain('Shillelagh');
  });
  it('shows a chosen damage type as its list on a spell row', () => {
    const orb = { id: 'orb', name: 'Chromatic Orb', lvl: 1, time: 'Action', range: '90 feet', prep: true, atk: 'ranged' as const, fx: 'damage' as const, dmg: '3d8', dtypes: 'Acid,Cold,Fire' };
    expect(render({ ...sampleCharacter(), spells: [...sampleCharacter().spells, orb] })).toContain('3d8 Acid/Cold/Fire');
  });
  it('gives a spell with parts one row per part and Cast buttons on its own row only', () => {
    const knife = { id: 'knife', name: 'Ice Knife', lvl: 1, time: 'Action', range: '60 feet', prep: true, atk: 'ranged' as const, fx: 'damage' as const, dmg: '1d10',
      dtype: 'Piercing', desc: 'Shard text.', parts: [{ label: 'Burst', fx: 'damage' as const, dice: '2d6', dtype: 'Cold', save: 'dex' as const }] };
    const html = render({ ...sampleCharacter(), spells: [...sampleCharacter().spells, knife] });
    expect(html).toContain('Ice Knife · Burst');
    expect(html.match(/aria-label="Cast Ice Knife with/g)).toHaveLength(1);
  });
  it('offers the Longbow the ammunition it can load, never Bolts', () => {
    const s = sampleCharacter();
    const extra = [{ id: 'a2', name: 'Arrows +2', qty: 20, eq: false, cat: 'magic' as const, cid: 'item/ammunition-1-2-or-3', base: 'item/arrows', magic: 2 },
      { id: 'bo', name: 'Bolts', qty: 20, eq: false, cat: 'ammo' as const, cid: 'item/bolts' }];
    const html = render({ ...s, inv: [...s.inv, ...extra] });
    const sel = /<select[^>]*aria-label="Ammunition for Longbow"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? '';
    expect(sel).toContain('None');
    expect(sel).toContain('Arrows +2');
    expect(sel).not.toContain('Bolts');
  });
  it('shows the Light extra attack with two Daggers in hand', () => {
    const c: Character = { ...sampleCharacter(), inv: [...sampleCharacter().inv, dagger({ id: 'dg', qty: 2 })], hands: ['dg', 'dg'] };
    expect(render(c)).toContain('Light extra attack · Dagger');
  });
  it('names hand buttons Draw and Stow, and lists Weapons not held', () => {
    const fire = { id: 'fb', name: 'Fire Bolt', lvl: 0, time: 'Action', range: '120 feet', atk: 'ranged' as const, fx: 'damage' as const, dmg: '1d10', dtype: 'Fire' };
    const c: Character = { ...blankCharacter(), inv: [dagger({ id: 'd' }), longsword({ id: 'ls', eq: false })], hands: ['d'], spells: [fire] };
    const html = render(c);
    expect(html).toContain('Weapons not held (1)');
    expect(html).not.toContain('Other weapons');
    expect(html).toMatch(/aria-label="Stow Dagger"[^>]*>Stow</);
    expect(html).not.toContain('Put away');
    expect(html).not.toContain('In hand');
  });
});

let now: Character;
// Changes the character from outside the tab.
let change: (p: Patch) => void;
function Live({ start, edit: editAtFirst = false }: { start: Character; edit?: boolean }) {
  const [c, setC] = useState(start);
  const [edit, setEdit] = useState(editAtFirst);
  const [form, setForm] = useState<FormState>(null);
  const update = (p: Patch) => setC((x) => applyPatch(x, p));
  now = c;
  change = (p) => act(() => update(p));
  return (
    <Sheet.Provider value={{ c, update, edit, form, setForm, focus: null, reveal: () => {}, markFocusUsed: () => {} }}>
      <button type="button" onClick={() => { setEdit(!edit); setForm(null); }}>Pencil</button>
      <ActionsTab />
    </Sheet.Provider>
  );
}

// A character with one of everything that can have a label, and two labels.
const A = { id: 'A', name: 'Arcane shots' }, S = { id: 'S', name: 'Survival' };
const kit = (p: Partial<Character> = {}): Character => {
  const spell = { lvl: 1, time: 'Action', range: '60 feet', prep: true };
  const typed = { hit: '+5', dmg: '1d4', info: '', mastery: '' };
  const shot = { kind: 'action' as const, from: 'feature:f' };
  return {
    ...blankCharacter(), inv: [dagger({ id: 'dg' }), longsword({ id: 'ls', eq: false })], hands: ['dg'],
    spells: [
      { ...spell, id: 'ik', name: 'Ice Knife', atk: 'ranged', fx: 'damage', dmg: '1d10', parts: [{ label: 'Burst', fx: 'damage', dice: '2d6', save: 'dex' }] },
      { ...spell, id: 'cw', name: 'Cure Wounds', fx: 'healing', dmg: '2d8' }
    ],
    feats: [{ id: 'f', g: 'class', name: 'Fighter things', desc: '' }],
    grants: [
      { ...shot, id: 'enf', name: 'Enfeebling Shot', econ: 'other' }, { ...shot, id: 'wind', name: 'Second Wind', econ: 'bonus' },
      { ...shot, id: 'shift', name: 'Tactical Shift', econ: 'other' }
    ],
    attacks: [{ ...typed, id: 'net', name: 'Net', group: 'weapon', econ: 'action' }, { ...typed, id: 'shout', name: 'Shout', group: 'other', econ: 'bonus' }],
    riders: [{ id: 'r1', name: 'Sneak Attack', dice: '1d6' }],
    actionLabels: { list: [A, S], of: { 'grant:enf': 'A', 'grant:wind': 'S' } }, ...p
  };
};
// The kit with these rows on these labels.
const on = (of: Record<string, string>, p: Partial<Character> = {}, list = [A, S]) => kit({ actionLabels: { list, of }, ...p });
const show = (c: Character, edit = false) => mount(<Live start={c} edit={edit} />);
const heads = () => [...document.querySelectorAll('h3')].map((h) => h.textContent);
const section = (title: string) => [...document.querySelectorAll('section')].find((s) => s.querySelector('h3')?.textContent === title);
const strongs = (at: ParentNode) => [...at.querySelectorAll('.entry-head')].map((h) => h.querySelector('strong')?.textContent);
const names = (title: string) => { const s = section(title); return s ? strongs(s) : null; };
const timing = (t: string) => [...label('Show actions by timing')!.querySelectorAll('button')].find((b) => b.textContent === t)!;
const picker = (row: string) => label('Label for ' + row) as HTMLSelectElement;
const pick = (row: string, option: string) => act(() => {
  const el = picker(row);
  el.value = [...el.options].find((o) => o.textContent === option)!.value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
});
const field = () => document.getElementById('label-name') as HTMLInputElement | null;
const inField = (t: string) => [...field()!.closest('form')!.querySelectorAll('button')].find((b) => b.textContent === t)!;
const labelNames = () => now.actionLabels?.list.map((l) => l.name);
const focused = () => document.activeElement;
// Runs f and returns the options of every focus() call in it.
const focusCalls = (f: () => void) => {
  const spy = vi.spyOn(HTMLElement.prototype, 'focus');
  f();
  const calls = spy.mock.calls.map((x) => x[0]);
  spy.mockRestore();
  return calls;
};
const starting = (t: string, at: ParentNode = document) => [...at.querySelectorAll('button')].find((b) => b.textContent?.startsWith(t));

describe('a Hit Point Dice row', () => {
  const show = (g: Partial<Grant>, rows: Partial<ClassRow>[] = [{ clsId: 'class/warlock', lvl: 3, hd: 8 }], p: Partial<Character> = {}) => mount(<Live start={withClasses({ ...blankCharacter(),
    feats: [{ id: 'f', g: 'class', name: 'Dark Gift', desc: '', cid: 'feature/warlock/dark-gift' }],
    grants: [{ id: 'g', kind: 'action', name: 'Dark Gift', econ: 'bonus', note: 'Roll it.', hd: 'any', from: 'feature:f', ...g } as Grant], ...p }, rows)} />);
  const two = [{ clsId: 'class/fighter', lvl: 5, hd: 10 as const }, { clsId: 'class/warlock', lvl: 3, hd: 8 as const }];
  const text = () => document.body.textContent;
  it('with one pool shows the dice left and spends one, with no size to pick', () => {
    show({});
    expect(text()).toContain('3 / 3');
    expect(label('Hit Point Die for Dark Gift')).toBeNull();
    expect(label('Regain a d8 Hit Point Die, Dark Gift')).toBeNull();
    tap(label('Spend a d8 Hit Point Die, Dark Gift'));
    expect(now.hdUsed).toEqual({ 8: 1 });
    expect(text()).toContain('2 / 3');
  });
  it('with two pools spends the size picked', () => {
    show({}, two);
    const select = label('Hit Point Die for Dark Gift') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['10', '8']);
    act(() => { select.value = '8'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    tap(label('Spend a d8 Hit Point Die, Dark Gift'));
    expect(now.hdUsed).toEqual({ 8: 1 });
  });
  it('a regain row shows only Regain, off while nothing is spent', () => {
    show({ hdDo: 'regain' });
    expect(label('Spend a d8 Hit Point Die, Dark Gift')).toBeNull();
    expect(label('Regain a d8 Hit Point Die, Dark Gift')?.getAttribute('aria-disabled')).toBe('true');
  });
  it('a refused spend is marked and does nothing', () => {
    show({}, undefined, { hp: 0 });
    const b = label('Spend a d8 Hit Point Die, Dark Gift');
    expect(b?.getAttribute('aria-disabled')).toBe('true');
    tap(b);
    expect(now.hdUsed).toEqual({});
  });
  it('a class-mode row without that class shows its name and note only', () => {
    show({ hd: 'class' }, [{ clsId: 'class/fighter', lvl: 5, hd: 10 }]);
    expect(text()).toContain('Dark Gift');
    expect(text()).toContain('Roll it.');
    expect(document.querySelector('[aria-label*="Hit Point Die"]')).toBeNull();
  });
});

describe('the ammunition count', () => {
  const sample = sampleCharacter();
  // Ilyra holds her Longbow (i2); her Arrows are i7.
  const show = (qty: number, load?: string) => mount(<Live start={{ ...sample,
    inv: sample.inv.map((i) => (i.id === 'i2' ? { ...i, load } : i.id === 'i7' ? { ...i, qty } : i)) }} />);
  const item = (id: string) => now.inv.find((i) => i.id === id)!;
  const less = () => label('Decrease Arrows for Longbow'), more = () => label('Increase Arrows for Longbow');
  const select = () => label('Ammunition for Longbow') as HTMLSelectElement;
  const choose = (v: string) => act(() => { select().value = v; select().dispatchEvent(new Event('change', { bubbles: true })); });
  const count = () => less()?.nextElementSibling?.textContent;
  it('− and + change the quantity of the item itself', () => {
    show(20, 'i7');
    expect(count()).toBe('20');
    tap(less());
    expect([item('i7').qty, count()]).toEqual([19, '19']);
    act(() => { (more() as HTMLElement).click(); (more() as HTMLElement).click(); }); // two taps before a render
    expect([item('i7').qty, count()]).toEqual([21, '21']);
  });
  it('stays chosen at 0, where − is off and + brings it back', () => {
    show(1, 'i7');
    expect(less()?.getAttribute('aria-disabled')).toBeNull();
    tap(less());
    expect([item('i7').qty, item('i2').load, select().value]).toEqual([0, 'i7', 'i7']);
    expect(less()?.getAttribute('aria-disabled')).toBe('true');
    tap(less());
    expect([item('i7').qty, item('i2').load]).toEqual([0, 'i7']);
    tap(more());
    expect([item('i7').qty, count()]).toEqual([1, '1']);
  });
  it('ammunition already at 0 can be chosen', () => {
    show(0);
    choose('i7');
    expect([item('i2').load, select().value, count()]).toEqual(['i7', 'i7', '0']);
  });
  it('None shows no count and no buttons', () => {
    show(20, 'i7');
    choose('');
    expect(item('i2').load).toBeUndefined();
    expect([less(), more()]).toEqual([null, null]);
  });
  it('keeps the count and the buttons out of the dropdown’s label', () => {
    show(20, 'i7');
    expect(select().closest('label')?.textContent).not.toContain('20');
    expect(less()?.closest('label')).toBeNull();
  });
  it('two weapons with the same ammunition show the same count', () => {
    const bolts: Item = { id: 'bo', name: 'Bolts', qty: 5, eq: false, cat: 'ammo', cid: 'item/bolts' };
    mount(<Live start={{ ...blankCharacter(), hands: ['a', 'b'],
      inv: [{ ...handCrossbow({ id: 'a' }), name: 'Left Bow', load: 'bo' }, { ...handCrossbow({ id: 'b' }), name: 'Right Bow', load: 'bo' }, bolts] }} />);
    tap(label('Decrease Bolts for Left Bow'));
    expect(['Left Bow', 'Right Bow'].map((n) => label('Decrease Bolts for ' + n)?.nextElementSibling?.textContent)).toEqual(['4', '4']);
  });
});

describe('label sections', () => {
  it('stand just before Other, in the player’s order', () => {
    const order = (labels: string[]) => ['Weapon attacks', 'Spells · damage', 'Spells · save', 'Spells · healing', ...labels, 'Other', 'Extra damage on a hit', 'Actions in combat'];
    show(kit());
    expect(heads()).toEqual(order(['Arcane shots', 'Survival']));
    change((c) => ({ actionLabels: { ...c.actionLabels!, list: [S, A] } }));
    expect(heads()).toEqual(order(['Survival', 'Arcane shots']));
  });
  it('a labelled row shows once, in its section', () => {
    show(kit());
    expect(names('Arcane shots')).toEqual(['Enfeebling Shot']);
    expect(names('Other')).toEqual(['Tactical Shift', 'Shout']);
    expect(strongs(document).filter((n) => n === 'Enfeebling Shot')).toHaveLength(1);
  });
  it('all uses of a weapon and all parts of a spell move together', () => {
    show(on({ 'item:dg': 'A', 'spell:ik': 'A' }));
    const four = ['Dagger', 'Dagger · thrown', 'Ice Knife', 'Ice Knife · Burst'];
    expect(names('Arcane shots')).toEqual(four);
    expect(strongs(document).filter((n) => four.includes(n!))).toEqual(four);
  });
  it('rows keep the tab’s order inside a section', () => {
    show(on(Object.fromEntries(['attack:shout', 'attack:net', 'grant:shift', 'grant:wind', 'grant:enf', 'spell:cw', 'spell:ik', 'item:dg', 'item:ls'].map((k) => [k, 'A']))));
    expect(names('Arcane shots')).toEqual(['Dagger', 'Dagger · thrown', 'Net', 'Ice Knife', 'Ice Knife · Burst', 'Cure Wounds', 'Enfeebling Shot', 'Second Wind', 'Tactical Shift', 'Shout']);
    expect(section('Other')).toBeUndefined();
  });
  it('a weapon that is not held stays under Weapons not held', () => {
    show(on({ 'item:ls': 'A', 'grant:enf': 'A' }));
    expect(starting('Weapons not held')?.textContent).toBe('Weapons not held (1)');
    expect(names('Arcane shots')).toEqual(['Enfeebling Shot']);
    change((c) => putInHand(c, 'ls').c);
    expect(names('Arcane shots')).toEqual(['Longsword', 'Enfeebling Shot']);
  });
  it('an empty section shows only in Edit mode', () => {
    const c = on({ 'grant:enf': 'A' }, {}, [A, { id: 'E', name: 'Empty' }]);
    show(c);
    expect(section('Empty')).toBeUndefined();
    tap(btn('Pencil'));
    expect(section('Empty')).toBeTruthy();
    tap(timing('Bonus'));
    expect(section('Empty')).toBeUndefined();
  });
});

describe('the label picker', () => {
  const pickers = () => [...document.querySelectorAll('[aria-label^="Label for"]')].map((e) => e.getAttribute('aria-label')!.slice('Label for '.length));
  const rowOf = (el: Element) => strongs(el.closest('.entry')!)[0];
  const openNew = (row = 'Tactical Shift') => { show(kit(), true); pick(row, 'New label…'); };
  const unchanged = () => expect(now.actionLabels).toEqual(kit().actionLabels);
  it('shows only in Edit mode', () => {
    show(kit());
    expect(pickers()).toEqual([]);
    tap(btn('Pencil'));
    expect(pickers().sort()).toEqual(['Cure Wounds', 'Dagger', 'Enfeebling Shot', 'Ice Knife', 'Net', 'Second Wind', 'Shout', 'Tactical Shift']);
  });
  it('a thrown weapon and a spell with parts have one picker, on their first row', () => {
    show(kit(), true);
    expect(pickers().filter((n) => /^(Dagger|Ice Knife)/.test(n))).toEqual(['Dagger', 'Ice Knife']);
    expect(rowOf(picker('Dagger'))).toBe('Dagger');
    expect(rowOf(picker('Ice Knife'))).toBe('Ice Knife');
    change((c) => ({ spells: [{ ...c.spells[1], id: 'st', name: 'Storm', fx: undefined, dmg: undefined, save: 'con', parts: [{ label: 'Bolt', fx: 'damage', dice: '2d6' }] }] }));
    expect(strongs(document).filter((n) => n?.startsWith('Storm'))).toEqual(['Storm · Bolt', 'Storm']);
    expect(pickers().filter((n) => n.startsWith('Storm'))).toEqual(['Storm · Bolt']);
    expect(rowOf(picker('Storm · Bolt'))).toBe('Storm · Bolt');
  });
  it('offers No label, the labels and New label…', () => {
    show(kit(), true);
    const shown = (row: string) => picker(row).selectedOptions[0].textContent;
    expect([...picker('Tactical Shift').options].map((o) => o.textContent)).toEqual(['No label', 'Arcane shots', 'Survival', 'New label…']);
    expect([shown('Tactical Shift'), shown('Enfeebling Shot')]).toEqual(['No label', 'Arcane shots']);
  });
  it('a pick moves the row, closed, and focus follows without scrolling', () => {
    show(kit(), true);
    const head = () => picker('Tactical Shift').closest('.entry')!.querySelector('.entry-head')!;
    tap(head());
    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(focusCalls(() => pick('Tactical Shift', 'Survival'))).toEqual([{ preventScroll: true }]);
    expect(names('Survival')).toEqual(['Second Wind', 'Tactical Shift']);
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(focused()).toBe(picker('Tactical Shift'));
  });
  it('No label sends the row back', () => {
    show(kit(), true);
    pick('Enfeebling Shot', 'No label');
    expect(names('Other')).toEqual(['Enfeebling Shot', 'Tactical Shift', 'Shout']);
    expect(focused()).toBe(picker('Enfeebling Shot'));
  });
  it('a weapon that is not held can be labelled', () => {
    show(kit(), true);
    tap(starting('Weapons not held'));
    pick('Longsword', 'Survival');
    expect(now.actionLabels!.of['item:ls']).toBe('S');
    expect(names('Survival')).toEqual(['Second Wind']);
    expect(names('Weapon attacks')).toContain('Longsword');
    expect(focused()).toBe(picker('Longsword'));
  });
  it('New label… opens a field, Save makes the label', () => {
    openNew();
    expect(focused()).toBe(field());
    expect(inField('Save').disabled).toBe(true);
    type(field(), 'Tricks');
    tap(inField('Save'));
    expect(labelNames()).toEqual(['Arcane shots', 'Survival', 'Tricks']);
    expect(names('Tricks')).toEqual(['Tactical Shift']);
    expect(field()).toBeNull();
    expect(focused()).toBe(picker('Tactical Shift'));
  });
  it('Cancel saves nothing', () => {
    openNew();
    type(field(), 'Tricks');
    tap(inField('Cancel'));
    unchanged();
    expect(field()).toBeNull();
    expect(focused()).toBe(picker('Tactical Shift'));
  });
  it('a name that exists uses that label', () => {
    openNew();
    type(field(), ' arcane SHOTS ');
    tap(inField('Save'));
    expect(labelNames()).toEqual(['Arcane shots', 'Survival']);
    expect(names('Arcane shots')).toEqual(['Enfeebling Shot', 'Tactical Shift']);
  });
  it('a double tap on Save makes one label', () => {
    openNew();
    type(field(), 'Tricks');
    const save = inField('Save');
    act(() => { save.click(); save.click(); });
    expect(labelNames()).toEqual(['Arcane shots', 'Survival', 'Tricks']);
  });
  it('Enter in a blank field saves nothing', () => {
    openNew();
    type(field(), '  ');
    act(() => { field()!.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    unchanged();
    expect(field()).toBeTruthy();
  });
  it('leaving Edit mode cancels the field', () => {
    openNew();
    tap(btn('Pencil'));
    tap(btn('Pencil'));
    expect(field()).toBeNull();
    unchanged();
  });
  it('changing the timing cancels the field', () => {
    openNew();
    const calls = focusCalls(() => { tap(timing('Bonus')); tap(timing('All')); });
    expect(calls).toEqual([]);
    expect(field()).toBeNull();
    unchanged();
  });
  it('tapping the timing that is on already keeps the field', () => {
    openNew();
    tap(timing('All'));
    expect(field()).toBeTruthy();
  });
  it('the field goes with its row', () => {
    openNew();
    const shift = now.grants.find((g) => g.id === 'shift')!;
    change((c) => ({ grants: c.grants.filter((g) => g.id !== 'shift') }));
    expect(field()).toBeNull();
    unchanged();
    change((c) => ({ grants: [...c.grants, shift] }));
    expect(picker('Tactical Shift')).toBeTruthy();
    expect(field()).toBeNull();
  });
  it('the field goes when the Weapons not held fold closes', () => {
    show(kit(), true);
    tap(starting('Weapons not held'));
    pick('Longsword', 'New label…');
    expect(field()).toBeTruthy();
    tap(starting('Weapons not held'));
    tap(starting('Weapons not held'));
    expect(field()).toBeNull();
  });
  it('editing the action cancels the field', () => {
    openNew('Net');
    tap(label('Edit Net'));
    tap([...document.querySelectorAll('#form-attack button')].find((b) => b.textContent === 'Cancel'));
    expect(picker('Net')).toBeTruthy();
    expect(field()).toBeNull();
    unchanged();
  });
  it('another pick cancels the field', () => {
    openNew();
    pick('Tactical Shift', 'Survival');
    expect(names('Survival')).toEqual(['Second Wind', 'Tactical Shift']);
    expect(field()).toBeNull();
    expect(labelNames()).toEqual(['Arcane shots', 'Survival']);
  });
});

describe('label options', () => {
  const options = (name = 'Arcane shots') => label('Label options for ' + name);
  const menu = (t: string) => starting(t, label('Section options')!) as HTMLElement;
  const open = (name?: string) => { show(kit(), true); tap(options(name)); };
  const rename = () => { open(); tap(menu('Rename')); };
  const alert = () => document.querySelector('[role="alert"]')?.textContent;
  const labels = () => heads().filter((h) => ['Arcane shots', 'Survival'].includes(h!));
  const noScroll = [{ preventScroll: true }];
  it('show only in Edit mode with timing on All', () => {
    show(kit(), true);
    expect(options()).toBeTruthy();
    tap(timing('Bonus'));
    expect(section('Survival')).toBeTruthy();
    expect(options('Survival')).toBeNull();
    tap(timing('All'));
    tap(btn('Pencil'));
    expect(options()).toBeNull();
  });
  it('Move up and Move down change the order', () => {
    open();
    expect([menu('Move up'), menu('Move down')].map((b) => b.getAttribute('aria-disabled'))).toEqual(['true', null]);
    tap(menu('Move down'));
    expect(labels()).toEqual(['Survival', 'Arcane shots']);
    expect(now.actionLabels!.list).toEqual([S, A]);
    expect([menu('Move up'), menu('Move down')].map((b) => b.getAttribute('aria-disabled'))).toEqual([null, 'true']);
  });
  it('focus stays on the Move button', () => {
    open();
    expect(focusCalls(() => tap(menu('Move down')))).toEqual(noScroll);
    expect(focused()).toBe(menu('Move down'));
    expect(focused()!.getAttribute('aria-disabled')).toBe('true');
    expect(focusCalls(() => tap(menu('Move up')))).toEqual(noScroll);
    expect(focused()).toBe(menu('Move up'));
  });
  it('Rename has its focus rules', () => {
    rename();
    expect(focused()).toBe(field());
    expect(field()!.value).toBe('Arcane shots');
    type(field(), 'Shots');
    tap(inField('Save'));
    expect(names('Shots')).toEqual(['Enfeebling Shot']);
    expect(focused()).toBe(options('Shots'));
    tap(options('Shots'));
    tap(menu('Rename'));
    type(field(), 'Other name');
    tap(inField('Cancel'));
    expect(labelNames()).toEqual(['Shots', 'Survival']);
    expect(focused()).toBe(options('Shots'));
  });
  it('Rename refuses another label’s name', () => {
    rename();
    type(field(), ' SURVIVAL ');
    tap(inField('Save'));
    expect(field()).toBeTruthy();
    expect(alert()).toBe('You already have a label with this name.');
    expect(labelNames()).toEqual(['Arcane shots', 'Survival']);
    type(field(), 'ARCANE SHOTS');
    expect(alert()).toBeUndefined();
    tap(inField('Save'));
    expect(labelNames()).toEqual(['ARCANE SHOTS', 'Survival']);
  });
  it('a blank name can’t be saved', () => {
    rename();
    type(field(), '  ');
    expect(inField('Save').disabled).toBe(true);
  });
  it('Remove needs two taps and frees the rows', () => {
    open();
    tap(menu('Remove'));
    expect(document.body.textContent).toContain('Its actions go back to their usual sections.');
    expect(section('Arcane shots')).toBeTruthy();
    const { grants } = now;
    expect(focusCalls(() => tap(menu('Tap again to remove')))).toEqual(noScroll);
    expect(section('Arcane shots')).toBeUndefined();
    expect(names('Other')).toContain('Enfeebling Shot');
    expect(now.grants).toEqual(grants);
    expect(focused()).toBe(timing('All'));
  });
  it('leaving Edit mode cancels Rename and closes the menu', () => {
    rename();
    type(field(), 'Shots');
    tap(options());
    tap(btn('Pencil'));
    tap(btn('Pencil'));
    expect([field(), label('Section options')]).toEqual([null, null]);
    expect(labelNames()).toEqual(['Arcane shots', 'Survival']);
  });
  it('changing the timing cancels Rename and closes the menu', () => {
    rename();
    type(field(), 'Shots');
    tap(options());
    tap(timing('Bonus'));
    tap(timing('All'));
    expect([field(), label('Section options')]).toEqual([null, null]);
    expect(labelNames()).toEqual(['Arcane shots', 'Survival']);
  });
});

describe('the label filter', () => {
  const group = () => label('Show actions by label');
  const chips = () => [...(group()?.querySelectorAll('button') ?? [])];
  const chip = (name: string) => chips().find((b) => b.textContent === name)!;
  const pressed = () => chips().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
  const text = () => document.body.textContent!;
  const fold = () => starting('Weapons not held');
  const isOpen = () => fold()?.getAttribute('aria-expanded');
  it('lists the labels that have rows', () => {
    const E = { id: 'E', name: 'Empty' }, U = { id: 'U', name: 'Unprepared' };
    show(on({ 'grant:enf': 'A', 'grant:wind': 'S', 'spell:cw': 'U' }, { usePrep: true, spells: kit().spells.map((s) => (s.id === 'cw' ? { ...s, prep: false } : s)) }, [A, E, S, U]));
    expect(chips().map((b) => b.textContent)).toEqual(['Arcane shots', 'Survival']);
    change({ actionLabels: undefined });
    expect(group()).toBeNull();
  });
  it('shows only the label’s section', () => {
    show(kit(), true);
    const all = heads();
    expect(btn('+ Add attack') && btn('+ Add extra damage')).toBeTruthy();
    tap(chip('Arcane shots'));
    expect(heads()).toEqual(['Arcane shots']);
    for (const t of ['Unarmed Strike', 'Sneak Attack', 'Dash', '+ Add attack', '+ Add extra damage']) expect(text(), t).not.toContain(t);
    tap(chip('Arcane shots'));
    expect(heads()).toEqual(all);
  });
  it('works together with the timing filter', () => {
    show(on({ 'grant:wind': 'S', 'grant:shift': 'S' }));
    tap(chip('Survival'));
    expect(names('Survival')).toEqual(['Second Wind', 'Tactical Shift']);
    tap(timing('Bonus'));
    expect(strongs(document)).toEqual(['Second Wind']);
  });
  it('no match says so and keeps the filter', () => {
    show(kit());
    tap(chip('Arcane shots'));
    expect(text()).not.toContain('No actions match.');
    tap(timing('Bonus'));
    expect(text()).toContain('No actions match.');
    expect(pressed()).toEqual(['Arcane shots']);
    tap(timing('All'));
    expect(names('Arcane shots')).toEqual(['Enfeebling Shot']);
  });
  it('a timing filter alone can match nothing', () => {
    show({ ...blankCharacter(), riders: [{ id: 'r1', name: 'Sneak Attack', dice: '1d6' }] });
    expect(text()).not.toContain('No actions match.');
    tap(timing('Bonus'));
    expect(text().indexOf('No actions match.')).toBeGreaterThan(-1);
    expect(text().indexOf('No actions match.')).toBeLessThan(text().indexOf('Extra damage on a hit'));
    tap(timing('Reaction'));
    expect(text()).not.toContain('No actions match.');
    expect(text()).toContain('Opportunity Attack');
  });
  it('clears itself, for good, when the last row goes', () => {
    show(kit());
    tap(chip('Arcane shots'));
    change((c) => ({ grants: c.grants.filter((g) => g.id !== 'enf') }));
    expect(text()).toContain('Unarmed Strike');
    expect(pressed()).toEqual([]);
    change((c) => ({ actionLabels: { ...c.actionLabels!, of: { ...c.actionLabels!.of, 'grant:shift': 'A' } } }));
    expect(chip('Arcane shots')).toBeTruthy();
    expect(pressed()).toEqual([]);
    tap(chip('Arcane shots'));
    change({ actionLabels: { list: [S], of: { 'grant:wind': 'S' } } });
    expect(text()).toContain('Unarmed Strike');
    expect(pressed()).toEqual([]);
  });
  it('casting the last scroll clears it', () => {
    const fireball = { id: 's', name: 'Fireball', lvl: 3, time: 'Action', range: '150 feet', always: true, from: 'item:sc', cid: 'spell/fireball', fx: 'damage' as const, dmg: '8d6', save: 'dex' as const };
    show(on({ 'spell:s': 'A' }, { inv: [{ id: 'sc', name: 'Spell Scroll', qty: 1, eq: false, cid: 'item/spell-scroll' }], hands: [], spells: [fireball] }));
    tap(chip('Arcane shots'));
    expect(strongs(document)).toEqual(['Fireball']);
    tap(btn('Read scroll'));
    expect(now.spells).toEqual([]);
    expect(pressed()).toEqual([]);
    expect(text()).toContain('Unarmed Strike');
  });
  it('the label’s weapons that are not held are in an open fold', () => {
    show(on({ 'item:ls': 'A', 'grant:enf': 'A' }));
    expect(isOpen()).toBe('false');
    tap(chip('Arcane shots'));
    expect(fold()?.textContent).toBe('Weapons not held (1)');
    expect(isOpen()).toBe('true');
    expect(names('Arcane shots')).toEqual(['Enfeebling Shot', 'Longsword']);
    tap(label('1 hand: Longsword'));
    expect(fold()).toBeUndefined();
    expect(names('Arcane shots')).toEqual(['Longsword', 'Enfeebling Shot']);
    tap(label('1 hand: Longsword'));
    expect(names('Arcane shots')).toEqual(['Enfeebling Shot', 'Longsword']);
    expect(pressed()).toEqual(['Arcane shots']);
    tap(fold());
    expect(isOpen()).toBe('false');
    tap(chip('Arcane shots'));
    expect(isOpen()).toBe('false'); // the one under Weapon attacks
    tap(chip('Arcane shots'));
    expect(isOpen()).toBe('true');
    for (const t of ['Bonus', 'Reaction']) { tap(timing(t)); expect(fold(), t).toBeUndefined(); }
    tap(timing('Action'));
    expect(isOpen()).toBe('true');
  });
  it('a label with only a weapon that is not held has a button', () => {
    show(on({ 'item:ls': 'A' }));
    expect(section('Arcane shots')).toBeUndefined();
    tap(chip('Arcane shots'));
    expect(names('Arcane shots')).toEqual(['Longsword']);
  });
  it('focus after a pick that the filter hides', () => {
    show(on({ 'grant:enf': 'A', 'grant:shift': 'A' }), true);
    tap(chip('Arcane shots'));
    pick('Enfeebling Shot', 'Survival');
    expect(focused()).toBe(timing('All'));
    expect(pressed()).toEqual(['Arcane shots']);
  });
  it('focus after the last row of the label moves', () => {
    show(kit(), true);
    tap(chip('Arcane shots'));
    pick('Enfeebling Shot', 'Survival');
    expect(pressed()).toEqual([]);
    expect(focused()).toBe(picker('Enfeebling Shot'));
    change({ actionLabels: { list: [A, S], of: { 'item:ls': 'A' } } });
    tap(chip('Arcane shots'));
    pick('Longsword', 'Survival');
    expect(pressed()).toEqual([]);
    expect(focused()).toBe(timing('All'));
  });
  it('no options button with a label on', () => {
    show(kit(), true);
    tap(chip('Arcane shots'));
    expect(document.querySelector('[aria-label^="Label options for"]')).toBeNull();
  });
  it('choosing a label cancels New label…', () => {
    show(kit(), true);
    pick('Enfeebling Shot', 'New label…');
    type(field(), 'Tricks');
    tap(chip('Arcane shots'));
    expect(field()).toBeNull();
    tap(chip('Arcane shots'));
    expect(field()).toBeNull();
    expect(now.actionLabels).toEqual(kit().actionLabels);
  });
  it('choosing a label cancels Rename', () => {
    show(kit(), true);
    tap(label('Label options for Arcane shots'));
    tap(starting('Rename'));
    type(field(), 'Shots');
    tap(chip('Arcane shots'));
    tap(chip('Arcane shots'));
    expect(field()).toBeNull();
    expect(now.actionLabels).toEqual(kit().actionLabels);
  });
});

describe('open forms and the filters', () => {
  const chip = (name: string) => [...label('Show actions by label')!.querySelectorAll('button')].find((b) => b.textContent === name)!;
  const forms = (kind: string) => document.querySelectorAll('#form-' + kind);
  // The form's first field is its name.
  const nameIn = (kind: string) => document.querySelector<HTMLInputElement>('#form-' + kind + ' input')!;
  const inForm = (kind: string, t: string) => starting(t, forms(kind)[0]);
  const stays = (kind: string, name: string) => { expect(forms(kind)).toHaveLength(1); expect(nameIn(kind).value).toBe(name); };
  const editNet = (c = kit()) => { show(c, true); tap(label('Edit Net')); type(nameIn('attack'), 'Big net'); };
  const HINT = 'With a label, this only sets its place inside the label’s section.';
  it('the add form of an action stays', () => {
    show(kit(), true);
    tap(btn('+ Add attack'));
    type(nameIn('attack'), 'Trip');
    stays('attack', 'Trip');
    tap(timing('Bonus'));
    stays('attack', 'Trip');
    tap(chip('Arcane shots'));
    stays('attack', 'Trip');
  });
  it('the edit form stays when its row is hidden', () => {
    editNet();
    const inPlace = () => !!section('Weapon attacks')?.querySelector('#form-attack');
    expect(inPlace()).toBe(true);
    for (const [hide, back] of [[() => timing('Bonus'), () => timing('All')], [() => chip('Arcane shots'), () => chip('Arcane shots')]]) {
      tap(hide());
      stays('attack', 'Big net');
      expect(inPlace()).toBe(false);
      tap(back());
      stays('attack', 'Big net');
      expect(inPlace()).toBe(true);
    }
  });
  it('saving that form saves the change and keeps the filter', () => {
    editNet();
    tap(chip('Arcane shots'));
    tap(inForm('attack', 'Save changes'));
    expect(now.attacks.map((a) => a.name)).toEqual(['Big net', 'Shout']);
    expect(forms('attack')).toHaveLength(0);
    expect(chip('Arcane shots').getAttribute('aria-pressed')).toBe('true');
  });
  it('an action added with a label on has no label', () => {
    show(kit(), true);
    tap(btn('+ Add attack'));
    tap(chip('Arcane shots'));
    type(nameIn('attack'), 'Trip');
    tap(inForm('attack', 'Add attack'));
    expect(strongs(document)).toEqual(['Enfeebling Shot']);
    expect(now.actionLabels).toEqual(kit().actionLabels);
    tap(chip('Arcane shots'));
    expect(names('Other')).toContain('Trip');
  });
  it('the extra damage forms stay', () => {
    for (const [open, name] of [[() => btn('+ Add extra damage'), 'Poison'], [() => label('Edit Sneak Attack'), 'Sneaky']] as const) {
      show(kit(), true);
      tap(open());
      type(nameIn('rider'), name);
      tap(chip('Arcane shots'));
      stays('rider', name);
      const s = section('Extra damage on a hit')!;
      expect(s.contains(forms('rider')[0])).toBe(true);
      expect(s.querySelector('.entry')).toBeNull();
      expect(btn('+ Add extra damage')).toBeUndefined();
      tap(inForm('rider', 'Cancel'));
      expect(section('Extra damage on a hit')).toBeUndefined();
      unmount();
    }
  });
  it('the message shows next to an open form', () => {
    editNet();
    tap(chip('Arcane shots'));
    tap(timing('Bonus'));
    expect(document.body.textContent).toContain('No actions match.');
    stays('attack', 'Big net');
  });
  it('the Section hint shows only for a labelled action', () => {
    const text = () => forms('attack')[0].textContent;
    show(kit(), true);
    tap(label('Edit Shout'));
    expect(text()).not.toContain(HINT);
    change((c) => ({ actionLabels: { ...c.actionLabels!, of: { 'attack:shout': 'A' } } }));
    expect(text()).toContain(HINT);
    tap(inForm('attack', 'Cancel'));
    tap(btn('+ Add attack'));
    expect(text()).not.toContain(HINT);
  });
});
