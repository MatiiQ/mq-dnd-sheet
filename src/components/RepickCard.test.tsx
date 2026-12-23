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
import { btn, mount, tap, unmount } from '../test-dom';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';

const ward = { id: 'feature/wizard/ward', kind: 'feature', name: 'Ward', src: 'srd', desc: '', cls: 'wizard', lvl: 1, grants: [
  { id: 'g1', kind: 'repick', name: 'Ward spell', pool: 'spell:list=wizard;school=abjuration;lvl>=1;lvl<=slot-wizard', opens: 'long' }] } as Entry;
const knack = { id: 'feature/wizard/knack', kind: 'feature', name: 'Knack', src: 'srd', desc: '', cls: 'wizard', lvl: 1, grants: [{ id: 'g1', kind: 'repick', name: 'Knack skill', pool: 'skill:arcana|history|stealth', opens: 'any' }] } as Entry;
const cat = mergeCatalog([...srdEntries, ward, knack], null);
const asked = vi.hoisted(() => ({ active: [] as boolean[], state: null as unknown }));
vi.mock('../catalog/useCatalog', () => ({ useCatalog: (active: boolean) => { asked.active.push(active); return active ? asked.state : { status: 'idle' }; } }));
import { FeaturesTab } from './tabs/FeaturesTab';

let cur: Character;
const show = (c0: Character) => {
  asked.state = { status: 'ready', cat };
  cur = c0;
  function Live() {
    const [c, setC] = useState(c0);
    cur = c;
    const update = (patch: Partial<Character> | ((p: Character) => Partial<Character>)) => setC((p) => applyPatch(p, patch));
    return (
      <Sheet.Provider value={{ c, update, edit: false, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} } as never}>
        <FeaturesTab /><button type="button" onClick={() => setC((p) => applyPatch(p, longRest))}>Rest</button>
      </Sheet.Provider>);
  }
  mount(<Live />);
};
const none = { picks: {}, counted: {}, links: {} };
const wizard = (e: Entry = ward) => addFromCatalog(withClass(blankCharacter(), { clsId: 'class/wizard', lvl: 3 }), cat, e, none);
const tile = (n: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.querySelector('.tile-title')?.textContent === n);
const tiles = () => [...document.querySelectorAll('.tile-title')].map((t) => t.textContent);
const tab = (t: string) => [...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent!.startsWith(t));
const names = () => cur.spells.map((s) => s.name);
const dialog = () => document.querySelector('[role="dialog"]');
const off = () => btn('Confirm')!.getAttribute('aria-disabled') === 'true';

describe('RepickCard', () => {
  it('Choose opens the options, Confirm applies and locks the pick, a Long Rest opens it again', () => {
    show(wizard());
    expect(document.body.textContent).toContain('Nothing chosen');
    expect(tile('Shield')).toBeUndefined();
    tap(btn('Choose'));
    tap(tab('Level 1'));
    tap(tile('Shield'));
    tap(btn('Confirm'));
    expect(names()).toEqual(['Shield']);
    expect(dialog()).toBeNull();
    expect(document.body.textContent).toContain('Locked until a Long Rest');
    expect(btn('Change')).toBeFalsy();
    tap(btn('Rest'));
    expect(document.body.textContent).not.toContain('Locked until a Long Rest');
    tap(btn('Change'));
    expect(tile('Shield')!.getAttribute('aria-pressed')).toBe('true');   // the current pick, selected, on its level
    expect(off()).toBe(true);
    tap(tile('Alarm'));
    tap(btn('Confirm'));
    expect(names()).toEqual(['Alarm']);
  });
  it('is a dialog named after the hex, and loads the catalog only when it opens', () => {
    asked.active.length = 0;
    show(wizard());
    expect([dialog(), asked.active.some(Boolean)]).toEqual([null, false]);
    tap(btn('Choose'));
    expect([dialog()!.getAttribute('aria-label'), asked.active.at(-1)]).toEqual(['Ward', true]);
  });
  it('a tap only selects; nothing new selected can’t be confirmed', () => {
    show(wizard());
    tap(btn('Choose'));
    expect(off()).toBe(true);
    tap(tab('Level 1'));
    tap(tile('Shield'));
    expect([names(), off()]).toEqual([[], false]);
    tap(tile('Shield'));
    expect(off()).toBe(true);
    tap(btn('Confirm'));
    expect([names(), !!dialog()]).toEqual([[], true]);
  });
  it('Close and a tap outside change nothing; a tap inside doesn’t close', () => {
    show(wizard());
    for (const leave of [() => tap(btn('Close')), () => tap(dialog())]) {
      tap(btn('Choose'));
      tap(tab('Level 1'));
      tap(tile('Shield'));
      tap(document.querySelector('.popup-body'));
      expect(dialog()).toBeTruthy();
      leave();
      expect([dialog(), names()]).toEqual([null, []]);
    }
  });
  it('a spell from elsewhere is not listed', () => {
    show(addFromCatalog(wizard(), cat, cat.byId.get('spell/shield')!, none));
    tap(btn('Choose'));
    tap(tab('Level 1'));
    expect([tiles().includes('Shield'), tiles().includes('Alarm')]).toEqual([false, true]);
  });
  it('says that a pick is locked until a Long Rest, only when it is', () => {
    const line = 'Once confirmed, it stays until your next Long Rest.';
    show(wizard());
    tap(btn('Choose'));
    expect(document.body.textContent).toContain(line);
    unmount();
    show(wizard(knack));
    tap(btn('Choose'));
    expect(document.body.textContent).not.toContain(line);
  });
  it('a skill pick lists skills without tabs, and leaves out proficient ones', () => {
    show({ ...wizard(knack), skillProf: { history: 1 } });
    tap(btn('Choose'));
    expect([tiles(), document.querySelectorAll('[role="tab"]').length]).toEqual([['Arcana', 'Stealth'], 0]);
    tap(tile('Stealth'));
    tap(btn('Confirm'));
    expect(cur.grants.filter((g) => g.kind === 'prof').map((g) => g.target)).toEqual(['stealth']);
  });
  it('focus goes into the dialog and back to the button, or to the row when the button is gone', () => {
    show(wizard());
    const choose = () => { (btn('Choose') as HTMLElement).focus(); tap(btn('Choose')); };
    choose();
    expect(document.activeElement).toBe(dialog());
    tap(btn('Close'));
    expect(document.activeElement).toBe(btn('Choose'));
    choose();
    tap(tab('Level 1'));
    tap(tile('Shield'));
    tap(btn('Confirm'));
    expect(document.activeElement?.getAttribute('role')).toBe('group');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Ward spell');
  });
  it('a failed load shows Retry, and Close works', () => {
    const retry = vi.fn();
    show(wizard());
    asked.state = { status: 'error', retry };
    tap(btn('Choose'));
    tap(btn('Retry'));
    expect(retry).toHaveBeenCalledOnce();
    tap(btn('Close'));
    expect(dialog()).toBeNull();
  });
});
