// @vitest-environment happy-dom
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { addFromCatalog, spellFromEntry } from '../catalog/copy';
import { mergeCatalog } from '../catalog/merge';
import type { SpellEntry } from '../catalog/schema';
import srdEntries from '../data/srd/index';
import { blankCharacter } from '../defaults';
import { levelPlan, withLevel, type LevelAnswers } from '../levelup';
import { btn, btnStarting, later, mount, tap, type } from '../test-dom';
import { withClass } from '../test-fixtures';
import type { Character } from '../types';
import { LevelUpWizard } from './LevelUpWizard';
import { RespellScreen } from './RespellScreen';

const k = mergeCatalog(srdEntries, null);
const know = (c: Character, id: string): Character => ({ ...c, spells: [...c.spells, { id: 's-' + id, ...spellFromEntry(k.byId.get('spell/' + id) as SpellEntry), cls: 'c1' }] });
// A Bard 5 (6 brings no Ability Score Improvement) with Magic Initiate: three rows.
const bard = () => addFromCatalog(know(know(know(withClass({ ...blankCharacter(), maxHp: 30, hp: 30 }, { id: 'c1', name: 'Bard', clsId: 'class/bard', lvl: 5, castAb: 'cha', prep: 9 }), 'sleep'), 'fear'), 'light'), k, k.byId.get('feat/magic-initiate')!,
  { picks: { list: ['cleric'], cantrips: ['spell/guidance', 'spell/sacred-flame'], spell1: ['spell/bless'], ab: ['wis'] }, counted: {}, links: {} });
const S = 'class:class/bard/spell';
const A = (p: Partial<LevelAnswers> = {}): LevelAnswers => ({ flows: {}, spells: {}, ...p });

let seen = A();
const show = (start: Partial<LevelAnswers> = {}) => {
  const c = bard(), raised = withLevel(c, { row: 'c1' }).c;
  function H() {
    const [a, set] = useState(A(start));
    seen = a;
    const plan = levelPlan(c, { row: 'c1' }, k, a)!;
    return <RespellScreen cat={k} raised={raised} plan={plan} step={plan.steps.find((s) => s.kind === 'respell')!} answers={a} set={set} />;
  }
  mount(<H />);
};
const heads = () => [...document.querySelectorAll('.respell-head')].map((b) => [...b.querySelectorAll('span')].map((s) => s.textContent).join(': ') + (b.getAttribute('aria-expanded') === 'true' ? ' (open)' : ''));
const head = (t: string) => btnStarting(t);
const tile = (t: string) => [...document.querySelectorAll('.tile-pick')].find((x) => x.querySelector('.tile-title')!.textContent === t);
const tab = (t: string, i = 0) => [...document.querySelectorAll('[role="tab"]')].filter((x) => x.textContent!.startsWith(t))[i];
const opened = () => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((x) => x.textContent);

describe('RespellScreen', () => {
  it('rows start closed and say their answer', () => {
    show({ respells: { [S]: { out: 'spell/sleep', in: 'spell/invisibility' } } });
    expect(heads()).toEqual(['Bard spell: Sleep → Invisibility', 'Bard cantrip: Keep all', 'Magic Initiate (Cleric): Keep all']);
    expect(document.body.textContent).toContain('Optional');
    expect(document.querySelector('.tile')).toBeNull();
  });
  it('Replace, then With, then Keep all', () => {
    show();
    tap(head('Bard spell'));
    expect(heads()[0]).toBe('Bard spell: Keep all (open)');
    expect([!!btn('Keep all'), document.body.textContent!.includes('With')]).toEqual([true, false]);
    tap(tab('Level 1'));
    tap(tile('Sleep'));
    expect(seen.respells).toEqual({ [S]: { out: 'spell/sleep', in: '' } });
    expect([...document.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Replace', 'With']);
    tap(tab('Level 2'));
    tap(tile('Invisibility'));
    expect(seen.respells).toEqual({ [S]: { out: 'spell/sleep', in: 'spell/invisibility' } });
    tap(btn('Keep all'));
    expect(seen.respells).toEqual({});
  });
  it('another spell to replace clears With, and a tap on the chosen one takes it back', () => {
    show({ respells: { [S]: { out: 'spell/sleep', in: 'spell/invisibility' } } });
    tap(head('Bard spell'));
    tap(tab('Level 3'));
    tap(tile('Fear'));
    expect(seen.respells).toEqual({ [S]: { out: 'spell/fear', in: '' } });
    tap(tile('Fear'));
    expect(seen.respells).toEqual({});
  });
  it('opening a row closes the other one and keeps its answer; no tab or search carries over', () => {
    show();
    tap(head('Bard spell'));
    tap(tab('Level 1'));
    tap(tile('Sleep'));
    expect(opened()).toEqual(['Level 1 · 1 ✓', 'Level 3']);
    type(document.querySelector('input[type="search"]'), 'inv');
    tap(head('Magic Initiate'));
    expect(heads()).toEqual(['Bard spell: Sleep → …', 'Bard cantrip: Keep all', 'Magic Initiate (Cleric): Keep all (open)']);
    tap(tile('Bless'));
    expect((document.querySelector('input[type="search"]') as HTMLInputElement).value).toBe('');
    expect(seen.respells![S]).toEqual({ out: 'spell/sleep', in: '' });
  });
  it('a spell another step gives is struck through with its source', () => {
    const prep = levelPlan(bard(), { row: 'c1' }, k, A())!.steps.find((s) => s.kind === 'prepare')!;
    show({ spells: { [prep.key]: ['spell/invisibility'] }, respells: { [S]: { out: 'spell/sleep', in: '' } } });
    tap(head('Bard spell'));
    tap(tab('Level 2'));
    expect(tile('Invisibility')!.getAttribute('aria-disabled')).toBe('true');
    expect(tile('Invisibility')!.textContent).toContain('From ' + prep.title);
    tap(tile('Invisibility'));
    expect(seen.respells![S].in).toBe('');
  });
});

describe('Replace spells in the level-up', () => {
  it('is optional, asks for the new spell, and the Summary names the replacement', () => {
    const c = bard(), onApply = vi.fn();
    mount(<LevelUpWizard c={c} cat={k} onApply={onApply} onClose={() => {}} />);
    const at = () => document.querySelector('.respell-head');
    const off = () => btn('Next')!.getAttribute('aria-disabled') === 'true';
    for (let i = 0; i < 20 && !at(); i++) {
      const fixed = btnStarting('Fixed');
      if (fixed) tap(fixed);
      for (const t of document.querySelectorAll('.tile-pick')) if (off() && t.getAttribute('aria-pressed') !== 'true' && !t.getAttribute('aria-disabled')) tap(t);
      const typed = [...document.querySelectorAll('label.field input')].at(-1);
      if (off() && typed) type(typed, 'My college');
      tap(btn('Next'));
    }
    expect([!!at(), off()]).toEqual([true, false]);
    tap(head('Bard spell'));
    tap(tab('Level 1'));
    tap(tile('Sleep'));
    expect([off(), document.querySelector('.wizard-missing')?.textContent]).toEqual([true, 'Bard spell: choose the new spell']);
    tap(tab('Level 1', 1));
    tap(tile('Heroism'));
    expect(off()).toBe(false);
    for (let i = 0; i < 10 && !btn('Finish'); i++) tap(btn('Next'));
    expect(document.body.textContent).toContain('Sleep → Heroism');
    expect([...document.querySelectorAll('span')].find((x) => x.textContent!.startsWith('Added:'))!.textContent).toContain('Heroism');
    later();
    tap(btn('Finish'));
    const names = onApply.mock.calls[0][0].spells.map((s: { name: string }) => s.name);
    expect([names.includes('Heroism'), names.includes('Sleep')]).toEqual([true, false]);
  });
});
