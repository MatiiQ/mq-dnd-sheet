import { describe, expect, it } from 'vitest';
import { addFromCatalog, spellFromEntry } from './catalog/copy';
import { mergeCatalog } from './catalog/merge';
import type { ClassEntry, Entry, FeatureEntry, SpellEntry } from './catalog/schema';
import srdEntries from './data/srd/index';
import { blankCharacter } from './defaults';
import { applyLevel, finishBlock, hasAnswers, levelPlan, levelScreens, takenSpells, undoLevel, undoPreview, withLevel, type LevelAnswers } from './levelup';
import { ownFreeCasts, removeRef, setConc, setOwnFreeCast } from './logic';
import { migrate } from './migrate';
import { respellNotes, respellOptions } from './respell';
import { withClass, withClasses } from './test-fixtures';
import type { Character, ClassRow, Spell } from './types';

// Invented entries shaped like the ones the book pack brings.
const feature = (id: string, lvl: number, grants: FeatureEntry['grants'], p: Partial<FeatureEntry> = {}): FeatureEntry => {
  const [, cls, ...rest] = id.split('/');
  return { id, kind: 'feature', name: rest.at(-1)!.replace(/-/g, ' '), src: 'srd', desc: '', cls, ...(rest.length > 1 ? { sub: rest[0] } : {}), lvl, grants, ...p };
};
const EK = 'feature/fighter/eldritch-knight/spellcasting', SCHOLAR = 'feature/cleric/scholar';
const extra: Entry[] = [
  { id: 'subclass/fighter/eldritch-knight', kind: 'subclass', name: 'Eldritch Knight', src: 'srd', desc: '', cls: 'fighter' },
  feature(EK, 3, [{ id: 'g1', kind: 'casting', name: 'Spellcasting', ab: 'int', list: 'wizard', cantrips: '3:2,10:3', prepared: '3:3,4:4,7:5', s1: '3:2,4:3,7:4', s2: '7:2' }], { replaces: 'cantrip,spell' }),
  feature(SCHOLAR, 20, [{ kind: 'choice', id: 'can', name: 'Cantrips', pick: 2, pool: 'spell:list=wizard;lvl=0', replaceOn: 'class', classCantrip: true },
    { id: 'g1', kind: 'spell', name: 'Cantrips', spell: '$can', castAb: 'wis' }]),
  { id: 'feat/connoisseur', kind: 'feat', name: 'Connoisseur', src: 'srd', desc: '', cat: 'general', grants: [
    { kind: 'choice', id: 's1', name: 'Level 1 spell', pick: 1, pool: 'spell:list=cleric|druid|wizard;lvl=1', replaceOn: 'level', listOf: 'feat/magic-initiate' },
    { id: 'g1', kind: 'spell', name: 'Level 1 spell', spell: '$s1', always: true }] },
  feature('feature/sorcerer/devout', 20, [{ id: 'g1', kind: 'lists', name: 'Cleric spells', target: 'sorcerer', list: 'cleric' }]),
  feature('feature/wizard/crone', 1, [{ id: 'g1', kind: 'prepLimit', name: 'Prepared', val: '3' }]),
  { id: 'spell/oddity', kind: 'spell', name: 'Oddity', src: 'srd', desc: '', lvl: 1, school: 'x', classes: '', time: 'Action', range: 'Self', comp: '', dur: '', conc: false, ritual: false, fx: 'other' }
];
const k = mergeCatalog([...srdEntries, ...extra], null);

// As in levelup.test.ts, which doesn't export them.
const A = (p: Partial<LevelAnswers> = {}): LevelAnswers => ({ flows: {}, spells: {}, ...p });
const fixed = (p: Partial<LevelAnswers> = {}) => A({ hp: { mode: 'fixed', val: 5 }, ...p });
const row = (p: Partial<ClassRow>) => withClass({ ...blankCharacter(), usePrep: true }, { id: 'c1', name: 'Bard', clsId: 'class/bard', lvl: 4, castAb: 'cha', prep: 7, ...p });
const rowsOf = (...rs: Partial<ClassRow>[]) => withClasses({ ...blankCharacter(), usePrep: true }, rs);
const know = (c: Character, id: string, p: Partial<Spell> = {}): Character => ({ ...c, spells: [...c.spells, { id: 's-' + id, ...spellFromEntry(k.byId.get('spell/' + id) as SpellEntry), ...p }] });
const plan = (c: Character, ans = A(), r = 'c1') => levelPlan(c, { row: r }, k, ans)!;
const rows = (c: Character, ans = A(), r = 'c1') => plan(c, ans, r).steps.find((s) => s.kind === 'respell')?.rows ?? [];
const opts = (c: Character, key: string, ans = A(), r = 'c1') => {
  const all = rows(c, ans, r), at = all.find((x) => x.key === key);
  return at ? respellOptions(k, withLevel(c, { row: r }).c, all, at, ans.respells ?? {}) : { out: [], in: [] };
};
const outs = (...a: Parameters<typeof opts>) => opts(...a).out.map((s) => s.name);
const ins = (...a: Parameters<typeof opts>) => opts(...a).in.map((e) => e.name);
const keys = (...a: Parameters<typeof rows>) => rows(...a).map((r) => r.key);
const S = 'class:class/bard/spell', C = 'class:class/bard/cantrip';
const bard4 = know(know(row({}), 'sleep', { cls: 'c1', castAb: 'cha' }), 'light', { cls: 'c1' });   // the level gained is 5
const picksOf = (picks: Record<string, string[]>) => ({ picks, counted: {}, links: {} });
const give = (c: Character, id: string, picks: Record<string, string[]> = {}, fid?: string) => addFromCatalog(c, k, k.byId.get(id)!, picksOf(picks), fid);
const mi = (c: Character, list: string, cantrips: string[], spell1: string, fid = 'mi') =>
  give(c, 'feat/magic-initiate', { list: [list], cantrips: cantrips.map((x) => 'spell/' + x), spell1: ['spell/' + spell1], ab: ['int'] }, fid);
const swap = (key: string, out: string, into = '') => A({ respells: { [key]: { out: 'spell/' + out, in: into && 'spell/' + into } } });
const cleric = (p: Partial<ClassRow> = {}) => row({ name: 'Cleric', clsId: 'class/cleric', castAb: 'wis', ...p });
const LORE = 'feature/bard/college-of-lore/magical-discoveries', MI1 = 'feature:feat/magic-initiate#1';
const lore = (...md: string[]) => give(row({ lvl: 6, sub: 'College of Lore', subId: 'subclass/bard/college-of-lore' }), LORE, { md: md.map((x) => 'spell/' + x) }, 'md');

describe('replacing spells: which rows', () => {
  it('a Bard has a spell and a cantrip row, on one step after the cantrip and prepare steps', () => {
    const p = plan(bard4), kinds = p.steps.map((s) => s.kind), step = p.steps.find((s) => s.kind === 'respell')!;
    expect(step).toMatchObject({ key: 'respell@5', title: 'Replace spells' });
    expect(step.rows!.map((r) => [r.key, r.title])).toEqual([[S, 'Bard spell'], [C, 'Bard cantrip']]);
    expect(kinds.indexOf('respell')).toBe(Math.max(kinds.lastIndexOf('cantrips'), kinds.lastIndexOf('prepare')) + 1);
  });
  it('a Cleric and a Druid replace only a cantrip; a Wizard, a Paladin and a Ranger nothing', () => {
    const of = (name: string, cantrip: string, spell: string) => {
      const c = row({ name, clsId: 'class/' + name.toLowerCase() });
      return keys(know(know(c, cantrip, { cls: 'c1' }), spell, { cls: 'c1' }));
    };
    expect(of('Cleric', 'light', 'bless')).toEqual(['class:class/cleric/cantrip']);
    expect(of('Druid', 'guidance', 'entangle')).toEqual(['class:class/druid/cantrip']);
    expect([of('Wizard', 'light', 'shield'), of('Paladin', 'light', 'bless'), of('Ranger', 'guidance', 'entangle')]).toEqual([[], [], []]);
  });
  it('no class row on the first level with the spellcasting', () => {
    const multi = know(rowsOf({ name: 'Fighter', clsId: 'class/fighter', lvl: 5 }), 'sleep');
    const bard1 = levelPlan(multi, { cls: 'class/bard' }, k, A())!;
    expect(bard1.steps.some((s) => s.kind === 'respell')).toBe(false);
    const fighter = (lvl: number) => know(know(row({ name: 'Fighter', clsId: 'class/fighter', lvl, castAb: undefined, prep: 0 }), 'shield'), 'light');
    expect(keys(fighter(2), A({ sub: 'subclass/fighter/eldritch-knight' }))).toEqual([]);
    const ek = give({ ...fighter(3), classes: [{ ...fighter(3).classes[0], sub: 'Eldritch Knight', subId: 'subclass/fighter/eldritch-knight', castAb: 'int', prep: 3 }] }, EK);
    expect(rows(ek).map((r) => r.title)).toEqual(['Eldritch Knight spell', 'Eldritch Knight cantrip']);
  });
  it('a row with nothing to replace, or nothing to take its place, is not listed', () => {
    expect(keys(know(row({}), 'light', { cls: 'c1' }))).toEqual([C]);
    expect(keys(row({}))).toEqual([]);
    const poor = mergeCatalog([...srdEntries.filter((e) => e.kind !== 'spell' || e.id === 'spell/light'), ...extra], null);
    expect(levelPlan(know(row({}), 'light', { cls: 'c1' }), { row: 'c1' }, poor, A())!.steps.some((s) => s.kind === 'respell')).toBe(false);
  });
  it('older book data without the rule gives no row', () => {
    const old = mergeCatalog(srdEntries.map((e) => (e.id === 'class/bard' ? { ...e, replaces: undefined } as ClassEntry : e)), null);
    expect(levelPlan(bard4, { row: 'c1' }, old, A())!.steps.some((s) => s.kind === 'respell')).toBe(false);
  });
  it('respell: false and a missing catalog give no step', () => {
    for (const p of [levelPlan(bard4, { row: 'c1' }, k, A(), { respell: false }), levelPlan(bard4, { row: 'c1' }, null, A())]) expect(p!.steps.some((s) => s.kind === 'respell')).toBe(false);
  });
});

describe('replacing spells: what a class row offers to replace', () => {
  it('leaves out always-prepared, given, typed and hand-sourced spells', () => {
    let c = know(bard4, 'charm-person', { always: true });
    c = know(c, 'bane', { from: 'feature:gone' });
    c = know(c, 'identify', { from: 'item:gone' });
    c = know(c, 'heroism', { cid: undefined });
    for (const [id, srcKind] of [['thunderwave', 'feat'], ['silent-image', 'species'], ['longstrider', 'background'], ['feather-fall', 'item']] as const) c = know(c, id, { srcKind });
    expect(outs(c, S)).toEqual(['Sleep']);
  });
  it('leaves out a class spell a feature links, on the sheet or on this level', () => {
    const linked = know(row({}), 'light', { cls: 'c1', from: 'feature:mi', linked: true });
    expect(keys(linked)).toEqual([]);
    const c = { ...bard4, classes: [{ ...bard4.classes[0], lvl: 3 }] };
    const flow = { '': picksOf({ list: ['cleric'], cantrips: ['spell/light', 'spell/guidance'], spell1: ['spell/bless'], ab: ['wis'] }) };
    expect(outs(c, C)).toEqual(['Light']);
    expect(outs(c, C, A({ asi: { feat: 'feat/magic-initiate', flow } }))).toEqual([]);
    // Added as a second one, the class's own stays replaceable.
    const second = { '': { ...flow[''], links: { 'g1-0': 'new' as const } } };
    expect(outs(c, C, A({ asi: { feat: 'feat/magic-initiate', flow: second } }))).toEqual(['Light']);
  });
  it('leaves out a spell this level’s subclass makes always prepared', () => {
    const c = know(row({ name: 'Sorcerer', clsId: 'class/sorcerer', lvl: 2 }), 'command', { cls: 'c1' });
    const more = know(c, 'shield', { cls: 'c1' });
    const key = 'class:class/sorcerer/spell';
    expect(outs(more, key)).toEqual(['Command', 'Shield']);
    expect(outs(more, key, A({ sub: 'subclass/sorcerer/draconic-sorcery' }))).toEqual(['Shield']);
  });
  it('leaves out a cantrip that another option names, on the sheet or picked now', () => {
    const w = (lvl: number) => know(know(row({ name: 'Warlock', clsId: 'class/warlock', lvl }), 'eldritch-blast', { cls: 'c1' }), 'chill-touch', { cls: 'c1' });
    const key = 'class:class/warlock/cantrip';
    expect(outs(give(w(4), 'feature/warlock/agonizing-blast', { cantrip: ['spell/eldritch-blast'] }), key)).toEqual(['Chill Touch']);
    expect(outs(give(w(4), 'feature/warlock/repelling-blast'), key)).toEqual(['Chill Touch', 'Eldritch Blast']);
    const inv = give(w(4), 'feature/warlock/eldritch-invocations', { inv: ['feature/warlock/armor-of-shadows', 'feature/warlock/fiendish-vigor', 'feature/warlock/mask-of-many-faces'] });
    const step = plan(inv).steps.find((s) => s.kind === 'grow' || s.kind === 'choice')!;
    const flows = { [step.key]: { '': picksOf({ inv: ['feature/warlock/agonizing-blast'] }), '>feature/warlock/agonizing-blast': picksOf({ cantrip: ['spell/chill-touch'] }) } };
    expect(outs(inv, key, A({ flows }))).toEqual(['Eldritch Blast']);
  });
  it('offers a cantrip that counts among the class’s, from Thaumaturge, Magical Discoveries and the like', () => {
    const key = 'class:class/cleric/cantrip';
    const thaum = give(know(cleric(), 'guidance', { cls: 'c1' }), 'feature/cleric/divine-order', { order: ['o3'], cantrip: ['spell/sacred-flame'] });
    expect(outs(thaum, key)).toEqual(['Guidance', 'Sacred Flame']);
    expect(outs(give(cleric(), SCHOLAR, { can: ['spell/fire-bolt', 'spell/light'] }), key)).toEqual(['Fire Bolt', 'Light']);
    const c = lore('fire-bolt', 'bless');
    expect(c.spells.map((s) => s.always)).toEqual([true, true]);
    expect(outs(c, C)).toEqual(['Fire Bolt']);
    expect(outs(know(c, 'sleep', { cls: 'c1' }), S)).toEqual(['Sleep']);
    expect(outs({ ...c, spells: c.spells.map((s) => ({ ...s, linked: true as const })) }, C)).toEqual([]);
  });
  it('an untied spell belongs to every class that has it on its lists', () => {
    const two = know(rowsOf({ name: 'Bard', clsId: 'class/bard', lvl: 4, castAb: 'cha', prep: 7 }, { name: 'Sorcerer', clsId: 'class/sorcerer', lvl: 4, castAb: 'cha', prep: 7 }), 'sleep');
    expect(outs(two, S)).toEqual(['Sleep']);
    expect(outs(two, 'class:class/sorcerer/spell', A(), 'c2')).toEqual(['Sleep']);
    const tied = know(two, 'charm-person', { cls: 'c2' });
    expect(outs(tied, S)).toEqual(['Sleep']);
    expect(outs(tied, 'class:class/sorcerer/spell', A(), 'c2')).toEqual(['Charm Person', 'Sleep']);
  });
  it('an untied Wizard spell is offered to the Eldritch Knight too', () => {
    const c = give(know(rowsOf({ name: 'Fighter', clsId: 'class/fighter', lvl: 4, castAb: 'int', prep: 4, sub: 'Eldritch Knight', subId: 'subclass/fighter/eldritch-knight' },
      { name: 'Wizard', clsId: 'class/wizard', lvl: 2, castAb: 'int', prep: 5 }), 'shield'), EK);
    expect(outs(c, 'class:class/fighter/spell')).toEqual(['Shield']);
  });
  it('an untied spell on no class’s list belongs to the first casting class', () => {
    const c = know(rowsOf({ name: 'Bard', clsId: 'class/bard', lvl: 4, castAb: 'cha', prep: 7 }, { name: 'Sorcerer', clsId: 'class/sorcerer', lvl: 4, castAb: 'cha', prep: 7 }), 'oddity');
    expect(outs(c, S)).toEqual(['Oddity']);
    expect(keys(c, A(), 'c2')).toEqual([]);
  });
});

describe('replacing spells: what a class row offers instead', () => {
  it('the class’s list up to its highest level, without what is on the sheet', () => {
    const got = ins(bard4, S, swap(S, 'sleep'));
    expect(got).toEqual(expect.arrayContaining(['Invisibility', 'Fear']));
    for (const no of ['Fireball', 'Sleep', 'Light', 'Polymorph']) expect(got).not.toContain(no);
    expect(new Set(opts(bard4, S).in.map((e) => e.lvl))).toEqual(new Set([1, 2, 3]));
    expect(opts(bard4, C).in.every((e) => e.lvl === 0 && e.classes.includes('bard'))).toBe(true);
    expect(ins(bard4, C)).not.toContain('Light');
  });
  it('Magical Secrets adds lists for spells only, another feature’s list for both', () => {
    const b9 = { ...bard4, classes: [{ ...bard4.classes[0], lvl: 9 }] };   // 10 brings Magical Secrets
    expect(ins(b9, S)).toContain('Fireball');
    expect(ins(b9, C)).not.toContain('Fire Bolt');
    const s = give(know(know(row({ name: 'Sorcerer', clsId: 'class/sorcerer' }), 'shield', { cls: 'c1' }), 'light', { cls: 'c1' }), 'feature/sorcerer/devout');
    const now = { ...s, feats: s.feats.map((f) => ({ ...f, minLvl: undefined })) };
    expect(ins(now, 'class:class/sorcerer/spell')).toContain('Bless');
    expect(ins(now, 'class:class/sorcerer/cantrip')).toContain('Sacred Flame');
  });
  it('a Warlock’s highest level is the pact slot’s', () => {
    const c = know(row({ name: 'Warlock', clsId: 'class/warlock' }), 'hex', { cls: 'c1' });
    expect(Math.max(...opts(c, 'class:class/warlock/spell').in.map((e) => e.lvl))).toBe(3);
  });
});

describe('replacing spells: a feature’s rows', () => {
  it('two Magic Initiates have a row each, with their own spells and list', () => {
    const c = mi(mi(row({ name: 'Fighter', clsId: 'class/fighter', castAb: undefined, prep: 0 }), 'cleric', ['light', 'guidance'], 'bless', 'm1'), 'wizard', ['fire-bolt', 'mage-hand'], 'shield', 'm2');
    expect(rows(c).map((r) => [r.key, r.title])).toEqual([[MI1, 'Magic Initiate (Cleric)'], ['feature:feat/magic-initiate#2', 'Magic Initiate (Wizard)']]);
    expect(outs(c, MI1)).toEqual(['Bless', 'Guidance', 'Light']);
    const can = opts(c, MI1, swap(MI1, 'light')).in, one = opts(c, MI1, swap(MI1, 'bless')).in;
    expect(can.every((e) => e.lvl === 0 && e.classes.includes('cleric'))).toBe(true);
    expect(one.every((e) => e.lvl === 1 && e.classes.includes('cleric'))).toBe(true);
    expect([can.length > 0, one.some((e) => e.name === 'Cure Wounds'), one.some((e) => e.name === 'Shield')]).toEqual([true, true, false]);
  });
  it('an edited name: the lists that hold all of the feat’s spells, else no row', () => {
    const c = mi(row({}), 'cleric', ['guidance', 'resistance'], 'cure-wounds');
    const named = (n: string, spells = c.spells) => ({ ...c, spells, feats: c.feats.map((f) => ({ ...f, name: n })) });
    const got = ins(named('My feat'), MI1, swap(MI1, 'cure-wounds'));   // Cleric and Druid spells all
    expect(got).toEqual(expect.arrayContaining(['Bless', 'Entangle']));
    expect(got).not.toContain('Shield');
    const mixed = know({ ...c, spells: [] }, 'fire-bolt', { from: 'feature:mi' });
    expect(keys(named('My feat', know(mixed, 'bless', { from: 'feature:mi' }).spells))).toEqual([]);
  });
  it('a feat that shares Magic Initiate’s list takes every Magic Initiate’s, and needs one', () => {
    const base = give(row({}), 'feat/connoisseur', { s1: ['spell/identify'] }), key = 'feature:feat/connoisseur#1';
    expect(keys(base)).not.toContain(key);
    const both = mi(mi(base, 'cleric', ['light', 'guidance'], 'bless', 'm1'), 'druid', ['druidcraft', 'produce-flame'], 'entangle', 'm2');
    const got = ins(both, key, swap(key, 'identify'));
    expect(got).toEqual(expect.arrayContaining(['Command', 'Goodberry']));
    expect(got).not.toContain('Shield');
  });
  it('Magic Initiate on any class’s level, a class feature only on its class’s', () => {
    const c = (lvls: [string, number][]) => rowsOf(...lvls.map(([n, lvl]) => ({ name: n, clsId: 'class/' + n.toLowerCase(), lvl })));
    const w = mi(give(c([['Warlock', 11], ['Fighter', 1]]), 'feature/warlock/mystic-arcanum', { arc: ['spell/eyebite'] }), 'cleric', ['light', 'guidance'], 'bless');
    const ARC = 'feature:feature/warlock/mystic-arcanum#1';
    expect(keys(w, A(), 'c1')).toEqual([ARC, MI1]);
    expect(keys(w, A(), 'c2')).toEqual([MI1]);
    expect(new Set(opts(w, ARC, swap(ARC, 'eyebite')).in.map((e) => e.lvl))).toEqual(new Set([6]));
    const p = give(c([['Paladin', 2], ['Fighter', 1]]), 'feature/paladin/fighting-style', { how: ['blessed-warrior'], cantrips: ['spell/light', 'spell/guidance'] });
    expect([keys(p, A(), 'c1'), keys(p, A(), 'c2')]).toEqual([['feature:feature/paladin/fighting-style#1'], []]);
  });
  // "You can replace one of your arcanum spells" (SRD 5.2.1, Mystic Arcanum), however many levels gave one.
  it('Mystic Arcanum gained twice has one row, which keeps the level of the spell it replaces', () => {
    const w = give(give(rowsOf({ name: 'Warlock', clsId: 'class/warlock', lvl: 13 }), 'feature/warlock/mystic-arcanum', { arc: ['spell/eyebite'] }, 'ma6'), 'feature/warlock/mystic-arcanum', { arc: ['spell/etherealness'] }, 'ma7');
    const ARC = 'feature:feature/warlock/mystic-arcanum#1';
    expect(keys(w)).toEqual([ARC]);
    expect(outs(w, ARC)).toEqual(['Etherealness', 'Eyebite']);
    for (const [old, lvl] of [['eyebite', 6], ['etherealness', 7]] as const) expect(new Set(opts(w, ARC, swap(ARC, old)).in.map((e) => e.lvl))).toEqual(new Set([lvl]));
  });
  it('Magical Discoveries: its three lists up to the Bard’s slots, also for a Bard cantrip tied to it', () => {
    const c = lore('vicious-mockery', 'bless'), key = 'feature:' + LORE + '#1';
    expect(outs(c, key)).toEqual(['Bless', 'Vicious Mockery']);
    const got = opts(c, key, swap(key, 'vicious-mockery')).in;
    expect(got.map((e) => e.name)).toEqual(expect.arrayContaining(['Fire Bolt', 'Fireball', 'Entangle']));
    expect([Math.max(...got.map((e) => e.lvl)), got.some((e) => e.name === 'Dissonant Whispers')]).toEqual([4, false]);
  });
  it('a spell replaced in one row is not offered in another', () => {
    const c = lore('fire-bolt', 'bless'), key = 'feature:' + LORE + '#1';
    expect(outs(c, key, swap(C, 'fire-bolt', 'light'))).toEqual(['Bless']);
    expect(outs(c, C, swap(key, 'fire-bolt', 'light'))).toEqual([]);
  });
});

describe('replacing spells: readiness and clashes', () => {
  const at = (ans: LevelAnswers, c = bard4) => levelScreens(withLevel(c, { row: 'c1' }).c, plan(c, ans), k, ans, { summary: true, review: true });
  const ready = (ans: LevelAnswers, c = bard4) => at(ans, c).find((s) => s.key === 'respell@5')!;
  it('no answer is ready, half an answer is not', () => {
    expect(ready(fixed()).ready).toBe(true);
    expect(ready(fixed(swap(S, 'sleep'))).missing).toBe('Bard spell: choose the new spell');
    expect(ready(fixed(swap(S, 'sleep', 'invisibility')))).toMatchObject({ ready: true, kind: 'step' });
    expect(ready(fixed({ respells: { 'class:class/gone/spell': { out: 'spell/x', in: '' } } })).ready).toBe(true);   // a row no longer shown blocks nothing
  });
  it('an answer that no longer fits names the row and the spell', () => {
    expect(ready(fixed(swap(S, 'charm-person', 'invisibility')))).toMatchObject({ ready: false, missing: 'Bard spell: Charm Person can’t be replaced' });
    expect(ready(fixed(swap(S, 'sleep', 'fireball')))).toMatchObject({ ready: false, missing: 'Bard spell: Fireball can’t be picked' });
  });
  it('a spell the prepare step takes too: the row yields', () => {
    const prep = plan(bard4).steps.find((s) => s.kind === 'prepare')!.key;
    const ans = fixed({ ...swap(S, 'sleep', 'invisibility'), spells: { [prep]: ['spell/invisibility', 'spell/fear'] } });
    expect(ready(ans).missing).toBe('Bard spell: already gained on this level: Invisibility');
    expect(at(ans).find((s) => s.key === prep)!.ready).toBe(true);
    const c = withLevel(bard4, { row: 'c1' }).c, only = fixed(swap(S, 'sleep', 'invisibility'));
    expect(takenSpells(k, c, plan(bard4, only), only, prep).get('spell/invisibility')).toBe('Replace spells');
  });
  it('of two rows with one new spell the lower one yields', () => {
    const c = mi(bard4, 'wizard', ['fire-bolt', 'mage-hand'], 'shield');
    const ans = fixed({ respells: { [C]: { out: 'spell/light', in: 'spell/minor-illusion' }, [MI1]: { out: 'spell/fire-bolt', in: 'spell/minor-illusion' } } });
    expect(ready(ans, c).missing).toBe('Magic Initiate (Wizard): already gained on this level: Minor Illusion');
  });
  it('Finish says which earlier screen is in the way', () => {
    expect(finishBlock(at(fixed(swap(S, 'charm-person', 'invisibility'))).filter((s) => s.kind !== 'step' || s.step.kind !== 'prepare'))).toBe('Replace spells: Bard spell: Charm Person can’t be replaced');
    expect(finishBlock([{ kind: 'features', key: 'features', title: 'Features', ready: true }, { kind: 'summary', key: 'summary', title: 'Summary', ready: true }])).toBeUndefined();
  });
  it('a replacement is an answer', () => expect(hasAnswers(swap(S, 'sleep'))).toBe(true));
});

describe('replacing spells: applied and undone', () => {
  const swapped = (key: string, out: string, into: string) => fixed(swap(key, out, into));
  const go = (c: Character, ans: LevelAnswers, r = 'c1') => applyLevel(c, plan(c, ans, r), ans, k).c;
  const back = (c: Character) => undoLevel(c, k);
  const named = (c: Character, name: string) => c.spells.find((s) => s.name === name);
  const names = (c: Character) => c.spells.map((s) => s.name).sort();
  it('a class spell takes the old one’s place, and undo gives the old one back under its id', () => {
    const up = go(bard4, swapped(S, 'sleep', 'invisibility')), now = named(up, 'Invisibility')!;
    expect(up.spells.map((s) => s.name)).toEqual(['Invisibility', 'Light']);
    expect(now).toMatchObject({ cls: 'c1', castAb: 'cha', prep: true });
    expect(up.levels.at(-1)!.respells).toHaveLength(1);
    const un = back(up);
    expect(names(un)).toEqual(['Light', 'Sleep']);
    expect(un.spells.find((s) => s.id === 's-sleep')).toMatchObject({ cls: 'c1', castAb: 'cha', prep: true });
  });
  it('undo keeps what the player changed on the old spell, also after a reload', () => {
    const mine: Partial<Spell> = { desc: 'My own text', dmg: '9d9', range: '500 ft', parts: [{ label: 'Burst', fx: 'damage', dice: '1d6' }] };
    const c = { ...bard4, spells: bard4.spells.map((s) => (s.id === 's-sleep' ? { ...s, ...mine } : s)) };
    const up = go(c, swapped(S, 'sleep', 'invisibility'));
    for (const x of [up, migrate(JSON.parse(JSON.stringify(up)))]) expect(back(x).spells.find((s) => s.id === 's-sleep')).toEqual(c.spells.find((s) => s.id === 's-sleep'));
  });
  it('a level without a replacement records none', () => expect('respells' in go(bard4, fixed()).levels.at(-1)!).toBe(false));
  it('an untied spell: the new one is tied to the class, the old one comes back untied', () => {
    const up = go(know(row({}), 'sleep'), swapped(S, 'sleep', 'invisibility'));
    expect(named(up, 'Invisibility')).toMatchObject({ cls: 'c1', castAb: 'cha' });
    const own = go(know(row({}), 'sleep', { castAb: 'wis' }), swapped(S, 'sleep', 'invisibility'));
    expect(named(own, 'Invisibility')).toMatchObject({ cls: 'c1', castAb: 'wis' });
    expect('cls' in named(back(up), 'Sleep')!).toBe(false);
  });
  it('an unprepared spell is replaced by an unprepared one', () => {
    const up = go(know(row({}), 'sleep', { cls: 'c1', prep: false }), swapped(S, 'sleep', 'invisibility'));
    expect(named(up, 'Invisibility')!.prep).toBe(false);
    expect(named(back(up), 'Sleep')!.prep).toBe(false);
  });
  it('a Magical Discoveries cantrip replaced in the Bard’s row stays the feature’s, whose row offers it later', () => {
    const up = go(lore('fire-bolt', 'bless'), swapped(C, 'fire-bolt', 'vicious-mockery'));
    expect(named(up, 'Vicious Mockery')).toMatchObject({ from: 'feature:md', always: true });
    expect(outs(up, 'feature:' + LORE + '#1')).toContain('Vicious Mockery');
    expect(named(back(up), 'Fire Bolt')).toMatchObject({ from: 'feature:md', always: true });
  });
  it('a Thaumaturge and a scholar cantrip keep their feature, without always', () => {
    const key = 'class:class/cleric/cantrip';
    const thaum = go(give(cleric(), 'feature/cleric/divine-order', { order: ['o3'], cantrip: ['spell/sacred-flame'] }, 'order'), swapped(key, 'sacred-flame', 'thaumaturgy'));
    expect(named(thaum, 'Thaumaturgy')).toMatchObject({ from: 'feature:order' });
    expect(named(thaum, 'Thaumaturgy')!.always).toBeUndefined();
    const sch = go(give(cleric(), SCHOLAR, { can: ['spell/fire-bolt', 'spell/light'] }, 'sch'), swapped(key, 'fire-bolt', 'guidance'));
    expect(named(sch, 'Guidance')).toMatchObject({ from: 'feature:sch', castAb: 'wis' });
    expect(outs(sch, 'feature:' + SCHOLAR + '#1')).toEqual(['Guidance', 'Light']);
  });
  const casts = (c: Character) => c.res.filter((r) => r.from === 'feature:mi').map((r) => [r.name, r.count, c.spells.find((s) => s.id === r.casts)?.name]);
  const uses = (c: Character, count: number) => ({ ...c, res: c.res.map((r) => ({ ...r, count })) });
  it('Magic Initiate’s free cast moves to the new spell and back, with its uses', () => {
    const c = uses(mi(row({}), 'wizard', ['fire-bolt', 'mage-hand'], 'sleep'), 0);
    const up = go(c, swapped(MI1, 'sleep', 'shield'));
    expect(casts(up)).toEqual([['Shield (free cast)', 0, 'Shield']]);
    expect(named(up, 'Shield')).toMatchObject({ from: 'feature:mi', always: true, castAb: 'int' });
    expect(casts(back(uses(up, 1)))).toEqual([['Sleep (free cast)', 1, 'Sleep']]);
  });
  // A Wizard who knew Shield when Magic Initiate linked it.
  const linked = (prep = 5, over: Partial<Spell> = {}) => {
    const c = know(row({ name: 'Wizard', clsId: 'class/wizard', castAb: 'int', prep }), 'shield', { cls: 'c1', castAb: 'cha', ...over });
    const feat = k.byId.get('feat/magic-initiate')!;
    return addFromCatalog(c, k, feat, { picks: { list: ['wizard'], cantrips: ['spell/fire-bolt', 'spell/mage-hand'], spell1: ['spell/shield'], ab: ['int'] }, counted: {}, links: { g2: 's-shield' } }, 'mi');
  };
  it('a spell the feature only linked stays without the link, and undo links it again', () => {
    const c = linked();
    expect(named(c, 'Shield')).toMatchObject({ linked: true, always: true, castAb: 'int' });
    const up = go(c, swapped(MI1, 'shield', 'sleep')), old = named(up, 'Shield')!;
    expect([old.id, old.from, old.linked, old.always, old.castAb, old.prep]).toEqual(['s-shield', undefined, undefined, undefined, 'cha', true]);
    expect(named(up, 'Sleep')).toMatchObject({ from: 'feature:mi', always: true, castAb: 'int' });
    expect('cls' in named(up, 'Sleep')!).toBe(false);
    for (const x of [up, removeRef(up, { kind: 'spell', id: named(up, 'Sleep')!.id })]) {
      const un = back(uses(x, 0));
      expect(named(un, 'Shield')).toMatchObject({ id: 's-shield', from: 'feature:mi', linked: true, always: true, castAb: 'int' });
      expect(casts(un)).toEqual([['Shield (free cast)', 0, 'Shield']]);
      expect(names(un)).toEqual(['Fire Bolt', 'Mage Hand', 'Shield']);
      expect(removeRef(un, { kind: 'feature', id: 'mi' }).spells).toMatchObject([{ id: 's-shield', castAb: 'cha' }]);
    }
  });
  it('a linked spell keeps a free cast given by hand', () => {
    const c = setOwnFreeCast(linked(), 's-shield', true), up = go(c, swapped(MI1, 'shield', 'sleep')), rec = up.levels.at(-1)!.respells![0];
    expect(rec).toMatchObject({ linked: true });
    expect('own' in rec).toBe(false);
    expect(ownFreeCasts(up, 's-shield')).toHaveLength(1);
    expect(respellNotes(c, up)).toEqual(['Shield → Sleep']);
    expect(ownFreeCasts(back(up), 's-shield')).toHaveLength(1);
  });
  it('the notes name an unlinked spell that puts its class over its number', () => {
    const full = (prep: number, p: Partial<Character> = {}) => {
      let c = linked(prep);
      for (const id of ['sleep', 'identify', 'thunderwave', 'alarm']) c = know(c, id, { cls: 'c1' });
      return { ...c, ...p };
    };
    // A typed number stays at the level, so the limit is 4 with Shield prepared again.
    const notes = (c: Character) => respellNotes(c, go(c, swapped(MI1, 'shield', 'charm-person')));
    expect(notes(full(4))).toEqual(['Shield → Charm Person', 'Shield counts as prepared again: 5 of 4']);
    expect(notes(full(20))).toEqual(['Shield → Charm Person']);
    expect(notes(full(4, { usePrep: false }))).toEqual(['Shield → Charm Person']);
    // No number set: the Spells tab shows no limit, so there is none to go over.
    const open = go(full(4), swapped(MI1, 'shield', 'charm-person'));
    expect(respellNotes(full(4), { ...open, classes: open.classes.map((r) => ({ ...r, prep: 0 })) })).toEqual(['Shield → Charm Person']);
    const crone = give(full(20), 'feature/wizard/crone', {}, 'cr');
    expect(notes(crone)).toEqual(['Shield → Charm Person', 'Shield counts as prepared again: 5 of 3']);
  });
  it('a free cast given by hand goes with the old spell, and undo gives it back', () => {
    let c = setOwnFreeCast(bard4, 's-sleep', true);
    c = { ...c, res: c.res.map((r) => ({ ...r, name: 'My sleep', count: 1, max: 3, recharge: 'short' as const })) };
    const up = go(c, swapped(S, 'sleep', 'invisibility'));
    expect(up.res).toEqual([]);
    expect(respellNotes(c, up)).toEqual(['Sleep → Invisibility', 'My sleep goes with Sleep']);
    expect(ownFreeCasts(back(up), 's-sleep')).toMatchObject([{ name: 'My sleep', count: 1, max: 3, recharge: 'short' }]);
  });
  it('the answer of a row that is no longer listed is not applied', () => {
    const up = go(bard4, fixed({ respells: { 'class:class/gone/spell': { out: 'spell/sleep', in: 'spell/invisibility' } } }));
    expect(names(up)).toEqual(['Light', 'Sleep']);
  });
  it('the old spell was the Concentration or switched on: the effect ends', () => {
    const c = { ...bard4, ...setConc({ id: 's-sleep', name: 'Sleep' }), acOn: ['s-sleep'], effectsOn: ['spell:s-sleep'] };
    const up = go(c, swapped(S, 'sleep', 'invisibility'));
    expect([up.conc, up.acOn, up.effectsOn, back(up).conc]).toEqual([null, [], [], null]);
  });
  it('the new spell removed by hand: the old one still comes back, once', () => {
    const up = go(bard4, swapped(S, 'sleep', 'invisibility'));
    expect(names(back(removeRef(up, { kind: 'spell', id: named(up, 'Invisibility')!.id })))).toEqual(['Light', 'Sleep']);
  });
  it('the old spell learned again by hand: one copy, and the preview says why', () => {
    const up = { ...know(go(bard4, swapped(S, 'sleep', 'invisibility')), 'sleep', { id: 'again' }) };
    expect(names(back(up))).toEqual(['Light', 'Sleep']);
    expect(undoPreview(up, k)!.lost).toEqual(['Sleep can’t be restored: it is on your sheet already']);
  });
  it('without the catalog, or with the feature gone, the prompt says why; a linked spell needs no catalog', () => {
    const up = go(bard4, swapped(S, 'sleep', 'invisibility'));
    expect(undoPreview(up)!.lost).toEqual(['Sleep can’t be restored: its catalog entry isn’t on this device']);
    expect(names(undoLevel(up))).toEqual(['Light']);
    const f = go(mi(row({}), 'wizard', ['fire-bolt', 'mage-hand'], 'sleep'), swapped(MI1, 'sleep', 'shield'));
    expect(undoPreview(removeRef(f, { kind: 'feature', id: 'mi' }), k)!.lost).toEqual(['Sleep can’t be restored: the feature it came from is gone']);
    const l = go(linked(), swapped(MI1, 'shield', 'sleep'));
    expect(undoPreview(l)!.lost).toEqual([]);
    expect(named(undoLevel(l), 'Shield')).toMatchObject({ linked: true, always: true });
  });
  it('two levels undone in a row give the first spell back', () => {
    const one = go(bard4, swapped(S, 'sleep', 'invisibility')), two = go(one, swapped(S, 'invisibility', 'fear'));
    expect(names(two)).toEqual(['Fear', 'Light']);
    expect(names(back(two))).toEqual(['Invisibility', 'Light']);
    expect(names(back(back(two)))).toEqual(['Light', 'Sleep']);
  });
});
