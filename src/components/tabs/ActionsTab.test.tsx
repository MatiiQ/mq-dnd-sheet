// @vitest-environment happy-dom
// Server-render smoke tests for the Actions tab (its sections render from both samples), and taps on its Hit Point Dice rows.
import { act, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { blankCharacter, druidSample, sampleCharacter } from '../../defaults';
import { Sheet } from '../../sheet';
import { applyPatch } from '../../storage';
import { label, mount, tap } from '../../test-dom';
import { dagger, longsword, withClasses } from '../../test-fixtures';
import type { Character, ClassRow, Grant } from '../../types';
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

describe('a Hit Point Dice row', () => {
  let now: Character;
  function Live({ start }: { start: Character }) {
    const [c, setC] = useState(start);
    now = c;
    return <Sheet.Provider value={{ c, update: (p) => setC((x) => applyPatch(x, p)), edit: false, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} }}><ActionsTab /></Sheet.Provider>;
  }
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
