// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeCatalog } from '../catalog/merge';
import srdEntries from '../data/srd/index';
import type { ClassEntry, Entry, FeatureEntry } from '../catalog/schema';
import { blankCharacter } from '../defaults';
import { btn as button, label, later, mount, tap, type, unmount } from '../test-dom';
import { withClass, withClasses } from '../test-fixtures';
import type { Character, Respell } from '../types';
import { applyLevel, emptyCharacter, levelPlan, levelScreens, withLevel, type LevelAnswers, type LevelScreenSpec, type Step } from '../levelup';
import { addFromCatalog } from '../catalog/copy';
import { applyRepick, repicksOf } from '../catalog/repick';
import type { CatalogState } from '../catalog/useCatalog';

// The undo prompt loads the catalog itself, only after a swap level: `active` is recorded, the state is the test's.
const loadState = vi.hoisted(() => ({ current: { status: 'idle' } as unknown, asked: [] as boolean[] }));
vi.mock('../catalog/useCatalog', () => ({ useCatalog: (active: boolean) => { loadState.asked.push(active); return active ? loadState.current : { status: 'idle' }; } }));
// applyLevel fails while `on`: a level that can't be applied.
const boom = vi.hoisted(() => ({ on: false }));
vi.mock('../levelup', async (real) => {
  const m = await real<typeof import('../levelup')>();
  return { ...m, applyLevel: (...a: Parameters<typeof m.applyLevel>) => { if (boom.on) throw new Error('Boom'); return m.applyLevel(...a); } };
});
import { HexScreen } from './HexScreen';
import { ClassScreen, LevelScreen, LevelUpWizard, UndoLevelPrompt } from './LevelUpWizard';

const cls = (name: string, hd: 6 | 8 | 10 | 12): ClassEntry => ({ id: 'class/' + name.toLowerCase(), kind: 'class', name, src: 'srd', desc: '', hd, saves: 'str,dex',
  skills: { kind: 'choice', id: 'skills', name: 'Skills', pick: 1, pool: 'skill:any' }, armor: '', weapons: '', slots: [] });
const feat = (c: string, s: string, lvl: number, p: Partial<FeatureEntry> = {}): FeatureEntry => ({ id: `feature/${c}/${s}`, kind: 'feature', name: s, src: 'srd', desc: '', cls: c, lvl, grants: [], ...p });
const spellyChoice = { kind: 'choice' as const, id: 'c', name: 'Gift', pick: 1, options: [{ id: 'o1', kind: 'prof' as const, name: 'Elvish', cat: 'language' as const, target: 'Elvish' }] };
const entries: Entry[] = [cls('Ranger', 10), cls('Warlock', 8), feat('ranger', 'roving', 2, { desc: 'Gains a thing. Long rest.' }),
  feat('ranger', 'spelly', 3, { grants: [spellyChoice, { id: 'g1', kind: 'spell', name: 'Light', spell: 'Light' }] }),
  feat('ranger', 'ability-score-improvement', 4, { grants: [{ kind: 'choice', id: 'feat', name: 'Feat', pick: 1, pool: 'feat:any' }] }),
  { id: 'feat/ac-feat', kind: 'feat', name: 'AC Feat', src: 'srd', desc: '', cat: 'general', grants: [{ id: 'g1', kind: 'ac', name: 'AC +1', acMode: 'bonus', val: '1' }] } as Entry,
  ...['dagger', 'spear'].map((n) => ({ id: 'item/' + n, kind: 'item', name: n[0].toUpperCase() + n.slice(1), src: 'srd', desc: '', cat: 'weapon', mastery: 'Sap', wcat: 'simple', wrange: 'melee' }) as Entry),
  feat('warlock', 'eldritch-invocations', 1, { grants: [{ kind: 'choice', id: 'inv', name: 'Invocations', pick: 1, pickAt: '1:1,2:3', pool: 'feature:of=invocation' }] }),
  ...['a', 'b', 'c', 'd'].map((x) => feat('warlock', 'inv-' + x, 1, { of: 'invocation' }))];
const cat = mergeCatalog(entries, null);

const render = (c: Character, onApply: (n: Character) => void, catalog: typeof cat | null = cat) =>
  mount(<LevelUpWizard c={c} cat={catalog} onApply={onApply} onClose={() => {}} />);
const next = () => tap(button('Next'));

describe('LevelUpWizard', () => {
  it('Ranger 1 → 2: the class is preselected, the roll is checked, the summary shows HP, Finish applies', () => {
    const c = withClass({ ...blankCharacter(), maxHp: 10, conBase: 0, hp: 12, abil: { ...blankCharacter().abil, con: 14 } }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 });
    const onApply = vi.fn();
    render(c, onApply);
    expect(document.body.textContent).toContain('Which class gets the level?');
    expect(document.querySelector('[aria-pressed="true"]')?.textContent).toContain('Ranger 1 → 2');
    next();
    next();
    const roll = document.querySelector('[aria-label="HP roll"]');
    type(roll, '0');
    expect(button('Next')?.getAttribute('aria-disabled')).toBe('true');
    type(roll, '11');
    expect(button('Next')?.getAttribute('aria-disabled')).toBe('true');
    type(roll, '6');
    expect(button('Next')?.getAttribute('aria-disabled')).toBe('false');
    for (let i = 0; i < 5 && !button('Finish'); i++) next();
    expect(document.body.textContent).toContain('HP 12 → 20');
    later();
    tap(button('Finish'));
    expect(onApply).toHaveBeenCalledOnce();
    expect(onApply.mock.calls[0][0].classes[0].lvl).toBe(2);
  });
  it('Warlock 1 → 2 asks for 2 more Invocations, read at the raised level', () => {
    const base = withClass({ ...blankCharacter(), maxHp: 8, hp: 8 }, { name: 'Warlock', clsId: 'class/warlock', hd: 8, lvl: 1 });
    const c: Character = { ...base, feats: [{ id: 'ei', g: 'class', name: 'Eldritch Invocations', desc: '', cid: 'feature/warlock/eldritch-invocations' },
      { id: 'ia', g: 'class', name: 'inv-a', desc: '', cid: 'feature/warlock/inv-a', from: 'feature:ei' }] };
    render(c, () => {});
    next();
    next();
    tap(button('Fixed (5)'));
    for (let i = 0; i < 5 && !document.body.textContent?.includes('Invocations ·'); i++) next();
    expect(document.body.textContent).toContain('Choose 2');
  });
  it('without the catalog: level up with HP only, and say features are added by hand', () => {
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 });
    const onApply = vi.fn();
    render(c, onApply, null);
    expect(document.body.textContent).toContain('Level-up needs the class catalog');
    tap(button('Level up without it'));
    next();
    expect(document.body.textContent).toContain('No class data');
    next();
    tap(button('Fixed (6)'));
    for (let i = 0; i < 5 && !button('Finish'); i++) next();
    expect(document.body.textContent).toContain('Features are added by hand');
    later();
    tap(button('Finish'));
    expect(onApply.mock.calls[0][0].classes[0].lvl).toBe(2);
  });
  it('the undo prompt shows the real HP drop, the CON part included', () => {
    // conBase 0 with CON +2: the level's stored gain is 6, the maximum falls by 8.
    const c = withClass({ ...blankCharacter(), maxHp: 10, conBase: 0, hp: 12, abil: { ...blankCharacter().abil, con: 14 } }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 });
    const ans = { flows: {}, spells: {}, hp: { mode: 'fixed' as const, val: 6 } };
    const up = applyLevel(c, levelPlan(c, { row: c.classes[0].id }, cat, ans)!, ans, cat).c;
    expect(up.levels.at(-1)!.hp!.gain).toBe(6);
    mount(<UndoLevelPrompt c={up} onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.body.textContent).toContain('HP maximum −8.');
  });
  it('the undo prompt reads the unfloored maximum', () => {
    // Raw maximum −5 → 1 with a fixed 6: maxHpOf reads 1 on both sides, the real drop is 6.
    const c = withClass({ ...blankCharacter(), maxHp: -5, conBase: 0, hp: 1 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 });
    const ans = { flows: {}, spells: {}, hp: { mode: 'fixed' as const, val: 6 } };
    const up = applyLevel(c, levelPlan(c, { row: c.classes[0].id }, cat, ans)!, ans, cat).c;
    mount(<UndoLevelPrompt c={up} onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.body.textContent).toContain('HP maximum −6.');
  });
  const ranger = (lvl: number, p: Partial<Character> = {}) => withClass({ ...blankCharacter(), maxHp: 10, hp: 10, ...p }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl });
  const walkTo = (text: string) => { for (let i = 0; i < 12 && !document.body.textContent?.includes(text); i++) next(); };
  it('the features screen shows a feature\'s description', () => {
    render(ranger(1), () => {});
    next();
    expect(document.body.textContent).toContain('Gains a thing.');
    expect(document.querySelector('.tile-more')).toBeTruthy();
    expect(document.body.textContent).not.toContain('This level');
    expect(document.querySelector('.stepper')).toBeTruthy();
  });
  it('an ASI feat with an AC bonus: no "Already counted" screen, a Summary line that doesn’t block, no counted grant', () => {
    const level = (acMods: Character['acMods']) => {
      const onApply = vi.fn();
      render(ranger(3, { acMods }), onApply);
      next(); next();
      tap(button('Fixed (6)'));
      next();
      tap([...document.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith('AC Feat'))!);
      for (let i = 0; i < 8 && !button('Finish'); i++) { next(); expect(document.body.textContent).not.toContain('Already counted'); }
      const text = document.body.textContent!;
      later();
      tap(button('Finish'));
      const out: Character = onApply.mock.calls[0][0];
      expect(out.grants.filter((g) => g.kind === 'ac').map((g) => g.counted)).toEqual([undefined]);
      return text;
    };
    expect(level([{ id: 'm', name: 'Ring', val: 1 }])).toContain('AC bonus added: AC Feat. Your custom AC bonuses: Ring.');
    unmount();
    expect(level([])).not.toContain('custom AC bonuses');
  });
  it('a level-up spell the sheet already has still gets its link-or-add question', () => {
    render(ranger(2, { spells: [{ id: 's1', name: 'Light', lvl: 0 } as Character['spells'][number]] }), () => {});
    next(); next();
    tap(button('Fixed (6)'));
    next();
    tap([...document.querySelectorAll('.tile-pick')].find((b) => b.textContent === 'Elvish')!);
    walkTo('You already have');
    expect(document.body.textContent).toContain('You already have ‘Light’.');
    expect(document.querySelector('.wizard-line')?.textContent).toContain('Already on your sheet');
  });
  describe('the Weapon Mastery screen', () => {
    const w = (id: string, name: string, wrange: 'melee' | 'ranged', mastery: string) => ({ id: 'item/' + id, kind: 'item', name, src: 'srd', desc: '', cat: 'weapon', wcat: 'simple', wrange, mastery }) as Entry;
    const k = mergeCatalog([...entries.filter((e) => e.kind !== 'item'), w('sling', 'Sling', 'ranged', 'slow'), w('mace', 'Mace', 'melee', 'sap'), w('longsword', 'Longsword', 'melee', 'sap'), w('club', 'Club', 'melee', 'slow'),
      { id: 'rule/slow', kind: 'rule', cat: 'mastery', name: 'Slow', src: 'srd', desc: 'It is slower. Only once.' } as Entry, { id: 'rule/sap', kind: 'rule', cat: 'mastery', name: 'Sap', src: 'srd', desc: 'It is weaker.' } as Entry], null);
    let seen: string[] | undefined;
    const open = (p: { held?: string[]; owed?: number; mastery?: string[]; c?: Partial<Character> } = {}) => {
      const c = ranger(1, p.c), plan = levelPlan(c, { row: c.classes[0].id }, k, { flows: {}, spells: {} })!;
      const step: Step = { key: 'mastery@2', kind: 'mastery', title: 'Weapon Mastery', owed: p.owed ?? 1, held: p.held ?? [] };
      const screen: LevelScreenSpec = { kind: 'step', key: step.key, title: step.title, ready: false, step };
      function H() {
        const [a, setA] = useState<LevelAnswers>({ flows: {}, spells: {}, mastery: p.mastery ?? [] });
        seen = a.mastery;
        return <LevelScreen cat={k} c={withLevel(c, { row: c.classes[0].id }, k).c} plan={plan} screen={screen} answers={a} set={setA} />;
      }
      mount(<H />);
    };
    const heads = () => [...document.querySelectorAll('.block-title')].map((e) => e.textContent);
    const tiles = () => [...document.querySelectorAll('.tile-pick .tile-title')].map((e) => e.textContent);
    const tile = (t: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith(t))!;
    const grant = (target: string) => ({ id: 'g', kind: 'prof', cat: 'mastery', name: 'x', target, from: '' }) as Character['grants'][number];

    it('groups by range, sorted by name, with the mastery, its first sentence, and More only when there is more', () => {
      open();
      expect(heads()).toEqual(['Weapon Mastery · choose 1', 'Melee', 'Ranged']);
      expect(tiles()).toEqual(['Club', 'Longsword', 'Mace', 'Sling']);
      expect(tile('Club').textContent).toBe('ClubSlowIt is slower.');
      expect(tile('Club').parentElement!.textContent).toContain('More');
      expect(tile('Mace').parentElement!.textContent).not.toContain('More');
      expect(document.body.textContent).not.toContain('You already have');
    });
    it('names the owned kinds once, not the inventory item, and leaves them and an empty group out', () => {
      const avenger = { id: 'i', name: 'Holy Avenger (Longsword)', qty: 1, eq: true, cat: 'weapon', wcat: 'martial', base: 'item/longsword', mastery: 'sap' } as Character['inv'][number];
      open({ held: ['longsword', 'moon-blade', 'sling'], c: { inv: [avenger], grants: [grant('Longsword')] } });
      expect(document.body.textContent).toContain('You already have: Longsword (Sap), Moon Blade, Sling (Slow)');
      expect(heads()).toEqual(['Weapon Mastery · choose 1', 'Melee']);
      expect(tiles()).toEqual(['Club', 'Mace']);
    });
    it('says so when nothing is left', () => {
      open({ held: ['longsword', 'club', 'mace', 'sling'] });
      expect(heads()).toEqual(['Weapon Mastery']);
      expect(document.body.textContent).toContain('No other weapon can be chosen.');
    });
    it('asks for no more than is left', () => {
      open({ held: ['longsword', 'club', 'mace'], owed: 2 });
      expect(heads()[0]).toBe('Weapon Mastery · choose 1');
    });
    it('a pick that no longer fits takes no slot, and the next tap drops it', () => {
      open({ held: ['mace'], mastery: ['mace', 'gone'] });
      tap(tile('Club'));
      expect(seen).toEqual(['club']);
      tap(tile('Sling'));            // the one slot is taken
      expect(seen).toEqual(['club']);
      tap(tile('Club'));
      expect(seen).toEqual([]);
    });
  });
  it('the features screen shows the warnings of steps without a screen', () => {
    render(ranger(1, { abil: { ...blankCharacter().abil, cha: 14 } }), () => {});
    tap(button('+ Add a class'));
    tap([...document.querySelectorAll('button.pick-opt')].find((b) => b.textContent?.startsWith('Warlock'))!);
    next();
    expect(document.body.textContent).toContain('No multiclass proficiencies known');
  });
  it('ClassScreen shows a new class pick pressed, with the class list open', () => {
    mount(<ClassScreen c={ranger(1)} cat={cat} pick={{ cls: 'class/warlock' }} onPick={() => {}} />);
    expect([...document.querySelectorAll('button.pick-opt')].find((b) => b.textContent?.startsWith('Warlock'))?.getAttribute('aria-pressed')).toBe('true');
  });
  it('the HP screen reads the die of the row gaining the level, not another row at the same level', () => {
    const c = withClasses({ ...blankCharacter(), maxHp: 10, hp: 10 }, [{ name: 'Rogue', hd: 8, lvl: 3 }, { name: 'Fighter', hd: 10, lvl: 2 }]);
    const fighter = c.classes.find((r) => r.name === 'Fighter')!;
    const pick = { row: fighter.id };
    const plan = levelPlan(c, pick, null, { flows: {}, spells: {} })!;
    const screen: LevelScreenSpec = { kind: 'step', key: 'hp', title: 'Hit points', ready: false, step: plan.steps.find((s) => s.kind === 'hp')! };
    mount(<LevelScreen cat={null} c={withLevel(c, pick, null).c} plan={plan} screen={screen} answers={{ flows: {}, spells: {} }} set={() => {}} />);
    expect(button('Fixed (6)')).toBeTruthy();
  });
  it('offers a 2014 book’s subclass only when the character has the book on', () => {
    const sub = (name: string, src: 'srd' | 'tce') => ({ id: 'subclass/ranger/' + name.toLowerCase(), kind: 'subclass', name, src, desc: '', cls: 'ranger' }) as Entry;
    const bcat = mergeCatalog([...entries, feat('ranger', 'ranger-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=ranger' }] }), sub('Hunter', 'srd'), sub('Mothkeeper', 'tce')], null);
    const subclassScreen = (books?: Record<string, boolean>) => {
      render(withClass({ ...blankCharacter(), maxHp: 20, hp: 20, ...(books ? { books } : {}) }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 2 }), () => {}, bcat);
      next(); next();
      tap(button('Fixed (6)'));
      next();
      return document.body.textContent!;
    };
    const off = subclassScreen();
    expect(off).toContain('Hunter');
    expect(off).not.toContain('Mothkeeper');
    unmount();
    expect(subclassScreen({ tce: true })).toContain('Mothkeeper');
  });
});

describe('the level-up bar', () => {
  afterEach(() => { boom.on = false; });
  const missing = () => document.querySelector('.wizard-missing')?.textContent;
  const line = () => document.querySelector('.wizard-line')?.textContent;
  const ranger = (p: Partial<Character> = {}, lvl = 1) => withClass({ ...blankCharacter(), maxHp: 10, hp: 10, ...p }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl });
  const toSummary = () => {
    next(); next();
    tap(button('Fixed (6)'));
    for (let i = 0; i < 8 && !button('Finish'); i++) next();
  };
  it('several classes, none picked: one circle, Back and Next disabled, "Choose a class"', () => {
    render(withClasses(blankCharacter(), [{ name: 'Ranger', clsId: 'class/ranger' }, { name: 'Warlock', clsId: 'class/warlock' }]), () => {});
    expect(document.querySelectorAll('.stepper-btn')).toHaveLength(1);
    expect([button('Back'), button('Next')].map((b) => b!.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
    expect(missing()).toBe('Choose a class');
  });
  it('an unmet multiclass prerequisite is the reason, and "Do it anyway" stays in the content', () => {
    const c = ranger({ abil: { ...blankCharacter().abil, cha: 8, dex: 16, wis: 16 } });
    const strict = mergeCatalog([...entries.filter((e) => e.id !== 'class/warlock'), { ...cls('Warlock', 8), primary: 'cha' } as Entry], null);
    render(c, () => {}, strict);
    tap(button('+ Add a class'));
    tap([...document.querySelectorAll('button.pick-opt')].find((b) => b.textContent?.startsWith('Warlock')));
    expect(missing()).toContain('Needs ');
    expect(button('Next')!.getAttribute('aria-disabled')).toBe('true');
    tap(document.querySelector('.check input'));
    expect(missing()).toBe('');
    expect(button('Next')!.getAttribute('aria-disabled')).toBe('false');
  });
  it('a screen that isn’t ready gives its reason, once', () => {
    render(ranger(), () => {});
    next(); next();
    expect(missing()).toBeTruthy();
    expect(document.body.textContent!.split(missing()!)).toHaveLength(2);
  });
  it('the last screen has Finish in the place of Next', () => {
    render(ranger(), () => {});
    toSummary();
    expect(button('Next')).toBeUndefined();
    for (const t of ['Finish', 'Back', 'Close']) expect([...document.querySelectorAll('button')].filter((b) => b.textContent === t)).toHaveLength(1);
  });
  it('a level that can’t be applied: Finish is disabled and the error is the reason', () => {
    const onApply = vi.fn();
    render(ranger(), onApply);
    next(); next();
    tap(button('Fixed (6)'));
    boom.on = true;
    for (let i = 0; i < 8 && !button('Finish'); i++) next();
    expect(missing()).toBe('Boom');
    expect(document.body.textContent).toContain('This level can’t be applied.');
    later(); tap(button('Finish'));
    expect(onApply).not.toHaveBeenCalled();
  });
  it('the line holds the character’s name, the screen and the count', () => {
    render(ranger({ ch: { ...blankCharacter().ch, name: 'Ann' } }), () => {});
    expect(line()).toBe('Level up · Ann · Class');
    next();
    expect(line()).toMatch(/^Level up · Ann · .+ · 1 of \d$/);
    unmount();
    render(ranger({ ch: { ...blankCharacter().ch, name: '' } }), () => {});
    expect(line()).toBe('Level up · Class');
  });
  it('Close asks only once a question is answered', () => {
    const onClose = vi.fn();
    mount(<LevelUpWizard c={ranger()} cat={cat} onApply={() => {}} onClose={onClose} />);
    tap(button('Close'));
    expect(onClose).toHaveBeenCalledOnce();
    next(); next();
    tap(button('Fixed (6)'));
    tap(button('Close'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain('Discard this level-up?');
    tap(button('Discard'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
  it('loading, a failed load and level 20 show only the title and Close; "Level up without it" shows the steps', () => {
    const only = () => { expect(document.querySelector('.stepper')).toBeNull(); expect(button('Next')).toBeUndefined(); expect(button('Close')).toBeTruthy(); expect(document.querySelector('.wizard-bar')!.textContent).toContain('Level up'); };
    loadState.current = { status: 'loading' } satisfies CatalogState;
    mount(<LevelUpWizard c={ranger()} onApply={() => {}} onClose={() => {}} />);
    only(); unmount();
    render(ranger({}, 20), () => {});
    only(); unmount();
    render(ranger(), () => {}, null);
    only();
    tap(button('Level up without it'));
    expect(document.querySelector('.stepper')).toBeTruthy();
    expect(button('Next')).toBeTruthy();
  });
});

describe('SpellScreen', () => {
  const spell = (n: string, lvl: number, classes = 'cleric'): Entry => ({ id: 'spell/' + n, kind: 'spell', name: n, src: 'srd', desc: '', lvl, school: 'Evocation', time: 'Action', range: 'Self', classes } as Entry);
  const scat = mergeCatalog([...entries, spell('light', 0), spell('bless', 1), spell('cure', 1), spell('verse', 1, 'bard'), spell('aid', 2)], null);
  const show = (kind: 'cantrips' | 'prepare', over: Partial<Step> = {}, spells: Record<string, string[]> = {}) => {
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 }), plan = levelPlan(c, { row: c.classes[0].id }, scat, { flows: {}, spells: {} })!;
    const step: Step = { key: kind + ':x', kind, title: 'Cleric ' + kind, owed: 2, list: 'cleric', maxLvl: kind === 'cantrips' ? 0 : 1, source: 'From the Cleric table at Cleric level 1.', ...over };
    const screen: LevelScreenSpec = { kind: 'step', key: step.key, title: step.title, ready: false, step };
    function H() {
      const [a, setA] = useState<LevelAnswers>({ flows: {}, spells });
      return <LevelScreen cat={scat} c={c} plan={plan} screen={screen} answers={a} set={setA} />;
    }
    mount(<H />);
  };
  const tabs = () => [...document.querySelectorAll('[role="tab"]')].map((h) => h.textContent);
  it('shows the source line, and a tab per level with the chosen count; tiles start with their level', () => {
    show('prepare');
    expect(document.body.textContent).toContain('From the Cleric table at Cleric level 1.');
    expect(tabs()).toEqual([]);
    unmount();
    show('prepare', { maxLvl: 2 });
    expect(tabs()).toEqual(['Level 1', 'Level 2']);
    tap(document.querySelector('[role="tab"]'));
    tap([...document.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith('bless'))!);
    expect(tabs()).toEqual(['Level 1 · 1 ✓', 'Level 2']);
    expect([...document.querySelectorAll('.tile-pick .small')][0].textContent!.startsWith('Level 1')).toBe(true);
  });
  it('a spell another step of the level gives is struck through and can’t be tapped in, only out', () => {
    const gcat = mergeCatalog([...entries, spell('bless', 1), spell('cure', 1), feat('ranger', 'gift', 2, { name: 'Gift', grants: [{ id: 'g1', kind: 'spell', name: 'bless', spell: 'spell/bless' }] })], null);
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 });
    const step: Step = { key: 'prepare:x', kind: 'prepare', title: 'Cleric prepare', owed: 1, list: 'cleric', maxLvl: 1 };
    const open = (spells: Record<string, string[]>) => {
      const ans: LevelAnswers = { flows: {}, spells }, plan = levelPlan(c, { row: c.classes[0].id }, gcat, ans)!;
      function H() {
        const [a, setA] = useState(ans);
        return <LevelScreen cat={gcat} c={c} plan={{ ...plan, steps: [...plan.steps, step] }} screen={{ kind: 'step', key: step.key, title: step.title, ready: false, step }} answers={a} set={setA} />;
      }
      mount(<H />);
      return () => [...document.querySelectorAll('.tile-pick')].find((b) => b.querySelector('.tile-title')?.textContent === 'bless')!;
    };
    const bless = open({});
    expect(bless().getAttribute('aria-disabled')).toBe('true');
    expect(bless().textContent).toContain('From Gift');
    expect(bless().getAttribute('aria-label')).toBe('bless, From Gift');
    tap(bless());
    expect(bless().getAttribute('aria-pressed')).toBe('false');
    unmount();
    const chosen = open({ 'prepare:x': ['spell/bless'] });
    expect(chosen().getAttribute('aria-pressed')).toBe('true');
    tap(chosen());
    expect(chosen().getAttribute('aria-pressed')).toBe('false');
  });
  it('cantrips have no tab and read Cantrip', () => {
    show('cantrips');
    expect(tabs()).toEqual([]);
    expect([...document.querySelectorAll('.tile-pick .small')][0].textContent!.startsWith('Cantrip')).toBe(true);
  });
  const tile = (n: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith(n));
  const pickList = (v: string) => act(() => {
    const sel = label('Spell list') as HTMLSelectElement;
    sel.value = v;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  it('a Spell list selector changes the spells shown and keeps the picks of every list', () => {
    show('prepare', { list: 'bard', lists: ['bard', 'cleric'], owed: 2 });
    expect([!!tile('verse'), !!tile('bless')]).toEqual([true, false]);
    tap(tile('verse'));
    pickList('cleric');
    expect([!!tile('verse'), !!tile('bless')]).toEqual([false, true]);
    tap(tile('bless'));
    expect(document.body.textContent).toContain('2 of 2 chosen');
    pickList('bard');
    expect(tile('verse')!.getAttribute('aria-pressed')).toBe('true');
  });
  it('a pick the step no longer offers neither counts nor holds a slot', () => {
    show('prepare', { list: 'bard', owed: 1 }, { 'prepare:x': ['spell/bless'] });   // bless is Cleric-only: its subclass answer changed
    expect(document.body.textContent).toContain('0 of 1 chosen');
    tap(tile('verse'));
    expect(tile('verse')!.getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).toContain('1 of 1 chosen');
  });
});

describe('a Bard 9 → 10 picks a Cleric spell (SRD 5.2.1 Magical Secrets)', () => {
  it('the spell lands tied to the Bard row with the Bard casting ability', () => {
    const scat = mergeCatalog(srdEntries, null), hp: LevelAnswers = { flows: {}, spells: {}, hp: { mode: 'fixed', val: 5 } };
    const start = { ...emptyCharacter(), abil: { ...emptyCharacter().abil, cha: 16 } };
    let c = applyLevel(start, levelPlan(start, { cls: 'class/bard' }, scat, hp)!, hp, scat).c;
    while (c.classes[0].lvl < 9) c = applyLevel(c, levelPlan(c, { row: c.classes[0].id }, scat, hp)!, hp, scat).c;
    const onApply = vi.fn();
    render(c, onApply, scat);
    const tiles = () => [...document.querySelectorAll('.tile-pick')];
    for (let i = 0; i < 20 && !button('Finish'); i++) {
      const fixed = [...document.querySelectorAll('button.pick-opt')].find((b) => b.textContent?.startsWith('Fixed'));
      if (fixed) tap(fixed);
      const sel = document.querySelector('[aria-label="Spell list"]') as HTMLSelectElement | null;
      if (sel) {
        act(() => { sel.value = 'cleric'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
        tap([...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent?.startsWith('Level 2')));
        tap(tiles().find((b) => b.textContent?.startsWith('Spiritual Weapon')));
      } else if (document.body.textContent?.includes(' chosen.')) {
        for (const t of tiles()) if (button('Next')?.getAttribute('aria-disabled') === 'true' && t.getAttribute('aria-pressed') !== 'true') tap(t);
      }
      next();
    }
    later();
    tap(button('Finish'));
    const out: Character = onApply.mock.calls[0][0], sw = out.spells.find((s) => s.cid === 'spell/spiritual-weapon');
    expect(sw?.cls).toBe(out.classes[0].id);
    expect(sw?.castAb).toBe('cha');
    expect(out.classes[0].lvl).toBe(10);
  });
});

describe('AsiScreen groups', () => {
  const ft = (n: string, prereq?: string): Entry => ({ id: 'feat/' + n, kind: 'feat', name: n, src: 'srd', desc: '', cat: 'general', ...(prereq ? { prereq } : {}) } as Entry);
  const asi = feat('ranger', 'asi', 4, { grants: [{ kind: 'choice', id: 'feat', name: 'Feat', pick: 1, pool: 'feat:cat=general' }] });
  const acat = mergeCatalog([cls('Ranger', 10), asi, ft('zeta'), ft('alpha'), ft('strong', 'str>=19'), ft('held'), ft('mighty', 'str>=19')], null);
  const show = (p: Partial<Character> = {}) => {
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10, ...p }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 3 });
    const plan = levelPlan(c, { row: c.classes[0].id }, acat, { flows: {}, spells: {} })!;
    const step = { key: 'asi@4', kind: 'asi' as const, title: 'Ability Score Improvement', entry: asi };
    mount(<LevelScreen cat={acat} c={c} plan={plan} screen={{ kind: 'step', key: step.key, title: step.title, ready: false, step }} answers={{ flows: {}, spells: {} }} set={() => {}} />);
  };
  const groups = () => [...document.querySelectorAll('h4.block-title')].map((h) => [h.textContent, [...h.parentElement!.querySelectorAll('.tile-title')].map((t) => t.textContent)]);
  it('available, needs a prerequisite, already on your sheet; held and unmet goes last; sorted', () => {
    show({ feats: [{ id: 'h', g: 'feat', name: 'held', desc: '', cid: 'feat/held' }, { id: 'm', g: 'feat', name: 'mighty', desc: '', cid: 'feat/mighty' }] });
    expect(groups()).toEqual([['Available', ['alpha', 'zeta']], ['Needs a prerequisite', ['strong']], ['Already on your sheet', ['held', 'mighty']]]);
  });
  it('an empty group has no heading', () => {
    show();
    expect(groups().map((g) => g[0])).toEqual(['Available', 'Needs a prerequisite']);
  });
});

describe('AsiScreen search and filter', () => {
  const up = (id: string, ab: string) => ({ id, kind: 'abil' as const, name: ab + ' +1', ab, val: '1', cap: 20 });
  const ft = (n: string, desc: string, grants: unknown[], prereq?: string) => ({ id: 'feat/' + n, kind: 'feat', name: n, src: 'srd', desc, cat: 'general', grants, ...(prereq ? { prereq } : {}) }) as Entry;
  const asi = feat('ranger', 'asi', 4, { grants: [{ kind: 'choice', id: 'feat', name: 'Feat', pick: 1, pool: 'feat:cat=general' }] });
  const fcat = mergeCatalog([cls('Ranger', 10), asi, ft('mimic', 'Copies voices.', [up('g', 'cha')]),
    ft('runner', 'Moves fast.', [{ kind: 'choice', id: 'c', name: 'C', pick: 1, options: [up('o1', 'str'), up('o2', 'dex')] }]), ft('strong', 'Lifts.', [up('g', 'str')], 'str>=19')], null);
  const show = (picked?: string) => {
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 3 });
    const plan = levelPlan(c, { row: c.classes[0].id }, fcat, { flows: {}, spells: {} })!;
    const step = { key: 'asi@4', kind: 'asi' as const, title: 'Ability Score Improvement', entry: asi };
    const answers: LevelAnswers = { flows: {}, spells: {}, ...(picked ? { asi: { feat: 'feat/' + picked, flow: {} } } : {}) };
    mount(<LevelScreen cat={fcat} c={c} plan={plan} screen={{ kind: 'step', key: step.key, title: step.title, ready: false, step }} answers={answers} set={() => {}} />);
  };
  const groups = () => [...document.querySelectorAll('h4.block-title')].map((h) => [h.textContent, [...h.parentElement!.querySelectorAll('.tile-title')].map((t) => t.textContent)]);
  const ALL = [['Available', ['mimic', 'runner']], ['Needs a prerequisite', ['strong']]];
  const none = () => document.body.textContent!.includes('No feat matches.');

  it('the search reads name and description, and hides an empty group', () => {
    show();
    expect(groups()).toEqual(ALL);
    type(label('Search the feats'), 'VOICES');
    expect(groups()).toEqual([['Available', ['mimic']]]);
  });
  it('an ability shows the feats that raise it; two need both', () => {
    show();
    tap(button('STR'));
    expect(groups()).toEqual([['Available', ['runner']], ['Needs a prerequisite', ['strong']]]);
    tap(button('DEX'));
    expect(groups()).toEqual([['Available', ['runner']]]);
  });
  it('no match: a message, and Clear shows all again', () => {
    show();
    tap(button('CHA')); tap(button('DEX'));
    expect([groups(), none()]).toEqual([[], true]);
    tap(button('Clear'));
    expect([groups(), none()]).toEqual([ALL, false]);
  });
  it('a picked feat that doesn’t match comes first in its own group', () => {
    show('runner');
    tap(button('CHA'));
    expect(groups()).toEqual([['Available', ['runner', 'mimic']]]);
  });
  it('a picked feat stays visible next to the no-match message, under its own heading', () => {
    show('strong');
    type(label('Search the feats'), 'zzz');
    expect([groups(), none(), !!button('Clear')]).toEqual([[['Needs a prerequisite', ['strong']]], true, true]);
  });
});

describe('swap a known option (the wizard)', () => {
  const swapCat = mergeCatalog([...entries.filter((e) => e.id !== 'feature/warlock/eldritch-invocations'),
    feat('warlock', 'eldritch-invocations', 1, { grants: [{ kind: 'choice', id: 'inv', name: 'Invocations', pick: 1, pickAt: '1:1,2:3', pool: 'feature:of=invocation', swapOn: 'level' }] })], null);
  const inv = (x: string) => 'feature/warlock/inv-' + x;
  const warlock2 = () => {
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Warlock', clsId: 'class/warlock', hd: 8, lvl: 2 });
    return addFromCatalog(c, swapCat, swapCat.byId.get('feature/warlock/eldritch-invocations')!, { picks: { inv: [inv('a'), inv('b'), inv('c')] }, counted: {}, links: {} });
  };
  const KEY = 'swap:feature/warlock/eldritch-invocations/inv@3';
  const hp = { mode: 'fixed' as const, val: 5 };
  const swapped = () => {
    const c = warlock2(), ans: LevelAnswers = { flows: {}, spells: {}, hp, swaps: { [KEY]: { out: inv('a'), in: inv('d') } } };
    return applyLevel(c, levelPlan(c, { row: c.classes[0].id }, swapCat, ans)!, ans, swapCat).c;
  };
  const tile = (name: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith(name))!;
  it('swap screen: pick one to replace and one new; Skip leaves it', () => {
    const c = warlock2(), plan = levelPlan(c, { row: c.classes[0].id }, swapCat, { flows: {}, spells: {} })!;
    const raised = withLevel(c, { row: c.classes[0].id }, swapCat).c;
    let seen: LevelAnswers = { flows: {}, spells: {} };
    function H() {
      const [a, setA] = useState<LevelAnswers>({ flows: {}, spells: {}, hp });
      seen = a;
      const screen = levelScreens(raised, plan, swapCat, a).find((x) => x.key === KEY)!;
      return <LevelScreen cat={swapCat} c={raised} plan={plan} screen={screen} answers={a} set={setA} />;
    }
    mount(<H />);
    expect(document.body.textContent).toContain('Replace');
    expect(tile('inv-d')).toBeUndefined();
    tap(tile('inv-a'));
    expect(seen.swaps?.[KEY]).toEqual({ out: inv('a'), in: '' });
    tap(tile('inv-d'));
    expect(seen.swaps?.[KEY]).toEqual({ out: inv('a'), in: inv('d') });
    tap(button('Skip'));
    expect(seen.swaps?.[KEY]).toBeUndefined();
  });
  it('undo prompt: after a swap level the button is disabled while the catalog loads, and confirm passes the loaded catalog', () => {
    const c = swapped();
    loadState.current = { status: 'loading' } satisfies CatalogState;
    const onConfirm = vi.fn();
    mount(<UndoLevelPrompt c={c} onConfirm={onConfirm} onCancel={() => {}} />);
    expect(button('Undo the level')!.getAttribute('aria-disabled')).toBe('true');
    expect(document.body.textContent).toContain('Loading the rules…');
    tap(button('Undo the level'));
    expect(onConfirm).not.toHaveBeenCalled();
    unmount();
    loadState.current = { status: 'ready', cat: swapCat } satisfies CatalogState;
    mount(<UndoLevelPrompt c={c} onConfirm={onConfirm} onCancel={() => {}} />);
    expect(button('Undo the level')!.getAttribute('aria-disabled')).toBeNull();
    tap(button('Undo the level'));
    expect(onConfirm).toHaveBeenCalledWith(swapCat);
  });
  it('undo prompt: after a swap level with the catalog failed, the lost line shows and undo still runs', () => {
    loadState.current = { status: 'error', retry: () => {} } satisfies CatalogState;
    const onConfirm = vi.fn();
    mount(<UndoLevelPrompt c={swapped()} onConfirm={onConfirm} onCancel={() => {}} />);
    expect(document.body.textContent).toContain('Inv A can’t be restored');
    tap(button('Undo the level'));
    expect(onConfirm).toHaveBeenCalledWith(null);
  });
  it('undo prompt: a level that replaced a spell waits for the catalog, one that only unlinked a spell doesn’t', () => {
    const base = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 2 });
    const after = (r: Partial<Respell>): Character => ({ ...base, levels: [{ base: true, n: 1, cls: 'c1', added: [], picks: {}, set: [] }, { n: 2, cls: 'c1', hp: { mode: 'fixed', val: 6, gain: 6 }, added: [], picks: {}, set: [], respells: [{ old: 'spell/sleep', new: 'spell/fear', oldId: 's1', ...r }] }] });
    loadState.current = { status: 'loading' } satisfies CatalogState;
    mount(<UndoLevelPrompt c={after({})} onConfirm={() => {}} onCancel={() => {}} />);
    expect(button('Undo the level')!.getAttribute('aria-disabled')).toBe('true');
    unmount();
    loadState.current = { status: 'error', retry: () => {} } satisfies CatalogState;
    mount(<UndoLevelPrompt c={after({})} onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.body.textContent).toContain('Sleep can’t be restored');
    unmount();
    loadState.asked = [];
    mount(<UndoLevelPrompt c={after({ linked: true })} onConfirm={() => {}} onCancel={() => {}} />);
    expect(loadState.asked).not.toContain(true);
    expect(button('Undo the level')!.getAttribute('aria-disabled')).toBeNull();
  });
  it('undo prompt without a swap never loads the catalog', () => {
    loadState.asked = [];
    const c = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 1 });
    const ans = { flows: {}, spells: {}, hp: { mode: 'fixed' as const, val: 6 } };
    const onConfirm = vi.fn();
    mount(<UndoLevelPrompt c={applyLevel(c, levelPlan(c, { row: c.classes[0].id }, cat, ans)!, ans, cat).c} onConfirm={onConfirm} onCancel={() => {}} />);
    expect(loadState.asked.every((a) => !a)).toBe(true);
    tap(button('Undo the level'));
    expect(onConfirm).toHaveBeenCalledWith(null);
  });
  // 1: nothing is left to undo afterwards; 2: the level below could be undone next.
  it.each([1, 2])('undo prompt: when another window has undone the level, it closes itself and unlocks the page (%i undoable)', (undoable) => {
    const ans = { flows: {}, spells: {}, hp: { mode: 'fixed' as const, val: 6 } }, gain = (x: Character) => applyLevel(x, levelPlan(x, { row: x.classes[0].id }, cat, ans)!, ans, cat).c;
    const base = withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Ranger', clsId: 'class/ranger', hd: 10, lvl: 4 });
    const c = undoable === 2 ? gain(base) : base, up = gain(c);
    const onCancel = vi.fn();
    function H() { const [x, setX] = useState(up); return <><button type="button" onClick={() => setX(c)}>Other window</button><UndoLevelPrompt c={x} onConfirm={() => {}} onCancel={onCancel} /></>; }
    mount(<H />);
    expect([!!label('Undo level'), document.body.style.position]).toEqual([true, 'fixed']);
    expect(onCancel).not.toHaveBeenCalled();
    tap(button('Other window'));
    expect([!!label('Undo level'), document.body.style.position]).toEqual([false, '']);
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('a hex pick asked right after the hex (the wizard)', () => {
  const spell = (n: string, lvl: number): Entry => ({ id: 'spell/' + n.toLowerCase(), kind: 'spell', name: n, src: 'srd', desc: '', lvl, school: 'Abjuration', time: 'Action', range: 'Self', classes: 'warlock' }) as Entry;
  const hex = (s: string, name: string, pool: string): FeatureEntry => feat('warlock', s, 1, { name, desc: 'About ' + name + '.', of: 'hex', grants: [{ id: 'g1', kind: 'repick', name, pool, opens: pool.startsWith('skill') ? 'any' : 'long' }] });
  const slots = (srdEntries.find((e) => e.id === 'class/warlock') as ClassEntry).slots;
  const hcat = mergeCatalog([{ ...cls('Warlock', 8), slots }, spell('Buckler', 1), spell('Bulwark', 1), spell('Rampart', 2),
    feat('warlock', 'hexes', 1, { grants: [{ kind: 'choice', id: 'hex', name: 'Hexes', pick: 1, pickAt: '1:1,2:2', pool: 'feature:of=hex' }] }),
    hex('ward', 'Ward', 'spell:school=abjuration;lvl>=1;lvl<=slot-warlock'), hex('knack', 'Knack', 'skill:arcana|history'), hex('void', 'Void', 'spell:lvl=9'), hex('plain', 'Plain', 'skill:arcana')], null);
  const W = (x: string) => 'feature/warlock/' + x;
  const base = (lvl: number, first = 'plain') => withClass(addFromCatalog(withClass({ ...blankCharacter(), maxHp: 10, hp: 10 }, { name: 'Warlock', clsId: 'class/warlock', lvl: 1 }), hcat, hcat.byId.get(W('hexes'))!,
    { picks: { hex: [W(first)] }, counted: {}, links: {} }), { lvl });
  const tile = (n: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.querySelector('.tile-title')?.textContent === n)!;
  const off = () => button('Next')!.getAttribute('aria-disabled') === 'true';
  // Up to the hex step, with the hex picked and Next tapped: the hex's own screen.
  const toHex = (name: string, onApply: (n: Character) => void = () => {}) => {
    render(base(1), onApply, hcat);
    next();
    next();
    tap(button('Fixed (5)'));
    next();
    tap(tile(name));
    next();
  };
  it('a spell hex: a tap picks, a second one clears, Next needs an answer; Finish applies it', () => {
    const onApply = vi.fn();
    toHex('Ward', onApply);
    expect(document.querySelector('h3.block-title')!.textContent).toBe('Ward');
    expect([off(), document.querySelector('.wizard-missing')?.textContent]).toEqual([true, 'Choose one, or Choose later']);
    expect(tile('Buckler').textContent).toContain('Level 1 · Abjuration');   // the shared spell list's line
    tap(tile('Buckler'));
    expect([tile('Buckler').getAttribute('aria-pressed'), off()]).toEqual(['true', false]);
    tap(tile('Buckler'));
    expect([tile('Buckler').getAttribute('aria-pressed'), off()]).toEqual(['false', true]);
    tap(tile('Bulwark'));
    next();
    later();
    tap(button('Finish'));
    expect(onApply.mock.calls[0][0].spells).toMatchObject([{ name: 'Bulwark', always: true }]);
  });
  it('Choose later is pressed and lets Next go on', () => {
    toHex('Ward');
    expect(button('Choose later')!.getAttribute('aria-pressed')).toBe('false');
    tap(button('Choose later'));
    expect([button('Choose later')!.getAttribute('aria-pressed'), off()]).toEqual(['true', false]);
  });
  it('a skill hex shows plain tiles', () => {
    toHex('Knack');
    expect([...document.querySelectorAll('.tile-title')].map((t) => t.textContent)).toEqual(['Arcana', 'History']);
    tap(tile('Arcana'));
    expect(off()).toBe(false);
  });
  it('with no option it says so and doesn’t block', () => {
    toHex('Void');
    expect(document.body.textContent).toContain('No option qualifies.');
    expect(off()).toBe(false);
  });
  it('an option another step gives is struck through, and can’t be tapped in', () => {
    const seen = vi.fn();
    mount(<HexScreen cat={hcat} title="Knack" options={[{ value: 'arcana', label: 'Arcana' }]} taken={new Map([['arcana', 'Gift']])} onChange={seen} />);
    expect([tile('Arcana').getAttribute('aria-disabled'), tile('Arcana').textContent]).toEqual(['true', 'ArcanaFrom Gift']);
    tap(tile('Arcana'));
    expect(seen).not.toHaveBeenCalled();
  });
  it('going back and unpicking the hex drops its screen and its answer', () => {
    toHex('Ward');
    tap(tile('Buckler'));
    tap(button('Back'));
    tap(tile('Ward'));
    tap(tile('Knack'));
    next();
    expect(document.querySelector('h3.block-title')!.textContent).toBe('Knack');
    tap(button('Back'));
    tap(tile('Knack'));
    tap(tile('Ward'));
    next();
    expect(tile('Buckler').getAttribute('aria-pressed')).toBe('false');
  });
  it('the undo prompt waits for the catalog with a high pick, and shows what it clears; a failed load still undoes', () => {
    const c0 = base(2, 'ward'), ans: LevelAnswers = { flows: {}, spells: {}, hp: { mode: 'fixed', val: 5 } };
    const up = applyLevel(c0, levelPlan(c0, { row: 'c1' }, hcat, ans)!, ans, hcat).c, c = applyRepick(up, hcat, repicksOf(up)[0], 'spell/rampart');
    const onConfirm = vi.fn(), show = () => mount(<UndoLevelPrompt c={c} onConfirm={onConfirm} onCancel={() => {}} />);
    loadState.current = { status: 'loading' } satisfies CatalogState;
    show();
    expect(button('Undo the level')!.getAttribute('aria-disabled')).toBe('true');
    unmount();
    loadState.current = { status: 'ready', cat: hcat } satisfies CatalogState;
    show();
    expect(document.body.textContent).toContain('Rampart goes: too high for Ward now. Choose another');
    unmount();
    loadState.current = { status: 'error', retry: () => {} } satisfies CatalogState;
    show();
    expect(document.body.textContent).toContain('Ward’s pick wasn’t checked: the rules couldn’t be loaded');
    tap(button('Undo the level'));
    expect(onConfirm).toHaveBeenCalledWith(null);
  });
});
