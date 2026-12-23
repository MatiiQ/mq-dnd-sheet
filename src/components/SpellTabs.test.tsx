// @vitest-environment happy-dom
import { act, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { mergeCatalog } from '../catalog/merge';
import type { SpellEntry } from '../catalog/schema';
import css from '../styles.css?raw';
import { label, mount, tap, type } from '../test-dom';
import { SpellTabs, type SpellItem } from './SpellTabs';

const spell = (name: string, lvl: number, classes = 'bard', p: Partial<SpellEntry> = {}): SpellEntry =>
  ({ id: 'spell/' + name, kind: 'spell', name, src: 'srd', desc: '', lvl, school: 'Evocation', classes, time: 'Action', range: 'Self', comp: '', dur: '', conc: false, ritual: false, fx: 'other', ...p });
const some = [spell('spark', 0), spell('hum', 1), spell('song', 1), spell('chord', 3), spell('prayer', 1, 'cleric'), spell('hymn', 2, 'cleric')];
const many = [...some, ...Array.from({ length: 7 }, (_, i) => spell('tune ' + i, 1))];
const cat = mergeCatalog([], null);

const show = (entries: SpellEntry[], chosen: string[] = [], p: { lists?: string[]; over?: Record<string, Partial<SpellItem>> } = {}) => {
  function H() {
    const [on, setOn] = useState(chosen.map((x) => 'spell/' + x));
    return <SpellTabs cat={cat} items={entries.map((entry) => ({ entry, ...p.over?.[entry.name] }))} chosen={on} lists={p.lists}
      onToggle={(id) => setOn((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))} />;
  }
  mount(<H />);
};
const tabs = () => [...document.querySelectorAll('[role="tab"]')];
const tab = (t: string) => tabs().find((x) => x.textContent!.startsWith(t));
const open = () => tabs().find((x) => x.getAttribute('aria-selected') === 'true')?.textContent;
const tiles = () => [...document.querySelectorAll('.tile-title')].map((x) => x.textContent);
const tile = (t: string) => [...document.querySelectorAll('.tile-pick')].find((x) => x.querySelector('.tile-title')!.textContent === t)!;
const line = (t: string) => tile(t).querySelector('.small')!.textContent;
const heads = () => [...document.querySelectorAll('h4')].map((h) => h.textContent);
const pickList = (v: string) => act(() => { const s = label('Spell list') as HTMLSelectElement; s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); });

describe('SpellTabs', () => {
  it('has a tab per level, with the number chosen', () => {
    show(some.slice(0, 4), ['hum', 'song']);
    expect(tabs().map((x) => x.textContent)).toEqual(['Cantrips', 'Level 1 · 2 ✓', 'Level 3']);
    expect(document.querySelector('[role="tablist"]')).toBeTruthy();
    tap(tab('Cantrips'));
    expect([open(), tiles()]).toEqual(['Cantrips', ['spark']]);
  });
  it('one level shows no tab', () => {
    show([some[1], some[2]]);
    expect([tabs(), tiles()]).toEqual([[], ['hum', 'song']]);
  });
  it('opens on the level of a chosen spell, else on the highest', () => {
    show(some, ['hum']);
    expect(open()).toBe('Level 1 · 1 ✓');
  });
  it('opens on the highest level with nothing chosen', () => {
    show(some);
    expect(open()).toBe('Level 3');
  });
  it('counts the chosen spells of every list', () => {
    show(some, ['prayer', 'hum'], { lists: ['bard', 'cleric'] });
    expect(tab('Level 1')!.textContent).toBe('Level 1 · 2 ✓');
    expect(tiles()).toEqual(['hum', 'song']);
  });
  it('searches every level of the chosen list, grouped, and goes back to the same tab', () => {
    show(many, [], { lists: ['bard', 'cleric'] });
    tap(tab('Level 1'));
    const field = document.querySelector('input[type="search"]');
    expect(field?.getAttribute('aria-label')).toBe('Search all levels');
    type(field, 'r');
    expect([tabs(), heads(), tiles()]).toEqual([[], ['Cantrips', 'Level 3 spells'], ['spark', 'chord']]);
    type(field, '');
    expect(open()).toBe('Level 1');
  });
  it('has no search with 12 spells', () => {
    show(many.slice(0, 12));
    expect(document.querySelector('input[type="search"]')).toBeNull();
  });
  it('the list selector shows with two lists; a list without the open level opens its highest', () => {
    show(some, [], { lists: ['bard', 'cleric'] });
    expect([open(), label('Spell list')?.textContent]).toEqual(['Level 3', 'BardCleric']);
    pickList('cleric');
    expect([open(), tiles()]).toEqual(['Level 2', ['hymn']]);
  });
  it('has no list selector with one list', () => {
    show(some, [], { lists: ['bard'] });
    expect(label('Spell list')).toBeNull();
  });
  it('a tile’s line: level, school, time, range, tags; heldBy replaces it, a note goes before it', () => {
    show([spell('hum', 1), spell('song', 1, 'bard', { conc: true, ritual: true }), spell('air', 1), spell('drum', 1)], [], { over: { air: { held: true, heldBy: 'From Life Domain Spells' }, drum: { note: 'On the sheet' } } });
    expect(line('hum')).toBe('Level 1 · Evocation · Action · Self');
    expect(line('song')).toBe('Level 1 · Evocation · Action · Self · Concentration · Ritual');
    expect([line('air'), tile('air').getAttribute('aria-disabled')]).toEqual(['From Life Domain Spells', 'true']);
    expect(line('drum')).toBe('On the sheet · Level 1 · Evocation · Action · Self');
  });
  it('the tabs are 44 px high', () => expect(css).toMatch(/\.spell-tab \{[^}]*min-height:\s*44px/));
});
