import { describe, expect, it } from 'vitest';
import { mergeCatalog } from './catalog/merge';
import srdEntries from './data/srd/index';
import type { ChoiceSpec, ClassEntry, Entry, FeatureEntry, SubclassEntry } from './catalog/schema';
import { applyRepick, LATER, repicksOf } from './catalog/repick';
import { respellOptions } from './respell';
import { acBonusLine, applyLevel, asks, freeHexPick, gainedHexes, hasAnswers, hexOptions, hexTaken, keepHexPicks, undoNeedsCatalog, swapOptions, emptyCharacter, fixedHp, heldPicks, hpGain, levelPlan, levelScreens, levelSet, levelSpellOptions, levelStepReady, masteryList, owedPicks, prereqCheck, stepEntry, takenSpells, undoLevel, undoPreview, withLevel, type ClassPick, type LevelAnswers } from './levelup';
import { laterLevel } from './links';
import { abilityMod, addGrants, hdSpent, longRest, maxHpOf, preparedCount, removeRef } from './logic';
import { migrate } from './migrate';
import { visibleCatalog } from './catalog/books';
import { addChoicePicks, addFromCatalog, blocksPick, choicesOf, classProfInputs, poolOptions } from './catalog/copy';
import { blankCharacter } from './defaults';
import type { Character } from './types';
import { noIds, withClass } from './test-fixtures';

// ---- A synthetic catalog (invented names and numbers; only the shapes match the SRD) ----
const skills = (pick: number, pool = 'skill:stealth|survival|nature|insight'): ChoiceSpec => ({ kind: 'choice', id: 'skills', name: 'Skills', pick, pool });
const cls = (name: string, hd: 6 | 8 | 10 | 12, p: Partial<ClassEntry> = {}): ClassEntry =>
  ({ id: 'class/' + name.toLowerCase(), kind: 'class', name, src: 'srd', desc: '', hd, saves: 'str,dex', skills: skills(1), armor: 'Light armor', weapons: 'Simple weapons', slots: [], ...p });
const feat = (c: string, slugName: string, lvl: number, p: Partial<FeatureEntry> = {}): FeatureEntry =>
  ({ id: `feature/${c}/${slugName}`, kind: 'feature', name: slugName.replace(/-/g, ' '), src: 'srd', desc: '', cls: c, lvl, grants: [], ...p });
const sub = (c: string, s: string): SubclassEntry => ({ id: `subclass/${c}/${s}`, kind: 'subclass', name: s, src: 'srd', desc: '', cls: c });
// The casting tables of the SRD classes (real numbers), copied onto the synthetic classes.
const srd = (id: string) => srdEntries.find((e) => e.id === id)!;
const tables = (id: string): Partial<ClassEntry> => { const e = srd(id) as ClassEntry; return { castAb: e.castAb, slots: e.slots, cantrips: e.cantrips, prepared: e.prepared, ...(e.pact ? { pact: true } : {}) }; };
const entries: Entry[] = [
  cls('Ranger', 10, { primary: 'dex,wis', weapons: 'Simple weapons,Martial weapons', multi: { weapons: 'Martial weapons', skills: { ...skills(1), id: 'mskills' } }, ...tables('class/ranger') }),
  cls('Sorcerer', 6, { primary: 'cha', ...tables('class/sorcerer') }),
  cls('Wizard', 6, { primary: 'int', ...tables('class/wizard') }),
  cls('Rogue', 8, { primary: 'dex', skills: skills(2) }),
  cls('Bard', 8, { primary: 'cha', multi: { armor: 'Light armor', tools: { kind: 'choice', id: 'mtools', name: 'Tool', pick: 1, pool: 'tool:musical-instrument' } } }),
  cls('Warlock', 8, { primary: 'cha', ...tables('class/warlock') }),
  cls('Fighter', 10, { primary: 'str|dex', weapons: 'Simple weapons,Martial weapons', multi: { weapons: 'Martial weapons' } }),
  feat('ranger', 'favored', 1),
  feat('ranger', 'fighting', 2, { grants: [{ id: 'g1', kind: 'sense', name: 'Blindsight', range: '10' }, { id: 'g2', kind: 'defense', name: 'Poison', def: 'res', target: 'Poison' },
    { id: 'g3', kind: 'resource', name: 'Grit', max: '2', recharge: 'long' }] }),
  feat('ranger', 'ranger-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=ranger' }] }),
  feat('ranger', 'roving', 4),
  feat('ranger', 'extra-attack', 5),
  feat('ranger', 'tireless', 6),
  sub('ranger', 'hunter'), sub('ranger', 'gloom'),
  feat('ranger', 'prey', 3, { sub: 'hunter' }), feat('ranger', 'defense', 7, { sub: 'hunter' }), feat('ranger', 'dread', 3, { sub: 'gloom' }),
  feat('rogue', 'reliable', 1, { again: '3' }),
  feat('rogue', 'expertise', 1, { again: '6', grants: [{ kind: 'choice', id: 'exp', name: 'Expertise', pick: 2, pool: 'skill:proficient' },
    { id: 'g1', kind: 'prof', name: 'Expertise', cat: 'expertise', target: '$exp' }] }),
  srd('feature/fighter/ability-score-improvement'), srd('feature/fighter/epic-boon'), srd('feat/ability-score-improvement'), srd('feat/boon-of-combat-prowess'),
  feat('fighter', 'fighter-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=fighter' }] }),
  sub('fighter', 'eldritch-knight'),
  feat('fighter', 'spellcasting', 3, { sub: 'eldritch-knight', grants: [{ id: 'g1', kind: 'casting', name: 'Spellcasting', ab: 'int', list: 'wizard', cantrips: '3:2,10:3', prepared: '3:3,4:4,7:5', s1: '3:2,4:3,7:4', s2: '7:2' }] }),
  feat('fighter', 'weapon-mastery', 1, { grants: [{ id: 'g1', kind: 'prof', name: 'Weapon Mastery', cat: 'mastery', val: '1:3,4:4' }] }),
  feat('warlock', 'mystic-arcanum', 11, { again: '13,15,17', grants: [{ kind: 'choice', id: 'arc', name: 'Arcanum', pick: 1, pool: 'spell:list=warlock;lvl=6|7|8|9' },
    { id: 'g1', kind: 'spell', name: 'Arcanum', spell: '$arc', always: true }] }),
  ...['careful', 'distant', 'empowered', 'extended', 'heightened', 'quickened'].map((m) => feat('sorcerer', m + '-spell', 2, { of: 'metamagic' })),
  ...([['cure', 1, 'ranger', false], ['aid', 2, 'ranger', false], ['fire-bolt', 0, 'sorcerer,wizard', false], ['shield', 1, 'sorcerer,wizard', false], ['hex', 1, 'warlock', false], ['mist', 2, 'warlock', false],
    ['alarm', 1, 'ranger', true], ['comprehend', 1, 'wizard', true], ['detect', 1, 'wizard', true], ['six', 6, 'warlock', false], ['seven', 7, 'warlock', false]] as const)
    .map(([n, lvl, classes, ritual]) => ({ id: 'spell/' + n, kind: 'spell', name: n, src: 'srd', desc: '', lvl, school: 'x', time: 'Action', range: 'Self', classes, ...(ritual ? { ritual: true } : {}) }) as Entry),
  { id: 'feat/ritual-caster', kind: 'feat', name: 'Ritual Caster', src: 'srd', desc: '', cat: 'general', grants: [{ kind: 'choice', id: 'rit', name: 'Rituals', pick: 2, pickAt: 'pb', pool: 'spell:lvl=1;ritual=true' },
    { id: 'g1', kind: 'spell', name: 'Rituals', spell: '$rit', always: true }] } as Entry,
  feat('warlock', 'eldritch-invocations', 1, { grants: [{ kind: 'choice', id: 'inv', name: 'Invocations', pick: 1, pickAt: '1:1,2:3,5:5', pool: 'other:any' }] }),
  feat('sorcerer', 'metamagic', 2, { again: '10,17', grants: [{ kind: 'choice', id: 'meta', name: 'Metamagic', pick: 2, pickAt: '2:2,10:4,17:6', pool: 'feature:of=metamagic' }] })
];
const cat = mergeCatalog(entries, null);
const weapon = (n: string): Entry => ({ id: 'item/' + n, kind: 'item', name: n, src: 'srd', desc: '', cat: 'weapon', mastery: 'Sap', wcat: n === 'longsword' ? 'martial' : 'simple', wrange: 'melee' } as Entry);
const catM = mergeCatalog([...entries, ...['longsword', 'dagger', 'spear', 'mace'].map(weapon)], null);

const A = (p: Partial<LevelAnswers> = {}): LevelAnswers => ({ flows: {}, spells: {}, ...p });
const flow = (picks: Record<string, string[]>) => ({ '': { picks, counted: {}, links: {} } });
const up = (c: Character, pick: ClassPick, ans: LevelAnswers = A()) => applyLevel(c, levelPlan(c, pick, cat, ans)!, ans, cat).c;
const fresh = (abil: Partial<Character['abil']> = {}) => ({ ...emptyCharacter(), abil: { ...emptyCharacter().abil, ...abil } });
const ranger1 = (abil: Partial<Character['abil']> = {}) => up(fresh(abil), { cls: 'class/ranger' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } }));
const fighter1 = (abil: Partial<Character['abil']> = {}) => up(fresh(abil), { cls: 'class/fighter' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } }));
const fixed = (p: Partial<LevelAnswers> = {}) => A({ hp: { mode: 'fixed', val: 6 }, ...p });
it('hasAnswers: a class alone or "Do it anyway" is no answer, a question answered is', () => {
  expect(hasAnswers(A())).toBe(false);
  expect(hasAnswers(A({ anyway: true, useTable: [], spells: { k: [] }, flows: { k: flow({ x: [] }) }, swaps: {}, mastery: [] }))).toBe(false);
  for (const a of [fixed(), A({ sub: 'subclass/x' }), A({ asi: { feat: 'feat/x', flow: {} } }), A({ spells: { k: ['spell/cure'] } }), A({ flows: { k: flow({ x: ['y'] }) } }),
    A({ mastery: ['dagger'] }), A({ swaps: { k: { out: 'a', in: '' } } })]) expect(hasAnswers(a)).toBe(true);
});
const row = (c: Character, clsId: string) => c.classes.find((r) => r.clsId === clsId)!;
const rogue1 = () => up(fresh(), { cls: 'class/rogue' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth', 'insight'] }), 'feature:feature/rogue/expertise@1': flow({ exp: ['stealth', 'insight'] }) } }));
const levelTo = (c: Character, clsId: string, n: number) => { while (row(c, clsId).lvl < n) c = up(c, { row: row(c, clsId).id }, fixed()); return c; };

describe('level engine core [11a]', () => {
  it('a class with a spellList is offered those spells at level 1', () => {
    const witch = { ...cls('Witch', 6, tables('class/sorcerer')), src: 'au', spellList: 'spell/fire-bolt,spell/hex' } as ClassEntry;
    const wcat = mergeCatalog(entries, [witch]), c = emptyCharacter(), pick = { cls: 'class/witch' };
    const steps = levelPlan(c, pick, wcat, A())!.steps, raised = withLevel(c, pick, wcat).c;
    const offered = (kind: string) => levelSpellOptions(wcat, raised, steps.find((s) => s.kind === kind)!).map((e) => e.id);
    expect([offered('cantrips'), offered('prepare')]).toEqual([['spell/fire-bolt'], ['spell/hex']]);
  });
  it('level 1 stores hp.mode max', () => {
    const c = ranger1({ con: 14 });
    const r = c.classes[0];
    expect(r).toMatchObject({ clsId: 'class/ranger', name: 'Ranger', lvl: 1, hd: 10 });
    expect(r.id).not.toContain('.');
    expect(maxHpOf(c)).toBe(12);
    expect(c.hp).toBe(12);
    expect(c.levels).toHaveLength(1);
    expect(c.levels[0]).toMatchObject({ n: 1, cls: r.id, hp: { mode: 'max', val: 10, gain: 10 } });
    expect(c.levels[0].base).toBeUndefined();
    const saves = c.grants.filter((g) => g.from === 'class:' + r.id && g.cat === 'save').map((g) => g.target);
    expect(saves).toEqual(['str', 'dex']);
    expect(c.grants.some((g) => g.from === 'class:' + r.id && g.cat === 'skill' && g.target === 'stealth')).toBe(true);
    for (const g of c.grants.filter((x) => x.from === 'class:' + r.id)) expect(c.levels[0].added).toContain('grant:' + g.id);
  });
  it('withLevel raises the row before the plan reads it', () => {
    const fighter5 = levelTo(up(fresh(), { cls: 'class/fighter' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } })), 'class/fighter', 5);
    const inv = levelPlan(fighter5, { cls: 'class/warlock' }, cat, A())!.steps.find((s) => s.entry?.id === 'feature/warlock/eldritch-invocations')!;
    expect((inv.entry as FeatureEntry).grants[0]).toMatchObject({ pick: 1 });
    expect(withLevel(fighter5, { cls: 'class/warlock' }, cat).c.classes.at(-1)).toMatchObject({ clsId: 'class/warlock', lvl: 1, hd: 8 });
    let s = up(fresh(), { cls: 'class/sorcerer' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } }));
    s = { ...s, feats: [...s.feats, { id: 'mm', g: 'class', name: 'Metamagic', desc: '', cid: 'feature/sorcerer/metamagic' }] };
    s = { ...s, classes: [{ ...s.classes[0], lvl: 9 }], levels: [{ base: true, n: 9, cls: s.classes[0].id, added: [], picks: {}, set: [] }] };
    const mm = levelPlan(s, { row: s.classes[0].id }, cat, A())!.steps.find((x) => x.entry?.id === 'feature/sorcerer/metamagic')!;
    expect((mm.entry as FeatureEntry).grants[0]).toMatchObject({ pick: 4 });
  });
  it('HP roll with CON −1 rolling 1 gives 1', () => {
    expect(hpGain(1, -1, 0)).toBe(2);
    expect(fixedHp(10)).toBe(6);
    const c = ranger1({ con: 8 });
    const next = up(c, { row: c.classes[0].id }, A({ hp: { mode: 'roll', val: 1 } }));
    expect(maxHpOf(next) - maxHpOf(c)).toBe(1);
  });
  it('a v1 character with +3 CON keeps the bonus', () => {
    const c = { ...ranger1({ con: 16 }), conBase: 3, maxHp: 13 };
    const next = up(c, { row: c.classes[0].id }, fixed());
    expect(next.levels.at(-1)!.hp).toEqual({ mode: 'fixed', val: 6, gain: 9 });
    expect(maxHpOf(next) - maxHpOf(c)).toBe(9);
  });
  it('current HP rises by the change in the raw maximum', () => {
    const c = ranger1({ con: 16 });
    const next = up(c, { row: c.classes[0].id }, A({ hp: { mode: 'roll', val: 4 } }));
    expect(next.maxHp - c.maxHp).toBe(4);
    expect(next.hp - c.hp).toBe(7);
  });
  it('a level at 0 HP leaves current HP at 0', () => {
    const c = { ...ranger1(), hp: 0, ds: 1 };
    const next = up(c, { row: c.classes[0].id }, fixed());
    expect(next).toMatchObject({ hp: 0, ds: 1 });
    expect(maxHpOf(next)).toBeGreaterThan(maxHpOf(c));
  });
  it('a level for a character whose raw maximum is below 1 raises hp by the raw change', () => {
    // Raw maximum −2 (shown as 1), fixed 6: the raw rise is 6, so hp 1 + 6 reaches the new maximum, 4.
    const c = { ...ranger1(), maxHp: -2, hp: 1 };
    const next = up(c, { row: c.classes[0].id }, fixed());
    expect(maxHpOf(next)).toBe(4);
    expect(next.hp).toBe(4);
  });
  it('origOn: origHp rises with the level and a Long Rest keeps it', () => {
    const c = { ...ranger1(), hp: 30, maxHp: 30, origHp: 40, origOn: true };
    const next = up(c, { row: c.classes[0].id }, fixed());
    expect([next.maxHp, next.origHp]).toEqual([36, 46]);
    expect(longRest(next).maxHp).toBe(46);
  });
  it('a later class gets only its multiclass set', () => {
    const s = up(fresh(), { cls: 'class/sorcerer' }, A({ flows: { 'profs/skills': flow({ skills: ['insight'] }) } }));
    const plan = levelPlan(s, { cls: 'class/ranger' }, cat, A())!;
    expect(plan.steps.filter((x) => x.kind === 'profs').map((x) => x.choice?.pick)).toEqual([1]);
    const c = applyLevel(s, plan, fixed({ anyway: true, flows: { 'profs/mskills': flow({ mskills: ['nature'] }) } }), cat).c;
    const id = row(c, 'class/ranger').id;
    const got = c.grants.filter((g) => g.from === 'class:' + id).map((g) => g.cat + ':' + (g.target ?? g.name));
    expect(got.sort()).toEqual(['skill:nature', 'weapon:Martial weapons']);
  });
  it('Bard multiclass asks one instrument; a class without multi warns and adds nothing', () => {
    const r = ranger1();
    const bard = levelPlan(r, { cls: 'class/bard' }, cat, A())!.steps.filter((x) => x.kind === 'profs');
    expect(bard.map((x) => x.choice?.pick)).toEqual([1]);
    const sorc = levelPlan(r, { cls: 'class/sorcerer' }, cat, A())!.steps.filter((x) => x.kind === 'profs');
    expect(sorc).toHaveLength(1);
    expect(sorc[0].warn).toBeTruthy();
    const c = applyLevel(r, levelPlan(r, { cls: 'class/sorcerer' }, cat, A())!, fixed({ anyway: true }), cat).c;
    expect(c.grants.filter((g) => g.from === 'class:' + row(c, 'class/sorcerer').id)).toEqual([]);
  });
  it('a feature already on the sheet is not added twice', () => {
    const r = { ...ranger1(), feats: [...ranger1().feats, { id: 'hand', g: 'class' as const, name: 'Fighting', desc: '', cid: 'feature/ranger/fighting' }] };
    const step = levelPlan(r, { row: r.classes[0].id }, cat, A())!.steps.find((s) => s.entry?.id === 'feature/ranger/fighting')!;
    expect(step.onSheet).toBe('hand');
    expect(step.title).toContain('Already on your sheet');
    expect(up(r, { row: r.classes[0].id }, fixed()).feats.filter((f) => f.cid === 'feature/ranger/fighting')).toHaveLength(1);
  });
  it('an again feature missing from the sheet is added at its again level', () => {
    let c = rogue1();
    c = { ...c, feats: c.feats.filter((f) => f.cid !== 'feature/rogue/reliable') };
    c = levelTo(c, 'class/rogue', 3);
    expect(c.feats.filter((f) => f.cid === 'feature/rogue/reliable')).toHaveLength(1);
  });
  it('no plan at level 20', () => {
    const r = ranger1();
    const c = { ...r, classes: [{ ...r.classes[0], lvl: 20 }], levels: [{ base: true as const, n: 20, cls: r.classes[0].id, added: [], picks: {}, set: [] }] };
    expect(levelPlan(c, { row: r.classes[0].id }, cat)).toBeNull();
  });
  it('a class without catalog data asks for its die', () => {
    const r = ranger1({ dex: 13, wis: 13 });
    const plan = levelPlan(r, { name: 'Artificer', hd: 8 }, cat)!;
    expect(plan.steps.map((s) => s.kind)).toEqual(['prereq', 'hp', 'nocat']);
    expect(levelPlan(r, { row: r.classes[0].id }, null)!.steps.map((s) => s.kind)).toEqual(['hp', 'nocat']);
    const c = applyLevel(r, plan, fixed(), cat).c;
    expect(c.classes.at(-1)).toMatchObject({ name: 'Artificer', hd: 8, clsId: '', lvl: 1 });
  });
  it('added covers every list', () => {
    const r = ranger1();
    const c = up(r, { row: r.classes[0].id }, fixed());
    const kinds = c.levels.at(-1)!.added.map((x) => x.split(':')[0]);
    for (const k of ['feature', 'sense', 'defense', 'res']) expect(kinds).toContain(k);
  });
  it('step keys are stable', () => {
    const a = ranger1(), b = ranger1();
    expect(a.classes[0].id).not.toBe(b.classes[0].id);
    const keys = (c: Character) => levelPlan(c, { row: c.classes[0].id }, cat, A())!.steps.map((s) => s.key);
    expect(keys(a)).toEqual(keys(b));
    const ids = [a.classes[0].id, ...a.feats.map((f) => f.id), ...a.grants.map((g) => g.id)];
    for (const k of keys(a)) for (const id of ids) expect(k).not.toContain(id);
  });
  it('a first caster row records castAb with a string was, and none for a new row', () => {
    const r = fighter1();
    expect(r.classes[0].castAb).toBeUndefined();
    const after = { ...r, classes: [{ ...r.classes[0], castAb: 'wis' as const }] };
    const set = levelSet(r, after);
    expect(set).toEqual([{ key: `row.${r.classes[0].id}.castAb`, was: '', now: 'wis' }]);
    const withRec = { ...after, levels: [...after.levels, { n: 2, cls: r.classes[0].id, added: [], picks: {}, set }] };
    const fixedRows = { ...withRec, classes: [{ ...withRec.classes[0], lvl: 2 }] };
    expect(migrate(JSON.parse(JSON.stringify(fixedRows))).levels.at(-1)!.set).toEqual(set);
    const newRow = { ...after, classes: [...after.classes, { id: 'nr', name: 'X', clsId: '', sub: '', subId: '', lvl: 1, hd: 8 as const, prep: 0, castAb: 'int' as const }] };
    expect(levelSet(after, newRow)).toEqual([]);
    void abilityMod;
  });
});

describe('multiclass prerequisite and subclass [11b]', () => {
  it('multiclass prerequisite (PHB p.44)', () => {
    const r = ranger1({ dex: 13, wis: 13, cha: 10 });
    const plan = levelPlan(r, { cls: 'class/sorcerer' }, cat, A())!;
    const step = plan.steps.find((s) => s.kind === 'prereq')!;
    expect(step.warn).toContain('Charisma 13');
    expect(() => applyLevel(r, plan, fixed(), cat)).toThrow();
    expect(applyLevel(r, plan, fixed({ anyway: true }), cat).c.classes).toHaveLength(2);
    const low = ranger1({ dex: 12, wis: 13, cha: 13 });
    expect(prereqCheck(low, cat.byId.get('class/sorcerer') as ClassEntry, cat).missing.join()).toContain('Dexterity 13');
    expect(prereqCheck(ranger1({ dex: 13, wis: 13, cha: 13 }), cat.byId.get('class/sorcerer') as ClassEntry, cat).ok).toBe(true);
    const art = levelPlan(r, { name: 'Artificer', hd: 8 }, cat)!.steps.find((s) => s.kind === 'prereq')!;
    expect(r.abil.dex).toBe(13);
    expect(art.title).toContain('No prerequisite known for Artificer');
    expect(art.warn).toBeUndefined();
    expect(levelPlan(r, { row: r.classes[0].id }, cat)!.steps.some((s) => s.kind === 'prereq')).toBe(false);
  });
  it('subclass picked at level 3 adds its level-3 features once', () => {
    const c2 = levelTo(ranger1(), 'class/ranger', 2);
    const plan = levelPlan(c2, { row: c2.classes[0].id }, cat, fixed())!;
    expect(plan.steps.find((s) => s.kind === 'subclass')!.choice?.pool).toBe('subclass:cls=ranger');
    const ans = fixed({ sub: 'subclass/ranger/hunter' });
    const again = levelPlan(c2, { row: c2.classes[0].id }, cat, ans)!;
    expect(again.steps.filter((s) => s.entry?.id === 'feature/ranger/prey')).toHaveLength(1);
    expect(again.steps.some((s) => s.entry?.id === 'feature/ranger/dread')).toBe(false);
    const c3 = applyLevel(c2, again, ans, cat).c;
    expect(c3.classes[0]).toMatchObject({ sub: 'hunter', subId: 'subclass/ranger/hunter' });
    expect(c3.feats.filter((f) => f.cid === 'feature/ranger/prey')).toHaveLength(1);
    const keys = c3.levels.at(-1)!.set.map((x) => x.key);
    expect(keys).toEqual(expect.arrayContaining([`row.${c2.classes[0].id}.sub`, `row.${c2.classes[0].id}.subId`]));
    const typed = applyLevel(c2, levelPlan(c2, { row: c2.classes[0].id }, cat, fixed({ sub: 'name:Beast Master' }))!, fixed({ sub: 'name:Beast Master' }), cat).c;
    expect(typed.classes[0]).toMatchObject({ sub: 'Beast Master', subId: '' });
  });
});

describe('level undo [11c]', () => {
  it('undo restores the maximum and lowers current HP by the raw change', () => {
    const c = { ...ranger1({ con: 16 }), conBase: 3, maxHp: 13 };
    const next = up(c, { row: c.classes[0].id }, fixed());
    const back = undoLevel(next);
    expect(back.maxHp).toBe(c.maxHp);
    expect(maxHpOf(back)).toBe(maxHpOf(c));
    expect(back.hp).toBe(c.hp);
  });
  it('undo back to level 1 restores the level-1 state', () => {
    const one = ranger1();
    const three = levelTo(one, 'class/ranger', 2);
    const back = undoLevel(three);
    expect(noIds(back)).toEqual(noIds(one));
    expect(undoPreview(one)).toBeNull();
    expect(undoPreview(blankCharacter())).toBeNull();
    expect(undoLevel(one)).toBe(one);
  });
  it('undo skips an added entry removed by hand', () => {
    const one = ranger1();
    const two = up(one, { row: one.classes[0].id }, fixed());
    const f = two.feats.find((x) => x.cid === 'feature/ranger/fighting')!;
    const hand = removeRef(two, { kind: 'feature', id: f.id });
    const prev = undoPreview(hand)!;
    expect(prev.summary.goes).not.toContain(f.name);
    const back = undoLevel(hand);
    expect(back.classes[0].lvl).toBe(1);
  });
  it('undo of a subclass pick clears sub and subId, and no added ref remains', () => {
    const c2 = levelTo(ranger1(), 'class/ranger', 2);
    const ans = fixed({ sub: 'subclass/ranger/hunter' });
    const c3 = applyLevel(c2, levelPlan(c2, { row: c2.classes[0].id }, cat, ans)!, ans, cat).c;
    const added = c3.levels.at(-1)!.added;
    const back = undoLevel(c3);
    expect(back.classes[0]).toMatchObject({ sub: '', subId: '', lvl: 2 });
    const present = new Set([...back.feats, ...back.grants, ...back.senses, ...back.defenses, ...back.res].map((x) => x.id));
    for (const ref of added) expect(present.has(ref.split(':')[1])).toBe(false);
  });
  it('undo after a reload clears a first caster row’s castAb', () => {
    const r = ranger1();
    const two = up(r, { row: r.classes[0].id }, fixed());
    const rec = two.levels.at(-1)!;
    const withCast = { ...two, classes: [{ ...two.classes[0], castAb: 'wis' as const }], levels: [...two.levels.slice(0, -1), { ...rec, set: [...rec.set, { key: `row.${r.classes[0].id}.castAb` as const, was: '', now: 'wis' }] }] };
    const back = undoLevel(migrate(JSON.parse(JSON.stringify(withCast))));
    expect(back.classes[0].castAb).toBeUndefined();
  });
  it('undo removes a new class row whole, with its grants and spell ties', () => {
    const r = ranger1({ dex: 13, wis: 13, cha: 13 });
    const two = up(r, { cls: 'class/sorcerer' }, fixed());
    const id = row(two, 'class/sorcerer').id;
    const tied = { ...two, spells: [{ id: 's', name: 'S', lvl: 1, time: 'Action', range: 'Self', cls: id }] };
    const back = undoLevel(tied);
    expect(back.classes.map((x) => x.clsId)).toEqual(['class/ranger']);
    expect(back.spells[0].cls).toBeUndefined();
  });
  it('undo clamps hdUsed so the level’s die comes back unspent', () => {
    const r = ranger1({ dex: 13, wis: 13 });
    const rogueAns = fixed({ flows: { 'feature:feature/rogue/expertise@1': flow({ exp: ['stealth'] }) } });
    const two = up(r, { cls: 'class/rogue' }, rogueAns);
    const spent = { ...two, hdUsed: { ...two.hdUsed, 8: 1 } };
    const back = undoLevel(spent);
    expect(back.hdUsed[8] ?? 0).toBe(0);
    const again = up(back, { cls: 'class/rogue' }, rogueAns);
    expect(hdSpent(again, 8)).toBe(0);
  });
  it('undo keeps a changed field and lists it', () => {
    const r = ranger1();
    const two = up(r, { row: r.classes[0].id }, fixed());
    const rec = two.levels.at(-1)!;
    const c = { ...two, pactMax: 3, levels: [...two.levels.slice(0, -1), { ...rec, set: [{ key: 'pactMax' as const, was: 0, now: 2 }] }] };
    expect(undoPreview(c)!.unrestored).toEqual(['pactMax']);
    expect(undoLevel(c).pactMax).toBe(3);
  });
});

const at = (c: Character, clsId: string, lvl: number): Character => {
  const r = row(c, clsId);
  return { ...c, classes: c.classes.map((x) => (x === r ? { ...x, lvl } : x)), levels: [{ base: true, n: c.classes.reduce((t, x) => t + (x === r ? lvl : x.lvl), 0), cls: r.id, added: [], picks: {}, set: [] }] };
};
const sorc1 = () => up(fresh(), { cls: 'class/sorcerer' }, A({ flows: { 'profs/skills': flow({ skills: ['insight'] }) } }));
const metaOf = (c: Character) => c.feats.filter((f) => f.cid?.startsWith('feature/sorcerer/') && f.cid.endsWith('-spell')).map((f) => f.cid);

describe('choices owed and growing choices [12]', () => {
  it('Sorcerer 1 → 10, Metamagic without duplicates; at 10 one step with 2 more picks', () => {
    let c = sorc1();
    c = up(c, { row: c.classes[0].id }, fixed({ flows: { 'feature:feature/sorcerer/metamagic@2': flow({ meta: ['feature/sorcerer/careful-spell', 'feature/sorcerer/distant-spell'] }) } }));
    expect(metaOf(c)).toHaveLength(2);
    c = levelTo(c, 'class/sorcerer', 9);
    const plan = levelPlan(c, { row: c.classes[0].id }, cat, A())!;
    const mm = plan.steps.filter((s) => s.entry?.id === 'feature/sorcerer/metamagic');
    expect(mm.map((s) => [s.kind, s.owed])).toEqual([['choice', 2]]);
    expect(mm[0].held).toEqual(['feature/sorcerer/careful-spell', 'feature/sorcerer/distant-spell']);
    c = applyLevel(c, plan, fixed({ flows: { [mm[0].key]: flow({ meta: ['feature/sorcerer/empowered-spell', 'feature/sorcerer/extended-spell'] }) } }), cat).c;
    const got = metaOf(c);
    expect(got).toHaveLength(4);
    expect(new Set(got).size).toBe(4);
    expect(c.feats.filter((f) => f.cid === 'feature/sorcerer/metamagic')).toHaveLength(1);
  });
  it('a v1 Sorcerer with Metamagic picked by hand is not asked again', () => {
    const base = at(sorc1(), 'class/sorcerer', 9);
    const c: Character = { ...base, feats: [...base.feats, { id: 'mm', g: 'class', name: 'Metamagic', desc: '', cid: 'feature/sorcerer/metamagic' },
      { id: 'o1', g: 'class', name: 'Careful', desc: '', cid: 'feature/sorcerer/careful-spell', from: 'feature:mm' },
      { id: 'o2', g: 'class', name: 'Distant', desc: '', cid: 'feature/sorcerer/distant-spell', from: 'feature:mm' }] };
    const step = levelPlan(c, { row: c.classes[0].id }, cat, A())!.steps.find((s) => s.entry?.id === 'feature/sorcerer/metamagic')!;
    expect(step.owed).toBe(2);
    const choice = (cat.byId.get('feature/sorcerer/metamagic') as FeatureEntry).grants[0] as ChoiceSpec;
    expect(heldPicks(c, cat, 'mm', choice)).toHaveLength(2);
    expect(owedPicks(withLevel(c, { row: c.classes[0].id }, cat).c, cat, 'mm', cat.byId.get('feature/sorcerer/metamagic')!, choice)).toBe(2);
  });
  it('Rogue 5 → 6 asks 2 Expertise picks', () => {
    const c = levelTo(rogue1(), 'class/rogue', 5);
    const step = levelPlan(c, { row: c.classes[0].id }, cat, A())!.steps.find((s) => s.entry?.id === 'feature/rogue/expertise')!;
    expect(step).toMatchObject({ kind: 'choice', owed: 2 });
    expect(step.held!.sort()).toEqual(['insight', 'stealth']);
  });
  it('Warlock 11 → 13 asks a level-7 Mystic Arcanum pick', () => {
    let c = at(up(fresh(), { cls: 'class/warlock' }, A({ flows: { 'profs/skills': flow({ skills: ['insight'] }), 'feature:feature/warlock/eldritch-invocations@1': flow({ inv: ['x'] }) } })), 'class/warlock', 12);
    c = { ...c, feats: [...c.feats, { id: 'ma', g: 'class', name: 'Mystic Arcanum', desc: '', cid: 'feature/warlock/mystic-arcanum' }],
      spells: [{ id: 'sx', name: 'six', lvl: 6, time: 'Action', range: 'Self', cid: 'spell/six', from: 'feature:ma', always: true }] };
    const step = levelPlan(c, { row: c.classes[0].id }, cat, A())!.steps.find((s) => s.entry?.id === 'feature/warlock/mystic-arcanum')!;
    expect(step).toMatchObject({ kind: 'choice', owed: 1 });
    expect(step.choice!.pool).toBe('spell:list=warlock;lvl=7');
  });
  it('Ritual Caster grows with PB', () => {
    const base = at(ranger1(), 'class/ranger', 4);
    const c: Character = { ...base, feats: [...base.feats, { id: 'rc', g: 'feat', name: 'Ritual Caster', desc: '', cid: 'feat/ritual-caster' }],
      spells: [{ id: 'a', name: 'alarm', lvl: 1, time: 'Action', range: 'Self', cid: 'spell/alarm', from: 'feature:rc', always: true },
        { id: 'b', name: 'detect', lvl: 1, time: 'Action', range: 'Self', cid: 'spell/detect', from: 'feature:rc', always: true }] };
    const plan = levelPlan(c, { row: c.classes[0].id }, cat, A())!;
    const grow = plan.steps.find((s) => s.kind === 'grow')!;
    expect(grow).toMatchObject({ owed: 1 });
    expect(grow.title).toContain('Ritual Caster: 1 more');
    const next = applyLevel(c, plan, fixed({ flows: { [grow.key]: flow({ rit: ['spell/comprehend'] }) } }), cat).c;
    expect(next.spells.filter((x) => x.from === 'feature:rc').map((x) => x.cid)).toEqual(['spell/alarm', 'spell/detect', 'spell/comprehend']);
  });
  it('the level that adds Weapon Mastery asks its picks: Fighter 1, and a first Fighter level in a multiclass', () => {
    const a = A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } , mastery: ['longsword', 'dagger', 'spear'] });
    const p1 = levelPlan(fresh(), { cls: 'class/fighter' }, catM, a)!;
    expect(p1.steps.find((s) => s.kind === 'mastery')).toMatchObject({ owed: 3 });
    const c = applyLevel(fresh(), p1, a, catM).c;
    expect(c.mastery).toEqual(['longsword', 'dagger', 'spear']);
    expect(levelPlan(c, { row: c.classes[0].id }, cat, fixed())!.steps.some((s) => s.kind === 'mastery')).toBe(false);
    const r = levelTo(ranger1({ str: 14, dex: 14, wis: 14 }), 'class/ranger', 2);
    expect(levelPlan(r, { cls: 'class/fighter' }, cat, fixed())!.steps.find((s) => s.kind === 'mastery')).toMatchObject({ owed: 3 });
  });
  it('a Weapon Mastery slot gained at a level becomes a step, and undo removes the kind', () => {
    let c = at(up(fresh(), { cls: 'class/fighter' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } })), 'class/fighter', 3);
    c = { ...c, mastery: ['longsword', 'dagger', 'spear'] };
    const plan = levelPlan(c, { row: c.classes[0].id }, catM, A())!;
    expect(plan.steps.find((s) => s.kind === 'mastery')).toMatchObject({ owed: 1 });
    const next = applyLevel(c, plan, fixed({ mastery: ['mace'] }), catM).c;
    expect(next.mastery).toEqual(['longsword', 'dagger', 'spear', 'mace']);
    expect(undoLevel(next).mastery).toEqual(['longsword', 'dagger', 'spear']);
  });
});

const asi = (feat: string, picks: Record<string, string[]>) => ({ feat, flow: flow(picks) });

describe('Ability Score Improvement and spellcasting [13]', () => {
  it('Fighter 5 → 6 is an asi step on the entry from level 4, not a second feature', () => {
    let c = levelTo(fighter1(), 'class/fighter', 3);
    const p4 = levelPlan(c, { row: c.classes[0].id }, cat, A())!;
    expect(p4.steps.filter((s) => s.kind === 'asi').map((s) => s.key)).toEqual(['asi@4']);
    c = applyLevel(c, p4, fixed({ asi: asi('feat/ability-score-improvement', { asi: ['o1', 'o1'] }) }), cat).c;
    expect(c.abil.str).toBe(10);
    c = levelTo(c, 'class/fighter', 5);
    const p6 = levelPlan(c, { row: c.classes[0].id }, cat, A())!;
    expect(p6.steps.filter((s) => s.entry?.id === 'feature/fighter/ability-score-improvement').map((s) => s.kind)).toEqual(['asi']);
    const c6 = applyLevel(c, p6, fixed({ asi: asi('feat/ability-score-improvement', { asi: ['o2', 'o2'] }) }), cat).c;
    expect(c6.feats.filter((f) => f.cid === 'feature/fighter/ability-score-improvement')).toHaveLength(1);
    expect(c6.feats.filter((f) => f.cid === 'feat/ability-score-improvement')).toHaveLength(2);
  });
  it('an Epic Boon increase is capped at 30, not 20; an ASI past 20 warns', () => {
    const c = at(fighter1({ str: 20 }), 'class/fighter', 18);
    const plan = levelPlan(c, { row: c.classes[0].id }, cat, A())!;
    const step = plan.steps.find((s) => s.kind === 'asi')!;
    expect(step.entry!.id).toBe('feature/fighter/epic-boon');
    const next = applyLevel(c, plan, fixed({ asi: asi('feat/boon-of-combat-prowess', { c1: ['o1'] }) }), cat).c;
    expect(effScoreOf(next, 'str')).toBe(21);
    const four = at(fighter1({ str: 20 }), 'class/fighter', 3);
    const ans = fixed({ asi: asi('feat/ability-score-improvement', { asi: ['o1', 'o1'] }) });
    expect(levelPlan(four, { row: four.classes[0].id }, cat, ans)!.steps.find((s) => s.kind === 'asi')!.warn).toContain('wasted');
  });
  it('a casting class sets castAb, slots and prepared count, and its spells carry its castAb', () => {
    const r = ranger1({ dex: 13, wis: 13, cha: 13 });
    expect(r.classes[0]).toMatchObject({ castAb: 'wis', prep: 2 });
    expect(r.castAb).toBe('wis');
    expect(r.slotMax.slice(0, 3)).toEqual([0, 2, 0]);
    const plan = levelPlan(r, { cls: 'class/sorcerer' }, cat, A())!;
    const cantrips = plan.steps.find((s) => s.kind === 'cantrips')!, prepare = plan.steps.find((s) => s.kind === 'prepare')!;
    expect([cantrips.owed, cantrips.list, prepare.owed, prepare.maxLvl]).toEqual([4, 'sorcerer', 2, 1]);
    const c = applyLevel(r, plan, fixed({ spells: { [cantrips.key]: ['spell/fire-bolt'], [prepare.key]: ['spell/shield'] } }), cat).c;
    const sorc = row(c, 'class/sorcerer');
    expect(sorc.castAb).toBe('cha');
    expect(c.castAb).toBe('wis');
    expect(c.spells.find((x) => x.cid === 'spell/shield')).toMatchObject({ cls: sorc.id, castAb: 'cha', prep: true });
    expect(c.spells.find((x) => x.cid === 'spell/fire-bolt')).toMatchObject({ cls: sorc.id, castAb: 'cha' });
  });
  it('a spell already on the sheet is not added again by a spell step', () => {
    const r = ranger1({ dex: 13, wis: 13, cha: 13 });
    const plan = levelPlan(r, { cls: 'class/sorcerer' }, cat, A())!;
    const key = plan.steps.find((s) => s.kind === 'cantrips')!.key;
    const twice = applyLevel(r, plan, fixed({ spells: { [key]: ['spell/fire-bolt', 'spell/fire-bolt'] } }), cat).c;
    expect(twice.spells.filter((x) => x.cid === 'spell/fire-bolt')).toHaveLength(1);
    const known = { ...r, spells: [...r.spells, { id: 'known', name: 'Fire Bolt', lvl: 0, time: '', range: '', cid: 'spell/fire-bolt' }] } as typeof r;
    const planK = levelPlan(known, { cls: 'class/sorcerer' }, cat, A())!;
    const c = applyLevel(known, planK, fixed({ spells: { [key]: ['spell/fire-bolt'] } }), cat).c;
    expect(c.spells.filter((x) => x.cid === 'spell/fire-bolt')).toHaveLength(1);
  });
  it('Eldritch Knight level and its undo restore castAb through the set difference', () => {
    const c2 = levelTo(fighter1(), 'class/fighter', 2);
    const ans = fixed({ sub: 'subclass/fighter/eldritch-knight' });
    const c3 = applyLevel(c2, levelPlan(c2, { row: c2.classes[0].id }, cat, ans)!, ans, cat).c;
    expect(c3.castAb).toBe('int');
    const set = c3.levels.at(-1)!.set;
    expect(set).toEqual(expect.arrayContaining([{ key: 'castAb', was: 'none', now: 'int' }, { key: `row.${c2.classes[0].id}.castAb`, was: '', now: 'int' }]));
    expect(c3.slotMax.slice(0, 3)).toEqual([0, 2, 0]);
    const reloaded = migrate(JSON.parse(JSON.stringify(c3)));
    expect(reloaded.levels.at(-1)!.set).toEqual(set);
    const back = undoLevel(reloaded);
    expect(back.castAb).toBe('none');
    expect(back.classes[0].castAb).toBeUndefined();
  });
  it('slots from classes: Ranger 5 / Rogue 2, Warlock + Sorcerer pact pool', () => {
    let c = levelTo(ranger1({ dex: 13, wis: 13 }), 'class/ranger', 5);
    expect(c.slotMax.slice(0, 3)).toEqual([0, 4, 2]);
    c = up(c, { cls: 'class/rogue' }, fixed({ flows: { 'feature:feature/rogue/expertise@1': flow({ exp: ['stealth'] }) } }));
    expect(c.slotMax.slice(0, 3)).toEqual([0, 4, 2]);
    let w = up(fresh({ cha: 13 }), { cls: 'class/warlock' }, A({ flows: { 'profs/skills': flow({ skills: ['insight'] }), 'feature:feature/warlock/eldritch-invocations@1': flow({ inv: ['x'] }) } }));
    expect([w.pactMax, w.pactLvl]).toEqual([1, 1]);
    w = up(w, { cls: 'class/sorcerer' }, fixed());
    expect([w.pactMax, w.pactLvl]).toEqual([1, 1]);
    expect(w.slotMax.slice(0, 2)).toEqual([0, 2]);
  });
  it('a hand-edited slotMax is kept and listed; useTable writes the table', () => {
    const r = { ...ranger1(), slotMax: [0, 9, 0, 0, 0, 0, 0, 0, 0, 0] };
    const plan = levelPlan(r, { row: r.classes[0].id }, cat, A())!;
    const kept = applyLevel(r, plan, fixed(), cat);
    expect(kept.c.slotMax[1]).toBe(9);
    expect(kept.kept.map((k) => k.key)).toContain('slotMax');
    expect(applyLevel(r, plan, fixed({ useTable: ['slotMax'] }), cat).c.slotMax[1]).toBe(2);
  });
  it('undo keeps a hand-edited slot row', () => {
    const r = ranger1();
    const four = levelTo(r, 'class/ranger', 5);
    const edited = { ...four, slotMax: [0, 4, 3, 0, 0, 0, 0, 0, 0, 0] };
    expect(undoPreview(edited)!.unrestored).toContain('slotMax');
    expect(undoLevel(edited).slotMax.slice(0, 3)).toEqual([0, 4, 3]);
  });
  it('prepare step limits: a Warlock’s equals pactLvl, a Ranger 4 / Sorcerer 3 prepares no level-2 Ranger spells', () => {
    const w = at(up(fresh({ cha: 13 }), { cls: 'class/warlock' }, A({ flows: { 'profs/skills': flow({ skills: ['insight'] }), 'feature:feature/warlock/eldritch-invocations@1': flow({ inv: ['x'] }) } })), 'class/warlock', 2);
    const wp = levelPlan(w, { row: w.classes[0].id }, cat, A())!.steps.find((s) => s.kind === 'prepare')!;
    expect(wp.maxLvl).toBe(2);
    const rs = at(at(levelTo(ranger1({ dex: 13, wis: 13, cha: 13 }), 'class/ranger', 3), 'class/ranger', 3), 'class/ranger', 3);
    const both = up(rs, { cls: 'class/sorcerer' }, fixed({ anyway: true }));
    const r4 = levelPlan(at(both, 'class/sorcerer', 3), { row: row(both, 'class/ranger').id }, cat, A())!.steps.find((s) => s.kind === 'prepare')!;
    expect(r4.maxLvl).toBe(1);
  });
});
const effScoreOf = (c: Character, a: 'str') => c.abil[a] + c.grants.filter((g) => g.kind === 'abil' && g.ab === a).reduce((t, g) => t + Number(g.val), 0);

// ---- Level screens as data ----
describe('levelScreens and levelStepReady', () => {
  const FIXED = { mode: 'fixed' as const, val: 6 };
  const alertFeat: Entry = { id: 'feat/alert', kind: 'feat', name: 'Alert', src: 'srd', desc: '', cat: 'general', grants: [] } as Entry;
  const acFeat: Entry = { id: 'feat/ac-feat', kind: 'feat', name: 'AC Feat', src: 'srd', desc: '', cat: 'general', grants: [{ id: 'g1', kind: 'ac', name: 'AC +1', acMode: 'bonus', val: '1' }] } as Entry;
  const catW = mergeCatalog([...entries, weapon('longsword'), weapon('dagger'), weapon('spear'), alertFeat, acFeat], null);
  const screens = (c: Character, pick: ClassPick, a: LevelAnswers, o?: Parameters<typeof levelScreens>[4], k = catW) => {
    const plan = levelPlan(c, pick, k, a)!;
    return { plan, raised: withLevel(c, pick, k).c, s: levelScreens(withLevel(c, pick, k).c, plan, k, a, o) };
  };
  const f3 = () => levelTo(fighter1(), 'class/fighter', 3);

  it('features first, then the asking steps, summary only when asked', () => {
    const c = f3(), pick = { row: c.classes[0].id };
    const keys = screens(c, pick, A()).s.map((s) => s.key);
    expect(keys[0]).toBe('features');
    expect(keys).toContain('hp');
    expect(keys).not.toContain('summary');
    expect(screens(c, pick, A(), { summary: true }).s.at(-1)!.key).toBe('summary');
  });
  it('skip hides a step', () => {
    const { s } = screens(fresh(), { cls: 'class/rogue' }, A(), { skip: (x) => x.key === 'profs/skills' });
    expect(s.some((x) => x.key.startsWith('profs/skills'))).toBe(false);
    expect(screens(fresh(), { cls: 'class/rogue' }, A()).s.some((x) => x.key === 'profs/skills/_/skills')).toBe(true);
  });
  it('the ASI feat adds its flow screens, and the level is unfinished until they are ready', () => {
    const c = f3(), pick = { row: c.classes[0].id };
    const a = A({ hp: FIXED, asi: { feat: 'feat/ability-score-improvement', flow: {} } });
    const { s } = screens(c, pick, a);
    const flows = s.filter((x) => x.kind === 'flow' && x.store === 'asi');
    expect(flows.length).toBeGreaterThan(0);
    expect(s.every((x) => x.ready)).toBe(false);
    // Fighter 4 also owes Weapon Mastery picks (fighter1() took none); the fixture offers three kinds.
    const done = screens(c, pick, A({ hp: FIXED, mastery: ['longsword', 'dagger', 'spear'], asi: asi('feat/ability-score-improvement', { asi: ['o1', 'o1'] }) })).s;
    expect(done.filter((x) => !x.ready).map((x) => x.key)).toEqual([]);
  });
  const isReview = (x: { kind: string; flow?: { kind: string } }) => x.kind === 'flow' && x.flow?.kind === 'review';
  it('no "Already counted" screen, also with custom AC bonuses', () => {
    const c = { ...f3(), acMods: [{ id: 'm', name: 'Ring', val: 1 }] }, pick = { row: c.classes[0].id };
    const a = A({ hp: FIXED, asi: { feat: 'feat/ac-feat', flow: {} } });
    for (const o of [{}, { review: false }]) expect(screens(c, pick, a, o).s.some(isReview)).toBe(false);
  });
  it('a spell already on the sheet still asks link or add, titled "Already on your sheet"; not with review off', () => {
    const glow = { id: 'feat/glow', kind: 'feat', name: 'Glow', src: 'srd', desc: '', cat: 'general', grants: [{ id: 'g1', kind: 'spell', name: 'Light', spell: 'Light' }] } as Entry;
    const k = mergeCatalog([...entries, glow], null), c = { ...f3(), spells: [{ id: 's1', name: 'Light', lvl: 0 } as Character['spells'][number]] };
    const pick = { row: c.classes[0].id }, a = A({ hp: FIXED, asi: { feat: 'feat/glow', flow: {} } });
    expect(screens(c, pick, a, {}, k).s.find(isReview)).toMatchObject({ title: 'Already on your sheet', ready: false });
    expect(screens(c, pick, a, { review: false }, k).s.some(isReview)).toBe(false);
  });
  it('a level never marks a grant as counted: a feature without choices and a feat', () => {
    const shell = feat('fighter', 'shell', 4, { grants: [{ id: 'g1', kind: 'ac', name: 'Shell', acMode: 'bonus', val: '1' }] });
    const k = mergeCatalog([...entries, acFeat, shell], null), c = { ...f3(), acMods: [{ id: 'm', name: 'Ring', val: 1 }] };
    const a = A({ hp: FIXED, asi: { feat: 'feat/ac-feat', flow: {} } });
    const got = applyLevel(c, levelPlan(c, { row: c.classes[0].id }, k, a)!, a, k).c.grants.filter((g) => g.kind === 'ac');
    expect(got.map((g) => [g.name, g.counted]).sort()).toEqual([['AC +1', undefined], ['Shell', undefined]]);
  });
  it('levelStepReady matches the old flags for hp, subclass and asi', () => {
    const c = f3(), pick = { row: c.classes[0].id };
    const { plan, raised } = screens(c, pick, A());
    const hp = plan.steps.find((s) => s.kind === 'hp')!, asiStep = plan.steps.find((s) => s.kind === 'asi')!;
    expect(levelStepReady(catW, raised, hp, A())).toEqual({ ready: false, missing: 'Choose fixed or rolled hit points' });
    expect(levelStepReady(catW, raised, hp, A({ hp: FIXED }))).toEqual({ ready: true });
    expect(levelStepReady(catW, raised, asiStep, A())).toEqual({ ready: false, missing: 'Choose a feat' });
    expect(levelStepReady(catW, raised, asiStep, A({ asi: { feat: 'feat/ability-score-improvement', flow: {} } }))).toEqual({ ready: true });
    const c2 = levelTo(fighter1(), 'class/fighter', 2);
    const p3 = levelPlan(c2, { row: c2.classes[0].id }, catW, A())!;
    const subStep = p3.steps.find((s) => s.kind === 'subclass')!;
    expect(levelStepReady(catW, c2, subStep, A())).toEqual({ ready: false, missing: 'Choose a subclass' });
    // A typed name that was deleted again is no answer: the level would finish without a subclass.
    for (const sub of ['name:', 'name:  ']) expect(levelStepReady(catW, c2, subStep, A({ sub })).ready).toBe(false);
    expect(levelStepReady(catW, c2, subStep, A({ sub: 'name:Homebrew' })).ready).toBe(true);
    expect(levelStepReady(catW, c2, subStep, A({ sub: 'subclass/fighter/eldritch-knight' }))).toEqual({ ready: true });
  });
  it('cantrips, prepare and mastery now need min(owed, offered)', () => {
    const cant = { key: 'cantrips:x', kind: 'cantrips' as const, title: 'Pick 2 cantrips', owed: 2, list: 'sorcerer', maxLvl: 0 };
    const c = fresh();
    expect(levelSpellOptions(catW, c, cant).map((e) => e.id)).toEqual(['spell/fire-bolt']);
    expect(levelStepReady(catW, c, cant, A())).toEqual({ ready: false, missing: 'Choose 1' });
    expect(levelStepReady(catW, c, cant, A({ spells: { 'cantrips:x': ['spell/fire-bolt'] } }))).toEqual({ ready: true });
    const known = { ...c, spells: [{ id: 's', name: 'fire-bolt', lvl: 0, cid: 'spell/fire-bolt' } as Character['spells'][number]] };
    expect(levelStepReady(catW, known, cant, A())).toEqual({ ready: true });
    const prep = { key: 'prepare:x', kind: 'prepare' as const, title: 'Prepare 2 more', owed: 2, list: 'ranger', maxLvl: 2 };
    expect(levelStepReady(catW, c, prep, A({ spells: { 'prepare:x': ['spell/cure'] } }))).toEqual({ ready: false, missing: 'Choose 1 more' });
    const mast = { key: 'mastery@4', kind: 'mastery' as const, title: 'Weapon Mastery', owed: 2, held: ['longsword', 'dagger'] };
    expect(masteryList(catW, c, mast, A()).options.map((e) => e.id)).toEqual(['item/spear']);
    expect(levelStepReady(catW, c, mast, A({ mastery: ['spear'] }))).toEqual({ ready: true });
    expect(levelStepReady(catW, c, mast, A({ mastery: ['dagger'] }))).toEqual({ ready: false, missing: 'Choose 1' });
  });
  it('a taken feat at an ASI is "Already on your sheet"', () => {
    const c0 = f3(), c = { ...c0, feats: [...c0.feats, { id: 'fa', g: 'feat', name: 'Alert', desc: '', cid: 'feat/alert' }] } as Character;
    const { plan, raised } = screens(c, { row: c.classes[0].id }, A());
    const asiStep = plan.steps.find((s) => s.kind === 'asi')!;
    expect(levelStepReady(catW, raised, asiStep, A({ asi: { feat: 'feat/alert', flow: {} } })).missing).toBe('Already on your sheet: Alert');
  });
  it('a prerequisite warning gates the features screen until "anyway"', () => {
    const r = ranger1();
    const { s } = screens(r, { cls: 'class/wizard' }, A({ hp: FIXED }));
    expect(s[0]).toMatchObject({ key: 'features', ready: false });
    expect(s[0].missing).toMatch(/^Needs /);
    expect(screens(r, { cls: 'class/wizard' }, A({ hp: FIXED, anyway: true })).s[0].ready).toBe(true);
  });
  it('stepEntry: the feature itself, or a wrapper holding only the step choice', () => {
    const { plan } = screens(fresh(), { cls: 'class/rogue' }, A());
    const profs = plan.steps.find((s) => s.key === 'profs/skills')!;
    expect(stepEntry(plan, profs)).toMatchObject({ id: 'feature/rogue/proficiencies', grants: [profs.choice] });
    const exp = plan.steps.find((s) => s.kind === 'feature' && s.entry?.id === 'feature/rogue/expertise')!;
    expect(stepEntry(plan, exp)).toBe(exp.entry);
    expect(asks(exp)).toBe(true);
  });
});

describe('applyLevel noLinks', () => {
  it('a level feature granting a spell the sheet already has links it, with noLinks and without; only the answer "new" adds a second row', () => {
    const gift = feat('ranger', 'gift', 2, { grants: [{ id: 'g1', kind: 'spell', name: 'Light', spell: 'Light' }] });
    const k = mergeCatalog([...entries, gift], null);
    const r1 = { ...ranger1(), spells: [{ id: 's1', name: 'Light', lvl: 0 } as Character['spells'][number]] };
    const pick = { row: r1.classes[0].id }, ans = fixed();
    const plan = levelPlan(r1, pick, k, ans)!;
    expect(applyLevel(r1, plan, ans, k, { noLinks: true }).c.spells.filter((s) => s.name === 'Light')).toHaveLength(1);
    expect(applyLevel(r1, plan, ans, k).c.spells.filter((s) => s.name === 'Light')).toHaveLength(1);
    const asNew = { ...ans, flows: { [plan.steps.find((s) => s.entry?.id === gift.id)!.key]: { '': { picks: {}, counted: {}, links: { g1: 'new' as const } } } } };
    expect(applyLevel(r1, plan, asNew, k).c.spells.filter((s) => s.name === 'Light')).toHaveLength(2);
  });
});

describe('spell steps name their class', () => {
  it('a class with its own tables: titles and source name the class row, keys unchanged', () => {
    const r = ranger1({ dex: 13, wis: 13, cha: 13 });
    const plan = levelPlan(r, { cls: 'class/sorcerer' }, cat, A())!;
    const cantrips = plan.steps.find((s) => s.kind === 'cantrips')!, prepare = plan.steps.find((s) => s.kind === 'prepare')!;
    expect([cantrips.title, prepare.title]).toEqual(['Sorcerer cantrips: pick 4', 'Sorcerer spells: prepare 2 more']);
    expect([cantrips.key, prepare.key]).toEqual(['cantrips:class/sorcerer@1', 'prepare:class/sorcerer@1']);
    expect(prepare.source).toBe('From the Sorcerer table at Sorcerer level 1.');
  });
  it('a subclass casting grant names the subclass (Eldritch Knight)', () => {
    // The grant is on the sheet from level 3, so level 4's rise in prepared spells is the first step it drives.
    const c2 = levelTo(fighter1(), 'class/fighter', 2);
    const ans = fixed({ sub: 'subclass/fighter/eldritch-knight' });
    const ek3 = applyLevel(c2, levelPlan(c2, { row: c2.classes[0].id }, cat, ans)!, ans, cat).c;
    const prepare = levelPlan(ek3, { row: ek3.classes[0].id }, cat, fixed())!.steps.find((s) => s.kind === 'prepare')!;
    // This fixture names subclasses by slug; the catalog's name reads "Eldritch Knight".
    const sub = ek3.classes[0].sub;
    expect(sub).toBe('eldritch-knight');
    expect(prepare.title).toBe(sub + ' spells: prepare 1 more');
    expect(prepare.source).toBe(`From the ${sub} table at ${ek3.classes[0].name} level 4.`);
  });
});


describe('species traits of a later character level', () => {
  const sp: Entry[] = [{ id: 'species/zz', kind: 'species', name: 'Zz', src: 'srd', desc: '', sizes: 'medium', speed: 30 } as Entry,
    { id: 'trait/zz/late', kind: 'trait', name: 'Late', src: 'srd', desc: '', species: 'zz', lvl: 3, grants: [] } as Entry];
  const local = mergeCatalog([...entries, ...sp], null);
  const upL = (c: Character) => applyLevel(c, levelPlan(c, { row: c.classes[0].id }, local, fixed())!, fixed(), local).c;
  it('waits in the species description, comes at its level under the species, and goes with an undo', () => {
    const one = addFromCatalog(ranger1(), local, local.byId.get('species/zz')!, { picks: {}, counted: {}, links: {} });
    const zz = one.feats.find((f) => f.cid === 'species/zz')!;
    expect(one.feats.some((f) => f.cid === 'trait/zz/late')).toBe(false);
    expect(zz.desc).toContain('Late: added at character level 3.');
    const two = upL(one);
    expect(two.feats.some((f) => f.cid === 'trait/zz/late')).toBe(false);
    const three = upL(two);
    expect(three.feats.filter((f) => f.cid === 'trait/zz/late').map((f) => [f.from, f.minLvl])).toEqual([['feature:' + zz.id, undefined]]);
    expect(undoLevel(three).feats.some((f) => f.cid === 'trait/zz/late')).toBe(false);
  });
});

// Replace a known option on level-up (AU p.13; PHB p.93, p.141, p.153). A Battle Master whose maneuvers swap when the
// count grows, and a Warlock whose invocations swap at every Warlock level.
describe('swap a known option', () => {
  const M = (m: string) => 'feature/fighter/battle-master/' + m, I = (m: string) => 'feature/warlock/' + m;
  const man = (m: string, p: Partial<FeatureEntry> = {}) => feat('fighter', 'battle-master/' + m, 3, { name: m, sub: 'battle-master', of: 'maneuver', ...p });
  const inv = (m: string, p: Partial<FeatureEntry> = {}) => feat('warlock', m, 1, { name: m, of: 'invocation', ...p });
  const base = entries.filter((e) => e.id !== 'feature/warlock/eldritch-invocations');
  const own: Entry[] = [
    sub('fighter', 'battle-master'),
    feat('fighter', 'combat-superiority', 3, { sub: 'battle-master', grants: [{ kind: 'choice', id: 'man', name: 'Maneuvers', pick: 3, pickAt: '3:3,7:5', pool: 'feature:of=maneuver', swapOn: 'pick' }] }),
    ...['ambush', 'bait', 'brace', 'feint', 'lunge', 'parry'].map((m) => man(m)),
    man('studied', { grants: [{ kind: 'choice', id: 'sk', name: 'Skill', pick: 1, pool: 'skill:any' }] }),
    feat('warlock', 'eldritch-invocations', 1, { grants: [{ kind: 'choice', id: 'inv', name: 'Invocations', pick: 1, pickAt: '1:1,2:3,7:4', pool: 'feature:of=invocation', swapOn: 'level' }] }),
    ...['pact-of-the-blade', 'agonizing', 'armor', 'mask'].map((m) => inv(m)),
    inv('thirsting-blade', { prereq: 'feature=pact-of-the-blade' }),
    inv('lessons', { grants: [{ kind: 'choice', id: 'sk', name: 'Skill', pick: 1, pool: 'skill:any' }] })
  ];
  const sc = mergeCatalog([...base, ...own], null);
  const go = (c: Character, pick: ClassPick, ans: LevelAnswers, k = sc) => applyLevel(c, levelPlan(c, pick, k, ans)!, ans, k).c;
  const rowOf = (c: Character, id: string) => c.classes.find((r) => r.clsId === id)!.id;
  const csKey = 'swap:feature/fighter/combat-superiority/man@7';
  const f2 = (() => { const c = go(fresh(), { cls: 'class/fighter' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }) } })); return go(c, { row: rowOf(c, 'class/fighter') }, fixed()); })();
  const f3 = go(f2, { row: rowOf(f2, 'class/fighter') }, fixed({ sub: 'subclass/fighter/battle-master', flows: { 'feature:feature/fighter/combat-superiority@3': flow({ man: [M('ambush'), M('bait'), M('brace')] }) } }));
  const f6 = [4, 5, 6].reduce((c) => go(c, { row: rowOf(c, 'class/fighter') }, fixed()), f3);
  const cs = (c: Character) => c.feats.find((f) => f.cid === 'feature/fighter/combat-superiority')!;
  const known = (c: Character) => c.feats.filter((f) => f.from === 'feature:' + cs(c).id).map((f) => f.cid).sort();
  const planOf = (c: Character, cls: string, ans: LevelAnswers = A(), k = sc) => levelPlan(c, { row: rowOf(c, cls) }, k, ans)!;
  const raisedOf = (c: Character, cls: string) => withLevel(c, { row: rowOf(c, cls) }).c;
  const swapStep = (c: Character, cls: string) => planOf(c, cls).steps.find((s) => s.kind === 'swap')!;
  const swapAt7 = (out: string, into: string) => go(f6, { row: rowOf(f6, 'class/fighter') }, fixed({ swaps: { [csKey]: { out: M(out), in: M(into) } } }));
  const warlock = (two: string[]) => {
    let c = go(fresh({ cha: 16 }), { cls: 'class/warlock' }, A({ flows: { 'profs/skills': flow({ skills: ['stealth'] }), 'feature:feature/warlock/eldritch-invocations@1': flow({ inv: [I('pact-of-the-blade')] }) } }));
    c = go(c, { row: rowOf(c, 'class/warlock') }, fixed({ flows: { 'grow:feature/warlock/eldritch-invocations/inv@2': flow({ inv: two.map(I) }) } }));
    for (let i = 3; i <= 5; i++) c = go(c, { row: rowOf(c, 'class/warlock') }, fixed());
    return c;
  };

  it('offer', () => {
    const steps = planOf(f6, 'class/fighter').steps;
    const i = steps.findIndex((s) => s.kind === 'swap');
    expect(steps[i - 1].kind).toBe('grow');
    expect(steps[i].key).toBe(csKey);
    expect([...steps[i].held!].sort()).toEqual([M('ambush'), M('bait'), M('brace')]);
    expect(asks(steps[i])).toBe(true);
  });
  it('level swap without owed picks', () => {
    const steps = planOf(warlock(['agonizing', 'armor']), 'class/warlock').steps;
    expect(steps.some((s) => s.kind === 'grow')).toBe(false);
    expect(steps.filter((s) => s.kind === 'swap').map((s) => s.key)).toEqual(['swap:feature/warlock/eldritch-invocations/inv@6']);
  });
  it('skip', () => {
    const st = swapStep(f6, 'class/fighter');
    expect(levelStepReady(sc, raisedOf(f6, 'class/fighter'), st, fixed())).toEqual({ ready: true });
    const c = go(f6, { row: rowOf(f6, 'class/fighter') }, fixed());
    expect(known(c)).toEqual([M('ambush'), M('bait'), M('brace')]);
    expect(Object.keys(c.levels.at(-1)!.picks).some((k) => k.startsWith('swap:'))).toBe(false);
  });
  it('replace', () => {
    const oldId = f6.feats.find((f) => f.cid === M('ambush'))!.id;
    const c = swapAt7('ambush', 'feint');
    expect(known(c)).toEqual([M('bait'), M('brace'), M('feint')]);
    expect(c.levels.at(-1)!.picks['swap:' + cs(c).id + '/man']).toEqual([M('ambush'), M('feint'), oldId]);
  });
  it('invocation prerequisite', () => {
    const c = warlock(['thirsting-blade', 'agonizing']), st = swapStep(c, 'class/warlock');
    const out = swapOptions(sc, raisedOf(c, 'class/warlock'), st, fixed()).out.map((o) => o.value);
    expect(out).not.toContain(I('pact-of-the-blade'));
    expect(out).toContain(I('agonizing'));
  });
  it('a new pick of this level keeps its prerequisite out of the swap', () => {
    const w = warlock(['agonizing', 'armor']), w6 = go(w, { row: rowOf(w, 'class/warlock') }, fixed());
    const st = swapStep(w6, 'class/warlock'), r = raisedOf(w6, 'class/warlock');
    const ans = fixed({ flows: { 'grow:feature/warlock/eldritch-invocations/inv@7': flow({ inv: [I('thirsting-blade')] }) }, swaps: { [st.key]: { out: I('pact-of-the-blade'), in: I('mask') } } });
    expect(swapOptions(sc, r, st, ans).out.map((o) => o.value)).not.toContain(I('pact-of-the-blade'));
    expect(levelStepReady(sc, r, st, ans).ready).toBe(false);
  });
  it('in never offers the option going out', () => {
    const st = swapStep(f6, 'class/fighter'), r = raisedOf(f6, 'class/fighter');
    expect(swapOptions(sc, r, st, fixed({ swaps: { [csKey]: { out: M('ambush'), in: '' } } })).in.map((o) => o.value)).not.toContain(M('ambush'));
    expect(levelStepReady(sc, r, st, fixed({ swaps: { [csKey]: { out: M('ambush'), in: M('ambush') } } })).ready).toBe(false);
  });
  it('options with their own choices are offered neither out nor in', () => {
    const withStudied = addFromCatalog(f6, sc, sc.byId.get(M('studied'))!, { picks: { sk: ['arcana'] }, counted: {}, links: {}, from: 'feature:' + cs(f6).id });
    const st = swapStep(withStudied, 'class/fighter');
    expect(st.held).toContain(M('studied'));
    const o = swapOptions(sc, raisedOf(withStudied, 'class/fighter'), st, fixed());
    expect(o.out.map((x) => x.value)).not.toContain(M('studied'));
    expect(swapOptions(sc, raisedOf(f6, 'class/fighter'), swapStep(f6, 'class/fighter'), fixed({ swaps: { [csKey]: { out: M('ambush'), in: '' } } })).in.map((x) => x.value)).not.toContain(M('studied'));
  });
  it('an option whose pick is changed on the sheet asks nothing here, so it is offered out and in', () => {
    const ward = man('ward', { grants: [{ id: 'g1', kind: 'repick', name: 'Ward', pool: 'skill:any', opens: 'any' }] });
    const k = mergeCatalog([...base, ...own, ward], null);
    const inOf = (c: Character, out: string) => swapOptions(k, raisedOf(c, 'class/fighter'), planOf(c, 'class/fighter', A(), k).steps.find((s) => s.kind === 'swap')!, fixed({ swaps: { [csKey]: { out: M(out), in: '' } } }));
    expect(inOf(f6, 'ambush').in.map((o) => o.value)).toContain(M('ward'));
    const has = addFromCatalog(f6, k, ward, { picks: {}, counted: {}, links: {}, from: 'feature:' + cs(f6).id });
    expect(inOf(has, 'ambush').out.map((o) => o.value)).toContain(M('ward'));
  });
  it('in respects prerequisites without the option going out', () => {
    const c = warlock(['agonizing', 'armor']), st = swapStep(c, 'class/warlock'), r = raisedOf(c, 'class/warlock');
    const key = st.key, into = (out: string) => swapOptions(sc, r, st, fixed({ swaps: { [key]: { out: I(out), in: '' } } })).in.map((o) => o.value);
    expect(into('pact-of-the-blade')).not.toContain(I('thirsting-blade'));
    expect(into('agonizing')).toContain(I('thirsting-blade'));
  });
  it('swap and new pick never take the same option', () => {
    const growKey = 'grow:feature/fighter/combat-superiority/man@7';
    const ans = fixed({ flows: { [growKey]: flow({ man: [M('feint'), M('lunge')] }) }, swaps: { [csKey]: { out: M('ambush'), in: M('parry') } } });
    const plan = planOf(f6, 'class/fighter', ans), r = raisedOf(f6, 'class/fighter'), st = plan.steps.find((s) => s.kind === 'swap')!;
    const into = swapOptions(sc, r, st, ans).in.map((o) => o.value);
    expect(into).not.toContain(M('feint'));
    expect(into).not.toContain(M('lunge'));
    const growScreen = levelScreens(r, plan, sc, ans).find((x) => x.kind === 'flow' && x.step.key === growKey)!;
    expect(growScreen.kind === 'flow' && growScreen.step.held).toContain(M('parry'));
    const clash = fixed({ flows: { [growKey]: flow({ man: [M('feint'), M('lunge')] }) }, swaps: { [csKey]: { out: M('ambush'), in: M('feint') } } });
    expect(levelStepReady(sc, r, st, clash)).toEqual({ ready: false, missing: 'Already picked on this level: feint' });
  });
  it('undo', () => {
    const before = f6.feats.find((f) => f.cid === M('ambush'))!;
    const back = undoLevel(swapAt7('ambush', 'feint'), sc);
    const a = back.feats.find((f) => f.cid === M('ambush'))!;
    expect(a.id).toBe(before.id);
    expect(a.from).toBe(before.from);
    expect(back.feats.some((f) => f.cid === M('feint'))).toBe(false);
    expect(undoPreview(swapAt7('ambush', 'feint'), sc)!.lost).toEqual([]);
  });
  it('undo the swap level, then the level that added the old option', () => {
    let c = undoLevel(swapAt7('ambush', 'feint'), sc);
    for (let i = 0; i < 4; i++) c = undoLevel(c, sc);
    expect(c.feats.some((f) => f.cid === M('ambush'))).toBe(false);
    expect(noIds(c)).toEqual(noIds(f2));
  });
  it('undo with the owner feature removed', () => {
    const c7 = swapAt7('ambush', 'feint');
    const c = removeRef(c7, { kind: 'feature', id: cs(c7).id });
    expect(undoPreview(c, sc)!.lost).toEqual(['ambush can’t be restored: the feature it came from is gone']);
    const back = undoLevel(c, sc);
    expect(back.feats.some((f) => f.cid === M('feint') || f.cid === M('ambush'))).toBe(false);
  });
  it('undo with the old option back on the sheet by hand', () => {
    const c7 = swapAt7('ambush', 'feint');
    const c = addFromCatalog(c7, sc, sc.byId.get(M('ambush'))!, { picks: {}, counted: {}, links: {}, from: 'feature:' + cs(c7).id });
    expect(undoPreview(c, sc)!.lost).toEqual(['ambush can’t be restored: it is on your sheet already']);
    expect(undoLevel(c, sc).feats.filter((f) => f.cid === M('ambush'))).toHaveLength(1);
  });
  it('undo with a restored option that now has choices', () => {
    const k = mergeCatalog([...base, ...own.filter((e) => e.id !== M('ambush')), man('ambush', { grants: [{ kind: 'choice', id: 'sk', name: 'Skill', pick: 1, pool: 'skill:any' }] })], null);
    const c7 = swapAt7('ambush', 'feint');
    expect(undoPreview(c7, k)!.lost).toEqual(['ambush can’t be restored: it now asks questions of its own']);
    const back = undoLevel(c7, k);
    expect(back.feats.some((f) => f.cid === M('ambush') || f.cid === M('feint'))).toBe(false);
  });
  it('undo with the old option missing from the catalog', () => {
    const k = mergeCatalog([...base, ...own.filter((e) => e.id !== M('ambush'))], null);
    const c7 = swapAt7('ambush', 'feint');
    expect(undoPreview(c7, k)!.lost).toEqual(['Ambush can’t be restored: its catalog entry isn’t on this device']);
    expect(undoPreview(c7)!.lost).toEqual(['Ambush can’t be restored: its catalog entry isn’t on this device']);
    const back = undoLevel(c7, k);
    expect(back.classes[0].lvl).toBe(6);
    expect(back.feats.some((f) => f.cid === M('ambush') || f.cid === M('feint'))).toBe(false);
  });
  it('runes: two at 3, a swap at each later Fighter level, a third at 7 that may need level 7 (TCE p.44)', () => {
    const R = (m: string) => 'feature/fighter/rune-knight/' + m;
    const rune = (m: string, p: Partial<FeatureEntry> = {}) => feat('fighter', 'rune-knight/' + m, 3, { name: m, sub: 'rune-knight', of: 'rune', ...p });
    const k = mergeCatalog([...base, sub('fighter', 'rune-knight'), rune('cloud'), rune('fire'), rune('frost'), rune('hill', { lvl: 7, prereq: 'lvl>=7' }),
      feat('fighter', 'rune-knight/carver', 3, { sub: 'rune-knight', grants: [{ kind: 'choice', id: 'rune', name: 'Runes', pick: 2, pickAt: '3:2,7:3,10:4,15:5', pool: 'feature:of=rune', swapOn: 'level' }] })], null);
    const next = (c: Character, p: Partial<LevelAnswers> = {}) => go(c, { row: rowOf(c, 'class/fighter') }, fixed(p), k);
    const runes = (c: Character) => c.feats.filter((f) => f.from?.startsWith('feature:') && k.byId.get(f.cid!)?.kind === 'feature' && (k.byId.get(f.cid!) as FeatureEntry).of === 'rune').map((f) => f.cid).sort();
    const kinds = (c: Character) => planOf(c, 'class/fighter', A(), k).steps.filter((s) => s.choice?.id === 'rune').map((s) => s.kind);
    const c3 = next(f2, { sub: 'subclass/fighter/rune-knight', flows: { [`feature:${R('carver')}@3`]: flow({ rune: [R('cloud'), R('fire')] }) } });
    expect(runes(c3)).toEqual([R('cloud'), R('fire')]);
    expect(kinds(c3)).toEqual(['swap']);
    const st = planOf(c3, 'class/fighter', A(), k).steps.find((s) => s.kind === 'swap')!;
    expect(swapOptions(k, raisedOf(c3, 'class/fighter'), st, fixed()).in.map((o) => o.value)).toEqual([R('frost')]);
    const c4 = next(c3, { swaps: { [st.key]: { out: R('cloud'), in: R('frost') } } });
    expect(runes(c4)).toEqual([R('fire'), R('frost')]);
    const c6 = next(next(c4));
    expect(kinds(c6)).toEqual(['grow', 'swap']);
    const c7 = next(c6, { flows: { [`grow:${R('carver')}/rune@7`]: flow({ rune: [R('hill')] }) } });
    expect(runes(c7)).toEqual([R('fire'), R('frost'), R('hill')]);
    expect(c7.feats.find((f) => f.cid === R('hill'))!.minLvl).toBeUndefined();
  });
  it('nothing is counted: an option picked, one swapped in, and one an undo restores', () => {
    const shell = man('shell', { grants: [{ id: 'g1', kind: 'ac', name: 'Shell', acMode: 'bonus', val: '1' }] }), k = mergeCatalog([...base, ...own, shell], null);
    const c = { ...f6, acMods: [{ id: 'm', name: 'Ring', val: 1 }] }, pick = { row: rowOf(f6, 'class/fighter') };
    const ac = (x: Character) => x.grants.filter((g) => g.kind === 'ac').map((g) => [g.name, g.counted]);
    expect(ac(go(c, pick, fixed({ flows: { 'grow:feature/fighter/combat-superiority/man@7': flow({ man: [M('shell'), M('lunge')] }) } }), k))).toEqual([['Shell', undefined]]);
    expect(ac(go(c, pick, fixed({ swaps: { [csKey]: { out: M('ambush'), in: M('shell') } } }), k))).toEqual([['Shell', undefined]]);
    const has = addFromCatalog(c, k, shell, { picks: {}, counted: {}, links: {}, from: 'feature:' + cs(f6).id });
    const gone = go(has, pick, fixed({ swaps: { [csKey]: { out: M('shell'), in: M('feint') } } }), k);
    expect(ac(gone)).toEqual([]);
    expect(ac(undoLevel(gone, k))).toEqual([['Shell', undefined]]);
  });
});

describe('acBonusLine', () => {
  const g = (id: string, p: object = {}) => ({ id, kind: 'ac', name: 'Shell', acMode: 'bonus', val: '1', from: 'feature:f', ...p }) as Character['grants'][number];
  const c = (grants: Character['grants'], ...mods: [string, number][]): Character => ({ ...blankCharacter(), grants, acMods: mods.map(([name, val], i) => ({ id: 'm' + i, name, val })) });
  const line = (mods: [string, number][], was: Character['grants'], now: Character['grants']) => acBonusLine(c(was, ...mods), c(now, ...mods));
  it('names the added bonus and the custom ones, also for one that is switched on later', () => {
    const text = 'AC bonus added: Shell. Your custom AC bonuses: Ring, Cloak. If one of them is the same bonus, remove it from the sheet, or it counts twice.';
    expect(line([['Ring', 1], ['Cloak', 1]], [], [g('a')])).toBe(text);
    expect(line([['Ring', 1], ['Cloak', 1]], [], [g('a', { when: 'active' })])).toBe(text);
  });
  it('names the feature that gives the bonus, once, not the grant', () => {
    const now = { ...c([g('a', { name: '+2 AC' }), g('b', { name: '+1 AC' })], ['Ring', 1]), feats: [{ id: 'f', g: 'class' as const, name: 'Stone Skin', desc: '' }] };
    expect(acBonusLine(c([], ['Ring', 1]), now)).toContain('AC bonus added: Stone Skin. ');
  });
  it('no line without a custom bonus, with only a penalty, without a new AC bonus, or for another kind of AC grant', () => {
    expect(line([], [], [g('a')])).toBeUndefined();
    expect(line([['Curse', -2]], [], [g('a')])).toBeUndefined();
    expect(line([['Ring', 1]], [g('a')], [g('a')])).toBeUndefined();
    expect(line([['Ring', 1]], [], [g('a', { acMode: 'unarmored', ab: 'con' })])).toBeUndefined();
  });
});

describe('a level with hidden books', () => {
  const pool = (c: string) => [{ kind: 'choice' as const, id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=' + c }];
  const bolt = entries.find((e) => e.id === 'spell/fire-bolt')!;
  const bcat = mergeCatalog([...entries,
    feat('sorcerer', 'echo-spell', 2, { of: 'metamagic', src: 'tce' }), feat('sorcerer', 'hush-spell', 2, { of: 'metamagic', src: 'tce' }),
    { ...cls('Witch', 6, tables('class/sorcerer')), src: 'au', spellList: 'spell/fire-bolt,spell/moth' },
    feat('witch', 'witch-subclass', 3, { src: 'au', grants: pool('witch') }), { ...sub('witch', 'coven'), src: 'au' }, feat('witch', 'moon', 3, { src: 'au', sub: 'coven' }),
    { ...bolt, id: 'spell/moth', name: 'moth', src: 'tce', classes: 'wizard' } as Entry], null);
  const view = (c: Character, pick: ClassPick) => { const raised = withLevel(c, pick, bcat).c; return { raised, v: visibleCatalog(bcat, raised) }; };

  it('counts a held option of a hidden book, and offers no other of that book', () => {
    const f = (id: string, n: string, from?: string) => ({ id, g: 'class' as const, name: n, desc: '', cid: 'feature/sorcerer/' + n, ...(from ? { from } : {}) });
    const c = withClass({ ...blankCharacter(), feats: [f('m', 'metamagic'), f('a', 'careful-spell', 'feature:m'), f('b', 'echo-spell', 'feature:m')] }, { name: 'Sorcerer', clsId: 'class/sorcerer', lvl: 9, hd: 6 });
    const pick = { row: c.classes[0].id }, { raised, v } = view(c, pick);
    const step = levelPlan(c, pick, v)!.steps.find((s) => s.choice?.id === 'meta')!;
    expect([step.owed, [...step.held!].sort()]).toEqual([2, ['feature/sorcerer/careful-spell', 'feature/sorcerer/echo-spell']]);
    const offered = poolOptions(v, raised, 'feature:of=metamagic', {}).map((o) => o.value);
    expect(offered).toContain('feature/sorcerer/echo-spell');
    expect(offered).not.toContain('feature/sorcerer/hush-spell');
  });
  it('a hidden book’s class still offers its subclass and that subclass’s features', () => {
    const c = withClass({ ...blankCharacter(), books: { au: false } }, { name: 'Witch', clsId: 'class/witch', lvl: 2, hd: 6 });
    const pick = { row: c.classes[0].id }, { raised, v } = view(c, pick);
    expect(poolOptions(v, raised, 'subclass:cls=witch', {}).map((o) => o.value)).toEqual(['subclass/witch/coven']);
    expect(levelPlan(c, pick, v, A({ sub: 'subclass/witch/coven' }))!.steps.map((s) => s.title)).toContain('moon');
  });
  it('a first Witch level offers a hidden book’s spell of her list; a Wizard gets it only with the book on', () => {
    const cantrips = (clsId: string, books?: Record<string, boolean>) => {
      const c: Character = { ...emptyCharacter(), ...(books ? { books } : {}) }, pick = { cls: clsId }, { raised, v } = view(c, pick);
      return levelSpellOptions(v, raised, levelPlan(c, pick, v)!.steps.find((s) => s.kind === 'cantrips')!).map((e) => e.id);
    };
    expect(cantrips('class/witch')).toContain('spell/moth');
    expect(cantrips('class/wizard')).not.toContain('spell/moth');
    expect(cantrips('class/wizard', { tce: true })).toContain('spell/moth');
  });
});

describe('optional class features', () => {
  it('come at no level, and change nothing else of it', () => {
    const extra = [feat('ranger', 'foe', 1, { optional: true }), feat('ranger', 'aware', 3, { optional: true, again: '5' })];
    const k = mergeCatalog([...entries, ...extra], null);
    const gained = (x: typeof cat) => {
      let c = fresh();
      const out: (string | undefined)[][] = [];
      for (let lvl = 1; lvl <= 6; lvl++) {
        const pick: ClassPick = lvl === 1 ? { cls: 'class/ranger' } : { row: c.classes[0].id };
        const ans = fixed(lvl === 3 ? { sub: 'subclass/ranger/hunter' } : {}), plan = levelPlan(c, pick, x, ans)!;
        c = applyLevel(c, plan, ans, x).c;
        out.push(c.feats.map((f) => f.cid));
      }
      return out;
    };
    expect(gained(k)).toEqual(gained(cat));
    expect(gained(k)[5]).toContain('feature/ranger/tireless');
  });
  it('one added at its level waits again once that level is undone', () => {
    const trick = feat('ranger', 'trick', 2, { optional: true, grants: [{ id: 'g1', kind: 'sense', name: 'Blindsight', range: '10' }] });
    const c = addFromCatalog(levelTo(ranger1(), 'class/ranger', 2), cat, trick, { picks: {}, counted: {}, links: {} });
    const waits = (x: Character) => laterLevel(x, x.feats.find((f) => f.cid === trick.id)!);
    expect([waits(c), waits(undoLevel(c))]).toEqual([0, 2]);
  });
});

describe('spell steps with other class lists', () => {
  const catSrd = mergeCatalog(srdEntries, null);
  const bard = (n: number) => {
    let b = applyLevel(fresh({ cha: 16 }), levelPlan(fresh({ cha: 16 }), { cls: 'class/bard' }, catSrd, fixed())!, fixed(), catSrd).c;
    while (b.classes[0].lvl < n) b = applyLevel(b, levelPlan(b, { row: b.classes[0].id }, catSrd, fixed())!, fixed(), catSrd).c;
    return b;
  };
  it('Bard 9 prepares from the Bard list only', () => {
    const b = bard(8), p = levelPlan(b, { row: b.classes[0].id }, catSrd)!;
    expect(p.steps.find((s) => s.kind === 'prepare')?.lists).toEqual(['bard']);
  });
  it('Bard 10 prepares from Bard, Cleric, Druid and Wizard; its cantrips stay Bard (SRD 5.2.1 Magical Secrets)', () => {
    const b = bard(9), p = levelPlan(b, { row: b.classes[0].id }, catSrd)!;
    const prep = p.steps.find((s) => s.kind === 'prepare')!, can = p.steps.find((s) => s.kind === 'cantrips')!;
    expect(prep.lists).toEqual(['bard', 'cleric', 'druid', 'wizard']);
    expect(levelSpellOptions(catSrd, b, prep).map((e) => e.id)).toContain('spell/spiritual-weapon');   // Cleric only
    expect(can.lists).toEqual(['bard']);   // the SRD Bard gains a cantrip at 10 (1:2,4:3,10:4)
  });

  // A hand-made Sorcerer whose subclass adds the Cleric list (shaped like a Divine Soul; invented names).
  const lists = (lvlOnly: boolean): Entry[] => [
    cls('Sorcerer', 6, { primary: 'cha', ...tables('class/sorcerer'), cantrips: '1:4,3:5' }),
    feat('sorcerer', 'sorcerer-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=sorcerer' }] }),
    sub('sorcerer', 'soul'), sub('sorcerer', 'plain'),
    feat('sorcerer', 'soul/magic', 3, { sub: 'soul', grants: [{ id: 'g1', kind: 'lists', name: 'Cleric list', target: 'sorcerer', list: 'cleric', ...(lvlOnly ? { lvlOnly: true } : {}) }] }),
    ...([['kite', 0, 'cleric'], ['rain', 1, 'cleric'], ['spark', 1, 'sorcerer']] as const)
      .map(([n, lvl, classes]) => ({ id: 'spell/' + n, kind: 'spell', name: n, src: 'srd', desc: '', lvl, school: 'x', time: 'Action', range: 'Self', classes }) as Entry)
  ];
  const prepKey = 'prepare:class/sorcerer@3';
  const sorc2 = (lc: ReturnType<typeof mergeCatalog>) => {
    let c = applyLevel(fresh({ cha: 16 }), levelPlan(fresh({ cha: 16 }), { cls: 'class/sorcerer' }, lc, fixed())!, fixed(), lc).c;
    c = applyLevel(c, levelPlan(c, { row: c.classes[0].id }, lc, fixed())!, fixed(), lc).c;
    return c;
  };
  it('a lists grant without lvlOnly widens the cantrips step too', () => {
    for (const lvlOnly of [false, true]) {
      const lc = mergeCatalog(lists(lvlOnly), null), c = sorc2(lc);
      const p = levelPlan(c, { row: c.classes[0].id }, lc, fixed({ sub: 'subclass/sorcerer/soul' }))!;
      expect(p.steps.find((s) => s.kind === 'prepare')?.lists).toEqual(['sorcerer', 'cleric']);
      expect(p.steps.find((s) => s.kind === 'cantrips')?.lists).toEqual(lvlOnly ? ['sorcerer'] : ['sorcerer', 'cleric']);
    }
  });
  it('a subclass picked at this level widens the step, and a spell from the added list is dropped when the pick changes', () => {
    const lc = mergeCatalog(lists(false), null), c = sorc2(lc), pick = { row: c.classes[0].id };
    const go = (sub: string, spells: string[]) => {
      const ans = fixed({ sub, spells: { [prepKey]: spells } }), plan = levelPlan(c, pick, lc, ans)!;
      const step = plan.steps.find((s) => s.key === prepKey)!;
      const res = applyLevel(c, plan, ans, lc).c;
      return { step, ready: levelStepReady(lc, c, step, ans).ready, offered: levelSpellOptions(lc, c, step).map((e) => e.id),
        has: (id: string) => res.spells.some((sp) => sp.cid === id), sp: (id: string) => res.spells.find((s) => s.cid === id), rec: res.levels.at(-1)!.picks[prepKey], row: res.classes[0].id };
    };
    const plain = go('subclass/sorcerer/plain', ['spell/rain']);
    expect(plain.offered).toEqual(['spell/spark']);
    expect(plain.ready).toBe(false);
    expect(plain.has('spell/rain')).toBe(false);
    expect(plain.rec ?? []).not.toContain('spell/rain');
    const both = go('subclass/sorcerer/plain', ['spell/rain', 'spell/spark']);
    expect(both.ready).toBe(true);
    expect([both.has('spell/spark'), both.has('spell/rain')]).toEqual([true, false]);
    expect(both.rec).toEqual(['spell/spark']);
    const soul = go('subclass/sorcerer/soul', ['spell/rain', 'spell/spark']);
    expect(soul.sp('spell/rain')?.cls).toBe(soul.row);
  });
});

describe('a weapon pick on each of several subclass features', () => {
  // A Monk subclass shaped like the Kensei (invented names): two picks at 3rd, one more at 6, 11 and 17 (XGE p.34–35).
  const pick = (id: string, pool: string) => [{ kind: 'choice', id, name: id, pick: 1, pool } as ChoiceSpec,
    { id: 'p-' + id, kind: 'prof', name: 'Weapon', cat: 'weapon', target: '$' + id }, { id: 'a-' + id, kind: 'atkAbil', name: 'Weapon', ab: 'dex', weapons: '$' + id }];
  const mcat = mergeCatalog([
    cls('Monk', 8, { primary: 'dex|wis' }),
    feat('monk', 'monk-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=monk' }] }),
    sub('monk', 'blade'),
    feat('monk', 'blade/path', 3, { sub: 'blade', grants: [...pick('melee', 'weapon:melee;noheavy'), ...pick('ranged', 'weapon:ranged;noheavy;+longbow')] as never }),
    ...[6, 11, 17].map((l) => feat('monk', 'blade/edge-' + l, l, { sub: 'blade', grants: pick('w', 'weapon:noheavy;+longbow') as never }))
  ], null);
  const upM = (c: Character, ans = fixed()) => applyLevel(c, levelPlan(c, { row: c.classes[0].id }, mcat, ans)!, ans, mcat).c;
  const asked = (c: Character) => levelPlan(c, { row: c.classes[0].id }, mcat, fixed({ sub: 'subclass/monk/blade' }))!.steps
    .filter((s) => s.kind === 'feature' && s.entry?.id.startsWith('feature/monk/blade/')).map((s) => [s.entry!.id, choicesOf(s.entry!).map((ch) => ch.id)]);
  it('a Kensei-like subclass asks two weapons at 3rd and one more at 6, 11 and 17 (XGE p.34–35)', () => {
    let c = applyLevel(fresh(), levelPlan(fresh(), { cls: 'class/monk' }, mcat, fixed())!, fixed(), mcat).c;
    c = upM(c);
    expect(asked(c)).toEqual([['feature/monk/blade/path', ['melee', 'ranged']]]);
    c = upM(c, fixed({ sub: 'subclass/monk/blade' }));
    while (c.classes[0].lvl < 16) {
      const n = c.classes[0].lvl + 1;
      if ([6, 11].includes(n)) expect(asked(c), String(n)).toEqual([[`feature/monk/blade/edge-${n}`, ['w']]]);
      c = upM(c);
    }
    expect(asked(c)).toEqual([['feature/monk/blade/edge-17', ['w']]]);
  });
});

describe('repeatable options, one count per copy', () => {
  const k = mergeCatalog(srdEntries, null), I = (m: string) => 'feature/warlock/' + m;
  const EI = I('eldritch-invocations'), RB = I('repelling-blast'), LESSONS = I('lessons-of-the-first-ones');
  const eldritch = k.byId.get(EI)!, inv = choicesOf(eldritch)[0];
  const add = (c: Character, v: string, nested?: Record<string, string[]>) =>
    addChoicePicks(c, k, 'ei', eldritch, 'inv', { picks: { inv: [v] }, counted: {}, links: {}, ...(nested ? { nested: { [v]: { picks: nested, counted: {}, links: {} } } } : {}) });
  // A Warlock of the level whose Eldritch Invocations hold the options.
  const lock = (lvl: number, known: string[]): Character => {
    const c = withClass({ ...blankCharacter(), abil: { ...blankCharacter().abil, cha: 16 } }, { clsId: 'class/warlock', lvl });
    return known.reduce((x, v) => add(x, v), { ...c, feats: [{ id: 'ei', g: 'class', name: 'Eldritch Invocations', desc: '', cid: EI }] } as Character);
  };
  const count = (c: Character, id = RB) => c.feats.filter((f) => f.cid === id && f.from === 'feature:ei').length;
  const planOf = (c: Character, ans: LevelAnswers) => levelPlan(c, { row: c.classes[0].id }, k, ans)!;
  const raised = (c: Character) => withLevel(c, { row: c.classes[0].id }).c;

  const two = add(add(lock(5, [I('armor-of-shadows'), I('pact-of-the-blade'), I('devils-sight')]), LESSONS, { feat: ['feat/alert'] }), LESSONS, { feat: ['feat/savage-attacker'] });
  it('two copies of Lessons of the First Ones count as two (PHB p.156)', () => {
    expect(count(two, LESSONS)).toBe(2);
    expect(heldPicks(two, k, 'ei', inv)).toHaveLength(5);
    expect(owedPicks(two, k, 'ei', eldritch, inv)).toBe(0);
    expect(planOf(two, fixed()).steps.some((s) => s.kind === 'grow' || s.kind === 'choice')).toBe(false);
  });
  it('an option without repeat still counts once', () => {
    expect(heldPicks(add(lock(5, [I('devils-sight')]), I('devils-sight')), k, 'ei', inv)).toEqual([I('devils-sight')]);
  });
  it('Lessons already known can be picked again on a later level', () => {
    const at = poolOptions(k, two, inv.pool!, {}), option = (id: string) => at.find((o) => o.value === id)!;
    const held = heldPicks(two, k, 'ei', inv);
    expect(blocksPick(LESSONS, { held, option: option(LESSONS) })).toBe(false);
    expect(blocksPick(I('devils-sight'), { held, option: option(I('devils-sight')) })).toBe(true);
  });
  it('a repeatable option without choices is taken twice in one step (PHB p.157)', () => {
    const c = lock(1, [I('armor-of-shadows')]);
    const key = planOf(c, fixed()).steps.find((s) => s.choice?.id === 'inv' && s.owed === 2)!.key;
    const ans = fixed({ flows: { [key]: flow({ inv: [RB, RB] }) } });
    expect(levelScreens(raised(c), planOf(c, ans), k, ans).find((x) => x.kind === 'flow' && x.step.key === key)!.ready).toBe(true);
    const after = applyLevel(c, planOf(c, ans), ans, k).c;
    expect(count(after)).toBe(2);
  });
  it('swapping one of two copies leaves the other, and undoing the level restores it', () => {
    const c = lock(5, [RB, RB, I('armor-of-shadows'), I('pact-of-the-blade'), I('devils-sight')]);
    const st = planOf(c, fixed()).steps.find((s) => s.kind === 'swap')!;
    const ans = fixed({ swaps: { [st.key]: { out: RB, in: I('misty-visions') } } });
    expect(levelStepReady(k, raised(c), st, ans)).toEqual({ ready: true });
    const swapped = applyLevel(c, planOf(c, ans), ans, k).c;
    expect(count(swapped)).toBe(1);
    expect(undoPreview(swapped, k)!.lost).toEqual([]);
    const ids = (x: Character) => x.feats.map((f) => f.id).sort();
    expect(count(undoLevel(swapped, k))).toBe(2);
    expect(ids(undoLevel(swapped, k))).toEqual(ids(c));
  });
  it('a swap may bring in a repeatable option that this level’s new pick took too', () => {
    const c = lock(6, [I('armor-of-shadows'), I('pact-of-the-blade'), I('devils-sight'), I('misty-visions'), I('eldritch-mind')]);
    const steps = planOf(c, fixed()).steps, grow = steps.find((s) => s.choice?.id === 'inv' && s.kind !== 'swap')!, st = steps.find((s) => s.kind === 'swap')!;
    const ans = (v: string) => fixed({ flows: { [grow.key]: flow({ inv: [v] }) }, swaps: { [st.key]: { out: I('eldritch-mind'), in: v } } });
    expect(levelStepReady(k, raised(c), st, ans(RB))).toEqual({ ready: true });
    expect(levelStepReady(k, raised(c), st, ans(I('ascendant-step'))).ready).toBe(false);
    expect(count(applyLevel(c, planOf(c, ans(RB)), ans(RB), k).c)).toBe(2);
  });
});

describe('no spell twice in one level', () => {
  const k = mergeCatalog(srdEntries, null);
  const cleric = (lvl: number, p: Partial<Character> = {}, subId = '') => withClass({ ...blankCharacter(), ...p }, { clsId: 'class/cleric', lvl, sub: subId ? 'Life Domain' : 'Homemade', subId });
  const planOf = (c: Character, ans: LevelAnswers, on = k) => levelPlan(c, { row: c.classes[0].id }, on, ans)!;
  const raise = (c: Character) => withLevel(c, { row: c.classes[0].id }).c;
  const mi = (spell1: string[]) => ({ feat: 'feat/magic-initiate', flow: flow({ list: ['cleric'], cantrips: ['spell/guidance', 'spell/light'], spell1, ab: ['wis'] }) });
  const PREP = 'prepare:class/cleric@4', CAN = 'cantrips:class/cleric@4';
  const c3 = cleric(3), raised = raise(c3);
  const at4 = (spell1: string[], prep: string[]) => fixed({ asi: mi(spell1), spells: { [PREP]: prep, [CAN]: ['spell/thaumaturgy'] } });
  const step = (c: Character, ans: LevelAnswers, kind: string, on = k) => planOf(c, ans, on).steps.find((s) => s.kind === kind)!;
  const flowScreen = (ans: LevelAnswers, at: string, c = c3, on = k) => {
    const x = levelScreens(raise(c), planOf(c, ans, on), on, ans).find((y) => y.kind === 'flow' && y.at === at)!;
    if (x.kind !== 'flow') throw new Error('no flow screen');
    return x;
  };

  it('a feat’s spell is taken in the prepare step', () => {
    const ans = at4(['spell/bless'], []), t = takenSpells(k, raised, planOf(c3, ans), ans, PREP);
    expect(t.get('spell/bless')).toBe('Ability Score Improvement');
    expect(t.has('spell/guidance')).toBe(true);
    expect(t.has('spell/cure-wounds')).toBe(false);
  });
  it('a clash makes the prepare step not ready and names the spell; the feat’s step stays ready', () => {
    const ans = at4(['spell/bless'], ['spell/bless']), plan = planOf(c3, ans);
    expect(levelStepReady(k, raised, step(c3, ans, 'prepare'), ans, plan)).toEqual({ ready: false, missing: 'Already gained on this level: Bless' });
    expect(levelScreens(raised, plan, k, ans).find((x) => x.key === PREP)!.ready).toBe(false);
    expect(flowScreen(ans, '_/spell1').ready).toBe(true);
  });
  it('the other way round: a prepared spell is blocked in the feat’s pick', () => {
    const ans = at4([], ['spell/bless']);
    expect(flowScreen(ans, '_/spell1').held).toContain('spell/bless');
    expect(flowScreen(ans, '_/spell1').missing).toBe('Choose 1');
  });
  it('a spell granted by a feature gained at the level is taken, one that waits for a later level too', () => {
    const c = cleric(2), c2 = { ...c, classes: [{ ...c.classes[0], sub: '' }] }, ans = fixed({ sub: 'subclass/cleric/life-domain' });
    const t = takenSpells(k, raise(c2), planOf(c2, ans), ans, 'prepare:class/cleric@3');
    expect(t.get('spell/bless')).toBe('Life Domain Spells');
    expect(t.has('spell/revivify')).toBe(true);   // granted at Cleric level 5
  });
  it('a swapped-in option’s spells are taken', () => {
    const I = (m: string) => 'feature/warlock/' + m, EI = I('eldritch-invocations'), base = withClass(blankCharacter(), { clsId: 'class/warlock', lvl: 5 });
    const w = addChoicePicks({ ...base, feats: [{ id: 'ei', g: 'class', name: 'Eldritch Invocations', desc: '', cid: EI }] }, k, 'ei', k.byId.get(EI)!, 'inv', { picks: { inv: [I('devils-sight')] }, counted: {}, links: {} });
    const ans = fixed({ swaps: { ['swap:' + EI + '/inv@6']: { out: I('devils-sight'), in: I('mask-of-many-faces') } } });
    expect(takenSpells(k, raise(w), planOf(w, ans), ans, 'prepare:class/warlock@6').has('spell/disguise-self')).toBe(true);
  });
  it('a pick that only names a known cantrip takes nothing (Agonizing Blast, PHB p.155)', () => {
    const AB = 'feature/warlock/agonizing-blast', EI = 'feature/warlock/eldritch-invocations';
    const w: Character = { ...withClass(blankCharacter(), { clsId: 'class/warlock', lvl: 1 }), feats: [{ id: 'ei', g: 'class', name: 'Eldritch Invocations', desc: '', cid: EI }] };
    const key = planOf(w, fixed()).steps.find((s) => s.choice?.id === 'inv' && s.kind !== 'swap')!.key;
    const ans = fixed({ flows: { [key]: { ...flow({ inv: [AB] }), ['>' + AB]: { picks: { cantrip: ['spell/eldritch-blast'] }, counted: {}, links: {} } } } });
    expect(takenSpells(k, raise(w), planOf(w, ans), ans, 'cantrips').has('spell/eldritch-blast')).toBe(false);
    const blocked = flowScreen({ ...ans, spells: { 'prepare:class/warlock@2': ['spell/hex'] } }, '>' + AB + '/cantrip', w);
    expect(blocked.held ?? []).not.toContain('spell/hex');
  });
  it('more picks for a feat on the sheet are taken (Ritual Caster, PHB p.206)', () => {
    const w: Character = { ...withClass(blankCharacter(), { clsId: 'class/wizard', lvl: 4, sub: 'Homemade' }), feats: [{ id: 'rc', g: 'feat', name: 'Ritual Caster', desc: '', cid: 'feat/ritual-caster' }] };
    const key = planOf(w, fixed(), cat).steps.find((s) => s.kind === 'grow')!.key;
    const ans = fixed({ flows: { [key]: flow({ rit: ['spell/detect'] }) } });
    expect([...takenSpells(cat, raise(w), planOf(w, ans, cat), ans, 'prepare:class/wizard@5').keys()]).toEqual(['spell/detect']);
  });
  it('a spell the ASI feat grants ranks above a pick in an earlier feature step', () => {
    const gift = feat('cleric', 'gift', 4, { name: 'Gift', grants: [{ kind: 'choice', id: 'sp', name: 'Spell', pick: 1, pool: 'spell:list=cleric;lvl=1' }, { id: 'g1', kind: 'spell', name: 'Gift', spell: '$sp', always: true }] });
    const blessed = { id: 'feat/blessed', kind: 'feat', name: 'Blessed', src: 'srd', desc: '', cat: 'general', grants: [{ id: 'g1', kind: 'spell', name: 'Bless', spell: 'spell/bless', always: true }] } as Entry;
    const on = mergeCatalog([...srdEntries, gift, blessed], null), key = 'feature:feature/cleric/gift@4';
    const ans = fixed({ flows: { [key]: flow({ sp: ['spell/bless'] }) }, asi: { feat: 'feat/blessed', flow: {} } });
    const screens = levelScreens(raised, planOf(c3, ans, on), on, ans);
    expect(screens.find((x) => x.kind === 'flow' && x.step.key === key)).toMatchObject({ ready: false, missing: 'Already gained on this level: Bless' });
    expect(screens.find((x) => x.key === 'asi@4')!.ready).toBe(true);
    // Pick against pick: the earlier step keeps the spell, the feat's step asks for another.
    const both = fixed({ flows: { [key]: flow({ sp: ['spell/bless'] }) }, asi: mi(['spell/bless']) });
    expect(flowScreen(both, '_/sp', c3, on).ready).toBe(true);
    expect(flowScreen(both, '_/spell1', c3, on)).toMatchObject({ ready: false, missing: 'Already gained on this level: Bless' });
  });
  it('a feature already on the sheet takes nothing', () => {
    const c = cleric(2, { feats: [{ id: 'ld', g: 'sub', name: 'Life Domain Spells', desc: '', cid: 'feature/cleric/life-domain/life-domain-spells' }] }, 'subclass/cleric/life-domain');
    const ans = fixed(), plan = planOf(c, ans);
    expect(plan.steps.some((s) => s.onSheet === 'ld')).toBe(true);
    expect(takenSpells(k, raise(c), plan, ans, 'prepare:class/cleric@3').has('spell/bless')).toBe(false);
  });
  it('with no clash every pick is on the sheet once', () => {
    const ans = at4(['spell/bless'], ['spell/cure-wounds']), plan = planOf(c3, ans);
    expect(levelScreens(raised, plan, k, ans, { review: false }).filter((x) => !x.ready).map((x) => x.key)).toEqual([]);
    expect(applyLevel(c3, plan, ans, k).c.spells.map((s) => s.name).sort()).toEqual(['Bless', 'Cure Wounds', 'Guidance', 'Light', 'Thaumaturgy']);
  });
  it('a list shortened by taken spells never strands the level', () => {
    const ans0 = at4(['spell/bless'], []), prep = { ...step(c3, ans0, 'prepare'), owed: 999 };
    const rest = levelSpellOptions(k, raised, prep).map((e) => e.id).filter((id) => id !== 'spell/bless');
    const ans = at4(['spell/bless'], rest), plan = planOf(c3, ans);
    expect(levelStepReady(k, raised, prep, ans, plan)).toEqual({ ready: true });
    expect(levelStepReady(k, raised, prep, at4(['spell/bless'], rest.slice(1)), plan).missing).toBe('Choose 1 more');
  });
});

describe('no option twice in one level, picked by two features', () => {
  const I = (s: string) => 'feature/warlock/' + s, OWN = I('eldritch-invocations');
  // A feature of the same level with a pick from the same options.
  const k = mergeCatalog([...srdEntries, feat('warlock', 'extra-option', 7, { grants: [{ kind: 'choice', id: 'x', name: 'Extra', pick: 1, pool: 'feature:of=invocation' }] })], null);
  const known = [I('armor-of-shadows'), I('pact-of-the-blade'), I('devils-sight'), I('mask-of-many-faces'), I('eldritch-mind')];
  const c0 = withClass(blankCharacter(), { name: 'Warlock', clsId: 'class/warlock', lvl: 6, sub: 'Homemade' });
  const c = addFromCatalog(c0, k, k.byId.get(OWN)!, { picks: { inv: known }, counted: {}, links: {} });
  const raised = withLevel(c, { row: c.classes[0].id }).c, X = `feature:${I('extra-option')}@7`, GROW = `grow:${OWN}/inv@7`, SWAP = `swap:${OWN}/inv@7`;
  const look = (ans: LevelAnswers) => {
    const plan = levelPlan(c, { row: c.classes[0].id }, k, ans)!, all = levelScreens(raised, plan, k, ans);
    return (key: string) => all.find((s) => 'step' in s && s.step.key === key)!;
  };
  const both = (x: string[], inv: string[]) => fixed({ flows: { [X]: flow({ x }), [GROW]: flow({ inv }) } });

  it('the option one step took is struck through in the other', () => {
    expect(look(both([I('misty-visions')], []))(GROW)).toMatchObject({ held: expect.arrayContaining([I('misty-visions')]) });
    expect(look(both([], [I('misty-visions')]))(X)).toMatchObject({ held: expect.arrayContaining([I('misty-visions')]) });
  });
  it('the same option in both: the lower step asks for another, the upper stays ready', () => {
    const s = look(both([I('misty-visions')], [I('misty-visions')]));
    expect(s(X).ready).toBe(true);
    expect(s(GROW)).toMatchObject({ ready: false, missing: 'Already gained on this level: Misty Visions' });
    expect(look(both([I('misty-visions')], [I('ascendant-step')]))(GROW).ready).toBe(true);
  });
  it('a repeatable option may be picked in both', () =>
    expect(look(both([I('repelling-blast')], [I('repelling-blast')]))(GROW).ready).toBe(true));
  it('a swap can’t bring in what another feature’s step took', () => {
    const swapped = (inn: string) => look({ ...both([I('misty-visions')], [I('ascendant-step')]), swaps: { [SWAP]: { out: I('eldritch-mind'), in: inn } } })(SWAP);
    expect(swapped(I('misty-visions'))).toMatchObject({ ready: false, missing: 'Already gained on this level: Misty Visions' });
    expect(swapped(I('otherworldly-leap')).ready).toBe(true);
  });
});

describe('choices that read what the same level gives', () => {
  const full = mergeCatalog(srdEntries, null);
  it('a subclass that brings Spellcasting asks for its cantrips and spells at once (Eldritch Knight, PHB p.97)', () => {
    let c = up(up(fresh(), { cls: 'class/fighter' }), { cls: 'class/fighter' }, fixed());
    const ans = fixed({ sub: 'subclass/fighter/eldritch-knight', spells: { 'cantrips:class/fighter@3': ['spell/fire-bolt'], 'prepare:class/fighter@3': ['spell/shield', 'spell/detect'] } });
    const steps = levelPlan(c, { cls: 'class/fighter' }, cat, ans)!.steps;
    expect(steps.filter((s) => s.kind === 'cantrips' || s.kind === 'prepare').map((s) => [s.kind, s.owed, s.list, s.maxLvl])).toEqual([['cantrips', 2, 'wizard', 0], ['prepare', 3, 'wizard', 1]]);
    c = up(c, { cls: 'class/fighter' }, ans);
    expect(c.spells.map((s) => [s.name, s.castAb])).toEqual([['fire-bolt', 'int'], ['shield', 'int'], ['detect', 'int']]);
    expect(row(c, 'class/fighter').prep).toBe(3);
    expect(undoLevel(c, cat).spells).toEqual([]);
  });
  it('a cantrip the Spellcasting feature gives by name is not picked again (Arcane Trickster’s Mage Hand)', () => {
    const at = mergeCatalog([...entries, { ...cls('Thief', 8) }, feat('thief', 'thief-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=thief' }] }), sub('thief', 'trick'),
      feat('thief', 'spellcasting', 3, { sub: 'trick', grants: [{ id: 'g1', kind: 'casting', name: 'Spellcasting', ab: 'int', list: 'wizard', cantrips: '3:3', prepared: '3:3', s1: '3:2' }, { id: 'g2', kind: 'spell', name: 'Bolt', spell: 'spell/fire-bolt' }] })], null);
    const c = withClass(fresh(), { name: 'Thief', clsId: 'class/thief', hd: 8, lvl: 2 });
    expect(levelPlan(c, { cls: 'class/thief' }, at, fixed({ sub: 'subclass/thief/trick' }))!.steps.find((s) => s.kind === 'cantrips')?.owed).toBe(2);
  });
  it('Expertise offers the skill a new Rogue has just picked', () => {
    const c = withClass({ ...blankCharacter(), abil: { ...blankCharacter().abil, dex: 14, int: 14 } }, { name: 'Wizard', clsId: 'class/wizard', hd: 6, lvl: 1 });
    const pick = { cls: 'class/rogue' }, raised = withLevel(c, pick, full).c;
    const screen = (skill: string[], exp: string[]) => {
      const ans = fixed({ flows: { 'profs/mskills': flow({ mskills: skill }), 'feature:feature/rogue/expertise@1': flow({ exp }) } });
      const s = levelScreens(raised, levelPlan(c, pick, full, ans)!, full, ans).find((x) => x.kind === 'flow' && x.step.entry?.id === 'feature/rogue/expertise')!;
      return { ready: s.ready, ans };
    };
    expect(screen(['stealth'], []).ready).toBe(false);
    const done = screen(['stealth'], ['stealth']);
    expect(done.ready).toBe(true);
    const plan = levelPlan(c, pick, full, done.ans)!;
    done.ans.flows['feature:feature/rogue/thieves-cant@1'] = flow({ [choicesOf(full.byId.get('feature/rogue/thieves-cant')!)[0].id]: ['Elvish'] });
    expect(applyLevel(c, plan, done.ans, full).c.grants.some((g) => g.cat === 'expertise' && g.target === 'stealth')).toBe(true);
  });
  it('Magical Discoveries offers no spell above the Bard’s slots (PHB p.66)', () => {
    const c = withClass(blankCharacter(), { name: 'Bard', clsId: 'class/bard', hd: 8, lvl: 6 });
    const lvls = poolOptions(full, c, choicesOf(full.byId.get('feature/bard/college-of-lore/magical-discoveries')!)[0].pool!, {}).map((o) => (o.entry as { lvl: number }).lvl);
    expect([Math.min(...lvls), Math.max(...lvls)]).toEqual([0, 3]);
  });
});

describe('what an option picked on a later level asks and gives', () => {
  const k = mergeCatalog(srdEntries, null), I = (m: string) => 'feature/warlock/' + m, EI = I('eldritch-invocations');
  const eldritch = k.byId.get(EI)!;
  const lock = (lvl: number, known: string[], p: Partial<Character> = {}): Character => {
    const c = withClass({ ...blankCharacter(), abil: { ...blankCharacter().abil, cha: 16 }, ...p }, { id: 'c1', clsId: 'class/warlock', lvl, castAb: 'cha' });
    return known.reduce((x, v) => addChoicePicks(x, k, 'ei', eldritch, 'inv', { picks: { inv: [v] }, counted: {}, links: {} }), { ...c, feats: [{ id: 'ei', g: 'class', name: 'Eldritch Invocations', desc: '', cid: EI }] } as Character);
  };
  const up = (c: Character, ans: LevelAnswers) => applyLevel(c, levelPlan(c, { row: c.classes[0].id }, k, ans)!, ans, k).c;
  const growKey = (c: Character) => levelPlan(c, { row: c.classes[0].id }, k, fixed())!.steps.find((s) => s.kind === 'grow')!.key;
  const node = (picks: Record<string, string[]>, links: Record<string, 'link' | 'new'> = {}) => ({ picks, counted: {}, links });
  const invisible: Character['spells'][number] = { id: 'inv', name: 'Invisibility', cid: 'spell/invisibility', lvl: 2, time: 'Action', range: 'Touch', c: true, prep: true, cls: 'c1' };

  it('keeps the answers of the option: Agonizing Blast’s cantrip, the feat of Lessons of the First Ones (PHB p.155-156)', () => {
    const c = lock(1, [I('armor-of-shadows')]), AB = I('agonizing-blast'), LF = I('lessons-of-the-first-ones');
    const next = up(c, fixed({ flows: { [growKey(c)]: { '': node({ inv: [AB, LF] }), ['>' + AB]: node({ cantrip: ['spell/eldritch-blast'] }), ['>' + LF]: node({ feat: ['feat/alert'] }) } } }));
    expect(next.grants.find((g) => g.kind === 'dmgBonus')).toMatchObject({ cantrip: true, spell: 'spell/eldritch-blast', val: 'cha' });
    expect(next.feats.some((f) => f.cid === 'feat/alert')).toBe(true);
    expect(noIds(undoLevel(next, k)).feats).toEqual(noIds(c).feats);
  });
  it('links a spell already on the sheet, and the level owes a new prepared spell for it (PHB p.45)', () => {
    const c = lock(4, [I('armor-of-shadows'), I('devils-sight'), I('mask-of-many-faces')], { spells: [invisible] }), OS = I('one-with-shadows');
    const at = (link: 'link' | 'new') => fixed({ flows: { [growKey(c)]: { '': node({ inv: [OS, I('ascendant-step')] }), ['>' + OS]: node({}, { g1: link }) } } });
    const owed = (ans: LevelAnswers) => levelPlan(c, { row: c.classes[0].id }, k, ans)!.steps.find((s) => s.kind === 'prepare')!.owed;
    expect([owed(at('link')), owed(at('new'))]).toEqual([2, 1]);
    const next = up(c, at('link'));
    expect(next.spells.filter((s) => s.name === 'Invisibility')).toHaveLength(1);
    expect(next.spells.find((s) => s.id === 'inv')).toMatchObject({ always: true, atWill: true, linked: true });
    const back = undoLevel(next, k).spells.find((s) => s.id === 'inv')!;
    expect([back.always, back.atWill, back.linked, back.prep]).toEqual([undefined, undefined, undefined, true]);
  });
  it('Paladin’s Smite takes over a Divine Smite prepared at level 1, and the level owes a new spell for it (PHB p.45)', () => {
    const smite = { id: 'ds', name: 'Divine Smite', cid: 'spell/divine-smite', lvl: 1, time: 'Bonus Action', range: 'Self', prep: true, cls: 'c1', srcKind: 'class', srcName: 'Paladin' } as Character['spells'][number];
    const c: Character = { ...withClass(blankCharacter(), { id: 'c1', clsId: 'class/paladin', hd: 10, lvl: 1, prep: 2, castAb: 'cha' }), spells: [smite, { ...smite, id: 'b', name: 'Bless', cid: 'spell/bless' }] };
    const ans = fixed({ flows: { 'feature:feature/paladin/fighting-style@2': flow({ how: ['feat'], [choicesOf(k.byId.get('feature/paladin/fighting-style')!)[1].id]: ['feat/defense'] }) }, spells: { 'prepare:class/paladin@2': ['spell/command', 'spell/cure-wounds'] } });
    const owed = (x: Character) => levelPlan(x, { row: 'c1' }, k, ans)!.steps.find((s) => s.kind === 'prepare')!.owed;
    expect(owed(c)).toBe(2);
    // The spell picker ties a spell to no class while there is only one casting class.
    expect(owed({ ...c, spells: c.spells.map(({ cls: _, ...s }) => s) })).toBe(2);
    const next = up(c, ans);
    expect(next.spells.filter((s) => s.name === 'Divine Smite')).toMatchObject([{ id: 'ds', always: true, linked: true }]);
    expect([preparedCount(next, next.classes[0]), next.classes[0].prep]).toEqual([3, 3]);
    // Undo gives the row back as it was, its source kind too.
    expect(undoLevel(next, k).spells).toEqual(c.spells);
  });
  it('a swap to an option links the spell too', () => {
    const c = lock(5, [I('armor-of-shadows'), I('devils-sight'), I('mask-of-many-faces'), I('ascendant-step'), I('misty-visions')], { spells: [invisible] });
    const key = levelPlan(c, { row: c.classes[0].id }, k, fixed())!.steps.find((s) => s.kind === 'swap')!.key;
    const next = up(c, fixed({ swaps: { [key]: { out: I('devils-sight'), in: I('one-with-shadows') } } }));
    expect(next.spells.filter((s) => s.name === 'Invisibility')).toHaveLength(1);
  });
  it('a level gives a counter its new uses at once, and undoing it takes them back', () => {
    const monk = (lvl: number, count: number): Character => ({ ...withClass(blankCharacter(), { clsId: 'class/monk', lvl }), feats: [{ id: 'f', g: 'class', name: 'Monk’s Focus', desc: '', cid: 'feature/monk/monks-focus' }],
      res: [{ id: 'r', name: 'Focus Points', count, maxV: 'lvl', recharge: 'short', from: 'feature:f' }] });
    const next = up(monk(4, 1), fixed());
    expect(next.res.find((r) => r.id === 'r')!.count).toBe(2);
    expect(undoLevel(next, k).res.find((r) => r.id === 'r')!.count).toBe(1);
  });
  it('the wasted-increase warning reads the score without items (PHB p.38)', () => {
    const ASI = 'feat/ability-score-improvement', id = choicesOf(k.byId.get(ASI)!)[0].id;
    const c: Character = { ...withClass({ ...blankCharacter(), abil: { ...blankCharacter().abil, str: 15 } }, { clsId: 'class/fighter', lvl: 5 }), inv: [{ id: 'g', name: 'Gauntlets', qty: 1, eq: true }],
      grants: [{ id: 'a', kind: 'abilSet', name: 'STR 19', ab: 'str', val: '19', from: 'item:g' }] };
    const warn = (x: Character) => levelPlan(x, { row: x.classes[0].id }, k, fixed({ asi: { feat: ASI, flow: flow({ [id]: ['o1', 'o1'] }) } }))!.steps.find((s) => s.kind === 'asi')!.warn;
    expect(warn(c)).toBeUndefined();
    expect(warn({ ...c, abil: { ...c.abil, str: 19 } })).toContain('wasted');
  });
});

describe('a pick asked right after the hex', () => {
  const W = (m: string) => 'feature/warlock/' + m, HEXES = W('hexes');
  const hex = (m: string, pool: string, p: Partial<FeatureEntry> = {}): FeatureEntry => feat('warlock', m, 1, { name: m[0].toUpperCase() + m.slice(1), of: 'hex',
    grants: [{ id: 'g1', kind: 'repick', name: m, pool, opens: pool.startsWith('skill') ? 'any' : 'long' }], ...p });
  const spell = (n: string, lvl: number, school = 'Abjuration'): Entry => ({ id: 'spell/' + n.toLowerCase(), kind: 'spell', name: n, src: 'srd', desc: '', lvl, school, time: 'Action', range: 'Self', classes: 'warlock' }) as Entry;
  const GUARD = 'spell:school=abjuration;lvl>=1;lvl<=slot-warlock';
  const k = mergeCatalog([...entries.filter((e) => e.id !== W('eldritch-invocations') && e.kind !== 'spell'),
    spell('Buckler', 1), spell('Bulwark', 1), spell('Rampart', 2), spell('Bolt', 1, 'Evocation'), spell('Blast', 2, 'Evocation'),
    feat('warlock', 'hexes', 1, { grants: [{ kind: 'choice', id: 'hex', name: 'Hexes', pick: 1, pickAt: '1:1,2:3,3:4,4:6', pool: 'feature:of=hex', swapOn: 'pick' }] }),
    hex('ward', GUARD), hex('ward-master', GUARD), hex('knack', 'skill:arcana|history|stealth', { repeat: true }), hex('plain', 'spell:lvl=9'),
    feat('warlock', 'gift', 4, { name: 'Gift', grants: [{ kind: 'choice', id: 'sk', name: 'Gift skill', pick: 1, pool: 'skill:arcana|nature' }] }),
    feat('warlock', 'sharp', 4, { name: 'Sharp', grants: [{ kind: 'choice', id: 'ex', name: 'Expertise', pick: 1, pool: 'skill:proficient' }, { id: 'g1', kind: 'prof', name: 'Expertise', cat: 'expertise', target: '$ex' }] })
  ], null);
  const grow = (n: number) => `grow:${HEXES}/hex@${n}`, swapKey = (n: number) => `swap:${HEXES}/hex@${n}`, prep = (n: number) => `prepare:class/warlock@${n}`;
  const at = (lvl: number, first: string, ...more: string[]): Character => {
    const c = withClass({ ...blankCharacter(), usePrep: true }, { name: 'Warlock', clsId: 'class/warlock', lvl: 1, castAb: 'cha', prep: 5 }), e = k.byId.get(HEXES)!;
    const one = addFromCatalog(c, k, e, { picks: { hex: [W(first)] }, counted: {}, links: {} }, 'hx');
    return withClass(more.length ? addChoicePicks(one, k, 'hx', { ...e, grants: [{ ...choicesOf(e)[0], pickAt: undefined, pick: 9 }] } as Entry, 'hex', { picks: { hex: more.map(W) }, counted: {}, links: {} }) : one, { lvl });
  };
  const ans = (n: number, hexes: string[], p: Partial<LevelAnswers> = {}): LevelAnswers => fixed({ ...p, flows: { [grow(n)]: flow({ hex: hexes.map(W) }), ...p.flows } });
  const raised = (c: Character) => withLevel(c, { row: 'c1' }).c;
  const plan = (c: Character, a: LevelAnswers) => levelPlan(c, { row: 'c1' }, k, a)!;
  const screens = (c: Character, a: LevelAnswers, opts: object = { hexes: true }) => levelScreens(raised(c), plan(c, a), k, a, opts);
  const hexKeys = (c: Character, a: LevelAnswers) => gainedHexes(k, raised(c), plan(c, a), a).map((h) => h.key);
  const screen = (c: Character, a: LevelAnswers, key: string) => screens(c, a).find((s) => s.key.startsWith('repick:' + key))!;
  const offered = (c: Character, a: LevelAnswers, key: string) => hexOptions(k, raised(c), plan(c, a), a, gainedHexes(k, raised(c), plan(c, a), a).find((h) => h.key === key)!).map((o) => o.label);
  const go = (c: Character, a: LevelAnswers) => applyLevel(c, plan(c, a), a, k).c;
  const picks = (c: Character) => repicksOf(c).map((r) => [c.feats.find((f) => f.id === r.featureId)!.name, r.name]);
  const WARD = W('ward') + '#1', MASTER = W('ward-master') + '#1', KNACK = W('knack');
  const with2 = (hexPicks: Record<string, string>, hexes = ['ward', 'knack'], p: Partial<LevelAnswers> = {}) => ans(2, hexes, { hexPicks, ...p });

  it('a screen follows the step that picked the hex, only when asked for', () => {
    const c = at(1, 'plain'), a = ans(2, ['ward', 'knack']), keys = screens(c, a).map((s) => s.key), i = keys.findIndex((x) => x.startsWith(grow(2)));
    expect(keys.slice(i, i + 3)).toEqual([grow(2) + '/_/hex', `repick:${WARD}@2`, `repick:${KNACK}#1@2`]);
    expect(screen(c, a, WARD)).toMatchObject({ kind: 'hex', title: 'Ward' });
    expect(screens(c, a, {}).some((s) => s.kind === 'hex')).toBe(false);
  });
  it('a hex a swap brings in has its screen after the swap', () => {
    const c = at(1, 'plain'), a = ans(2, ['knack'], { swaps: { [swapKey(2)]: { out: W('plain'), in: W('ward') } } });
    const keys = screens(c, a).map((s) => s.key);
    expect(keys[keys.indexOf(swapKey(2)) + 1]).toBe(`repick:${WARD}@2`);
  });
  it('copies are numbered after those on the sheet', () => {
    expect(hexKeys(at(1, 'plain'), ans(2, ['knack', 'knack']))).toEqual([KNACK + '#1', KNACK + '#2']);
    expect(hexKeys(at(1, 'knack'), ans(2, ['knack', 'ward']))).toEqual([KNACK + '#2', WARD]);
    expect(hexKeys(at(1, 'ward'), ans(2, ['ward']))).toEqual([]);
  });
  it('offers up to the raised class’s slots, without what the sheet has', () => {
    expect(offered(at(1, 'plain'), ans(2, ['ward']), WARD)).toEqual(['Buckler', 'Bulwark']);
    const c = addFromCatalog(at(2, 'plain'), k, k.byId.get('spell/buckler')!, { picks: {}, counted: {}, links: {} });
    expect(offered(c, ans(3, ['ward']), WARD)).toEqual(['Bulwark', 'Rampart']);
  });
  it('the spell of a hex a swap takes away is free again', () => {
    let c = at(1, 'ward');
    c = applyRepick(c, k, repicksOf(c)[0], 'spell/buckler');
    expect(offered(c, ans(2, ['ward-master']), MASTER)).toEqual(['Bulwark']);
    expect(offered(c, ans(2, ['ward-master'], { swaps: { [swapKey(2)]: { out: W('ward'), in: W('knack') } } }), MASTER)).toEqual(['Buckler', 'Bulwark']);
  });
  it('is ready with a pick, Choose later, or nothing on offer', () => {
    const c = at(1, 'knack'), of = (h: Record<string, string>) => screen(c, with2(h), WARD);
    expect(of({})).toMatchObject({ ready: false, missing: 'Choose one, or Choose later' });
    expect([of({ [WARD]: 'spell/buckler' }).ready, of({ [WARD]: LATER }).ready]).toEqual([true, true]);
    expect(of({ [WARD]: 'spell/rampart' })).toMatchObject({ ready: false, missing: 'Rampart can’t be picked' });
    expect(screen(c, ans(2, ['plain']), W('plain')).ready).toBe(true);
  });
  it('a spell another step takes: the hex yields, and the other step strikes it through', () => {
    const c = at(1, 'plain'), a = with2({ [WARD]: 'spell/buckler', [MASTER]: 'spell/buckler' }, ['ward', 'ward-master'], { spells: { [prep(2)]: ['spell/buckler'] } });
    expect(screen(c, a, WARD).missing).toBe('Already gained on this level: Buckler');
    expect(screens(c, a).find((s) => s.key === prep(2))!.ready).toBe(true);
    const free = { ...a, spells: {} };
    expect([screen(c, free, WARD).ready, screen(c, free, MASTER).missing]).toEqual([true, 'Already gained on this level: Buckler']);
    expect(takenSpells(k, raised(c), plan(c, free), free, prep(2)).get('spell/buckler')).toBe('Ward');
    expect(hexTaken(k, raised(c), plan(c, free), free, WARD).get('spell/buckler')).toBe('Ward-master');
  });
  it('a skill is picked once on a level too', () => {
    const G = 'feature:' + W('gift') + '@4', c = at(3, 'plain'), with4 = (hexPicks: Record<string, string>, hexes: string[], p: Partial<LevelAnswers> = {}) => ans(4, hexes, { hexPicks, ...p }), gift = (sk: string[]) => ({ flows: { [G]: flow({ sk }) } });
    const two = with4({ [KNACK + '#1']: 'history', [KNACK + '#2']: 'history' }, ['knack', 'knack']);
    expect([screen(c, two, KNACK + '#1').ready, screen(c, two, KNACK + '#2').missing]).toEqual([true, 'Already gained on this level: History']);
    const clash = with4({ [KNACK + '#1']: 'arcana' }, ['knack'], gift(['arcana'])), flowOf = (a: LevelAnswers, key: string) => screens(c, a).find((s) => s.key.startsWith(key)) as { ready: boolean; held?: string[] };
    expect(screen(c, clash, KNACK + '#1').missing).toBe('Already gained on this level: Arcana');
    expect(flowOf(clash, G).ready).toBe(true);
    const held = with4({ [KNACK + '#1']: 'arcana' }, ['knack'], gift([]));
    expect(flowOf(held, G).held).toContain('arcana');
    expect(flowOf(held, 'feature:' + W('sharp')).held ?? []).not.toContain('arcana');
  });
  it('a skill of the class’s own proficiency step counts', () => {
    const f = withClass(blankCharacter(), { name: 'Fighter', clsId: 'class/fighter', lvl: 1, id: 'f1' }), pick = { cls: 'class/warlock' };
    const multi = mergeCatalog([...k.list.map((e) => (e.id === 'class/warlock' ? { ...e, multi: { skills: { ...skills(1, 'skill:arcana|history'), id: 'mskills' } } } as ClassEntry : e))], null);
    const a = fixed({ anyway: true, flows: { 'profs/mskills': flow({ mskills: ['arcana'] }), [`feature:${HEXES}@1`]: flow({ hex: [KNACK] }) }, hexPicks: { [KNACK + '#1']: 'arcana' } });
    const s = levelScreens(withLevel(f, pick, multi).c, levelPlan(f, pick, multi, a)!, multi, a, { hexes: true }).find((x) => x.kind === 'hex')!;
    expect(s.missing).toBe('Already gained on this level: Arcana');
  });
  it('applied: each copy gets its own answer, a spell is locked, a skill is not, Choose later stays open', () => {
    const up = go(at(1, 'knack'), with2({ [WARD]: 'spell/buckler', [KNACK + '#2']: 'stealth' }));
    expect(picks(up)).toEqual([['Knack', undefined], ['Ward', 'Buckler'], ['Knack', 'Stealth']]);
    expect(up.feats.filter((f) => f.locked).map((f) => f.name)).toEqual(['Ward']);
    expect(up.spells).toMatchObject([{ name: 'Buckler', always: true }]);
    expect(picks(go(at(1, 'plain'), with2({ [WARD]: LATER })))).toEqual([['Plain', undefined], ['Ward', undefined], ['Knack', undefined]]);
  });
  it('keepHexPicks drops the answer of a hex no longer gained', () => {
    const c = at(1, 'plain'), h = { [WARD]: 'spell/buckler', [KNACK + '#1']: 'stealth' }, keep = (a: LevelAnswers) => keepHexPicks(k, raised(c), plan(c, a), a);
    expect(keep(with2(h)).hexPicks).toEqual(h);
    expect(keep(with2(h, ['ward-master', 'knack'])).hexPicks).toEqual({ [KNACK + '#1']: 'stealth' });
  });
  it('undo removes the hex and its pick; a replaced hex comes back open, and the notes say so', () => {
    const c = at(1, 'plain'), up = go(c, with2({ [WARD]: 'spell/buckler' }));
    expect(undoLevel(up, k).spells).toEqual([]);
    expect(undoPreview(up, k)!.notes).toEqual([]);
    let w = at(1, 'ward');
    w = applyRepick(w, k, repicksOf(w)[0], 'spell/buckler');
    const swapped = go(w, ans(2, ['plain'], { swaps: { [swapKey(2)]: { out: W('ward'), in: W('knack') } } })), back = undoLevel(swapped, k);
    expect(picks(back)).toEqual([['Ward', undefined]]);
    expect(repicksOf(back)[0].open).toBe(true);
    expect(undoPreview(swapped, k)!.notes).toEqual(['Ward comes back without its pick: choose it again']);
  });
  it('undoing a level that takes a slot level away clears a pick above it', () => {
    const up = go(at(2, 'ward', 'ward-master'), ans(3, ['plain'])), [x, y] = repicksOf(up);
    const c = applyRepick(applyRepick(up, k, x, 'spell/rampart'), k, y, 'spell/buckler');
    expect(undoNeedsCatalog(c)).toBe(true);
    expect(picks(undoLevel(c, k))).toEqual([['Ward', undefined], ['Ward-master', 'Buckler']]);
    expect(repicksOf(undoLevel(c, k))[0].open).toBe(true);
    expect(undoPreview(c, k)!.notes).toEqual(['Rampart goes: too high for Ward now. Choose another']);
    expect(picks(undoLevel(c))).toEqual([['Ward', 'Rampart'], ['Ward-master', 'Buckler']]);
    expect(undoPreview(c)!.notes).toEqual(['Ward’s pick wasn’t checked: the rules couldn’t be loaded']);
  });
  it('undo needs the catalog only for a high pick on a hex the level didn’t add', () => {
    expect(undoNeedsCatalog(go(at(2, 'plain'), ans(3, ['ward'], { hexPicks: { [WARD]: 'spell/rampart' } })))).toBe(false);
    const up = go(at(2, 'ward'), ans(3, ['plain']));
    expect(undoNeedsCatalog(applyRepick(up, k, repicksOf(up)[0], 'spell/buckler'))).toBe(false);
  });
  it('swapOn level: a replacement on every level after the first hexes, with or without a new one', () => {
    const hexes = feat('warlock', 'hexes', 2, { grants: [{ kind: 'choice', id: 'hex', name: 'Hexes', pick: 2, pickAt: '2:2,5:3', pool: 'feature:of=hex', swapOn: 'level' }] });
    const kl = mergeCatalog([...entries.filter((e) => e.id !== W('eldritch-invocations')), hexes, ...['hx-a', 'hx-b', 'hx-c', 'hx-d'].map((m) => feat('warlock', m, 1, { of: 'hex' }))], null);
    const w = (lvl: number, c: Character = blankCharacter()) => withClass(c, { name: 'Warlock', clsId: 'class/warlock', lvl, castAb: 'cha' });
    const known = addFromCatalog(w(2), kl, hexes, { picks: { hex: [W('hx-a'), W('hx-b')] }, counted: {}, links: {} });
    const kinds = (c: Character) => levelPlan(c, { row: 'c1' }, kl, A())!.steps.filter((s) => s.choice?.id === 'hex').map((s) => s.kind);
    expect(kinds(w(1))).toEqual([]);
    expect(kinds(known)).toEqual(['swap']);
    expect(kinds(w(3, known))).toEqual(['swap']);
    expect(kinds(w(4, known))).toEqual(['grow', 'swap']);
  });
});

describe('a hex whose spell is cast only with its uses', () => {
  const W = (m: string) => 'feature/warlock/' + m, HEXES = W('hexes'), DS = 'spell/disguise-self';
  const mask = feat('warlock', 'mask', 1, { name: 'Mask', of: 'hex', grants: [
    { id: 'g1', kind: 'resource', name: 'Charm of Masks', max: 'pb', recharge: 'long', casts: 'g2' },
    { id: 'g2', kind: 'spell', name: 'Disguise Self', spell: 'spell/disguise-self', always: true, castAb: 'int', noSlot: true }] });
  const spell = (id: string, name: string) => ({ id, kind: 'spell', name, src: 'srd', desc: '', lvl: 1, school: 'Illusion', time: 'Action', range: 'Self', classes: 'warlock' }) as Entry;
  const learn = feat('warlock', 'learn', 2, { name: 'Learn', grants: [{ kind: 'choice', id: 's', name: 'Spell', pick: 1, pool: 'spell:lvl=1' }, { id: 'g1', kind: 'spell', name: 'Learn', spell: '$s' }] });
  const k = mergeCatalog([...entries.filter((e) => e.kind !== 'spell' && !e.id.startsWith('feature/warlock/')).map((e) => (e.id === 'class/warlock' ? { ...e, replaces: 'spell' } as ClassEntry : e)),
    spell(DS, 'Disguise Self'), spell('spell/hex', 'Hex'), mask, learn, feat('warlock', 'plain', 1, { name: 'Plain', of: 'hex' }), feat('warlock', 'inv', 1, { name: 'Inv', of: 'invocation' }),
    feat('warlock', 'hexes', 1, { grants: [{ kind: 'choice', id: 'hex', name: 'Hexes', pick: 1, pickAt: '1:1,2:2,3:3', pool: 'feature:of=hex' }] })], null);
  const none = { picks: {}, counted: {}, links: {} };
  const bare = (lvl = 1) => withClass({ ...blankCharacter(), usePrep: true }, { name: 'Warlock', clsId: 'class/warlock', lvl, castAb: 'cha', prep: 5 });
  const at1 = () => addFromCatalog(bare(), k, k.byId.get(HEXES)!, { ...none, picks: { hex: [W('plain')] } }, 'hx');
  const L = `feature:${W('learn')}@2`, G = `grow:${HEXES}/hex@2`, P = 'prepare:class/warlock@2';
  const plan = (c: Character, a: LevelAnswers) => levelPlan(c, { row: 'c1' }, k, a)!;
  it('and the same spell learned on that level give two rows, and no step strikes it through', () => {
    const c = at1(), base = { [G]: flow({ hex: [W('mask')] }) };
    for (const a of [fixed({ flows: { ...base, [L]: flow({ s: ['spell/hex'] }) }, spells: { [P]: [DS] } }), fixed({ flows: { ...base, [L]: flow({ s: [DS] }) } })]) {
      const raised = withLevel(c, { row: 'c1' }).c, p = plan(c, a);
      for (const key of [P, L]) expect([...takenSpells(k, raised, p, a, key)].filter(([id, by]) => id === DS && by.includes('Hexes'))).toEqual([]);
      expect(levelScreens(raised, p, k, a).every((s) => !s.missing?.includes('Already gained'))).toBe(true);
      const up = applyLevel(c, p, a, k).c.spells.filter((s) => s.cid === DS);
      expect(up.map((s) => !!s.noSlot).sort()).toEqual([false, true]);
    }
  });
  it('a Replace row offers the spell when only the flagged row is on the sheet', () => {
    let c = addFromCatalog(bare(2), k, mask, none);
    c = addFromCatalog(c, k, k.byId.get('spell/hex')!, none);
    const rows = plan(c, fixed()).steps.find((s) => s.kind === 'respell')!.rows!;
    expect(respellOptions(k, withLevel(c, { row: 'c1' }).c, rows, rows[0], {})).toMatchObject({ out: [{ name: 'Hex' }], in: [{ id: DS }] });
  });
  it('the flagged grant does not keep a known one from being replaced', () => {
    const c = addFromCatalog(at1(), k, k.byId.get(DS)!, none), a = fixed({ flows: { [G]: flow({ hex: [W('mask')] }) } });
    expect(plan(c, a).steps.find((s) => s.kind === 'respell')!.rows![0].out).toEqual([c.spells[0].id]);
  });
  it('freeHexPick: a hex added by hand fills the feature’s free pick', () => {
    const c = withClass(at1(), { lvl: 2 }), from = freeHexPick(c, k, mask);
    expect(from).toBe('feature:hx');
    const added = addFromCatalog(c, k, mask, { ...none, from });
    expect(added.feats.at(-1)).toMatchObject({ name: 'Mask', from: 'feature:hx' });
    expect(freeHexPick(added, k, mask)).toBeUndefined();   // no free pick left
    expect(levelPlan(added, { row: 'c1' }, k, A())!.steps.find((s) => s.kind === 'grow')!.owed).toBe(1);
    expect(freeHexPick(c, k, k.byId.get(W('inv'))!)).toBeUndefined();
    expect(freeHexPick(bare(2), k, mask)).toBeUndefined();
  });
});

// ---- Weapon Mastery: which weapons a level offers (the real SRD classes and weapons, invented feats) ----
describe('masteryList', () => {
  const prof = (id: string, cat: 'weapon' | 'mastery', p: object) => ({ id, kind: 'prof' as const, name: id, cat, ...p });
  const gen = (id: string, grants: object[]): Entry => ({ id: 'feat/' + id, kind: 'feat', name: id, src: 'srd', desc: '', cat: 'general', grants } as unknown as Entry);
  const k = mergeCatalog([...srdEntries, gen('one-kind', [prof('g1', 'mastery', { val: '1' })]), gen('martial', [prof('g1', 'weapon', { target: 'Martial weapons' })])], null);
  const none = { picks: {}, counted: {}, links: {} };
  const sheet = (name: string, lvl: number, p: Partial<Character> = {}): Character => {
    const slugName = name.toLowerCase(), e = k.byId.get('class/' + slugName) as ClassEntry, wm = k.byId.get('feature/' + slugName + '/weapon-mastery');
    let c = withClass(blankCharacter(), { name, clsId: e.id, hd: e.hd as 8, lvl });
    c = addGrants(c, 'class:' + c.classes[0].id, classProfInputs(e, false, {}));
    return { ...(wm ? addFromCatalog(c, k, wm, none) : c), ...p };
  };
  const own = (c: Character): ClassPick => ({ row: c.classes[0].id });
  const grant = (p: object) => ({ id: 'hand', kind: 'prof', name: 'x', from: '', ...p }) as Character['grants'][number];
  const noWeapons = (c: Character) => ({ ...c, grants: c.grants.filter((g) => g.cat !== 'weapon') });
  const read = (c: Character, pick: ClassPick, a: LevelAnswers = fixed()) => {
    const plan = levelPlan(c, pick, k, a)!, step = plan.steps.find((s) => s.kind === 'mastery')!, raised = withLevel(c, pick, k).c;
    const list = masteryList(k, raised, step, a, plan);
    return { ...list, plan, step, n: list.options.length, ranged: list.options.filter((e) => e.wrange === 'ranged').length, has: (id: string) => list.options.some((e) => e.id === 'item/' + id), ready: levelStepReady(k, raised, step, a, plan) };
  };
  const owes = (c: Character, a: LevelAnswers) => levelPlan(c, own(c), k, a)!.steps.find((s) => s.kind === 'mastery')?.owed;
  const feat4 = (id: string, p: Partial<LevelAnswers> = {}) => fixed({ asi: { feat: 'feat/' + id, flow: {} }, ...p });

  it('a new character: Fighter every weapon, Barbarian melee only, Rogue its own', () => {
    expect(read(emptyCharacter(), { cls: 'class/fighter' }, A())).toMatchObject({ n: 38, ranged: 10, need: 3 });
    expect(read(emptyCharacter(), { cls: 'class/barbarian' }, A())).toMatchObject({ n: 28, ranged: 0, need: 2 });
    const r = read(emptyCharacter(), { cls: 'class/rogue' }, A({ mastery: ['greatsword'] }));
    expect([r.has('rapier'), r.has('greatsword')]).toEqual([true, false]);
    expect(r.ready).toEqual({ ready: false, missing: 'Choose 2' });
  });
  it('multiclass: a slot that is not the Barbarian\'s lifts the melee limit', () => {
    expect(read(sheet('Fighter', 1), { cls: 'class/rogue' })).toMatchObject({ n: 38 });
    expect(read(sheet('Wizard', 1), { cls: 'class/rogue' }).has('rapier')).toBe(false);   // a later class gives only its multiclass set
    expect(read(sheet('Fighter', 1), { cls: 'class/barbarian' })).toMatchObject({ n: 38, ranged: 10 });
    expect(read(sheet('Wizard', 1), { cls: 'class/barbarian' })).toMatchObject({ n: 28, ranged: 0 });   // the prerequisite isn't met: no throw
    expect(read(sheet('Barbarian', 3, { mastery: ['maul', 'club'] }), { cls: 'class/barbarian' })).toMatchObject({ n: 26, ranged: 0 });
    expect(read(sheet('Barbarian', 3, { mastery: ['maul', 'club'] }), { cls: 'class/barbarian' }, feat4('one-kind'))).toMatchObject({ n: 36, ranged: 10, need: 2 });
  });
  it('no readable proficiency on an older sheet: every weapon, a Barbarian the melee ones', () => {
    const w = noWeapons(sheet('Wizard', 3)), tavern = grant({ cat: 'weapon', target: 'Improvised weapons' });
    const wm = grant({ cat: 'mastery', val: '1' });
    expect(read({ ...w, grants: [wm] }, own(w))).toMatchObject({ n: 38 });
    expect(read({ ...w, grants: [wm, tavern] }, own(w))).toMatchObject({ n: 38 });
    expect(read({ ...w, grants: [wm] }, own(w), feat4('martial'))).toMatchObject({ n: 38 });   // not only the Martial ones
    const b = noWeapons(sheet('Barbarian', 3));
    expect(read(b, own(b))).toMatchObject({ n: 28, ranged: 0 });
    // Applying reads the sheet before the level's own proficiencies too, so it keeps a pick the screen accepted.
    const f = { ...w, grants: [wm] }, pick = feat4('martial', { mastery: ['club'] });
    expect(read(f, own(f), pick).ready).toEqual({ ready: true });
    expect(applyLevel(f, levelPlan(f, own(f), k, pick)!, pick, k).c.mastery).toEqual(['club']);
  });
  it('proficiencies this level gives count: a choice once answered, the picked feat', () => {
    const r = sheet('Rogue', 1), key = 'feature:feature/cleric/divine-order@1';
    expect(read(r, { cls: 'class/cleric' }).has('greatsword')).toBe(false);
    expect(read(r, { cls: 'class/cleric' }, fixed({ flows: { [key]: flow({ order: ['o1'] }) } })).has('greatsword')).toBe(true);   // o1: Protector
    const r3 = sheet('Rogue', 3);
    expect([read(r3, own(r3)).has('greatsword'), read(r3, own(r3), feat4('martial')).has('greatsword')]).toEqual([false, true]);
  });
  it('a proficiency that needs a switch turned on doesn\'t count (Pact of the Blade, picked on this level)', () => {
    const r = sheet('Rogue', 1), key = 'feature:feature/warlock/eldritch-invocations@1';
    const a = fixed({ flows: { [key]: flow({ inv: ['feature/warlock/pact-of-the-blade'] }) } });
    expect(levelPlan(r, { cls: 'class/warlock' }, k, a)!.steps.some((s) => s.key === key)).toBe(true);
    expect(read(r, { cls: 'class/warlock' }, a).has('greatsword')).toBe(false);
  });
  it('a mastery slot from the feat picked on this level is asked on it, and goes with the feat', () => {
    const f = sheet('Rogue', 3, { mastery: ['dagger', 'rapier'] });
    const a = feat4('one-kind', { mastery: ['shortbow'] }), b = feat4('martial', { mastery: ['shortbow'] });
    expect([owes(f, fixed()), owes(f, a), owes(f, b)]).toEqual([undefined, 1, undefined]);
    expect(applyLevel(f, levelPlan(f, own(f), k, b)!, b, k).c.mastery).toEqual(['dagger', 'rapier']);
    const next = applyLevel(f, levelPlan(f, own(f), k, a)!, a, k).c;
    expect(next.mastery).toEqual(['dagger', 'rapier', 'shortbow']);
    expect(undoLevel(next, k).mastery).toEqual(['dagger', 'rapier']);
  });
  it('owned, not allowed, repeated and surplus picks don\'t count and aren\'t applied; undo takes back only the applied ones', () => {
    const c = sheet('Rogue', 1, { mastery: ['dagger'] }), g: Character = { ...c, grants: [...c.grants, grant({ cat: 'mastery', target: 'Light Crossbow' })] };
    const bad = fixed({ mastery: ['greatsword', 'dagger', 'light-crossbow'] });
    expect(read(g, own(g), bad)).toMatchObject({ owned: ['dagger', 'light-crossbow'], chosen: [], ready: { ready: false, missing: 'Choose 1' } });
    const a = fixed({ mastery: [...bad.mastery!, 'rapier', 'rapier', 'club'] });
    expect(read(g, own(g), a)).toMatchObject({ chosen: ['rapier'], ready: { ready: true } });
    const next = applyLevel(g, levelPlan(g, own(g), k, a)!, a, k).c;
    expect(next.mastery).toEqual(['dagger', 'rapier']);
    expect(undoLevel(next, k).mastery).toEqual(['dagger']);
  });
  it('fewer weapons left than slots: need is what is left, and with none left the step is ready', () => {
    const all = read(sheet('Rogue', 1), { cls: 'class/rogue' }).options.map((e) => e.id.split('/')[1]);
    const many = (n: number) => { const c = sheet('Rogue', 1, { mastery: all.slice(0, n) }); return { ...c, grants: [...c.grants, grant({ cat: 'mastery', val: '30' })] }; };
    expect(read(many(all.length - 1), { cls: 'class/rogue' })).toMatchObject({ n: 1, need: 1, ready: { ready: false, missing: 'Choose 1' } });
    expect(read(many(all.length), { cls: 'class/rogue' })).toMatchObject({ n: 0, need: 0, ready: { ready: true } });
  });
  it('a weapon with no melee or ranged type has no group on the screen, so it isn\'t offered', () => {
    const odd = mergeCatalog([{ id: 'item/odd', kind: 'item', name: 'Odd', src: 'srd', desc: '', cat: 'weapon', mastery: 'sap', wcat: 'simple' } as Entry], null);
    const step = { key: 'mastery@2', kind: 'mastery' as const, title: 'Weapon Mastery', owed: 1, held: [] };
    expect(masteryList(odd, blankCharacter(), step, A())).toMatchObject({ options: [], need: 0 });
    expect(levelStepReady(odd, blankCharacter(), step, A())).toEqual({ ready: true });
  });
});
