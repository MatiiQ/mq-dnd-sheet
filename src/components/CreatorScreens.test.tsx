// @vitest-environment happy-dom
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mergeCatalog } from '../catalog/merge';
import type { ChoiceSpec, ClassEntry, Entry, GrantSpec } from '../catalog/schema';
import { creatorScreens, replaySteps, type CreatorAnswers } from '../creator';
import css from '../styles.css?raw';
import { btn, label, mount, tap, type, unmount } from '../test-dom';
import { Bonus, ClassTiles, Equipment, Languages, OriginChoice, OriginTiles, Scores, Summary, type ScreenProps } from './CreatorScreens';
import { blankCharacter } from '../defaults';
import { withClass } from '../test-fixtures';
import { ABILITIES } from '../logic';
import srdEntries from '../data/srd/index';

const skills: ChoiceSpec = { kind: 'choice', id: 'skills', name: 'Skills', pick: 2, pool: 'skill:arcana|history|insight' };
const wizard: ClassEntry = { id: 'class/wizard', kind: 'class', name: 'Wizard', src: 'srd', desc: '', hd: 6, saves: 'int,wis', skills, armor: '', weapons: '', castAb: 'int',
  primary: 'int', blurb: 'A scholar of spells.', equipA: 'Rope', gpB: 55 };
const fighter: ClassEntry = { ...wizard, id: 'class/fighter', name: 'Fighter', hd: 10, castAb: undefined, primary: 'str|dex', blurb: 'A weapon master.', likes: 'Weapons', complexity: 'Low', equipAlt: 'Bow', gpAlt: 11 };
const abil = (id: string, ab: 'int' | 'wis' | 'cha'): GrantSpec => ({ id, kind: 'abil', name: ab.toUpperCase() + ' +1', ab, val: '1', cap: 20 });
const mi: Entry = { id: 'feat/mi', kind: 'feat', name: 'Magic Initiate', src: 'srd', desc: '', cat: 'origin', grants: [
  { kind: 'choice', id: 'ab', name: 'Spellcasting ability', pick: 1, pool: 'ability:int|wis|cha' },
  { id: 'g1', kind: 'spell', name: 'Light', spell: 'Light', castAb: '$ab' }] } as Entry;
const sage: Entry = { id: 'background/sage', kind: 'background', name: 'Sage', src: 'srd', desc: '', feat: 'feat/mi', equip: '', equipA: 'Book', gpB: 50,
  grants: [{ kind: 'choice', id: 'abil', name: 'Ability scores', pick: 3, repeat: true, options: [abil('o1', 'int'), abil('o2', 'wis'), abil('o3', 'cha')] }] } as Entry;
const six: GrantSpec[] = (['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((ab, i) => ({ id: 'o' + (i + 1), kind: 'abil', name: ab.toUpperCase() + ' +1', ab, val: '1', cap: 20 }));
const drifter: Entry = { ...sage, id: 'background/drifter', name: 'Drifter', grants: [{ kind: 'choice', id: 'abil', name: 'Ability scores', pick: 3, repeat: true, options: six }] } as Entry;
const lang = (name: string) => ({ id: 'prof/' + name.toLowerCase(), kind: 'prof', name, src: 'srd', desc: '', cat: 'language' } as Entry);
const cat = mergeCatalog([wizard, fighter, mi, sage, drifter, lang('Common'), lang('Elvish'), lang('Dwarvish'), lang('Abyssal')], null);
const A = (p: Partial<CreatorAnswers> = {}): CreatorAnswers => ({ cls: 'class/wizard', start: 1, background: 'background/sage', bgFlow: {}, spFlow: {}, skills: [], languages: [],
  method: 'array', scores: { str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 }, details: { name: '', align: '', appearance: '', notes: '' }, first: { flows: {}, spells: {} }, levels: [], ...p });
const withAbil = (picks?: string[]) => A({ bgFlow: picks ? { '': { picks: { abil: picks }, counted: {}, links: {} } } : {} });
const withSix = (picks?: string[]) => A({ background: 'background/drifter', bgFlow: picks ? { '': { picks: { abil: picks }, counted: {}, links: {} } } : {} });
const finals = () => [...document.querySelectorAll('.well strong')].map((x) => x.textContent);
const ABILITY_NAMES = ABILITIES.map(([, n]) => n);
// Renders a screen holding the answers in state; `seen` follows them.
let seen: CreatorAnswers;
function render(Screen: (p: ScreenProps) => ReactNode, a: CreatorAnswers, set?: (f: (x: CreatorAnswers) => CreatorAnswers) => void) {
  function H() {
    const [x, setX] = useState(a);
    seen = x;
    return <Screen cat={cat} a={x} set={set ?? setX} r={replaySteps(cat, x, { fill: true })} />;
  }
  mount(<H />);
}
const tile = (t: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith(t));

describe('creator screens', () => {
  it('a rare language is marked and takes one of the two slots', () => {
    render(Languages, A());
    expect(tile('Abyssal')!.textContent).toContain('Rare');
    expect(tile('Elvish')!.textContent).not.toContain('Rare');
    tap(tile('Abyssal'));
    tap(tile('Elvish'));
    tap(tile('Dwarvish'));
    expect(seen.languages).toEqual(['Abyssal', 'Elvish']);
    expect(document.body.textContent).toContain('2 of 2 chosen');
    expect(creatorScreens(cat, seen, { fill: true }).screens.find((s) => s.key === 'origin/languages')!.ready).toBe(true);
  });
  it('a language the class gives is held and takes no slot, even when picked before the class (Druid, Rogue)', () => {
    const srd = mergeCatalog(srdEntries, null);
    for (const [cls, name] of [['class/druid', 'Druidic'], ['class/rogue', 'Thieves’ Cant']]) {
      const Real = (p: ScreenProps) => <Languages {...p} cat={srd} />;
      const ready = () => creatorScreens(srd, seen, { fill: true }).screens.find((s) => s.key === 'origin/languages')!.ready;
      render(Real, A({ cls, languages: [name, 'Elvish'] }));
      expect(tile(name)!.textContent).toContain('Rare · From your class');
      expect(document.body.textContent).toContain('1 of 2 chosen');
      expect(ready()).toBe(false);
      tap(tile(name));
      expect(seen.languages).toEqual(['Elvish']);
      tap(tile(name));
      expect(seen.languages).toEqual(['Elvish']);
      tap(tile('Sylvan'));
      expect(seen.languages).toEqual(['Elvish', 'Sylvan']);
      expect(ready()).toBe(true);
      unmount();
    }
    render((p) => <Languages {...p} cat={srd} />, A());
    tap(tile('Druidic'));
    expect(seen.languages).toEqual(['Druidic']);
  });
  it('a language the catalog no longer has takes no slot: another can still be picked', () => {
    render(Languages, A({ languages: ['Gone', 'Elvish'] }));
    expect(tile('Gone')).toBeUndefined();
    expect(document.body.textContent).toContain('1 of 2 chosen');
    tap(tile('Dwarvish'));
    expect(seen.languages).toEqual(['Elvish', 'Dwarvish']);
    expect(creatorScreens(cat, seen, { fill: true }).screens.find((s) => s.key === 'origin/languages')!.ready).toBe(true);
  });
  it('class tile shows the description, never likes and complexity', () => {
    render(ClassTiles, A({ cls: '' }));
    expect(tile('Fighter')!.textContent).toContain('A weapon master.');
    expect(tile('Fighter')!.textContent).not.toMatch(/Likes|complexity/);
    expect(tile('Fighter')!.textContent).toContain('d10 · Primary: Strength or Dexterity · Saves: INT, WIS');
    expect(tile('Wizard')!.textContent).toContain('A scholar of spells.');
    expect(tile('Wizard')!.textContent).toContain('d6 · Primary: Intelligence · Saves: INT, WIS');
    tap(tile('Fighter'));
    expect(seen.cls).toBe('class/fighter');
  });
  it('scores: select and tile show base score and modifier with the bonus unanswered, partly and fully answered', () => {
    for (const picks of [undefined, ['o1', 'o1'], ['o1', 'o1', 'o2']]) {
      render(Scores, withAbil(picks));
      expect((label('Intelligence score') as HTMLSelectElement).value).toBe('15');
      expect(document.body.textContent).toContain('Modifier +2');
      expect(document.body.textContent).toContain('before your background bonus');
      expect(document.body.textContent).not.toContain('16');
      unmount();
    }
  });
  it('a draft score not in the pool shows an empty select', () => {
    render(Scores, A({ scores: { str: 9, dex: 12, con: 13, int: 15, wis: 14, cha: 10 } }));
    expect((label('Strength score') as HTMLSelectElement).value).toBe('');
  });
  it('choosing a held value swaps the two scores', () => {
    render(Scores, A());
    const sel = label('Strength score') as HTMLSelectElement;
    sel.value = '15';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect([seen.scores.str, seen.scores.int]).toEqual([15, 8]);
  });
  it('six totals: partial or out-of-range typing changes nothing and shows the hint', () => {
    const set = vi.fn();
    render(Scores, A({ method: 'rolled', scores: {} }), set);
    type(label('Six totals'), '15 14 1');
    type(label('Six totals'), '15 14 13 12 10 19');
    expect(set).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Six totals from 3 to 18');
    type(label('Six totals'), '15 14 13 12 10 9');
    expect(set).toHaveBeenCalledTimes(1);
  });
  it('bonus screen final scores follow a half-answered "+2 and +1" without temporary +1s', () => {
    render(Bonus, withAbil(['o1', 'o1']));
    expect(document.body.textContent).toContain('Background bonus (Sage: INT, WIS, CHA)');
    expect(finals()).toEqual(['8', '12', '13', '17', '14', '10']);
    tap([...document.querySelectorAll('.tile-pick')].filter((b) => b.textContent === '+1')[1]);
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1', 'o1', 'o2']);
    expect(finals()).toEqual(['8', '12', '13', '17', '15', '10']);
    tap(tile('+1 to all three'));
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1', 'o2', 'o3']);
  });
  const abTiles = () => [...document.querySelectorAll('.tile-pick')].filter((b) => ABILITY_NAMES.includes(b.textContent!));
  it('six abilities: "+1 to three" offers six tiles, stays in its mode after one tap, and adds +1 to three scores', () => {
    render(Bonus, withSix());
    expect(document.body.textContent).toContain('Background bonus (Drifter: any ability)');
    tap(tile('+1 to three'));
    expect(abTiles()).toHaveLength(6);
    tap(abTiles()[0]);                                        // Strength
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1']);
    expect(tile('+1 to three')!.getAttribute('aria-pressed')).toBe('true');
    tap(abTiles()[4]); tap(abTiles()[5]);                     // Wisdom, Charisma
    expect(finals()).toEqual(['9', '12', '13', '15', '15', '11']);
    tap(abTiles()[1]);                                        // a fourth: refused
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1', 'o5', 'o6']);
  });
  it('six abilities: switching modes clears the picks both ways, except a lone +1', () => {
    render(Bonus, withSix(['o1', 'o5']));                      // two different picks open as "+1 to three"
    tap(tile('+2 and +1'));
    expect(seen.bgFlow[''].picks.abil).toEqual([]);
    tap([...document.querySelectorAll('.tile-pick')].filter((b) => b.textContent === '+1')[0]);
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1']);
    tap(tile('+1 to three'));
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1']);
    tap(abTiles()[4]);                                        // Wisdom: two picks now
    tap(tile('+2 and +1'));
    expect(seen.bgFlow[''].picks.abil).toEqual([]);
  });
  it('six abilities: one "+1 to three" pick reopens as "+2 and +1" and survives the tap back', () => {
    render(Bonus, withSix(['o1']));
    expect(tile('+2 and +1')!.getAttribute('aria-pressed')).toBe('true');
    tap(tile('+1 to three'));
    expect(seen.bgFlow[''].picks.abil).toEqual(['o1']);
    expect(abTiles()[0].getAttribute('aria-pressed')).toBe('true');   // Strength still picked
  });
  it('three abilities: "+2 and +1" with only the +1 set still shows "+2 and +1"', () => {   // a pin: passes before the change too
    render(Bonus, withAbil(['o2']));
    expect(tile('+2 and +1')!.getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).toContain('+1 to all three');
  });
  it('Equipment: an old none shows the class group\'s None selected', () => {
    render(Equipment, A({ equip: 'none' }));
    expect(document.body.textContent).toContain('You get both: your class’s and your background’s (PHB p.36).');
    const group = document.querySelector('[aria-label="Wizard starting equipment"]')!;
    expect([...group.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith('None'))!.getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).toContain('Gold only (55 GP)');
    expect([...group.querySelectorAll('.tile-pick')].find((b) => b.textContent?.startsWith('Package A'))!.textContent!.match(/\bGP\b/g)).toHaveLength(1);
  });
  it('Equipment: a class with a second item package offers Package B; one without does not', () => {
    render(Equipment, A({ cls: 'class/fighter' }));
    const tiles = () => [...document.querySelectorAll('[aria-label$="starting equipment"]')].map((g) => [...g.querySelectorAll('.tile-pick')]);
    expect(tiles().map((g) => g.some((b) => b.textContent?.startsWith('Package B')))).toEqual([true, false]);
    tap(tile('Package B'));
    expect(seen.equip).toBe('alt');
    expect(tile('Package B')!.textContent).toContain('Bow, 11 GP');
    expect(tile('Package B')!.getAttribute('aria-pressed')).toBe('true');
  });
  it('Magic Initiate in Origin: the spellcasting ability hint names the class', () => {
    const a = A();
    const s = creatorScreens(cat, a, { fill: true }).screens.find((x) => x.key === 'origin/bg/>feat/mi/ab')!;
    expect(s).toBeTruthy();
    const body = s.body as Extract<typeof s.body, { kind: 'origin-choice' }>;
    function H() {
      const [x, setX] = useState(a);
      seen = x;
      return <OriginChoice cat={cat} a={x} set={setX} r={replaySteps(cat, x, { fill: true })} source="bg" step={body.step} c={body.c} />;
    }
    mount(<H />);
    expect(document.body.textContent).toContain('Your Wizard casts with Intelligence.');
    expect(seen.bgFlow['>feat/mi'].picks.ab).toEqual(['int']);
  });
});

describe('origin tiles explain the choice', () => {
  const srd = mergeCatalog(srdEntries, null);
  const show = (kind: 'background' | 'species') => {
    const a = A({ cls: 'class/fighter', background: undefined });
    mount(<OriginTiles cat={srd} a={a} set={() => {}} r={replaySteps(srd, a, { fill: true })} kind={kind} />);
  };
  const tileOf = (name: string) => [...document.querySelectorAll('.tile-pick')].find((b) => b.querySelector('.tile-title')?.textContent === name)!;
  const moreOf = (name: string) => {
    const t = tileOf(name);
    const box = t.parentElement!;
    tap(box.querySelector('.tile-more'));
    const texts = (sel: string) => [...box.querySelectorAll('.tile-long ' + sel)].map((x) => x.textContent!);
    return { heads: texts('h4'), options: texts('li'), text: texts('p'), first: box.querySelector('.tile-long')!.firstElementChild!.firstElementChild! };
  };
  it('the Soldier tile names its feat and the feat’s benefits; More holds both texts', () => {
    show('background');
    const body = tileOf('Soldier').textContent!;
    expect(body).toContain('Feat: Savage Attacker (');
    expect(body).toContain('strikes)');
    expect(body).not.toContain('strikes.)');
    const more = moreOf('Soldier');
    expect(more.heads).toEqual(['Savage Attacker']);
    expect(more.first.tagName).toBe('P');
    expect(srd.byId.get('background/soldier')!.desc.startsWith(more.first.textContent!)).toBe(true);
  });
  it('the Goliath tile lists the Giant Ancestry options and Large Form’s level', () => {
    show('species');
    const more = moreOf('Goliath');
    for (const id of ['clouds-jaunt-cloud-giant', 'fires-burn-fire-giant', 'frosts-chill-frost-giant', 'hills-tumble-hill-giant', 'stones-endurance-stone-giant', 'storms-thunder-storm-giant'])
      expect(more.options.some((o) => o.startsWith(srd.byId.get('trait/goliath/' + id)!.name + ': '))).toBe(true);
    expect(more.text).toContain('You choose one on the next screen.');
    expect(more.heads).toEqual(expect.arrayContaining(['Giant Ancestry', 'Large Form (from level 5)']));
  });
  it('a background offering all six abilities reads "Any ability"; the Sage still lists its three', () => {
    const both = mergeCatalog([...srdEntries, drifter], null);
    const a = A({ cls: 'class/fighter', background: undefined });
    mount(<OriginTiles cat={both} a={a} set={() => {}} r={replaySteps(both, a, { fill: true })} kind="background" />);
    expect(tileOf('Drifter').querySelector('.small')!.textContent).toBe('Any ability');
    expect(tileOf('Sage').querySelector('.small')!.textContent).toBe('CON, INT, WIS');
  });
  it('the Elf tile lists Keen Senses options without a colon', () => {
    show('species');
    const more = moreOf('Elf');
    expect(more.options).toContain('Insight proficiency');
  });
});

describe('origin search and filter', () => {
  const srd = mergeCatalog(srdEntries, null);
  const show = (kind: 'background' | 'species', background?: string) => {
    const a = A({ cls: 'class/fighter', background });
    mount(<OriginTiles cat={srd} a={a} set={() => {}} r={replaySteps(srd, a, { fill: true })} kind={kind} />);
  };
  const names = () => [...document.querySelectorAll('.tile-title')].map((x) => x.textContent);
  const none = (kind: string) => document.body.textContent!.includes(`No ${kind} matches.`);
  it('typing narrows the tiles; an empty result says so and Clear shows all again', () => {
    show('background');
    const all = names(), field = label('Search the backgrounds');
    type(field, 'soldier'); expect(names()).toEqual(['Soldier']); expect(none('background')).toBe(false);
    type(field, 'zzz'); expect(names()).toEqual([]); expect(none('background')).toBe(true);
    tap(btn('INT')); tap(btn('Clear'));
    expect(names()).toEqual(all);
    expect((field as HTMLInputElement).value).toBe('');
    expect(btn('INT')!.getAttribute('aria-pressed')).toBe('false');
  });
  it('a search that matches nothing keeps the selected tile and still offers Clear', () => {
    show('background', 'background/sage');
    type(label('Search the backgrounds'), 'zzz');
    expect(names()).toEqual(['Sage']);
    expect(none('background')).toBe(true);
    expect(btn('Clear')).toBeTruthy();
  });
  it('an ability button is a toggle of at least 44 px, on backgrounds only', () => {
    show('background');
    const n = names().length;
    tap(btn('STR'));
    expect(btn('STR')!.getAttribute('aria-pressed')).toBe('true');
    expect(names().length).toBeLessThan(n);
    tap(btn('STR'));
    expect(names()).toHaveLength(n);
    expect([...label('Ability')!.querySelectorAll('.filter-btn')].map((b) => b.textContent)).toEqual(['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA']);
    expect(css).toMatch(/\.filter-btn \{[^}]*min-height:\s*44px/);
    unmount();
    show('species');
    expect(label('Ability')).toBeNull();
    type(label('Search the species'), 'drow'); expect(names()).toEqual(['Elf']);
    type(label('Search the species'), 'zzz'); expect(none('species')).toBe(true);
  });
});

describe('creator Summary', () => {
  const srd = mergeCatalog(srdEntries, null);
  it('lists the chosen masteries; none, no line', () => {
    const c = (mastery: string[]) => withClass({ ...blankCharacter(), mastery, feats: [{ id: 'fw', g: 'class', name: 'Weapon Mastery', desc: '' }],
      grants: [{ id: 'gm', kind: 'prof', name: 'Weapon Mastery', cat: 'mastery', val: '2', from: 'feature:fw' }] }, { lvl: 1 });
    mount(<Summary a={A()} preview={c(['greataxe', 'handaxe'])} cat={srd} />);
    expect(document.body.textContent).toContain('Weapon Mastery: Greataxe (Cleave), Handaxe (Vex)');
    unmount();
    mount(<Summary a={A()} preview={c([])} cat={srd} />);
    expect(document.body.textContent).not.toContain('Weapon Mastery:');
  });
});

