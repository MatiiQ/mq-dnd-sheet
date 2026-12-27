// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeCatalog } from './catalog/merge';
import { LATER, repicksOf } from './catalog/repick';
import srdEntries from './data/srd/index';
import { ABILITY_KEYS, type ChoiceSpec, type ClassEntry, type Entry, type FeatureEntry, type GrantSpec } from './catalog/schema';
import { creatorCatalog, createBlock, creatorScreens, dropHexPicks, dropLevelTicks, setHexPick, firstOpen, nextOpen, replayOrigin, replaySteps, setBooks, stepperModel, type Screen } from './creator';
import { applyRolled, arrayFill, assignScore, bonusMode, chooseClass, classArray, classTileText, clearDraft, DRAFT_KEY, dropLowest, ensureLevel, isAnswers, languageOptions, OLD_STEP_KEYS, parseTotals, pointsSpent, readDraft, replay, setBonusMode, setBonusPick, setFirst, setLevelAns, setLevelPick, setMethod, setStart, stageName, STANDARD_ARRAY, staleStep, toAnswerPick, toggleBonusThree, writeDraft, type CreatorAnswers } from './creator';
import { isActive } from './links';
import { effScore, maxHpOf, skillLevel } from './logic';
import type { Character } from './types';
import { noIds } from './test-fixtures';

const skills: ChoiceSpec = { kind: 'choice', id: 'skills', name: 'Skills', pick: 2, pool: 'skill:stealth|insight|survival|nature' };
const ranger: ClassEntry = { id: 'class/ranger', kind: 'class', name: 'Ranger', src: 'srd', desc: '', hd: 10, saves: 'str,dex', skills, armor: '', weapons: '', slots: [], primary: 'dex,wis' };
const rogue: ClassEntry = { ...ranger, id: 'class/rogue', name: 'Rogue', hd: 8, primary: 'dex' };
const feat = (c: string, s: string, lvl: number, p: Partial<FeatureEntry> = {}): FeatureEntry => ({ id: `feature/${c}/${s}`, kind: 'feature', name: s, src: 'srd', desc: '', cls: c, lvl, grants: [], ...p });
const lang = (name: string): Entry => ({ id: 'prof/' + name.toLowerCase(), kind: 'prof', name, src: 'srd', desc: '', cat: 'language' } as Entry);
const entries: Entry[] = [ranger, rogue, feat('ranger', 'tracker', 2), feat('ranger', 'scout', 3),
  feat('ranger', 'deft', 1, { grants: [{ kind: 'choice', id: 'exp', name: 'Expertise', pick: 1, pool: 'skill:proficient' }, { id: 'g1', kind: 'prof', name: 'Expertise', cat: 'expertise', target: '$exp' }] }),
  { id: 'background/sage', kind: 'background', name: 'Sage', src: 'srd', desc: '', feat: 'feat/none', equip: '',
    grants: [{ kind: 'choice', id: 'abil', name: 'Ability scores', pick: 2, options: [{ id: 'o1', kind: 'abil', name: 'INT +1', ab: 'int', val: '1', cap: 20 }, { id: 'o2', kind: 'abil', name: 'WIS +1', ab: 'wis', val: '1', cap: 20 }] }] } as Entry,
  { id: 'background/acolyte', kind: 'background', name: 'Acolyte', src: 'srd', desc: '', feat: 'feat/none', equip: '',
    grants: [{ kind: 'choice', id: 'tool', name: 'Tool', pick: 1, options: [{ id: 't1', kind: 'prof', name: 'Lute', cat: 'tool', target: 'Lute' }] }, { id: 'g1', kind: 'prof', name: 'Insight', cat: 'skill', target: 'insight' }] } as Entry,
  { id: 'species/elf', kind: 'species', name: 'Elf', src: 'srd', desc: '', sizes: 'medium', speed: 30 } as Entry,
  { id: 'trait/elf/late-gift', kind: 'trait', name: 'Late Gift', src: 'srd', desc: '', species: 'elf', lvl: 3, grants: [] } as Entry,
  lang('Common'), lang('Elvish'), lang('Dwarvish')];
const cat = mergeCatalog(entries, null);

const flow = (picks: Record<string, string[]>) => ({ '': { picks, counted: {}, links: {} } });
const base = (p: Partial<CreatorAnswers> = {}): CreatorAnswers => ({
  cls: 'class/ranger', equip: 'none', start: 1, background: 'background/sage', bgFlow: flow({ abil: ['o1', 'o2'] }), species: 'species/elf', spFlow: {},
  skills: ['stealth', 'survival'], languages: [], method: 'array', scores: { str: 10, dex: 15, con: 14, int: 12, wis: 13, cha: 8 },
  details: { name: 'Thorin', align: 'Neutral', appearance: 'Tall', notes: 'From the north' },
  first: { flows: { 'feature:feature/ranger/deft@1': flow({ exp: ['stealth'] }) }, spells: {} },
  levels: [], ...p
});
const lvl = (_n: number) => ({ pick: { cls: 'class/ranger' }, ans: { hp: { mode: 'fixed' as const, val: 6 }, flows: {}, spells: {} } });

describe('creator replay', () => {
  it('two replays give the same character with ids ignored, and answers replay on a fresh sheet', () => {
    const a = base({ start: 3, levels: [lvl(2), lvl(3)] });
    const one = replay(cat, a), two = replay(cat, a);
    expect(one.dropped).toEqual([]);
    expect(two.dropped).toEqual([]);
    expect(one.c.classes[0].id).not.toBe(two.c.classes[0].id);
    expect(noIds(one.c)).toEqual(noIds(two.c));
    expect(one.c.classes[0].lvl).toBe(3);
    expect(one.c).toMatchObject({ ch: { name: 'Thorin', align: 'Neutral', species: 'Elf' }, notes: { appearance: 'Tall', backstory: 'From the north' } });
  });
  it('Point Buy 15,15,15,8,8,8 costs 27; 4 dice each drops the lowest', () => {
    expect(pointsSpent({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 })).toBe(27);
    expect(dropLowest([1, 6, 4, 3])).toBe(13);
  });
  it('a species trait of a later level waits in the description and is added on reaching its level', () => {
    const one = replay(cat, base()).c;
    expect(one.feats.some((f) => f.cid === 'trait/elf/late-gift')).toBe(false);
    expect(one.feats.find((f) => f.cid === 'species/elf')!.desc).toContain('added at character level 3');
    const three = replay(cat, base({ start: 3, levels: [lvl(2), lvl(3)] })).c;
    const gift = three.feats.find((f) => f.cid === 'trait/elf/late-gift')!;
    expect(gift.from).toBe('feature:' + three.feats.find((f) => f.cid === 'species/elf')!.id);
    expect(gift.minLvl).toBeUndefined();
    expect(isActive(three, gift)).toBe(true);
  });
  it('lowering the starting level drops later level answers', () => {
    const r = replay(cat, base({ start: 3, levels: [lvl(2), lvl(3), lvl(4), lvl(5)] }));
    expect(r.c.classes[0].lvl).toBe(3);
    expect(r.dropped.join(' ')).toContain('Level 4');
    expect(r.dropped.join(' ')).toContain('Level 5');
  });
  it('languages are added', () => {
    const r = replay(cat, base({ languages: ['Elvish', 'Dwarvish', 'Gnomish'] }));
    expect(r.c.profs.filter((p) => p.cat === 'language').map((p) => p.name)).toEqual(['Common', 'Elvish', 'Dwarvish']);
    expect(r.dropped.join(' ')).toContain('Gnomish');
  });
  it('class and skills have one copy', () => {
    const r = replay(cat, base({ first: { flows: { 'profs/skills': flow({ skills: ['nature', 'insight'] }), 'feature:feature/ranger/deft@1': flow({ exp: ['stealth'] }) }, spells: {} } }));
    const id = r.c.classes[0].id;
    expect(r.c.grants.filter((g) => g.from === 'class:' + id && g.cat === 'skill').map((g) => g.target).sort()).toEqual(['stealth', 'survival']);
  });
  it('a new background drops the class skill picks it now holds', () => {
    const r = replay(cat, base({ background: 'background/acolyte', bgFlow: flow({ tool: ['t1'] }), skills: ['stealth', 'insight'] }));
    expect(r.dropped.join(' ')).toContain('insight');
  });
  it('a stale background flow does not throw', () => {
    const r = replay(cat, base({ background: 'background/acolyte', bgFlow: flow({ abil: ['o1', 'o2'] }) }));
    expect(r.dropped.join(' ')).toContain('Tool');
    expect(r.c.feats.some((f) => f.cid === 'background/acolyte')).toBe(false);
  });
  it('a character created above level 1 starts with every resource full', () => {
    const breath = { id: 'trait/elf/breath', kind: 'trait', name: 'Breath', src: 'srd', desc: '', species: 'elf', lvl: 1,
      grants: [{ id: 'r', kind: 'resource', name: 'Breath', max: 'pb', recharge: 'long' }, { id: 'w', kind: 'resource', name: 'Song', max: 'wis>=1', recharge: 'long' }] } as Entry;
    const c = replay(mergeCatalog([...entries, breath], null), base({ start: 5, levels: [lvl(2), lvl(3), lvl(4), lvl(5)] })).c;
    expect(c.res.map((r) => [r.name, r.count])).toEqual([['Breath', 3], ['Song', 2]]);
  });
  it('level 1 starts at full HP', () => {
    const c = replay(cat, base()).c;
    expect(c.hp).toBe(maxHpOf(c));
    expect(c.hp).toBe(12);
  });
});

describe('the draft', () => {
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
  it('drops a draft that does not parse or has an unknown version, with a notice', () => {
    localStorage.setItem(DRAFT_KEY, '{');
    const r = readDraft();
    expect(r.draft).toBeNull();
    expect(r.notice).toBeTruthy();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 99, step: 0, answers: base() }));
    expect(readDraft()).toMatchObject({ draft: null });
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });
  it('drops a draft whose answers do not fit the creator, with a notice', () => {
    const { details: _d, ...noDetails } = base();
    for (const answers of [noDetails, { ...base(), levels: 'x' }, { ...base(), start: 99 }, { ...base(), first: { flows: {}, spells: { k: [1] } } }]) {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, step: 0, answers }));
      expect(readDraft()).toMatchObject({ draft: null, notice: expect.stringContaining('damaged') });
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, step: 9, answers: base() }));
    expect(readDraft().draft).toBeNull();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, step: 5, answers: base({ start: 2, levels: [lvl(2)] }) }));
    expect(readDraft().draft).toMatchObject({ step: 'summary' });
  });
  it('writes, reads back and clears; storage full gives false and nothing throws', () => {
    expect(writeDraft({ v: 1, step: 'abilities/scores', answers: base() })).toBe(true);
    expect(readDraft().draft).toMatchObject({ step: 'abilities/scores' });
    clearDraft();
    expect(readDraft().draft).toBeNull();
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(writeDraft({ v: 1, step: 'abilities/scores', answers: base() })).toBe(false);
    full.mockRestore();
  });
});

describe('class tiles', () => {
  const WIZ_ARRAY = { str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 };
  it('classTileText: the blurb, also when the pack gives likes and complexity', () => {
    expect(classTileText({ ...ranger, likes: 'Battle', complexity: 'Low', blurb: 'x' }).body).toBe('x');
    expect(classTileText(ranger).body).toBe('');
  });
  it('classTileText meta: die, primary abilities, saves', () => {
    expect(classTileText(ranger).meta).toBe('d10 · Primary: Dexterity and Wisdom · Saves: STR, DEX');
    expect(classTileText({ ...ranger, primary: 'str|dex' }).meta).toBe('d10 · Primary: Strength or Dexterity · Saves: STR, DEX');
    expect(classTileText({ ...ranger, primary: undefined }).meta).toBe('d10 · Saves: STR, DEX');
  });
  it('classArray: a permutation, else undefined', () => {
    expect(classArray({ ...ranger, stdArray: WIZ_ARRAY })).toEqual(WIZ_ARRAY);
    expect(classArray({ ...ranger, stdArray: { ...WIZ_ARRAY, cha: 9 } })).toBeUndefined();
    expect(classArray(ranger)).toBeUndefined();
  });
});

describe('answers and draft', () => {
  afterEach(() => { localStorage.clear(); });
  const writeRaw = (d: unknown) => localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  const FIXED = { mode: 'fixed' as const, val: 6 };
  const NEW = (): CreatorAnswers => ({ cls: '', start: 1, bgFlow: {}, spFlow: {}, skills: [], languages: [], method: 'array', scores: {},
    details: { name: '', align: '', appearance: '', notes: '' }, first: { flows: {}, spells: {} }, levels: [] });
  const WIZ_ARRAY = { str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 };
  const wizardWithArray: ClassEntry = { ...ranger, id: 'class/wizard', name: 'Wizard', hd: 6, primary: 'int', stdArray: WIZ_ARRAY };
  const fighterNoArray: ClassEntry = { ...ranger, id: 'class/fighter', name: 'Fighter', primary: 'str|dex' };
  const withPicks = (abil: string[]): CreatorAnswers => ({ ...NEW(), bgFlow: { '': { picks: { abil }, counted: {}, links: {} } } });

  it('old numeric steps map to the first screen of their stage; bad numbers discard the draft', () => {
    for (const [n, key] of OLD_STEP_KEYS.entries()) { writeRaw({ v: 1, step: n, answers: base() }); expect(readDraft().draft!.step).toBe(key); }
    for (const bad of [-1, 2.5, 99]) { writeRaw({ v: 1, step: bad, answers: base() }); expect(readDraft().notice).toMatch(/damaged/); }
  });
  it('screen keys with / and > round-trip through the draft', () => {
    writeDraft({ v: 1, step: 'origin/sp/>trait/elf/elven-lineage/lineage', answers: base() });
    expect(readDraft().draft!.step).toBe('origin/sp/>trait/elf/elven-lineage/lineage');
  });
  it('an old rolled draft keeps its six scores as the pool; with fewer, scores clear', () => {
    writeRaw({ v: 1, step: 2, answers: base({ method: 'rolled', scores: { str: 14, dex: 14, con: 12, int: 10, wis: 9, cha: 8 } }) });
    expect(readDraft().draft!.answers.rolled).toEqual([14, 14, 12, 10, 9, 8]);
    writeRaw({ v: 1, step: 2, answers: base({ method: 'rolled', scores: { str: 14 } }) });
    expect(readDraft().draft!.answers.scores).toEqual({});
    writeRaw({ v: 1, step: 2, answers: base({ method: 'rolled', scores: { str: 8, dex: 14, con: 12, int: 10, wis: 9, cha: 20 } }) });
    expect(readDraft().draft!.answers).toMatchObject({ scores: {} });
    expect(readDraft().draft!.answers.rolled).toBeUndefined();
    writeRaw({ v: 1, step: 2, answers: base({ method: 'rolled', scores: { str: 8, dex: 14, con: 12, int: 10, wis: 9, cha: 15 } }) });
    expect(readDraft().draft!.answers.rolled).toEqual([8, 14, 12, 10, 9, 15]);
  });
  it('isAnswers accepts unset equip and old none; refuses a bad rolled', () => {
    expect(isAnswers({ ...base(), equip: undefined })).toBe(true);
    expect(isAnswers(base({ equip: 'none' }))).toBe(true);
    expect(isAnswers(base({ equip: 'alt' }))).toBe(true);
    expect(isAnswers({ ...base(), rolled: [3, 4, 5, 6, 7] })).toBe(false);
    expect(isAnswers({ ...base(), rolled: [3, 4, 5, 6, 7, 19] })).toBe(false);
    expect(isAnswers({ ...base(), rolled: [3, 4, 5, 6, 7, 18] })).toBe(true);
  });
  it('an old draft with a typed-class level pick opens', () => {
    const a = base({ start: 2, levels: [{ pick: { name: 'Mystic', hd: 8 }, ans: { hp: FIXED, flows: {}, spells: {} } }] });
    writeRaw({ v: 1, step: 4, answers: a });
    expect(readDraft().draft).not.toBeNull();
  });
  it('stageName from a key', () => {
    expect(['class/start', 'origin/bg/_/tool', 'abilities/bonus', 'equipment', 'details', 'level/3/features', 'summary', 'nope'].map(stageName))
      .toEqual(['Class', 'Origin', 'Abilities', 'Equipment', 'Details', 'Level 3', 'Summary', undefined]);
  });
  it('arrayFill: stdArray (Wizard), the shortcut (Fighter STR|DEX), Rolled by rank', () => {
    expect(arrayFill(wizardWithArray, STANDARD_ARRAY)).toEqual({ int: 15, wis: 14, con: 13, dex: 12, cha: 10, str: 8 });
    expect(arrayFill(fighterNoArray, STANDARD_ARRAY)).toEqual({ str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 });
    expect(arrayFill(wizardWithArray, [17, 16, 12, 11, 9, 7])).toEqual({ int: 17, wis: 16, con: 12, dex: 11, cha: 9, str: 7 });
    expect(arrayFill(rogue, STANDARD_ARRAY)).toEqual({ dex: 15, con: 14, str: 13, int: 12, wis: 10, cha: 8 });
    expect(arrayFill(rogue, [15, 14])).toEqual({});
  });
  it('a class change refills untouched scores and keeps changed ones; leaves equip unset', () => {
    let a = chooseClass({ ...NEW(), equip: 'A' }, cat, 'class/ranger');
    expect(a.equip).toBeUndefined();
    expect(a.scores).toEqual(arrayFill(ranger, STANDARD_ARRAY));
    expect(chooseClass(a, cat, 'class/ranger')).toBe(a);
    a = chooseClass(a, cat, 'class/rogue');
    expect(a.scores).toEqual(arrayFill(rogue, STANDARD_ARRAY));
    a = assignScore(a, 'cha', 15);
    expect(chooseClass(a, cat, 'class/ranger').scores).toEqual(a.scores);
    const buy = { ...NEW(), method: 'buy' as const, scores: { str: 15, dex: 8, con: 8, int: 8, wis: 8, cha: 8 } };
    expect(chooseClass(buy, cat, 'class/rogue').scores).toEqual(buy.scores);
  });
  it('assignScore swaps, and two equal rolled totals both stay assignable', () => {
    const a = applyRolled({ ...NEW(), method: 'rolled' }, [14, 14, 12, 10, 9, 8], rogue);
    const b = assignScore(a, 'str', 14);
    expect(Object.values(b.scores).filter((v) => v === 14)).toHaveLength(2);
  });
  it('a method change clears scores and keeps rolled: Rolled → Array → Rolled finds the totals', () => {
    const a = applyRolled({ ...NEW(), cls: 'class/rogue', method: 'rolled' }, [16, 14, 12, 11, 10, 9], rogue);
    const arr = setMethod(a, 'array', rogue);
    expect(arr.scores).toEqual(arrayFill(rogue, STANDARD_ARRAY));
    const back = setMethod(arr, 'rolled', rogue);
    expect(back.rolled).toEqual([16, 14, 12, 11, 10, 9]);
    expect(back.scores).toEqual(arrayFill(rogue, back.rolled!));
    expect(setMethod(a, 'buy', rogue).scores).toEqual({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 });
  });
  it('assignScore with two equal rolled totals swaps with the first holder in STR..CHA order', () => {
    const a = { ...NEW(), method: 'rolled' as const, rolled: [14, 14, 12, 10, 9, 8], scores: { str: 8, dex: 14, con: 14, int: 12, wis: 10, cha: 9 } };
    const b = assignScore(a, 'str', 14);
    expect([b.scores.str, b.scores.dex, b.scores.con]).toEqual([14, 8, 14]);
  });
  it('parseTotals refuses anything but six totals from 3 to 18', () => {
    expect(parseTotals('15 14 13 12 10 8')).toEqual([15, 14, 13, 12, 10, 8]);
    expect(parseTotals('15, 14, 13, 12, 10, 8')).toEqual([15, 14, 13, 12, 10, 8]);
    expect(parseTotals('15 14 1')).toBeNull();
    expect(parseTotals('15 14 13 12 10 19')).toBeNull();
    expect(parseTotals('15 14 13 12 10 8.5')).toBeNull();
  });
  it('bonus mode writes picks.abil in one write: three ids, or cleared', () => {
    expect(setBonusMode(withPicks(['o1', 'o2']), 'three', ['o1', 'o2', 'o3']).bgFlow[''].picks.abil).toEqual(['o1', 'o2', 'o3']);
    expect(setBonusMode(withPicks(['o1', 'o2', 'o3']), 'two', ['o1', 'o2', 'o3']).bgFlow[''].picks.abil).toEqual([]);
    expect(bonusMode(['o1', 'o1', 'o2'])).toBe('two');
    expect(bonusMode(['o1', 'o2', 'o3'])).toBe('three');
    expect(bonusMode([])).toBeNull();
  });
  const SIX = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6'];
  it('six options: "+1 to three" clears, toggles add and remove, a fourth is refused', () => {
    expect(setBonusMode(withPicks(['o1', 'o1', 'o2']), 'three', SIX).bgFlow[''].picks.abil).toEqual([]);
    let a = toggleBonusThree(withPicks([]), 'o4');
    a = toggleBonusThree(a, 'o6');
    a = toggleBonusThree(a, 'o1');
    expect(a.bgFlow[''].picks.abil).toEqual(['o4', 'o6', 'o1']);
    expect(toggleBonusThree(a, 'o2').bgFlow[''].picks.abil).toEqual(['o4', 'o6', 'o1']);
    expect(toggleBonusThree(a, 'o6').bgFlow[''].picks.abil).toEqual(['o4', 'o1']);
    expect(toggleBonusThree(withPicks(['o1', 'o1']), 'o2').bgFlow[''].picks.abil).toEqual(['o2']);
    expect(setBonusMode(withPicks([]), 'three', ['o1', 'o2']).bgFlow[''].picks.abil).toEqual(['o1', 'o2']);   // fewer than three: as today
    expect(setBonusMode(withPicks(['o4']), 'three', SIX).bgFlow[''].picks.abil).toEqual(['o4']);   // a lone +1 survives the switch both ways
    expect(setBonusMode(withPicks(['o4']), 'two', SIX).bgFlow[''].picks.abil).toEqual(['o4']);
  });
  it('bonusMode: two different picks are "+1 to three", a repeat or a single pick "+2 and +1"', () => {
    expect(bonusMode(['o4', 'o6'])).toBe('three');
    expect(bonusMode(['o4', 'o4'])).toBe('two');
    expect(bonusMode(['o4'])).toBe('two');
  });
  it('setBonusPick: +2 is the repeated id, +1 another; the same ability for both moves it', () => {
    let a = setBonusPick(withPicks([]), 'o1', 2);
    expect(a.bgFlow[''].picks.abil).toEqual(['o1', 'o1']);
    a = setBonusPick(a, 'o2', 1);
    expect(a.bgFlow[''].picks.abil).toEqual(['o1', 'o1', 'o2']);
    a = setBonusPick(a, 'o2', 2);
    expect(a.bgFlow[''].picks.abil).toEqual(['o2', 'o2']);
  });
  it('ensureLevel creates every missing entry up to i and is a no-op on an existing one', () => {
    expect(ensureLevel({ ...base(), levels: [] }, 1).levels).toHaveLength(2);
    expect(ensureLevel({ ...base(), levels: [] }, 1).levels[1]).toEqual({ pick: { cls: 'class/ranger' }, ans: { flows: {}, spells: {} } });
    const a = ensureLevel(base(), 0);
    expect(ensureLevel(a, 0)).toBe(a);
    const typed = { ...base(), levels: [{ pick: { name: 'Mystic', hd: 8 as const }, ans: { flows: {}, spells: {} } }] };
    expect(ensureLevel(typed, 1).levels[1].pick).toEqual({ name: 'Mystic', hd: 8 });
  });
  it('truncation: another class at level k resets its ans and drops later levels; a subclass change keeps level k\'s other answers', () => {
    const a = base({ start: 4, levels: [lvl(2), lvl(3), lvl(4)] });
    const p = setLevelPick(a, 0, { cls: 'class/rogue' });
    expect(p.levels).toEqual([{ pick: { cls: 'class/rogue' }, ans: { flows: {}, spells: {} } }]);
    // The class already chosen, tapped again: nothing changes.
    expect(setLevelPick(a, 0, a.levels[0].pick)).toBe(a);
    const s = setLevelAns(a, 1, (x) => ({ ...x, sub: 'subclass/ranger/x' }));
    expect(s.levels).toHaveLength(2);
    expect(s.levels[1].ans).toMatchObject({ hp: FIXED, sub: 'subclass/ranger/x' });
    expect(setLevelAns(a, 1, (x) => ({ ...x, spells: { k: ['spell/a'] } })).levels).toHaveLength(3);
    const f = setFirst(a, (x) => ({ ...x, sub: 'subclass/ranger/x' }));
    expect(f.levels).toEqual([]);
    expect(setFirst(a, (x) => ({ ...x, mastery: ['dagger'] })).levels).toHaveLength(3);
  });
  it('setStart 5 → 3 truncates levels', () => {
    expect(setStart({ ...base(), start: 5, levels: [lvl(2), lvl(3), lvl(4), lvl(5)] }, 3).levels).toHaveLength(2);
    expect(setStart(base(), 25).start).toBe(20);
    expect(setStart(base(), 0).start).toBe(1);
  });
  it('toAnswerPick names a row by its class id, or its typed name', () => {
    const c = replay(cat, base()).c;
    expect(toAnswerPick(c, { row: c.classes[0].id })).toEqual({ cls: 'class/ranger' });
    expect(toAnswerPick(c, { cls: 'class/rogue' })).toEqual({ cls: 'class/rogue' });
  });
});

// ---- The screen list ----
// base() with both languages chosen, so every Origin screen is ready.
const full = (p: Partial<CreatorAnswers> = {}): CreatorAnswers => base({ languages: ['Elvish', 'Dwarvish'], ...p });
const opt = (id: string, name: string, ab: 'str' | 'dex' | 'con'): GrantSpec => ({ id, kind: 'abil', name, ab, val: '1', cap: 20 });
const soldier = { id: 'background/soldier', kind: 'background', name: 'Soldier', src: 'srd', desc: '', feat: 'feat/none', equip: '', equipA: 'Rope', gpA: 10, gpB: 50,
  grants: [{ kind: 'choice', id: 'abil', name: 'Ability scores', pick: 3, repeat: true, options: [opt('o1', 'STR +1', 'str'), opt('o2', 'DEX +1', 'dex'), opt('o3', 'CON +1', 'con')] },
    { id: 'g1', kind: 'prof', name: 'Athletics', cat: 'skill', target: 'athletics' }] } as Entry;
const fighter: ClassEntry = { ...ranger, id: 'class/fighter', name: 'Fighter', primary: 'str|dex', skills: { ...skills, pool: 'skill:athletics|perception|insight|survival' }, equipA: 'Rope', gpB: 100 };
const wizard: ClassEntry = { ...ranger, id: 'class/wizard', name: 'Wizard', hd: 6, primary: 'int', skills: { ...skills, pool: 'skill:arcana|history|insight|nature' } };
const styleChoice: ChoiceSpec = { kind: 'choice', id: 'style', name: 'Fighting Style', pick: 2, options: ['Archery', 'Defense', 'Dueling'].map((n, i): GrantSpec => ({ id: 's' + (i + 1), kind: 'prof', name: n, cat: 'language', target: n })) };
const prest = { id: 'spell/prestidigitation', kind: 'spell', name: 'Prestidigitation', src: 'srd', desc: '', lvl: 0, school: 'Transmutation', classes: 'wizard', time: 'Action', range: '10 feet', comp: 'V, S', dur: '1 hour', conc: false, ritual: false, fx: 'other' } as Entry;
const extra: Entry[] = [soldier, fighter, wizard, prest,
  feat('fighter', 'style', 2, { grants: [styleChoice] }),
  feat('fighter', 'fighter-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=fighter' }] }),
  { id: 'subclass/fighter/champ', kind: 'subclass', name: 'Champ', src: 'srd', desc: '', cls: 'fighter' } as Entry,
  feat('fighter', 'champ-pick', 3, { sub: 'champ', grants: [{ kind: 'choice', id: 'c', name: 'Champ pick', pick: 1, options: [{ id: 'x1', kind: 'prof', name: 'One', cat: 'language', target: 'One' }] }] }),
  { id: 'feat/mi', kind: 'feat', name: 'Magic Initiate', src: 'srd', desc: '', cat: 'origin', grants: [{ id: 'g1', kind: 'spell', name: 'Prestidigitation', spell: 'spell/prestidigitation' }] } as Entry,
  { id: 'background/sage-mi', kind: 'background', name: 'Sage MI', src: 'srd', desc: '', feat: 'feat/mi', equip: '', grants: [] } as Entry,
  { id: 'species/high-elf', kind: 'species', name: 'High Elf', src: 'srd', desc: '', sizes: 'medium', speed: 30 } as Entry,
  { id: 'trait/high-elf/cantrip', kind: 'trait', name: 'Cantrip', src: 'srd', desc: '', species: 'high-elf', lvl: 1, grants: [{ id: 'g1', kind: 'spell', name: 'Prestidigitation', spell: 'spell/prestidigitation' }] } as Entry,
  feat('wizard', 'gift', 2, { grants: [{ id: 'g1', kind: 'spell', name: 'Prestidigitation', spell: 'spell/prestidigitation' }] })];
const cat2 = mergeCatalog([...entries, ...extra], null);
const keysOf = (r: { screens: { key: string }[] }, prefix = '') => r.screens.map((s) => s.key).filter((k) => k.startsWith(prefix));
const screen = (r: { screens: { key: string; ready: boolean; missing?: string }[] }, key: string) => r.screens.find((s) => s.key === key)!;
const NEW2 = (): CreatorAnswers => ({ cls: '', start: 1, bgFlow: {}, spFlow: {}, skills: [], languages: [], method: 'array', scores: {},
  details: { name: '', align: '', appearance: '', notes: '' }, first: { flows: {}, spells: {} }, levels: [] });
// A Fighter with every origin screen answered (Acolyte: Lute; Elf; Elvish + Dwarvish; Perception + Survival).
const fighterBase = (p: Partial<CreatorAnswers> = {}): CreatorAnswers => full({ cls: 'class/fighter', equip: 'A', background: 'background/acolyte',
  bgFlow: { '': { picks: { tool: ['t1'] }, counted: {}, links: {} } }, languages: ['Elvish', 'Dwarvish'], skills: ['perception', 'survival'],
  scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }, first: { flows: {}, spells: {} }, ...p });
const FX = { mode: 'fixed' as const, val: 6 };
const styleFlow = (picks: string[]) => ({ 'feature:feature/fighter/style@2': { '': { picks: { style: picks }, counted: {}, links: {} } } });

describe('creatorScreens', () => {
  it('no class: only class and class/start, later stages listed without screens', () => {
    const r = creatorScreens(cat2, NEW2(), { fill: true });
    expect(keysOf(r)).toEqual(['class', 'class/start']);
    expect(r.stages.map((s) => s.id)).toEqual(['class', 'origin', 'abilities', 'equipment', 'details', 'level/1', 'summary']);
    expect(r.stages.find((s) => s.id === 'origin')).toMatchObject({ listed: false, done: false });
  });
  it('stage order with one level stage per starting level; no abil and no package question in Origin', () => {
    const r = creatorScreens(cat2, fighterBase({ start: 2, background: 'background/soldier', bgFlow: {} }), { fill: true });
    expect(r.stages.map((s) => s.id)).toEqual(['class', 'origin', 'abilities', 'equipment', 'details', 'level/1', 'level/2', 'summary']);
    expect(keysOf(r, 'origin/')).toEqual(['origin/background', 'origin/species', 'origin/languages', 'origin/skills']);
    expect(keysOf(r, 'abilities/')).toEqual(['abilities/scores', 'abilities/bonus']);
  });
  it('HP and class skills are absent at level 1; level 1 opens with features', () => {
    const r = creatorScreens(cat, full(), { fill: true });
    const l1 = keysOf(r, 'level/1/');
    expect(l1[0]).toBe('level/1/features');
    expect(l1.some((k) => k.includes('/hp') || k.includes('profs/skills'))).toBe(false);
    expect(r.screens.every((s) => s.ready)).toBe(true);
  });
  it('a level lists its screens only once every earlier screen is ready', () => {
    const r = creatorScreens(cat, full({ start: 2, first: { flows: {}, spells: {} } }), { fill: true });
    expect(screen(r, 'level/1/feature:feature/ranger/deft@1/_/exp').ready).toBe(false);
    expect(keysOf(r, 'level/2/')).toEqual([]);
    expect(r.stages.find((s) => s.id === 'level/2')!.listed).toBe(false);
  });
  it('levels never skipped: level 2 features not ready until levels[0] exists; start 3 leaves level 3 unlisted', () => {
    const r = creatorScreens(cat, full({ start: 3 }), { fill: true });
    expect(screen(r, 'level/2/features').ready).toBe(false);
    expect(screen(r, 'level/2/features').missing).toBeTruthy();
    expect(keysOf(r, 'level/3/')).toEqual([]);
    const r2 = creatorScreens(cat, ensureLevel(full({ start: 3 }), 0), { fill: true });
    expect(screen(r2, 'level/2/features').ready).toBe(true);
  });
  it('another class at level 2 (Ranger 1 → Rogue 1) replays a two-class character', () => {
    const a = setLevelAns(setLevelPick(full({ start: 2 }), 0, { cls: 'class/rogue' }), 0, (x) => ({ ...x, hp: FX, flows: { 'profs/skills': flow({ skills: ['insight'] }) } }));
    expect(replay(cat, a).c.classes.map((r) => r.name + ' ' + r.lvl)).toEqual(['Ranger 1', 'Rogue 1']);
  });
  it('fill: Soldier with no bonus or package keeps its skills in the Origin preview; answers unchanged; Create replay has none', () => {
    const a = fighterBase({ background: 'background/soldier', bgFlow: {}, skills: ['perception', 'survival'] });
    const copy = JSON.stringify(a);
    const r = creatorScreens(cat2, a, { fill: true });
    expect(skillLevel(r.replay.originFor.full, 'athletics').level).toBe(1);
    expect(JSON.stringify(a)).toBe(copy);
    expect(replay(cat2, a).dropped.some((d) => d.startsWith('Background'))).toBe(true);
    expect(screen(r, 'abilities/bonus')).toMatchObject({ ready: false, missing: 'Choose your background bonus' });
  });
  it('fill: a background with an open question keeps its fixed skills in the Origin preview; Create replay still asks', () => {
    const r = creatorScreens(cat2, fighterBase({ bgFlow: {}, skills: ['perception', 'survival'] }), { fill: true });   // Acolyte, no tool picked
    expect(skillLevel(r.replay.originFor.full, 'insight').level).toBe(1);
    expect(r.replay.dropped).toEqual([]);
    // Soldier with a tool to pick, left open; the bonus and package are answered.
    const tooled = { ...soldier, grants: [...(soldier as { grants: GrantSpec[] }).grants, { kind: 'choice', id: 'tool', name: 'Tool', pick: 1, options: [{ id: 't1', kind: 'prof', name: 'Lute', cat: 'tool', target: 'Lute' }] }] } as Entry;
    const cat3 = mergeCatalog([...entries, ...extra.filter((e) => e !== soldier), tooled], null);
    const bgFlow = { '': { picks: { abil: ['o1', 'o1', 'o2'] }, counted: {}, links: {}, equip: 'A' as const } };
    const s = creatorScreens(cat3, fighterBase({ background: 'background/soldier', bgFlow }), { fill: true }).replay.originFor.full;
    expect(s.grants.filter((g) => g.kind === 'abil').map((g) => [g.ab, g.val])).toEqual([['str', '2'], ['dex', '1']]);
    expect(s.inv.map((i) => i.name)).toContain('Rope');
    expect(replay(cat2, fighterBase({ bgFlow: {} })).dropped.some((d) => d.startsWith('Background'))).toBe(true);
  });
  const drifter = { ...soldier, id: 'background/drifter', name: 'Drifter', grants: [
    { kind: 'choice', id: 'abil', name: 'Ability scores', pick: 3, repeat: true,
      options: ABILITY_KEYS.map((ab, i): GrantSpec => ({ id: 'o' + (i + 1), kind: 'abil', name: ab.toUpperCase() + ' +1', ab, val: '1', cap: 20 })) },
    { id: 'g1', kind: 'prof', name: 'Insight', cat: 'skill', target: 'insight' }] } as Entry;
  const cat3 = mergeCatalog([...entries, ...extra, drifter], null);
  const finals = (c: Character) => ABILITY_KEYS.map((k) => effScore(c, k));   // the fighterBase scores are 15, 14, 13, 12, 10, 8
  it('fill: an unfinished six-option bonus adds no bonus but keeps the background', () => {
    const a = fighterBase({ background: 'background/drifter', bgFlow: flow({ abil: ['o4'] }) });
    const r = replaySteps(cat3, a, { fill: true });
    expect(r.failed.background).toBeUndefined();
    expect(r.dropped).toEqual([]);
    expect(finals(r.originFor.full)).toEqual([15, 14, 13, 12, 10, 8]);          // no +1 anywhere
    expect(skillLevel(r.originFor.full, 'insight').level).toBe(1);
    expect(JSON.stringify(a.bgFlow)).toBe(JSON.stringify(flow({ abil: ['o4'] })));   // the answers are not changed
    expect(replay(cat3, a).dropped.some((d) => d.startsWith('Background'))).toBe(true);   // Create's replay still asks for the bonus
  });
  it('fill: an unfinished three-option bonus still replays as +1 to all three', () => {
    const a = fighterBase({ background: 'background/soldier', bgFlow: {} });
    expect(finals(replaySteps(cat3, a, { fill: true }).originFor.full)).toEqual([16, 15, 14, 12, 10, 8]);
  });
  it('partial bonus [o1, o1] still replays the background', () => {
    const a = fighterBase({ background: 'background/soldier', bgFlow: { '': { picks: { abil: ['o1', 'o1'] }, counted: {}, links: {} } } });
    const r = replaySteps(cat2, a, { fill: true });
    expect(skillLevel(r.originFor.full, 'athletics').level).toBe(1);
    expect(r.originFor.full.feats.length + r.originFor.full.grants.length).toBeGreaterThan(0);
  });
  it('a background without abil has no bonus screen and ready ignores it', () => {
    const r = creatorScreens(cat2, fighterBase(), { fill: true });
    expect(keysOf(r, 'abilities/')).toEqual(['abilities/scores']);
  });
  it('Equipment: always listed; not ready until answered; old none counts; no group at all is ready', () => {
    const r = creatorScreens(cat2, fighterBase({ equip: undefined }), { fill: true });
    expect(screen(r, 'equipment')).toMatchObject({ ready: false, missing: 'Choose the class starting equipment' });
    expect(screen(creatorScreens(cat2, fighterBase({ equip: 'none' }), { fill: true }), 'equipment').ready).toBe(true);
    expect(screen(creatorScreens(cat, full({ equip: undefined }), { fill: true }), 'equipment').ready).toBe(true);
    const both = creatorScreens(cat2, fighterBase({ equip: undefined, background: 'background/soldier', bgFlow: { '': { picks: { abil: ['o1', 'o2', 'o3'] }, counted: {}, links: {} } } }), { fill: true });
    expect(screen(both, 'equipment').missing).toBe('Choose both starting equipment options');
  });
  it('missing: each not-ready kind has text, a ready screen has none', () => {
    const partial = fighterBase({ bgFlow: {}, languages: [], skills: [], scores: {} });
    const r = creatorScreens(cat2, partial, { fill: true });
    for (const k of ['abilities/scores', 'origin/languages', 'origin/skills', 'origin/bg/_/tool']) expect(screen(r, k).missing).toBeTruthy();
    expect(screen(r, 'origin/languages').missing).toBe('Choose 2 more languages');
    expect(screen(r, 'origin/skills').missing).toBe('Choose 2 more Fighter skills');
    expect(r.screens.filter((s) => s.ready).every((s) => s.missing === undefined)).toBe(true);
    const buy = creatorScreens(cat2, fighterBase({ method: 'buy', scores: { str: 15, dex: 15, con: 15, int: 15, wis: 8, cha: 8 } }), { fill: true });
    expect(screen(buy, 'abilities/scores').missing).toBe('9 points over budget');
  });
  it('the Languages screen offers the Standard Languages, then the Rare ones, never Common (PHB p.37)', () => {
    const names = languageOptions(mergeCatalog([...entries, lang('Druidic'), lang('Abyssal')], null)).map((p) => p.name);
    expect(names).toContain('Elvish');
    expect(names).not.toContain('Common');
    expect(names.slice(-2).sort()).toEqual(['Abyssal', 'Druidic']);
  });
  it('one non-Common language in the catalog: languages asks for 1', () => {
    const oneLangCat = mergeCatalog(entries.filter((e) => e.id !== 'prof/dwarvish'), null);
    expect(screen(creatorScreens(oneLangCat, full({ languages: [] }), { fill: true }), 'origin/languages').missing).toBe('Choose 1 more language');
  });
  it('a background that fails to add makes its Origin screen not ready with a missing text', () => {
    const r = creatorScreens(cat, full({ background: 'background/gone' }), { fill: true });
    expect(screen(r, 'origin/background').ready).toBe(false);
    expect(screen(r, 'origin/background').missing).toMatch(/no longer fits/);
  });
  it('a background choice screen reads a character without the background', () => {
    const r = creatorScreens(cat2, fighterBase({ bgFlow: {} }), { fill: true });
    const s = r.screens.find((x) => x.key === 'origin/bg/_/tool')!;
    expect(s.body).toMatchObject({ kind: 'origin-choice', source: 'bg' });
    expect((s.body as { c: Character }).c.feats).toEqual([]);
  });
  it('Sage (Magic Initiate, Prestidigitation) plus High Elf (Prestidigitation): one Prestidigitation row on the replayed character', () => {
    const a = fighterBase({ background: 'background/sage-mi', bgFlow: {}, species: 'species/high-elf' });
    expect(creatorScreens(cat2, a, { fill: true }).screens.some((s) => s.key.endsWith('/review'))).toBe(false);
    expect(replay(cat2, a).c.spells.filter((s) => s.name === 'Prestidigitation')).toHaveLength(1);
  });
  it('a level feature granting a spell the sheet already has links it in the creator replay (applyLevel noLinks)', () => {
    const a = fighterBase({ cls: 'class/wizard', skills: ['arcana', 'history'], equip: undefined, background: 'background/sage-mi', bgFlow: {}, start: 2, levels: [{ pick: { cls: 'class/wizard' }, ans: { hp: FX, flows: {}, spells: {} } }] });
    const c = replay(cat2, a).c;
    expect(c.classes[0].lvl).toBe(2);
    expect(c.spells.filter((s) => s.name === 'Prestidigitation')).toHaveLength(1);
  });
  it('a typed-class level pick titles its stage "Level 2: Mystic"', () => {
    const a = full({ start: 2, levels: [{ pick: { name: 'Mystic', hd: 8 }, ans: { hp: FX, flows: {}, spells: {} } }] });
    expect(creatorScreens(cat, a, { fill: true }).stages.find((s) => s.id === 'level/2')!.title).toBe('Level 2: Mystic');
  });
  it('picking a subclass adds its feature-choice screens and un-does the level\'s done state', () => {
    const lv2 = { pick: { cls: 'class/fighter' }, ans: { hp: FX, flows: styleFlow(['s1', 's2']), spells: {} } };
    const a = fighterBase({ start: 3, levels: [lv2, { pick: { cls: 'class/fighter' }, ans: { hp: FX, flows: {}, spells: {} } }] });
    const r = creatorScreens(cat2, a, { fill: true });
    expect(r.stages.find((s) => s.id === 'level/3')!.done).toBe(false);
    const withSub = setLevelAns(a, 1, (x) => ({ ...x, sub: 'subclass/fighter/champ' }));
    const r2 = creatorScreens(cat2, withSub, { fill: true });
    expect(keysOf(r2, 'level/3/').some((k) => k.includes('champ-pick'))).toBe(true);
    expect(r2.stages.find((s) => s.id === 'level/3')!.done).toBe(false);
  });
  it('no key has an empty segment; node key "" is written _', () => {
    const r = creatorScreens(cat2, fighterBase({ bgFlow: {}, start: 2 }), { fill: true });
    expect(r.screens.every((s) => !s.key.includes('//') && !s.key.endsWith('/'))).toBe(true);
    expect(keysOf(r)).toContain('origin/bg/_/tool');
  });
});

describe('replaySteps', () => {
  it('every screen ready: the filled replay (the summary preview) equals Create\'s replay', () => {
    const a = fighterBase({ start: 2, levels: [{ pick: { cls: 'class/fighter' }, ans: { hp: FX, flows: styleFlow(['s1', 's2']), spells: {} } }] });
    const r = creatorScreens(cat2, a, { fill: true });
    expect(r.screens.filter((s) => !s.ready).map((s) => s.key)).toEqual([]);
    expect(noIds(r.replay.c)).toEqual(noIds(replaySteps(cat2, a).c));
    expect(r.replay.c.classes[0].lvl).toBe(2);
  });
  it('before[0] holds the class skills so Expertise offers them; replay\'s character is unchanged', () => {
    const a = full({ background: 'background/acolyte', bgFlow: { '': { picks: { tool: ['t1'] }, counted: {}, links: {} } } });
    const r = replaySteps(cat, a, { fill: true });
    expect(r.before[0].skillProf.stealth).toBe(1);
    expect(r.before[0].classes).toEqual([]);
    expect(noIds(replay(cat, a).c)).toEqual(noIds({ ...r.c, ch: replay(cat, a).c.ch, notes: replay(cat, a).c.notes }));
  });
  it('unfinished level 2 (Fighting Style half answered): no dropped entry; Create\'s replay reports it', () => {
    const a = fighterBase({ start: 2, levels: [{ pick: { cls: 'class/fighter' }, ans: { hp: FX, flows: styleFlow(['s1']), spells: {} } }] });
    const r = replaySteps(cat2, a, { fill: true });
    expect(r.dropped).toEqual([]);
    expect(r.c.classes[0].lvl).toBe(1);
    expect(replay(cat2, a).dropped.some((d) => d.startsWith('Level 2'))).toBe(true);
  });
  it('a background with a question still open is not reported while filling; Create\'s replay reports it', () => {
    const a = full({ background: 'background/acolyte', bgFlow: {} });
    expect(replaySteps(cat, a, { fill: true }).dropped.filter((d) => d.startsWith('Background'))).toEqual([]);
    expect(replay(cat, a).dropped.some((d) => d.startsWith('Background'))).toBe(true);
  });
  it('level 1 half answered gives the origin with no class and no dropped', () => {
    const r = replaySteps(cat, full({ first: { flows: {}, spells: {} } }), { fill: true });
    expect(r.c.classes).toEqual([]);
    expect(r.dropped).toEqual([]);
  });
  it('old counted ticks replay as if unticked, in the origin', () => {
    const counted = full({ bgFlow: { '': { picks: { abil: ['o1', 'o2'] }, counted: { o1: true }, links: {} } } });
    expect(replay(cat, counted).c.abil.int).toBe(replay(cat, full()).c.abil.int);
  });
  it('a Ranger 1 with Expertise on a class skill is ready and applies', () => {
    const r = creatorScreens(cat, full(), { fill: true });
    expect(keysOf(r, 'level/1/').every((k) => screen(r, k).ready)).toBe(true);
    expect(r.replay.c.classes[0].clsId).toBe('class/ranger');
  });
});

describe('navigation', () => {
  it('a removed screen moves to the next screen not ready', () => {
    const prev = [{ key: 'level/3/features', ready: true }, { key: 'level/3/feature:feature/x/style@3/_/style', ready: false }, { key: 'level/3/hp', ready: false }] as Screen[];
    const now = [prev[0], prev[2]];
    expect(nextOpen(prev, now, 'level/3/feature:feature/x/style@3/_/style')).toBe('level/3/hp');
    expect(nextOpen(prev, now, 'level/3/features')).toBe('level/3/features');
  });
  it('a level whose entry is missing lists the same screens as after ensureLevel', () => {
    const a = full({ start: 3, levels: [lvl(2)] });
    const before = creatorScreens(cat, a, { fill: true }).screens.filter((s) => s.stage === 'level/3').map((s) => s.key);
    const after = creatorScreens(cat, ensureLevel(a, 1), { fill: true }).screens.filter((s) => s.stage === 'level/3').map((s) => s.key);
    expect(before.length).toBeGreaterThan(0);
    expect(before).toEqual(after);
  });
  it('the collapsed Levels stage jumps to the first not-ready level screen', () => {
    const r = creatorScreens(cat, full({ start: 5, levels: [lvl(2)] }), { fill: true });
    const m = stepperModel(r, 'summary', 5);
    expect(m.jump.levels).toBe('level/3/features');
  });
  it('a saved key that no longer exists lands on the first not-ready screen, or summary when all are ready', () => {
    const r = creatorScreens(cat, full({ languages: [] }), { fill: true });
    expect(firstOpen(r.screens)).toBe('origin/languages');
    expect(firstOpen(creatorScreens(cat, full(), { fill: true }).screens)).toBe('summary');
  });
  it('stepperModel collapses levels above 3 and counts within the level', () => {
    const r5 = creatorScreens(cat, full({ start: 5, levels: [lvl(2)] }), { fill: true });
    const m = stepperModel(r5, 'level/2/hp', 5);
    expect(m.stages.map((s) => s.label)).toContain('Levels 1–5');
    expect(m.line).toMatch(/^Level 2: .+ · \d of \d$/);
    const m3 = stepperModel(creatorScreens(cat, full(), { fill: true }), 'origin/languages', 1);
    expect(m3.line).toBe('Origin: Languages · 3 of 4');
    expect(m3.stages.find((s) => s.id === 'origin')!.state).toBe('current');
  });
  it('the line names a stage once when its screen has the same title', () => {
    const r = creatorScreens(cat, full(), { fill: true });
    expect([stepperModel(r, 'class', 1).line, stepperModel(r, 'summary', 1).line]).toEqual(['Class · 1 of 2', 'Summary · 1 of 1']);
  });
  it('createBlock: an unready screen and its reason, then what no longer fits, else nothing', () => {
    const of = (a: CreatorAnswers) => createBlock(creatorScreens(cat, a, { fill: true }), a);
    expect(of(full())).toBeUndefined();
    expect(of(full({ languages: [] }))).toBe('Languages: Choose 2 more languages');
    expect(of(full({ start: 2 }))).toBe('Level 2 · Features: Open this level to choose its class');
    const r = creatorScreens(cat, full(), { fill: true });
    expect(createBlock({ ...r, replay: { ...r.replay, dropped: ['Level 3: gone', 'Class skill x: note'] } }, full())).toBe('No longer fits: Level 3: gone');
  });
  it('jump goes to the first not-ready screen of a stage, or its first when all are ready', () => {
    const m = stepperModel(creatorScreens(cat, full({ languages: [] }), { fill: true }), 'class', 1);
    expect(m.jump.origin).toBe('origin/languages');
    expect(m.jump.class).toBe('class');
    expect(m.stages.find((s) => s.id === 'abilities')!.enabled).toBe(false);
  });
  it('staleStep returns a screen key', () => {
    expect(staleStep(cat, { ...full(), background: 'background/gone' })).toBe('origin/background');
    expect(staleStep(cat, { ...full(), cls: 'class/gone' })).toBe('class');
    expect(staleStep(cat, full({ start: 2, levels: [{ pick: { cls: 'class/gone' }, ans: { flows: {}, spells: {} } }] }))).toBe('level/2/features');
    expect(staleStep(cat, full())).toBeNull();
  });
});

describe('no-class notice and Stepper ticks', () => {
  const keysOf = (r: ReturnType<typeof creatorScreens>, stage: string) => r.screens.filter((x) => x.stage === stage).map((x) => x.key);
  it('an empty class adds no notice; an unknown one does', () => {
    expect(replayOrigin(cat, { ...full(), cls: '' }).dropped.some((d) => d.includes('Class:'))).toBe(false);
    expect(replayOrigin(cat, { ...full(), cls: 'class/nope' }).dropped).toContain('Class: not in the loaded catalog');
  });
  it('a stage is done only when its screens are ready and every key was passed; Summary never', () => {
    const r = creatorScreens(cat, full(), { fill: true });
    expect(r.screens.every((x) => x.ready)).toBe(true);
    expect(stepperModel(r, 'summary', 1).stages.some((s) => s.state === 'done')).toBe(false);
    const m = stepperModel(r, 'summary', 1, keysOf(r, 'class'));
    expect(m.stages.find((s) => s.id === 'class')!.state).toBe('done');
    expect(m.stages.find((s) => s.id === 'origin')!.state).toBe('ahead');
    const all = r.screens.map((x) => x.key);
    expect(stepperModel(r, 'class', 1, all).stages.find((s) => s.id === 'summary')!.state).not.toBe('done');
  });
  it('the collapsed Levels stage is done only when every level key was passed', () => {
    const a = full({ start: 5, levels: [lvl(2), lvl(3), lvl(4), lvl(5)] });
    const r = creatorScreens(cat, a, { fill: true });
    const levelKeys = r.screens.filter((x) => x.stage.startsWith('level/')).map((x) => x.key);
    expect(levelKeys.length).toBeGreaterThan(5);
    const lv = (passed: string[]) => stepperModel(r, 'class', 5, passed).stages.find((s) => s.id === 'levels')!.state;
    expect(lv(levelKeys.slice(1))).toBe('ahead');
    expect(lv(levelKeys)).toBe('done');
  });
  it('chooseClass drops level, skills and equipment ticks; the scores tick only when they were refilled', () => {
    const passed = ['class', 'origin/background', 'origin/skills', 'equipment', 'abilities/scores', 'level/1/features', 'level/2/hp'];
    const hand = chooseClass(base({ passed, scores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 } }), cat, 'class/rogue');
    expect(hand.passed).toEqual(['class', 'origin/background', 'abilities/scores']);
    const fill = chooseClass(base({ passed, scores: arrayFill(ranger, STANDARD_ARRAY) }), cat, 'class/rogue');
    expect(fill.passed).toEqual(['class', 'origin/background']);
    const buy = chooseClass(base({ passed, method: 'buy' }), cat, 'class/rogue');
    expect(buy.passed).toEqual(['class', 'origin/background', 'abilities/scores']);
  });
  it('setStart drops ticks of levels above the new start', () => {
    expect(setStart(base({ start: 5, passed: ['level/4/features', 'level/2/hp'] }), 3).passed).toEqual(['level/2/hp']);
  });
  it('setLevelPick to another class drops that level and later; the same class keeps them', () => {
    const passed = ['level/2/hp', 'level/3/features', 'level/4/hp'];
    const a = base({ start: 4, passed, levels: [lvl(2), lvl(3), lvl(4)] });
    expect(setLevelPick(a, 1, { cls: 'class/rogue' }).passed).toEqual(['level/2/hp']);
    expect(setLevelPick(a, 1, { cls: 'class/ranger' }).passed).toEqual(passed);
  });
  it('setLevelAns drops ticks from the next level on a reshape only', () => {
    const passed = ['level/2/hp', 'level/3/features', 'level/4/hp'];
    const a = base({ start: 4, passed, levels: [lvl(2), lvl(3), lvl(4)] });
    expect(setLevelAns(a, 0, (x) => ({ ...x, sub: 'subclass/x' })).passed).toEqual(['level/2/hp']);
    expect(setLevelAns(a, 0, (x) => ({ ...x, hp: { mode: 'fixed', val: 5 } })).passed).toEqual(passed);
  });
  it('setFirst drops level 2 and later ticks on a reshape', () => {
    const a = base({ start: 3, passed: ['level/1/hp', 'level/2/hp', 'level/3/features'], levels: [lvl(2), lvl(3)] });
    expect(setFirst(a, (x) => ({ ...x, sub: 'subclass/x' })).passed).toEqual(['level/1/hp']);
  });
  it('dropLevelTicks without passed returns the same object', () => {
    const a = base();
    expect(dropLevelTicks(a, 1)).toBe(a);
  });
  it('isAnswers accepts an absent or string-list passed; refuses a damaged one', () => {
    expect(isAnswers(base())).toBe(true);
    expect(isAnswers(base({ passed: ['class'] }))).toBe(true);
    expect(isAnswers({ ...base(), passed: 3 })).toBe(false);
    expect(isAnswers({ ...base(), passed: [1] })).toBe(false);
  });
});

describe('origin screens sharing a title', () => {
  const srd = mergeCatalog(srdEntries, null);
  const titles = (bg: string, lineage: string) => {
    const a: CreatorAnswers = { cls: 'class/fighter', start: 1, background: bg, bgFlow: {}, species: 'species/elf',
      spFlow: { '>trait/elf/elven-lineage': { picks: { lin: [lineage] }, counted: {}, links: {} } }, skills: [], languages: [], method: 'array', scores: {},
      details: { name: '', align: '', appearance: '', notes: '' }, first: { flows: {}, spells: {} }, levels: [] };
    return creatorScreens(srd, a, { fill: true }).screens.map((x) => x.title).filter((t) => t.startsWith('Spellcasting ability'));
  };
  it('two such screens name their entries', () => {
    expect(titles('background/acolyte', 'trait/elf/high-elf')).toEqual(['Spellcasting ability · Magic Initiate (Cleric)', 'Spellcasting ability · High Elf']);
  });
  it('one keeps the plain title', () => {
    expect(titles('background/soldier', 'trait/elf/wood-elf')).toEqual(['Spellcasting ability']);
  });
});


describe('swap steps in the creator', () => {
  it('no swap screen at any level', () => {
    const knack = (s: string): Entry => feat('ranger', s, 1, { of: 'invocation' });
    const k = mergeCatalog([...entries, knack('k-a'), knack('k-b'), knack('k-c'),
      feat('ranger', 'knacks', 1, { grants: [{ kind: 'choice', id: 'k', name: 'Knacks', pick: 1, pool: 'feature:of=invocation', swapOn: 'level' }] })], null);
    const a = full({ start: 6, levels: [2, 3, 4, 5, 6].map(lvl),
      first: { flows: { 'feature:feature/ranger/deft@1': flow({ exp: ['stealth'] }), 'feature:feature/ranger/knacks@1': flow({ k: ['feature/ranger/k-a'] }) }, spells: {} } });
    const r = creatorScreens(k, a, { fill: true });
    expect(r.replay.levels.some((w) => w.plan.steps.some((s) => s.kind === 'swap'))).toBe(true);
    expect(r.screens.filter((s) => s.key.startsWith('level/6/')).length).toBeGreaterThan(0);
    expect(r.screens.some((s) => s.key.includes('swap:'))).toBe(false);
  });
});

describe('books in the creator', () => {
  const E = (id: string, src: string, p: object = {}) => ({ id, kind: id.split('/')[0], name: id.split('/').pop()!, src, desc: '', grants: [], ...p }) as unknown as Entry;
  const full = mergeCatalog([...entries,
    feat('ranger', 'ranger-subclass', 3, { grants: [{ kind: 'choice', id: 'sub', name: 'Subclass', pick: 1, pool: 'subclass:cls=ranger' }] }),
    E('subclass/ranger/hunter', 'srd', { cls: 'ranger' }), E('subclass/ranger/swarm', 'tce', { cls: 'ranger' }), feat('ranger', 'moths', 3, { src: 'tce', sub: 'swarm' }),
    { ...rogue, id: 'class/mothkin', name: 'Mothkin', src: 'tce' }, E('background/recluse', 'tce', { feat: 'feat/none', equip: '' }), E('species/mothfolk', 'tce', { sizes: 'medium', speed: 30 }),
    E('feat/plain', 'srd', { cat: 'general' }), E('feat/mothgift', 'tce', { cat: 'general' }), E('spell/moth', 'tce', { lvl: 0, classes: 'ranger' })], null);
  const l3 = (sub: string) => ({ ...lvl(3), ans: { ...lvl(3).ans, sub } });
  const swarm = (p: Partial<CreatorAnswers> = {}) => base({ start: 3, books: { tce: true }, levels: [lvl(2), l3('subclass/ranger/swarm')], ...p });

  it('a 2014 book is offered only when it is on', () => {
    expect(creatorCatalog(full, base()).byId.has('subclass/ranger/swarm')).toBe(false);
    expect(creatorCatalog(full, base({ books: { tce: true } }))).toBe(full);
  });
  it('Create copies books to the character, and leaves the key out by default', () => {
    const a = swarm(), r = replay(creatorCatalog(full, a), a);
    expect(r.dropped).toEqual([]);
    expect([r.c.books, r.c.classes[0].subId, r.c.feats.some((f) => f.cid === 'feature/ranger/moths')]).toEqual([{ tce: true }, 'subclass/ranger/swarm', true]);
    expect(replay(cat, base()).c).not.toHaveProperty('books');
  });
  it('hiding a book removes its subclass, names it, and asks again', () => {
    const r = setBooks(swarm({ languages: ['Elvish', 'Dwarvish'] }), full, undefined);
    expect(r.dropped).toEqual(['swarm (level 3)']);
    expect(r.a.levels[1].ans.sub).toBeUndefined();
    expect(r.a.levels[1].ans.hp).toEqual(lvl(3).ans.hp);
    const s = creatorScreens(creatorCatalog(full, r.a), r.a, { fill: true }).screens.find((x) => x.key === 'level/3/subclass')!;
    expect([s.ready, s.missing]).toEqual([false, 'Choose a subclass']);
  });
  it('removes picks, spells and a feat of the hidden book, and keeps the others', () => {
    const first = { flows: { x: flow({ c: ['feat/mothgift', 'feat/plain'] }) }, spells: { y: ['spell/moth'] } };
    const level2 = { ...lvl(2), ans: { ...lvl(2).ans, asi: { feat: 'feat/mothgift', flow: {} } } };
    const r = setBooks(base({ start: 2, books: { tce: true }, first, levels: [level2] }), full, undefined);
    expect(r.a.first.flows.x[''].picks.c).toEqual(['feat/plain']);
    expect(r.a.first.spells.y).toEqual([]);
    expect(r.a.levels[0].ans.asi).toBeUndefined();
    expect(r.dropped).toEqual(['mothgift (level 1)', 'moth (level 1)', 'mothgift (level 2)']);
  });
  it('removes a weapon mastery of the hidden book, which is stored without item/', () => {
    const k = mergeCatalog([...entries, E('item/longsword', 'srd', { cat: 'weapon' }), E('item/mothblade', 'tce', { cat: 'weapon' })], null);
    const a = base({ books: { tce: true }, first: { flows: {}, spells: {}, mastery: ['mothblade', 'longsword'] } });
    const r = setBooks(a, k, undefined);
    expect([r.a.first.mastery, r.dropped]).toEqual([['longsword'], ['mothblade (level 1)']]);
  });
  it('removes a class, background, species or level class of the hidden book', () => {
    const on = { books: { tce: true } };
    const cls = setBooks(base({ ...on, cls: 'class/mothkin' }), full, undefined);
    expect([cls.a.cls, cls.a.skills, cls.dropped]).toEqual(['', [], ['Mothkin (class)']]);
    const bg = setBooks(base({ ...on, background: 'background/recluse', species: 'species/mothfolk' }), full, undefined);
    expect([bg.a.background, bg.a.bgFlow, bg.a.species, bg.dropped]).toEqual([undefined, {}, undefined, ['recluse (background)', 'mothfolk (species)']]);
    const lv = setBooks(base({ ...on, start: 4, levels: [lvl(2), { ...lvl(3), pick: { cls: 'class/mothkin' } }, lvl(4)] }), full, undefined);
    expect([lv.a.levels, lv.dropped]).toEqual([[lvl(2)], ['Mothkin (level 3)', 'level 4']]);
  });
  it('removes the background and species too when the starting class goes with the same book', () => {
    const r = setBooks(base({ books: { tce: true }, cls: 'class/mothkin', background: 'background/recluse', species: 'species/mothfolk' }), full, undefined);
    expect([r.a.cls, r.a.background, r.a.species]).toEqual(['', undefined, undefined]);
    expect(r.dropped).toEqual(['Mothkin (class)', 'recluse (background)', 'mothfolk (species)']);
  });
  it('names the later levels that go with a removed subclass', () => {
    const r = setBooks(swarm({ start: 6, levels: [lvl(2), l3('subclass/ranger/swarm'), lvl(4), lvl(5), lvl(6)] }), full, undefined);
    expect([r.a.levels.length, r.dropped]).toEqual([2, ['swarm (level 3)', 'levels 4–6']]);
  });
  it('a spell kept by a class’s spell list goes, and is named, once that class is gone', () => {
    const k = mergeCatalog([...entries, { ...rogue, id: 'class/witch', name: 'Witch', src: 'au', spellList: 'spell/fog' }, E('spell/fog', 'tce', { lvl: 0, classes: 'wizard' })], null);
    const a = base({ start: 2, first: { flows: { x: flow({ c: ['spell/fog'] }) }, spells: {} }, levels: [{ ...lvl(2), pick: { cls: 'class/witch' } }] });
    expect(setBooks(a, k, undefined).dropped).toEqual([]);
    const r = setBooks(setLevelPick(a, 0, { cls: 'class/ranger' }), k, undefined);
    expect([r.a.first.flows.x[''].picks.c, r.dropped]).toEqual([[], ['fog (level 1)']]);
  });
  it('turning a book on changes no answer', () => {
    const a = base();
    expect(setBooks(a, full, { tce: true })).toEqual({ a: { ...a, books: { tce: true } }, dropped: [] });
  });
  it('isAnswers checks books', () => {
    for (const books of [undefined, {}, { tce: true, later: false }] as (Record<string, boolean> | undefined)[]) expect(isAnswers(base({ books }))).toBe(true);
    for (const books of [null, 'tce', ['tce'], { tce: 'yes' }]) expect(isAnswers({ ...base(), books })).toBe(false);
  });
});

describe('no spell twice in one level (the creator)', () => {
  // A Ranger who prepares one spell at level 4, where the feat can be Magic Initiate.
  const PREP = 'prepare:class/ranger@4';
  const k = mergeCatalog([...entries.filter((e) => e !== ranger), { ...ranger, castAb: 'wis', prepared: '4:1', slots: Array.from({ length: 20 }, () => [2]) } as Entry,
    feat('ranger', 'ability-score-improvement', 4, { name: 'Ability Score Improvement', grants: [{ kind: 'choice', id: 'feat', name: 'Feat', pick: 1, pool: 'feat:any' }] }),
    ...srdEntries.filter((e) => e.id === 'feat/magic-initiate' || e.kind === 'spell')], null);
  const mi = { feat: 'feat/magic-initiate', flow: flow({ list: ['cleric'], cantrips: ['spell/guidance', 'spell/light'], spell1: ['spell/cure-wounds'], ab: ['wis'] }) };
  const at = (prep: string) => full({ start: 4, levels: [lvl(2), lvl(3), { ...lvl(4), ans: { ...lvl(4).ans, asi: mi, spells: { [PREP]: [prep] } } }] });
  it('a Magic Initiate spell can’t be prepared at the same level; another one is, and both are on the sheet', () => {
    const screen = (prep: string) => creatorScreens(k, at(prep), { fill: true }).screens.find((s) => s.key === 'level/4/' + PREP);
    expect(screen('spell/cure-wounds')).toMatchObject({ ready: false, missing: 'Already gained on this level: Cure Wounds' });
    expect(screen('spell/goodberry')?.ready).toBe(true);
    const r = replay(k, at('spell/goodberry'));
    expect(r.dropped).toEqual([]);
    expect(r.c.spells.map((s) => s.name).sort()).toEqual(['Cure Wounds', 'Goodberry', 'Guidance', 'Light']);
  });
});

describe('hex picks in the creator', () => {
  afterEach(() => localStorage.clear());
  const slots = (srdEntries.find((e) => e.id === 'class/warlock') as ClassEntry).slots;
  const spell = (n: string, l: number, p: object = {}): Entry => ({ id: 'spell/' + n.toLowerCase(), kind: 'spell', name: n, src: 'srd', desc: '', lvl: l, school: 'Abjuration', classes: 'hexer', time: 'Action', range: 'Self', ...p }) as Entry;
  const hex = (s: string, name: string, pool: string, p: Partial<FeatureEntry> = {}) => feat('hexer', s, 1, { name, desc: 'About ' + name, of: 'hex', grants: [{ id: 'g1', kind: 'repick', name, pool, opens: pool.startsWith('skill') ? 'any' : 'long' }], ...p });
  const GUARD = 'spell:school=abjuration;lvl>=1;lvl<=slot-hexer';
  const giving = (id: string) => ({ id: 'g1', kind: 'spell', name: 'Buckler', spell: id, always: true } as GrantSpec);
  const list: Entry[] = [...entries, { ...ranger, id: 'class/hexer', name: 'Hexer', slots }, spell('Buckler', 1), spell('Bulwark', 1), spell('Rampart', 3), spell('Fogwall', 1, { src: 'tce' }),
    feat('hexer', 'hexes', 2, { grants: [{ kind: 'choice', id: 'hex', name: 'Hexes', pick: 2, pickAt: '2:2,5:3', pool: 'feature:of=hex' }] }),
    hex('ward', 'Ward', GUARD), hex('ward-master', 'Ward Master', GUARD), hex('knack', 'Knack', 'skill:arcana|history|nature', { repeat: true }), hex('void', 'Void', 'spell:lvl=9'),
    feat('hexer', 'gift', 4, { grants: [{ kind: 'choice', id: 'g', name: 'Gift', pick: 1, options: [{ id: 'o1', kind: 'prof', name: 'Dice', cat: 'tool', target: 'Dice' }, { ...giving('spell/buckler'), id: 'o2' }] }] }),
    { id: 'species/shielded', kind: 'species', name: 'Shielded', src: 'srd', desc: '', sizes: 'medium', speed: 30 } as Entry,
    { id: 'trait/shielded/born', kind: 'trait', name: 'Born', src: 'srd', desc: '', species: 'shielded', lvl: 1, grants: [giving('spell/buckler')] } as Entry];
  const k = mergeCatalog(list, null);
  const W = (x: string) => 'feature/hexer/' + x, WARD = W('ward') + '#1', MASTER = W('ward-master') + '#1', KNACK = W('knack');
  const level = (n: number, hexes: [string, string], more: string, gift: string) => ({ pick: { cls: 'class/hexer' }, ans: { hp: { mode: 'fixed' as const, val: 6 }, spells: {}, flows: {
    ...(n === 2 ? { [`feature:${W('hexes')}@2`]: flow({ hex: hexes.map(W) }) } : {}), ...(n === 4 ? { [`feature:${W('gift')}@4`]: flow({ g: [gift] }) } : {}), ...(n === 5 ? { [`grow:${W('hexes')}/hex@5`]: flow({ hex: [W(more)] }) } : {}) } } });
  const hexer = (start: number, p: Partial<CreatorAnswers> = {}, hexes: [string, string] = ['ward', 'knack'], more = 'knack', gift = 'o1') => base({ cls: 'class/hexer', start, languages: ['Elvish', 'Dwarvish'], first: { flows: {}, spells: {} },
    levels: Array.from({ length: start - 1 }, (_, i) => level(i + 2, hexes, more, gift)), ...p });
  const all = (a: CreatorAnswers, c = k) => creatorScreens(c, a, { fill: true });
  const hexesOf = (a: CreatorAnswers, c = k) => all(a, c).replay.hexes;
  const offered = (a: CreatorAnswers, key: string, c = k) => hexesOf(a, c)!.find((h) => h.key === key)!.options.map((o) => o.label);
  const screenOf = (a: CreatorAnswers, key: string) => all(a).screens.find((s) => s.key.endsWith('/repick:' + key));
  const dropsOf = (a: CreatorAnswers, c = k) => dropHexPicks(a, k, hexesOf(a, c)!);

  it('their screens come after the last level’s own and before Summary, in its stage', () => {
    const s = all(hexer(5)).screens, keys = s.map((x) => x.key);
    expect(keys.slice(-5)).toEqual([`level/5/grow:${W('hexes')}/hex@5/_/hex`, `level/5/repick:${WARD}`, `level/5/repick:${KNACK}#1`, `level/5/repick:${KNACK}#2`, 'summary']);
    expect(s.filter((x) => x.body.kind === 'hex').map((x) => [x.stage, x.title])).toEqual([['level/5', 'Ward'], ['level/5', 'Knack'], ['level/5', 'Knack']]);
  });
  it('offers spells up to the final level’s slots, without what the character has or an earlier hex picked', () => {
    expect(offered(hexer(2), WARD)).toEqual(['Buckler', 'Bulwark', 'Fogwall']);
    expect(offered(hexer(5), WARD)).toEqual(['Buckler', 'Bulwark', 'Fogwall', 'Rampart']);
    expect(offered(hexer(5, {}, undefined, undefined, 'o2'), WARD)).not.toContain('Buckler');
    const two = hexer(2, { hexPicks: { [WARD]: 'spell/buckler' } }, ['ward', 'ward-master']);
    expect(offered(two, MASTER)).toEqual(['Bulwark', 'Fogwall']);
    expect(offered(hexer(5, { hexPicks: { [KNACK + '#1']: 'arcana' } }), KNACK + '#2')).toEqual(['History', 'Nature']);
  });
  it('is not ready until answered or left for later; nothing on offer is ready', () => {
    const a = hexer(2);
    expect(screenOf(a, WARD)).toMatchObject({ ready: false, missing: 'Choose one, or Choose later' });
    for (const v of ['spell/buckler', LATER]) expect(screenOf(setHexPick(a, WARD, v), WARD)!.ready).toBe(true);
    expect(screenOf(setHexPick(setHexPick(a, WARD, LATER), WARD, undefined), WARD)!.ready).toBe(false);
    expect(screenOf(hexer(2, {}, ['void', 'knack']), W('void') + '#1')!.ready).toBe(true);
  });
  it('Create puts the picks on the sheet, unlocked, and replays the same', () => {
    const a = hexer(5, { hexPicks: { [WARD]: 'spell/rampart', [KNACK + '#1']: LATER, [KNACK + '#2']: 'nature' } });
    const { c, dropped } = replay(k, a);
    expect(dropped).toEqual([]);
    expect(repicksOf(c).map((r) => [r.name, r.open])).toEqual([['Rampart', true], [undefined, true], ['Nature', true]]);
    expect(c.feats.some((f) => 'locked' in f)).toBe(false);
    expect(c.spells).toMatchObject([{ name: 'Rampart', always: true }]);
    expect(noIds(replay(k, a).c)).toEqual(noIds(c));
    expect(noIds(replaySteps(k, a, { fill: true }).c)).toEqual(noIds(replaySteps(k, a).c));
  });
  it('drops and names an answer that no longer fits', () => {
    const picks = { [WARD]: 'spell/buckler', [KNACK + '#1']: 'arcana' }, fits = hexer(2, { hexPicks: picks });
    expect(dropsOf(fits)).toEqual({ a: fits, dropped: [] });
    expect(dropsOf(hexer(2, { hexPicks: picks }, ['ward-master', 'knack']))).toMatchObject({ a: { hexPicks: { [KNACK + '#1']: 'arcana' } }, dropped: ['Buckler (Ward)'] });   // the hex is gone
    expect(dropsOf(hexer(2, { hexPicks: { [WARD]: 'spell/rampart' } })).dropped).toEqual(['Rampart (Ward)']);   // a lower starting level
    expect(dropsOf(hexer(5, { hexPicks: picks }, undefined, undefined, 'o2')).dropped).toEqual(['Buckler (Ward)']);   // a level gives it
    expect(dropsOf(hexer(2, { hexPicks: picks, species: 'species/shielded' })).dropped).toEqual(['Buckler (Ward)']);
    expect(dropsOf(hexer(2, { hexPicks: { ...picks, [KNACK + '#1']: 'nature' }, skills: ['stealth', 'nature'] })).dropped).toEqual(['Nature (Knack)']);
    expect(dropsOf(hexer(2, { hexPicks: { [WARD]: 'spell/buckler', [MASTER]: 'spell/buckler' } }, ['ward', 'ward-master'])).dropped).toEqual(['Buckler (Ward Master)']);
    const hidden = hexer(2, { hexPicks: { [WARD]: 'spell/fogwall' } });
    expect(dropsOf(hidden, creatorCatalog(k, hidden)).dropped).toEqual(['Fogwall (Ward)']);
  });
  it('a dropped Choose later isn’t named', () => {
    const x = dropsOf(hexer(2, { hexPicks: { [MASTER]: LATER } }));
    expect(x).toMatchObject({ a: { hexPicks: {} }, dropped: [] });
  });
  it('are not worked out while a level is unanswered or missing', () => {
    const a = hexer(5, { hexPicks: { [WARD]: 'spell/rampart' } });
    const open = { ...a, levels: a.levels.map((L, i) => (i === 1 ? { ...L, ans: { flows: {}, spells: {} } } : L)) };
    expect([hexesOf(open), hexesOf({ ...a, levels: a.levels.slice(0, 2) })]).toEqual([undefined, undefined]);
  });
  it('are not listed while an earlier screen is open, and keep their answers', () => {
    const a = hexer(2, { languages: [], hexPicks: { [WARD]: 'spell/buckler' } });
    expect(all(a).screens.some((s) => s.body.kind === 'hex')).toBe(false);
    expect(dropsOf(a).a).toBe(a);
  });
  it('the draft keeps them; a damaged one goes, never the draft', () => {
    const read = (hexPicks: unknown) => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 1, step: 'summary', answers: { ...hexer(2), ...(hexPicks === undefined ? {} : { hexPicks }) } }));
      return readDraft().draft!.answers;
    };
    expect(read({ [WARD]: 'spell/buckler' }).hexPicks).toEqual({ [WARD]: 'spell/buckler' });
    expect(read({ [WARD]: 'spell/buckler', [MASTER]: 3 }).hexPicks).toEqual({ [WARD]: 'spell/buckler' });
    for (const bad of ['x', undefined, ['a']]) expect(read(bad)).not.toHaveProperty('hexPicks');
  });
});

describe('a spell cast only with its uses, in the creator', () => {
  const given = (id: string, from: Partial<GrantSpec> = {}): GrantSpec[] => [{ id: 'g1', kind: 'resource', name: id, max: '1', recharge: 'long', casts: 'g2' }, { id: 'g2', kind: 'spell', name: 'Mask', spell: 'spell/mask', always: true, ...from }];
  const spell = { id: 'spell/mask', kind: 'spell', name: 'Mask', src: 'srd', desc: '', lvl: 1, school: 'x', classes: '', time: 'Action', range: 'Self' } as Entry;
  const born = { id: 'trait/elf/born', kind: 'trait', name: 'Born', src: 'srd', desc: '', species: 'elf', grants: given('Born uses') };
  // The trait at species level 1 comes before the class feature, at level 2 after it.
  for (const lvl of [1, 2]) it(`and a species’s own Mask (trait at level ${lvl}) give two rows, each free cast on its own`, () => {
    const k = mergeCatalog([...entries, spell, { ...born, lvl } as Entry, feat('ranger', 'charm', 1, { grants: given('Charm uses', { noSlot: true }) })], null);
    const { c, dropped } = replay(k, base({ start: 2, levels: [{ pick: { cls: 'class/ranger' }, ans: { hp: { mode: 'fixed', val: 6 }, flows: {}, spells: {} } }] }));
    expect(dropped).toEqual([]);
    expect(c.spells).toHaveLength(2);
    const of = (res: string) => c.spells.find((s) => s.id === c.res.find((r) => r.name === res)!.casts)!;
    expect([!!of('Charm uses').noSlot, !!of('Born uses').noSlot]).toEqual([true, false]);
  });
});

describe('Weapon Mastery (the creator)', () => {
  const w = (n: string, wcat: 'simple' | 'martial') => ({ id: 'item/' + n, kind: 'item', name: n, src: 'srd', desc: '', cat: 'weapon', mastery: 'sap', wcat, wrange: 'melee' }) as Entry;
  const slot = (id: string, val: string): GrantSpec => ({ id, kind: 'prof', name: 'Weapon Mastery', cat: 'mastery', val });
  const k = mergeCatalog([...entries.filter((e) => e !== ranger), { ...ranger, weapons: 'Simple weapons' }, w('club', 'simple'), w('mace', 'simple'), w('maul', 'martial'),
    feat('ranger', 'weapon-mastery', 1, { grants: [slot('g1', '1')] }),
    feat('ranger', 'ability-score-improvement', 4, { grants: [{ kind: 'choice', id: 'feat', name: 'Feat', pick: 1, pool: 'feat:any' }] }),
    { id: 'feat/one-kind', kind: 'feat', name: 'One Kind', src: 'srd', desc: '', cat: 'general', grants: [slot('g1', '1')] } as Entry], null);
  const first = (mastery: string[]) => ({ ...base().first, mastery });
  const run = (a: CreatorAnswers) => { const r = creatorScreens(k, a, { fill: true }); return { r, block: createBlock(r, a) }; };

  it('a pick that isn’t allowed keeps the screen open without a dropped line; a replacement is the only one built', () => {
    const bad = run(full({ first: first(['maul']) }));
    expect(screen(bad.r, 'level/1/mastery@1')).toMatchObject({ ready: false, missing: 'Choose 1' });
    expect(bad.r.replay.dropped).toEqual([]);
    const a = full({ first: first(['maul', 'club']) }), good = run(a);
    expect(good.block).toBeUndefined();
    expect(replay(k, a)).toMatchObject({ dropped: [], c: { mastery: ['club'] } });
  });
  it('a last level that takes a mastery feat asks for its weapon', () => {
    const at4 = (mastery?: string[]) => full({ start: 4, first: first(['club']), levels: [lvl(2), lvl(3), { ...lvl(4), ans: { ...lvl(4).ans, asi: { feat: 'feat/one-kind', flow: {} }, ...(mastery ? { mastery } : {}) } }] });
    expect(run(at4()).block).toBe('Level 4 · Weapon Mastery: Choose 1');
    expect(run(at4(['mace'])).block).toBeUndefined();
    expect(replay(k, at4(['mace'])).c.mastery).toEqual(['club', 'mace']);
  });
});
