// The level engine: what the next level of one class gives (levelPlan), applying it (applyLevel) and taking
// the last level back (undoLevel). Pure. The wizards are UI over these functions; the creator replays its stored answers
// through applyLevel, so its preview and its result are the same function.
import { addFromCatalog, addChoicePicks, blocksPick, choiceActive, choicesOf, classProfInputs, hasSpell, poolOptions, prereqMet, repeats, resolveChoices, titled, validPicks, type AddChoices, type PoolOption } from './catalog/copy';
import { valueAt } from './catalog/value';
import { masterySlots } from './actions';
import { activeGrants } from './links';
import { buildChoices, choiceKey, choiceStepReady, choiceSteps, flowNodes, flowReview, type ChoiceOpts, type ChoiceStep, type FlowAnswers } from './catalog/flow';
import { entriesOf, type Catalog } from './catalog/merge';
import type { ChoiceSpec, ClassEntry, Entry, FeatureEntry, GrantSpec, SpellEntry } from './catalog/schema';
import { atLevel } from './catalog/copy';
import { blankCharacter } from './defaults';
import { ABILITIES, abilityMod, addGrants, effScore, followMax, isPreparedFor, num, pactFor, SKILLS, slotsFor, spellForRow, valueCtx, LEVEL_KEYS, LIST_KIND, maxHpOf, maxHpRaw, newId, normalize, permanentScore, removalSummary, removeRef, ROW_FIELDS, skillLevel, totalLevel, withoutKeys, type Ref, type RefKind } from './logic';
import type { Ability, Character, ClassRow, Die, LevelKey, LevelRecord, LevelSet } from './types';

// { row }: that row (the level-up wizard). { cls }: the row whose clsId is cls, or a new row of that catalog class (the
// creator names classes this way, never by row id). { name, hd }: the row of that name without clsId, or a new row
// without catalog data.
export type ClassPick = { row: string } | { cls: string } | { name: string; hd: Die };
export type StepKind = 'prereq' | 'hp' | 'profs' | 'feature' | 'subclass' | 'choice' | 'grow' | 'mastery' | 'asi' | 'cantrips' | 'prepare' | 'nocat' | 'swap';
// key: stable across replays, built only from catalog ids and the class level, never from a generated id:
// '<kind>:<entry catalog id>@<class level>' ('feature:feature/ranger/deft-explorer@1'), plus '/<choice id>' for a choice
// step, and fixed names for hp, prereq, profs ('profs/<choice id>'), subclass, asi, cantrips, prepare, mastery.
// A swap step: 'swap:<entry catalog id>/<choice id>@<class level>'; held: the options known before this level.
export interface Step { key: string; kind: StepKind; title: string; entry?: Entry; choice?: ChoiceSpec; owed?: number; held?: string[]; onSheet?: string; warn?: string; list?: string; maxLvl?: number; source?: string; from?: string;
  lists?: string[] }                                                               // lists: the class lists a cantrips or prepare step offers, its own first
export interface Plan { pick: ClassPick; cls?: ClassEntry; n: number; clsLvl: number; steps: Step[] }
export interface LevelAnswers {
  hp?: { mode: 'fixed' | 'roll'; val: number };  // absent only at total level 1
  anyway?: true;                                  // prerequisite override
  sub?: string;                                   // subclass catalog id, or 'name:<typed>'
  flows: Record<string, FlowAnswers>;             // step key → that step's ChoiceFlow answers
  asi?: { feat: string; flow: FlowAnswers };
  spells: Record<string, string[]>;               // step key → spell catalog ids
  mastery?: string[];
  useTable?: LevelKey[];
  swaps?: Record<string, { out: string; in: string }>;   // swap step key → catalog ids; absent = skipped
}

// Whether a question of the level is answered. The class pick, "Do it anyway" and useTable are no answers.
export const hasAnswers = (a: LevelAnswers): boolean => !!a.hp || !!a.sub || !!a.asi || !!a.mastery?.length || Object.values(a.spells).some((x) => x.length > 0)
  || Object.values(a.flows).some((f) => Object.values(f).some((n) => Object.values(n.picks).some((x) => x.length > 0))) || Object.keys(a.swaps ?? {}).length > 0;

// The creator's character before its first level: no class, no HP (the blank's 8 would add to level 1).
export const emptyCharacter = (): Character => ({ ...blankCharacter(), classes: [], levels: [], maxHp: 0, origHp: 0, hp: 0 });

// HP for a level after the first: the fixed value (half the die + 1) or a roll, plus CON, at least 1 per level (PHB
// p.42–45). The maximum stores it without the CON part beyond conBase (maxHpOf adds level × (CON − conBase)), so the
// stored gain is max(1, val + CON) − (CON − conBase). Simplification: the minimum of 1 is applied when the level is
// gained, not re-checked when CON changes later.
export const hpGain = (val: number, con: number, conBase: number) => Math.max(1, val + con) - (con - conBase);
export const fixedHp = (die: Die) => die / 2 + 1;

const classEntry = (cat: Catalog | null, id: string) => { const e = cat && id ? cat.byId.get(id) : undefined; return e?.kind === 'class' ? (e as ClassEntry) : undefined; };
// The one place the class level rises: the row's lvl + 1, or a new row at 1 (its id never holds '.').
export function withLevel(c: Character, pick: ClassPick, cat: Catalog | null = null): { c: Character; row: string } {
  const at = 'row' in pick ? c.classes.find((r) => r.id === pick.row)
    : 'cls' in pick ? c.classes.find((r) => r.clsId === pick.cls)
    : c.classes.find((r) => !r.clsId && r.name === pick.name);
  if (at) return { c: { ...c, classes: c.classes.map((r) => (r === at ? { ...r, lvl: r.lvl + 1 } : r)) }, row: at.id };
  if ('row' in pick) throw new Error('No such class row');
  const e = 'cls' in pick ? classEntry(cat, pick.cls) : undefined;
  const row: ClassRow = 'cls' in pick
    ? { id: newId(), name: e?.name ?? titled(pick.cls.split('/')[1] ?? pick.cls), clsId: pick.cls, sub: '', subId: '', lvl: 1, hd: (e?.hd ?? 8) as Die, prep: 0 }
    : { id: newId(), name: pick.name, clsId: '', sub: '', subId: '', lvl: 1, hd: pick.hd, prep: 0 };
  return { c: { ...c, classes: [...c.classes, row] }, row: row.id };
}

// Features the plan never adds as features: the subclass pick, the Ability Score Improvement and Epic Boon (own steps).
const OWN_STEP = /(-subclass|\/ability-score-improvement|\/epic-boon)$/;
const subOf = (r: ClassRow) => r.subId.split('/')[2] ?? '';
// The class features gained at this class level: those of that level, and those gained again (`again`). An optional one comes at no level.
function featuresAt(cat: Catalog, r: ClassRow, short: string): FeatureEntry[] {
  return entriesOf(cat, 'feature').filter((e) => e.cls === short && !e.of && !e.optional && !OWN_STEP.test(e.id) && (!e.sub || e.sub === subOf(r))
    && (e.lvl === r.lvl || (e.again ?? '').split(',').map(Number).includes(r.lvl)));
}

// ---- Choices counted from the sheet ----

// The picks a choice of a feature already holds on the sheet: the catalog ids (or granted values) of what the feature
// added, among the choice's pool. Counted from the sheet, not from the level history, so a v1 character's or a
// hand-added pick counts too. A repeatable option counts once per copy (Lessons of the First Ones, PHB p.156).
export function heldPicks(c: Character, cat: Catalog, featureId: string, choice: ChoiceSpec): string[] {
  if (!choice.pool) return [];
  const from = 'feature:' + featureId;
  const mine = <T extends { from?: string }>(xs: T[]) => xs.filter((x) => x.from === from);
  const vals = [...mine(c.feats).map((f) => f.cid), ...mine(c.spells).map((sp) => sp.cid), ...mine(c.grants).map((g) => g.target)]
    .filter((v): v is string => !!v);
  const kind = choice.pool.split(':')[0];
  const ok = kind === 'skill' ? new Set(SKILLS.map(([k]) => k)) : new Set(poolOptions(cat, c, choice.pool, {}).map((o) => o.value));
  return vals.filter((v, i) => ok.has(v) && (repeats(cat.byId.get(v)) || vals.indexOf(v) === i));
}
// What a choice owes now: a pickAt choice (Metamagic, Ritual Caster) its count at the class level minus what the sheet
// holds; a fixed choice (Expertise, Mystic Arcanum) its own pick per occurrence, whatever is held.
export function owedPicks(c: Character, cat: Catalog, featureId: string, e: Entry, choice: ChoiceSpec): number {
  if (!choice.pickAt) return choice.pick;
  const at = e.kind === 'feature' ? { cid: 'feature/' + e.cls + '/' } : { from: 'feature:' + featureId };
  return Math.max(0, num(c, choice.pickAt, at) - heldPicks(c, cat, featureId, choice).length);
}
// A choice whose pool lists one level per occurrence of the feature (Mystic Arcanum: lvl=6|7|8|9 at 11/13/15/17) is
// narrowed to this occurrence's level (Mystic Arcanum, PHB p.155).
function narrowed(e: FeatureEntry, clsLvl: number): FeatureEntry {
  const occ = [e.lvl, ...(e.again ?? '').split(',').filter(Boolean).map(Number)];
  const i = occ.indexOf(clsLvl);
  const grants = e.grants.map((g) => {
    const m = g.kind === 'choice' && g.pool ? /lvl=([\d|]+)/.exec(g.pool) : null;
    const lv = m ? m[1].split('|') : [];
    return m && i >= 0 && lv.length === occ.length ? { ...g, pool: (g as ChoiceSpec).pool!.replace(m[0], 'lvl=' + lv[i]) } : g;
  });
  return { ...e, grants };
}

// ---- Spellcasting of one class row ----

// A row's casting tables: its class's own (cantrips, prepared, slots), or for a class without them the active casting
// grant from its features (Eldritch Knight, Arcane Trickster). maxLvl: the highest slot level the class prepares on its
// own (PHB p.45): its slots row, the pact slot level for a pact class, the grant's highest sN with a value.
// who: whose table it is, for the step titles: the class row, or for a casting grant the row's
// subclass (Eldritch Knight), else the grant's name.
// gained: the features this level adds, which aren't on x yet: the casting grant can be one of theirs (level 3).
// known: cantrips of the table that the gained feature gives by name (Arcane Trickster's Mage Hand), so not picked.
interface CastTables { ab?: Ability; cantrips?: string; prepared?: string; maxLvl: number; who: string; list?: string; known?: number }
function castTables(x: Character, cls: ClassEntry, r: ClassRow, cat: Catalog, gained: Entry[] = []): CastTables | null {
  const top = (row: number[] | undefined) => (row ? row.reduce((m, n, i) => (n > 0 ? i + 1 : m), 0) : 0);
  if (cls.castAb && (cls.slots?.length || cls.cantrips || cls.prepared)) return { ab: cls.castAb, cantrips: cls.cantrips, prepared: cls.prepared, maxLvl: top(cls.slots?.[r.lvl - 1]), who: r.name };
  const short = cls.id.split('/')[1];
  const g = activeGrants(x, 'casting').find((y) => x.feats.find((f) => 'feature:' + f.id === y.from)?.cid?.startsWith('feature/' + short + '/'));
  const slotLvl = (y: GrantSpec, at: { from?: string; cid?: string }) => top([y.s1, y.s2, y.s3, y.s4, y.s5].map((v) => (v ? num(x, v, at) : 0)));
  if (g) return { ab: g.ab as Ability, cantrips: g.cantrips, prepared: g.prepared, maxLvl: slotLvl(g as GrantSpec, g), who: r.sub.trim() || g.name, list: g.list };
  for (const e of gained) {
    const own = ('grants' in e ? e.grants ?? [] : []).filter((y): y is GrantSpec => y.kind !== 'choice'), n = own.find((y) => y.kind === 'casting');
    if (!n) continue;
    const known = own.filter((y) => { const sp = y.kind === 'spell' && y.spell ? cat.byId.get(y.spell) : undefined; return sp?.kind === 'spell' && sp.lvl === 0; }).length;
    return { ab: n.ab as Ability, cantrips: n.cantrips, prepared: n.prepared, maxLvl: slotLvl(n, { cid: e.id }), who: r.sub.trim() || n.name, list: n.list, known };
  }
  return null;
}
// A level table's value at a class level (the table belongs to the class, so its level is the class level).
const tableAt = (x: Character, t: string | undefined, lvl: number) => { if (!t || lvl < 1) return 0; const v = valueAt(t, { ...valueCtx(x), level: lvl }); return typeof v === 'number' ? v : 0; };

const isAsi = (id: string) => /\/(ability-score-improvement|epic-boon)$/.test(id);
// The class's prepared spells that the features and feats of these steps make always prepared (by linking them): they no
// longer count toward its number of prepared spells (PHB p.45), so the level owes as many new ones. An answer that adds a
// second row ("new") frees none.
function freedSpells(x: Character, cat: Catalog, cls: ClassEntry, row: string, steps: Step[], ans: LevelAnswers | undefined): number {
  const freed = new Set<string>();
  for (const s of steps) {
    const feat = s.kind === 'asi' && ans?.asi ? cat.byId.get(ans.asi.feat) : undefined;
    const e = feat ?? (s.kind === 'feature' ? (s.onSheet ? undefined : s.entry) : (s.kind === 'choice' || s.kind === 'grow') && s.choice ? stepEntry({ cls }, s) : undefined);
    if (!e) continue;
    const flow = feat ? ans!.asi!.flow : ans?.flows[s.key] ?? {};
    for (const l of flowReview(cat, x, flowNodes(cat, x, e, flow), flow).links) {
      const sp = l.spec.kind === 'spell' && l.spec.always && l.choice !== 'new' ? x.spells.find((y) => y.id === l.found) : undefined;
      if (sp && isPreparedFor(x, sp, row)) freed.add(sp.id);
    }
  }
  return freed.size;
}
// Warnings for the feat an Ability Score Improvement or Epic Boon takes: unmet prerequisites, and an increase past its
// cap (20, or 30 for an Epic Boon, PHB p.38 and p.92) that would be wasted.
function asiWarn(x: Character, cat: Catalog, a: NonNullable<LevelAnswers['asi']>): string | undefined {
  const e = cat.byId.get(a.feat);
  if (!e) return undefined;
  const out: string[] = [];
  if (e.kind === 'feat') out.push(...prereqMet(x, e.prereq).missing.map((m) => 'Needs ' + m));
  const specs = resolveChoices(cat, e, buildChoices(cat, x, e, a.flow).picks, x).specs.filter((g) => g.kind === 'abil' && g.ab);
  const sum = new Map<string, { add: number; cap: number }>();
  for (const g of specs) { const k = g.ab!; const cur = sum.get(k) ?? { add: 0, cap: g.cap ?? 20 }; sum.set(k, { add: cur.add + Number(g.val ?? 0), cap: cur.cap }); }
  for (const [k, v] of sum) if (permanentScore(x, k as Ability) + v.add > v.cap) out.push(k.toUpperCase() + ': an increase past ' + v.cap + ' is wasted');
  return out.length ? out.join('; ') : undefined;
}

// Multiclassing prerequisite (PHB p.44): 13 or higher in the primary ability of the new class and of every current
// class (',' all of them, '|' any one), read from the final scores. A class without a known primary is listed in
// unknown and skipped. Advisory: the wizard warns and offers "Do it anyway".
export function prereqCheck(c: Character, cls: ClassEntry | undefined, cat: Catalog | null): { ok: boolean; missing: string[]; unknown: string[] } {
  const missing: string[] = [], unknown: string[] = [];
  const name = (a: string) => ABILITIES.find(([k]) => k === a)?.[1] ?? a;
  const check = (label: string, primary: string | undefined) => {
    if (!primary) { unknown.push(label); return; }
    const any = primary.includes('|'), abs = primary.split(/[|,]/) as Ability[];
    const low = abs.filter((a) => effScore(c, a) < 13);
    if (any ? low.length === abs.length : low.length) missing.push((any ? abs : low).map((a) => name(a) + ' 13').join(any ? ' or ' : ' and ') + ' (' + label + ')');
  };
  const rows = c.classes.filter((r) => !cls || r.clsId !== cls.id);
  for (const r of rows) check(r.name || 'Level ' + r.lvl, classEntry(cat, r.clsId)?.primary);
  if (cls) check(cls.name, cls.primary);
  return { ok: !missing.length, missing, unknown };
}

// The steps of the next level of one class. Null at total level 20. With no catalog, or a class missing from
// it, the plan is the HP and the class level only.
export function levelPlan(c: Character, pick: ClassPick, cat: Catalog | null, ans?: LevelAnswers): Plan | null {
  if (totalLevel(c) >= 20) return null;
  const { c: x0, row } = withLevel(c, pick, cat);
  const r0 = x0.classes.find((y) => y.id === row)!;
  const cls = classEntry(cat, r0.clsId);
  const n = totalLevel(x0), steps: Step[] = [];
  const first = c.classes.length === 0;
  // A new class (multiclassing): the prerequisite first.
  if (!first && r0.lvl === 1) {
    const pre = prereqCheck(c, cls, cat);
    if (!cls) pre.unknown.push(r0.name);
    if (!pre.ok) steps.push({ key: 'prereq', kind: 'prereq', title: 'Multiclass prerequisite', warn: 'Needs ' + pre.missing.join('; ') });
    else steps.push({ key: 'prereq', kind: 'prereq', title: pre.unknown.length ? 'No prerequisite known for ' + pre.unknown.join(', ') : 'Prerequisite met' });
  }
  // The subclass pick: with an answer the plan reads the row as having it, so its features are listed.
  const subFeat = cat && cls && !r0.sub.trim() ? entriesOf(cat, 'feature').find((e) => e.cls === cls.id.split('/')[1] && e.lvl === r0.lvl && /-subclass$/.test(e.id)) : undefined;
  const picked = subFeat && ans?.sub && !ans.sub.startsWith('name:') ? cat!.byId.get(ans.sub) : undefined;
  const x = picked?.kind === 'subclass' ? { ...x0, classes: x0.classes.map((y) => (y.id === row ? { ...y, sub: picked.name, subId: picked.id } : y)) } : x0;
  const r = x.classes.find((y) => y.id === row)!;
  if (!first) steps.push({ key: 'hp', kind: 'hp', title: 'Hit points' });
  if (!cls || !cat) {
    steps.push({ key: 'nocat', kind: 'nocat', title: r.name + ' ' + r.lvl, warn: 'No class data: only the HP and the class level are added. Add its features by hand.' });
    return { pick, n, clsLvl: r.lvl, steps };
  }
  const short = cls.id.split('/')[1];
  if (r.lvl === 1) {
    // The starting class gets all its proficiencies; a later one only its multiclass set (PHB p.44).
    const isFirst = x.classes[0].id === row, src = isFirst ? cls : cls.multi;
    if (!src) steps.push({ key: 'profs', kind: 'profs', title: 'Proficiencies', warn: 'No multiclass proficiencies known for ' + cls.name + '; add them by hand.' });
    else {
      const choices = [src.skills, typeof src.tools === 'object' ? src.tools : undefined].filter((ch): ch is ChoiceSpec => !!ch);
      if (!choices.length) steps.push({ key: 'profs', kind: 'profs', title: 'Proficiencies' });
      for (const ch of choices) steps.push({ key: 'profs/' + ch.id, kind: 'profs', title: ch.name, choice: ch });
    }
  }
  if (subFeat) {
    const choice = subFeat.grants.find((g): g is ChoiceSpec => g.kind === 'choice');
    steps.push({ key: 'subclass', kind: 'subclass', title: 'Subclass', entry: subFeat, ...(choice ? { choice } : {}),
      ...(ans?.sub?.startsWith('name:') ? { warn: 'A subclass typed by name adds no features: add them by hand.' } : {}) });
  }
  // A subclass picked now brings every subclass feature up to this level (a creator taking it late gets the earlier ones).
  const subFeats = picked ? entriesOf(cat, 'feature').filter((e) => e.cls === short && e.sub === subOf(r) && e.lvl < r.lvl && !e.of) : [];
  const handled = new Set<string>();
  for (const e0 of [...subFeats, ...featuresAt(cat, r, short)]) {
    const e = narrowed(atLevel(x, e0), r.lvl), on = x.feats.find((f) => f.cid === e.id);
    const key = 'feature:' + e.id + '@' + r.lvl;
    handled.add(e.id);
    if (!on) { steps.push({ key, kind: 'feature', title: e.name, entry: e }); continue; }
    const choices = e.lvl === r.lvl ? [] : choicesOf(e);
    // On the sheet already: at its own level it is not added again; at an `again` level each choice is a step on it.
    if (!choices.length) steps.push({ key, kind: 'feature', title: e.name + (e.lvl === r.lvl ? ': Already on your sheet' : ': gained again'), entry: e, onSheet: on.id });
    for (const ch of choices) {
      const owed = owedPicks(x, cat, on.id, e, ch);
      if (owed > 0) steps.push({ key: 'choice:' + e.id + '@' + r.lvl + '/' + ch.id, kind: 'choice', title: e.name + ': ' + ch.name, entry: e, choice: ch, owed, held: heldPicks(x, cat, on.id, ch), onSheet: on.id });
    }
  }
  // Species traits of this character level (Large Form at 5, PHB p.192), under the species on the sheet: the add flow
  // leaves them out below their level (laterTrait).
  for (const sp of x.feats.filter((f) => f.cid?.startsWith('species/'))) {
    for (const e of entriesOf(cat, 'trait').filter((t) => t.species === sp.cid!.split('/')[1] && !t.of && t.lvl === n && !x.feats.some((f) => f.cid === t.id)))
      steps.push({ key: 'feature:' + e.id + '@' + n, kind: 'feature', title: e.name, entry: e, from: 'feature:' + sp.id });
  }
  // Ability Score Improvement / Epic Boon: a feat at this class level, on the entry once it is on the sheet.
  for (const e of entriesOf(cat, 'feature').filter((y) => y.cls === short && !y.sub && isAsi(y.id) && (y.lvl === r.lvl || (y.again ?? '').split(',').map(Number).includes(r.lvl)))) {
    const on = x.feats.find((f) => f.cid === e.id);
    const warn = ans?.asi ? asiWarn(x, cat, ans.asi) : undefined;
    steps.push({ key: 'asi@' + r.lvl, kind: 'asi', title: e.name, entry: e, ...(on ? { onSheet: on.id } : {}), ...(warn ? { warn } : {}) });
  }
  // Growing choices: entries on the sheet whose count follows the level or PB, not handled above. Worked
  // out before the casting steps, which count the spells they free, and listed after them.
  const growing: Step[] = [];
  for (const f of x.feats) {
    const e = f.cid ? cat.byId.get(f.cid) : undefined;
    if (!e || handled.has(e.id) || !('grants' in e) || OWN_STEP.test(e.id)) continue;
    for (const ch of choicesOf(e).filter((y) => y.pickAt)) {
      const owed = owedPicks(x, cat, f.id, e, ch);
      if (owed > 0) growing.push({ key: 'grow:' + e.id + '/' + ch.id + '@' + n, kind: 'grow', title: e.name + ': ' + owed + ' more', entry: e, choice: ch, owed, held: heldPicks(x, cat, f.id, ch), onSheet: f.id });
    }
  }
  // Casting: new cantrips and the rise in prepared spells, from the class's tables at its new level.
  const ct = castTables(x, cls, r, cat, steps.flatMap((s) => (s.kind === 'feature' && !s.onSheet && s.entry ? [s.entry] : [])));
  if (ct) {
    const cantrips = tableAt(x, ct.cantrips, r.lvl) - tableAt(x, ct.cantrips, r.lvl - 1) - (ct.known ?? 0);
    const prepared = tableAt(x, ct.prepared, r.lvl) - tableAt(x, ct.prepared, r.lvl - 1) + (ct.prepared ? freedSpells(x, cat, cls, row, [...steps, ...growing], ans) : 0);
    const list = ct.list ?? short;
    const maxLvl = cls.pact ? pactFor(x, cat).lvl : ct.maxLvl;
    const source = `From the ${ct.who} table at ${r.name} level ${r.lvl}.`;
    // Lists another feature adds for this class; a feature gained at this level counts ("including this level",
    // Magical Secrets, SRD 5.2.1), so the features this level adds are read too.
    const added = [...activeGrants(x, 'lists'), ...steps.flatMap((s) => (s.kind === 'feature' && !s.onSheet && s.entry && 'grants' in s.entry ? (s.entry.grants ?? []) : []))
      .filter((g): g is GrantSpec => g.kind === 'lists')].filter((g) => g.target === short);
    const listsFor = (cantrip: boolean) => [...new Set([list, ...added.filter((g) => !(cantrip && g.lvlOnly)).flatMap((g) => (g.list ?? '').split(','))])];
    if (cantrips > 0) steps.push({ key: 'cantrips:' + cls.id + '@' + r.lvl, kind: 'cantrips', title: `${ct.who} cantrips: pick ${cantrips}`, owed: cantrips, list, lists: listsFor(true), maxLvl: 0, source });
    if (prepared > 0) steps.push({ key: 'prepare:' + cls.id + '@' + r.lvl, kind: 'prepare', title: `${ct.who} spells: prepare ${prepared} more`, owed: prepared, list, lists: listsFor(false), maxLvl, source,
      ...(short === 'wizard' ? { warn: 'The whole Wizard list is offered: check your spellbook.' } : {}) });
  }
  steps.push(...growing);
  // Replacing a known option (AU p.13; PHB p.93, p.141, p.153): after a choice that grew, for swapOn 'pick'; for
  // swapOn 'level', on every level of the class whose features hold options, after that choice's step or alone.
  const swap = (e: Entry, ch: ChoiceSpec, on: string): Step =>
    ({ key: 'swap:' + e.id + '/' + ch.id + '@' + r.lvl, kind: 'swap', title: e.name + ': replace one ' + ch.name, entry: e, choice: ch, held: heldPicks(x, cat, on, ch), onSheet: on });
  const grown = steps.flatMap((s) => ((s.kind === 'choice' || s.kind === 'grow') && s.choice?.swapOn === 'pick' && s.entry ? [[s, swap(s.entry, s.choice, s.onSheet!)] as const] : []));
  for (const f of x.feats.filter((y) => y.cid?.startsWith('feature/' + short + '/'))) {
    const e = cat.byId.get(f.cid!);
    for (const ch of e ? choicesOf(e).filter((y) => y.swapOn === 'level') : []) {
      const st = swap(e!, ch, f.id);
      if (!st.held!.length) continue;
      const at = steps.find((s) => (s.kind === 'choice' || s.kind === 'grow') && s.onSheet === f.id && s.choice?.id === ch.id);
      if (at) grown.push([at, st]); else steps.push(st);
    }
  }
  for (const [at, st] of grown) steps.splice(steps.indexOf(at) + 1, 0, st);
  // Weapon Mastery: a slot gained at this level (the Weapon Mastery rules, PHB p.91). A feature this level adds isn't on
  // x yet, so its mastery grants count here too (Weapon Mastery at Fighter 1).
  const gained = steps.flatMap((s) => (s.kind === 'feature' && !s.onSheet && s.entry && 'grants' in s.entry ? (s.entry.grants ?? []).map((g) => ({ g, cid: s.entry!.id })) : []))
    .filter(({ g }) => g.kind === 'prof' && g.cat === 'mastery' && !g.target)
    .reduce((t, { g, cid }) => t + num(x, (g as GrantSpec).val, { cid }), 0);
  const slots = masterySlots(x) + gained;
  if (slots > c.mastery.length) steps.push({ key: 'mastery@' + n, kind: 'mastery', title: 'Weapon Mastery', owed: slots - c.mastery.length, held: [...c.mastery] });
  return { pick, cls, n, clsLvl: r.lvl, steps };
}

// ---- The level's screens as data (the level-up wizard and the creator share them) ----

// The character a step's choices read: the raised one, with the skills this level's proficiency step picked, so a new
// Rogue's Expertise offers them. The proficiency step itself reads it without them.
export function stepCharacter(c: Character, plan: Plan, step: Step, answers: LevelAnswers): Character {
  if (step.kind === 'profs') return c;
  const picked = plan.steps.flatMap((s) => (s.kind === 'profs' && s.choice?.pool?.startsWith('skill:') ? validPicks(s.choice, answers.flows[s.key]?.['']?.picks[s.choice.id] ?? []) : []))
    .filter((k) => skillLevel(c, k).level < 1);
  return picked.length ? { ...c, skillProf: { ...c.skillProf, ...Object.fromEntries(picked.map((k) => [k, 1])) } } : c;
}

// Whether a step asks the player something (a screen of its own).
export const asks = (s: Step) => s.kind === 'hp' || s.kind === 'subclass' || s.kind === 'asi' || s.kind === 'cantrips' || s.kind === 'prepare' || s.kind === 'mastery' || s.kind === 'swap'
  || ((s.kind === 'profs' || s.kind === 'choice' || s.kind === 'grow') && !!s.choice)
  || (s.kind === 'feature' && !s.onSheet && !!s.entry && choicesOf(s.entry).length > 0);

// The entry a step's ChoiceFlow asks: the feature itself, or a wrapper holding only the step's choice (class
// proficiencies, more picks on an entry, a grown count).
export function stepEntry(plan: Pick<Plan, 'cls'>, step: Step): Entry {
  if (step.kind === 'feature') return step.entry!;
  const base = step.entry ?? { id: 'feature/' + (plan.cls?.id.split('/')[1] ?? 'x') + '/proficiencies', kind: 'feature', name: step.title, src: 'srd', desc: '', cls: '', lvl: 1 };
  return { ...base, grants: [step.choice!] } as Entry;
}

// The spells a cantrips or prepare step offers: the class's list, and the lists a feature adds, up to the highest level
// it prepares on its own (PHB p.45), without the ones already on the sheet (they would be added twice).
export function levelSpellOptions(cat: Catalog | null, c: Character, step: Step): SpellEntry[] {
  const lists = step.lists ?? [step.list ?? ''];
  return cat ? entriesOf(cat, 'spell').filter((e) => !hasSpell(c, e) && e.classes.split(',').some((k) => lists.includes(k)) && (step.kind === 'cantrips' ? e.lvl === 0 : e.lvl >= 1 && e.lvl <= (step.maxLvl ?? 0))) : [];
}

// ---- One spell per level ----

// Whether the picks of an entry's choice are spells it gives (Magic Initiate), not the name of one already known
// (Agonizing Blast's cantrip, PHB p.155).
const addsSpell = (e: Entry | undefined, ch: ChoiceSpec) => !!e && 'grants' in e && !!e.grants?.some((g) => g.kind === 'spell' && g.spell === '$' + ch.id);
// The entry whose grants say so: a choice or grow step's wrapper (stepEntry) holds only the choice.
const spellPicker = (s: Step, f: { node: { key: string; entry: Entry }; choice: ChoiceSpec }) =>
  addsSpell((s.kind === 'choice' || s.kind === 'grow') && f.node.key === '' ? s.entry : f.node.entry, f.choice);
// Whether two features can offer the same options (invocations, maneuvers): one is known once, whichever feature gave it.
const optionPicker = (ch: ChoiceSpec) => !!ch.pool?.startsWith('feature:of=');

// The spells and options each step gives under the current answers: granted by what it adds, or picked. A feature already
// on the sheet adds nothing; a granted spell counts even when it waits for a later level, a repeatable option never does.
function stepSpells(cat: Catalog, c: Character, plan: Plan, answers: LevelAnswers): { step: Step; id: string; granted: boolean }[] {
  const out: { step: Step; id: string; granted: boolean }[] = [];
  const walk = (step: Step, entry: Entry, flow: FlowAnswers) => {
    for (const node of flowNodes(cat, c, entry, flow)) {
      const picked = choicesOf(node.entry).filter((ch) => choiceActive(node.entry, ch, node.picks) && (spellPicker(step, { node, choice: ch }) || optionPicker(ch))).flatMap((ch) => validPicks(ch, node.picks[ch.id] ?? [])).filter((id) => !repeats(cat.byId.get(id)));
      for (const id of picked) out.push({ step, id, granted: false });
      for (const g of resolveChoices(cat, node.entry, node.picks, c).specs)
        if (g.kind === 'spell' && g.spell && cat.byId.has(g.spell) && !picked.includes(g.spell)) out.push({ step, id: g.spell, granted: true });
    }
  };
  for (const s of plan.steps) {
    if (s.kind === 'feature' ? !s.onSheet && s.entry : (s.kind === 'choice' || s.kind === 'grow') && s.choice) walk(s, stepEntry(plan, s), answers.flows[s.key] ?? {});
    else if (s.kind === 'asi') { const e = answers.asi && cat.byId.get(answers.asi.feat); if (e) walk(s, e, answers.asi!.flow); }
    else if (s.kind === 'swap') { const e = cat.byId.get(answers.swaps?.[s.key]?.in ?? ''); if (e) { if (!repeats(e)) out.push({ step: s, id: e.id, granted: false }); walk(s, e, {}); } }
    else if (s.kind === 'cantrips' || s.kind === 'prepare') {
      const offered = new Set(levelSpellOptions(cat, c, s).map((e) => e.id));
      for (const id of answers.spells[s.key] ?? []) if (offered.has(id)) out.push({ step: s, id, granted: false });
    }
  }
  return out;
}
// The spells and options the level's other steps give (catalog id → that step's title), so that none is picked twice. above: only
// those that rank before the picks of the step `key`: every granted spell, then the picks of the steps before it, the
// cantrips and prepare steps last. Of two steps with the same pick, so, only the lower one asks for another.
// all: the level's stepSpells, when the caller has them.
export function takenSpells(cat: Catalog, c: Character, plan: Plan, answers: LevelAnswers, key: string, above = false, all = stepSpells(cat, c, plan, answers)): Map<string, string> {
  const rank = (s: Step) => plan.steps.indexOf(s) + (s.kind === 'cantrips' || s.kind === 'prepare' ? plan.steps.length : 0);
  const own = plan.steps.find((s) => s.key === key), out = new Map<string, string>();
  for (const t of all)
    if (t.step.key !== key && (!above || t.granted || !own || rank(t.step) < rank(own)) && !out.has(t.id)) out.set(t.id, t.step.title);
  return out;
}
const gainedTwice = (cat: Catalog, ids: string[], above: Map<string, string>) => {
  const id = ids.find((x) => above.has(x));
  return id === undefined ? undefined : { ready: false, missing: 'Already gained on this level: ' + (cat.byId.get(id)?.name ?? id) };
};

// The weapon kinds a Weapon Mastery step offers (the Weapon Mastery rules, PHB p.91).
export function masteryOptions(cat: Catalog | null): { id: string; name: string }[] {
  return cat ? entriesOf(cat, 'item').filter((e) => e.cat === 'weapon' && e.mastery).map((e) => ({ id: e.id.split('/')[1], name: e.name })) : [];
}

// ---- Replacing a known option (swap steps) ----

// The picks the same feature's grow or choice step answered at this level.
export function newPicksOf(step: Step, answers: LevelAnswers): string[] {
  const id = step.entry?.id, ch = step.choice?.id;
  if (!id || !ch) return [];
  const k = Object.keys(answers.flows).find((y) => y.startsWith('grow:' + id + '/' + ch + '@') || (y.startsWith('choice:' + id + '@') && y.endsWith('/' + ch)));
  return k ? answers.flows[k]?.['']?.picks[ch] ?? [] : [];
}
// The new option the swap step of the same feature and choice answered at this level.
export function swapIn(step: Step, answers: LevelAnswers): string | undefined {
  const k = Object.keys(answers.swaps ?? {}).find((y) => y.startsWith('swap:' + step.entry?.id + '/' + step.choice?.id + '@'));
  return k ? answers.swaps![k].in || undefined : undefined;
}
// What a swap step offers. out: the options known before this level, without one another known option or this level's
// new pick names as its prerequisite (PHB p.153) and without one holding answers of its own (a swap never loses nested
// answers). in: the
// pool's options the character doesn't have and qualifies for, read without the answered `out`, never `out` itself,
// never one this level's new-pick step took unless it is repeatable, and none that asks questions of its own.
export function swapOptions(cat: Catalog, c: Character, step: Step, answers: LevelAnswers): { out: PoolOption[]; in: PoolOption[] } {
  const pool = step.choice?.pool, held = step.held ?? [];
  if (!pool) return { out: [], in: [] };
  const plain = (o: PoolOption) => !!o.entry && choicesOf(o.entry).length === 0;
  const all = poolOptions(cat, c, pool, {}), taken = newPicksOf(step, answers);
  const needed = new Set([...held, ...taken].flatMap((h) => (cat.byId.get(h) as { prereq?: string } | undefined)?.prereq?.split(';') ?? [])
    .flatMap((t) => /^feature=(.+)$/.exec(t)?.[1].split('|') ?? []));
  const out = all.filter((o) => held.includes(o.value) && plain(o) && ![...needed].some((sl) => o.value.endsWith('/' + sl)));
  const a = answers.swaps?.[step.key];
  const gone = a?.out ? c.feats.find((f) => f.from === 'feature:' + step.onSheet && f.cid === a.out) : undefined;
  const cNoOut = gone ? removeRef(c, { kind: 'feature', id: gone.id }) : c;
  const into = poolOptions(cat, cNoOut, pool, {}).filter((o) => !o.taken && !o.unmet && plain(o) && (!taken.includes(o.value) || repeats(o.entry)) && o.value !== a?.out);
  return { out, in: into };
}

const pickMissing = (need: number, have: number) => (have >= need ? { ready: true } : { ready: false, missing: have ? `Choose ${need - have} more` : `Choose ${need}` });

// Whether a step of the level is answered. The counts a spell or mastery step owes are capped by what it offers, so a
// short list never strands a level; with nothing offered the step is ready. Flow steps (choices) are read per screen.
// With the plan, a spell another step of the level gives (takenSpells) is not offered.
export function levelStepReady(cat: Catalog | null, c: Character, step: Step, answers: LevelAnswers, plan?: Plan, all?: ReturnType<typeof stepSpells>): { ready: boolean; missing?: string } {
  switch (step.kind) {
    case 'hp': return answers.hp ? { ready: true } : { ready: false, missing: 'Choose fixed or rolled hit points' };
    case 'subclass': return answers.sub ? { ready: true } : { ready: false, missing: 'Choose a subclass' };
    case 'asi': {
      if (!answers.asi) return { ready: false, missing: 'Choose a feat' };
      const ch = step.entry ? choicesOf(step.entry)[0] : undefined;
      const option = cat && ch?.pool ? poolOptions(cat, c, ch.pool, {}).find((o) => o.value === answers.asi!.feat) : undefined;
      return option && blocksPick(option.value, { option }) ? { ready: false, missing: 'Already on your sheet: ' + option.label } : { ready: true };
    }
    case 'cantrips': case 'prepare': {
      const offered = new Set(levelSpellOptions(cat, c, step).map((e) => e.id));
      const have = (answers.spells[step.key] ?? []).filter((id) => offered.has(id));
      if (cat && plan) {
        all ??= stepSpells(cat, c, plan, answers);
        const twice = gainedTwice(cat, have, takenSpells(cat, c, plan, answers, step.key, true, all));
        if (twice) return twice;
        for (const id of takenSpells(cat, c, plan, answers, step.key, false, all).keys()) if (!have.includes(id)) offered.delete(id);
      }
      return pickMissing(Math.min(step.owed ?? 0, offered.size), have.length);
    }
    case 'mastery': {
      const held = step.held ?? [], all = masteryOptions(cat);
      const value = answers.mastery ?? [];
      const dup = value.find((k) => held.includes(k));
      if (dup) return { ready: false, missing: 'Already on your sheet: ' + (all.find((k) => k.id === dup)?.name ?? dup) };
      const free = all.filter((k) => !held.includes(k.id));
      return pickMissing(Math.min(step.owed ?? 0, free.length), value.filter((k) => free.some((x) => x.id === k)).length);
    }
    case 'swap': {
      const a = answers.swaps?.[step.key];
      if (!a || !cat) return { ready: true };
      const name = (v: string) => cat.byId.get(v)?.name ?? v;
      if (!a.out || !a.in) return { ready: false, missing: a.out ? 'Choose the new option' : 'Choose the option to replace' };
      if (a.in === a.out) return { ready: false, missing: 'Choose a different option' };
      if (newPicksOf(step, answers).includes(a.in) && !repeats(cat.byId.get(a.in))) return { ready: false, missing: 'Already picked on this level: ' + name(a.in) };
      const twice = plan && gainedTwice(cat, [a.in], takenSpells(cat, c, plan, answers, step.key, true, all));
      if (twice) return twice;
      const o = swapOptions(cat, c, step, answers);
      if (!o.out.some((x) => x.value === a.out)) return { ready: false, missing: name(a.out) + ' can’t be replaced' };
      if (!o.in.some((x) => x.value === a.in)) return { ready: false, missing: name(a.in) + ' can’t be picked' };
      return { ready: true };
    }
    default: return { ready: true };
  }
}

// A screen of a level: what the level brings (features), a step of the plan, one step of a ChoiceFlow (the step's own
// choices in answers.flows[step.key], or the ASI feat's in answers.asi.flow), or the summary. held: the options a flow
// screen strikes through: those known before the level, and the spells its other steps give.
export type LevelScreenSpec = ({ kind: 'features' } | { kind: 'step'; step: Step } | { kind: 'flow'; step: Step; entry: Entry; flow: ChoiceStep; at: string; store: 'flows' | 'asi'; held?: string[] } | { kind: 'summary' })
  & { key: string; title: string; ready: boolean; missing?: string };

const flowTitle = (f: ChoiceStep) => (f.kind === 'choice' ? f.choice.name : f.kind === 'equip' ? 'Starting equipment' : 'Already counted');

// The level's screens, in order: features, each asking step (a ChoiceFlow step is one screen per flow step), then the
// summary when asked. c: the character with the level already raised (withLevel). skip: steps answered elsewhere;
// review: false leaves out the "Already counted" and link questions (links are linked, the creator).
export function levelScreens(c: Character, plan: Plan, cat: Catalog | null, answers: LevelAnswers, opts: { skip?: (s: Step) => boolean; summary?: boolean; review?: boolean } = {}): LevelScreenSpec[] {
  const review = opts.review ?? true;
  const prereq = plan.steps.find((s) => s.kind === 'prereq');
  const gate = prereq?.warn && !answers.anyway ? prereq.warn : undefined;
  const out: LevelScreenSpec[] = [{ kind: 'features', key: 'features', title: 'Features', ready: !gate, ...(gate ? { missing: gate } : {}) }];
  const all = cat ? stepSpells(cat, c, plan, answers) : [];
  const flows = (step: Step, entry: Entry, fa: FlowAnswers, o: ChoiceOpts, store: 'flows' | 'asi') => {
    const sc = stepCharacter(c, plan, step, answers);
    for (const f of choiceSteps(cat!, sc, entry, fa, o)) {
      const at = choiceKey(f);
      let held = o.held, own = o, twice: ReturnType<typeof gainedTwice>;
      if (f.kind === 'choice' && (spellPicker(step, f) || optionPicker(f.choice))) {
        const taken = [...takenSpells(cat!, c, plan, answers, step.key, false, all).keys()], above = takenSpells(cat!, c, plan, answers, step.key, true, all);
        const mine = validPicks(f.choice, f.node.picks[f.choice.id] ?? []);
        held = [...(o.held ?? []), ...taken];
        // Its own pick still counts while no step above it gives the spell: then the other step asks for the change.
        own = { ...o, held: [...(o.held ?? []), ...taken.filter((id) => above.has(id) || !mine.includes(id))] };
        twice = gainedTwice(cat!, mine, above);
      }
      out.push({ kind: 'flow', step, entry, flow: f, at, store, key: step.key + '/' + at, title: flowTitle(f), ...(held ? { held } : {}), ...(twice ?? choiceStepReady(cat!, sc, f, fa, own)) });
    }
  };
  for (let s of plan.steps.filter((x) => asks(x) && !opts.skip?.(x))) {
    if (s.kind === 'hp' || s.kind === 'subclass' || s.kind === 'asi' || s.kind === 'cantrips' || s.kind === 'prepare' || s.kind === 'mastery' || s.kind === 'swap') {
      out.push({ kind: 'step', step: s, key: s.key, title: s.title, ...levelStepReady(cat, c, s, answers, plan, all) });
      const feat = s.kind === 'asi' && cat && answers.asi ? cat.byId.get(answers.asi.feat) : undefined;
      if (feat) flows(s, feat, answers.asi!.flow, { noCounts: !review, noLinks: !review }, 'asi');
      continue;
    }
    if (!cat) continue;
    // The swap's new option is struck through in the new-pick list of the same feature and choice.
    const sw = swapIn(s, answers);
    if (sw && s.held && !s.held.includes(sw)) s = { ...s, held: [...s.held, sw] };
    const o: ChoiceOpts = { noCounts: !review, noLinks: !review, ...(s.held ? { held: s.held } : {}), ...(s.choice && s.owed !== undefined ? { pick: { [s.choice.id]: s.owed } } : {}) };
    flows(s, stepEntry(plan, s), answers.flows[s.key] ?? {}, o, 'flows');
  }
  if (opts.summary) out.push({ kind: 'summary', key: 'summary', title: 'Summary', ready: true });
  return out;
}

// Equal as stored: an absent optional value is written '' (levelSet), so undefined and '' match.
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

// The scalar fields a level changed, as was → now: LEVEL_KEYS and each row's ROW_FIELDS. An absent optional value is
// written '' (JSON drops undefined); a row created by the level gets no entries (undo removes it whole).
export function levelSet(before: Character, after: Character): LevelSet[] {
  const out: LevelSet[] = [];
  const top = (k: 'castAb' | 'slotMax' | 'pactMax' | 'pactLvl') => (k === 'slotMax' ? [...before.slotMax] : before[k]);
  for (const k of LEVEL_KEYS) if (!same(top(k), after[k])) out.push({ key: k, was: top(k), now: k === 'slotMax' ? [...after.slotMax] : after[k] });
  for (const b of before.classes) {
    const a = after.classes.find((y) => y.id === b.id);
    if (!a) continue;
    for (const f of ROW_FIELDS) if ((b[f] ?? '') !== (a[f] ?? '')) out.push({ key: `row.${b.id}.${f}`, was: b[f] ?? '', now: a[f] ?? '' });
  }
  return out;
}

const LISTS: [keyof Character, RefKind][] = [...LIST_KIND, ['inv', 'item']];
const refsOf = (c: Character) => new Set(LISTS.flatMap(([k, kind]) => (c[k] as { id: string }[]).map((x) => kind + ':' + x.id)));

// Applies a plan with its answers: the class level first (so the catalog reads the new class level and attaches no
// minLvl to what is gained now), the class proficiencies, the features, then the HP; then the record (added, picks,
// set) and normalize(). kept: fields left as the player edited them.
// opts.noLinks: every entry a flow finds on the sheet already is linked, spells too, without asking (the creator, which
// asks no link questions); the level-up wizard leaves it off and keeps the player's answers.
export function applyLevel(c: Character, plan: Plan, ans: LevelAnswers, cat: Catalog | null, opts: { noLinks?: boolean } = {}): { c: Character; kept: { key: LevelKey; table: unknown }[] } {
  const bo = opts.noLinks ? { noLinks: true } : {};
  if (plan.steps.some((s) => s.kind === 'prereq' && s.warn) && !ans.anyway) throw new Error('Multiclass prerequisite not met');
  const { c: raised, row } = withLevel(c, plan.pick, cat);
  let x = raised;
  const picks: Record<string, string[]> = {};
  const cls = plan.cls;
  const first = c.classes.length === 0;
  if (cls && cat && plan.clsLvl === 1) {
    const isFirst = x.classes[0].id === row;
    const prof: Record<string, string[]> = {};
    for (const s of plan.steps) if (s.kind === 'profs' && s.choice) {
      const v = ans.flows[s.key]?.['']?.picks[s.choice.id] ?? [];
      prof[s.choice.id] = v;
      picks[s.key] = v;
    }
    if (isFirst || cls.multi) {
      const inputs = classProfInputs(cls, !isFirst, prof);
      if (inputs.length) x = addGrants(x, 'class:' + row, inputs);
    }
  }
  // The subclass: its entry (which names the row's sub and subId) or a typed name.
  if (plan.steps.some((s) => s.kind === 'subclass') && ans.sub) {
    if (ans.sub.startsWith('name:')) x = { ...x, classes: x.classes.map((y) => (y.id === row ? { ...y, sub: ans.sub!.slice(5), subId: '' } : y)) };
    else if (cat?.byId.get(ans.sub)?.kind === 'subclass') {
      const e = cat.byId.get(ans.sub)!;
      x = addFromCatalog(x, cat, e, opts.noLinks ? buildChoices(cat, x, e, {}, {}, bo) : { picks: {}, counted: {}, links: {} });
      x = { ...x, classes: x.classes.map((y) => (y.id === row ? { ...y, sub: e.name, subId: e.id } : y)) };
      picks['subclass'] = [e.id];
    }
  }
  if (cat) for (const s of plan.steps) {
    if (s.kind !== 'feature' || s.onSheet || !s.entry) continue;
    const e = cat.byId.get(s.entry.id)!;
    // A feature with no choice has no screen, so nobody is asked: a spell already on the sheet is linked, not added twice
    // (Divine Smite prepared before Paladin's Smite, a Domain Spell).
    const ch = buildChoices(cat, x, e, ans.flows[s.key] ?? {}, {}, asks(s) ? bo : { ...bo, linkSpells: true });
    const ids = new Set(x.feats.map((f) => f.id));
    x = addFromCatalog(x, cat, e, s.from ? { ...ch, from: s.from } : ch);
    const added = x.feats.find((f) => !ids.has(f.id) && f.cid === e.id);
    if (added) for (const [k, v] of Object.entries(ch.picks)) picks['feature:' + added.id + '/' + k] = v;
  }
  // More picks on entries already on the sheet (an `again` level, or a count that grew).
  if (cat) for (const s of plan.steps) {
    if ((s.kind !== 'choice' && s.kind !== 'grow') || !s.entry || !s.choice || !s.onSheet) continue;
    const v = ans.flows[s.key]?.['']?.picks[s.choice.id] ?? [];
    if (!v.length) continue;
    // nested: the answers of the options picked (Agonizing Blast's cantrip) and their links.
    const { nested } = buildChoices(cat, x, stepEntry(plan, s), ans.flows[s.key], {}, bo);
    x = addChoicePicks(x, cat, s.onSheet, s.entry, s.choice.id, { picks: { [s.choice.id]: v }, counted: {}, links: {}, ...(nested ? { nested } : {}) });
    picks['feature:' + s.onSheet + '/' + s.choice.id] = v;
  }
  // Swaps: the old option goes (with what it brought), the new one comes from the same feature; the record keeps the
  // old option's catalog id and entry id so undo can restore it (AU p.13; PHB p.93, p.141, p.153).
  if (cat) for (const s of plan.steps) {
    const a = s.kind === 'swap' ? ans.swaps?.[s.key] : undefined;
    if (!a?.out || !a.in || a.in === a.out || !s.entry || !s.choice || !s.onSheet) continue;
    const old = x.feats.find((f) => f.from === 'feature:' + s.onSheet && f.cid === a.out);
    if (!old) continue;
    x = removeRef(x, { kind: 'feature', id: old.id });
    // A swap asks nothing, so a spell the new option gives links the row already there.
    const inE = cat.byId.get(a.in);
    x = addChoicePicks(x, cat, s.onSheet, s.entry, s.choice.id, { picks: { [s.choice.id]: [a.in] }, counted: {}, links: {}, ...(inE ? { nested: { [a.in]: buildChoices(cat, x, inE, {}, {}, { noLinks: true }) } } : {}) });
    picks['swap:' + s.onSheet + '/' + s.choice.id] = [a.out, a.in, old.id];
  }
  // Ability Score Improvement / Epic Boon: the feat goes in through the feature's own choice, so its increases are abil
  // grants with the catalog's cap; at a later level the feature is already there and only gains the pick.
  const asiStep = plan.steps.find((s) => s.kind === 'asi');
  if (cat && asiStep?.entry && ans.asi) {
    const feat = cat.byId.get(ans.asi.feat);
    const ch = choicesOf(asiStep.entry)[0];
    if (feat && ch) {
      const a: AddChoices = { picks: { [ch.id]: [feat.id] }, counted: {}, links: {}, nested: { [feat.id]: buildChoices(cat, x, feat, ans.asi.flow, {}, bo) } };
      x = asiStep.onSheet ? addChoicePicks(x, cat, asiStep.onSheet, asiStep.entry, ch.id, a) : addFromCatalog(x, cat, asiStep.entry, a);
      picks['asi'] = [feat.id];
    }
  }
  if (ans.mastery?.length && plan.steps.some((s) => s.kind === 'mastery')) {
    const add = ans.mastery.filter((k) => !x.mastery.includes(k));
    x = { ...x, mastery: [...x.mastery, ...add] };
    picks['mastery'] = add;
  }
  // Spellcasting: the row's ability, the character's when it has none, the slots, the pact pool and the prepared count.
  // A stored value is replaced only while it still equals the table for the level before (or the player asked for the
  // table): a hand edit stays, and goes in kept.
  const kept: { key: LevelKey; table: unknown }[] = [];
  const use = (k: LevelKey) => ans.useTable?.includes(k);
  if (cat && cls) {
    const r0 = x.classes.find((y) => y.id === row)!;
    const ct = castTables(x, cls, r0, cat);
    if (ct?.ab && !r0.castAb && (ct.maxLvl > 0 || tableAt(x, ct.cantrips, r0.lvl) > 0 || cls.pact)) {
      x = { ...x, classes: x.classes.map((y) => (y.id === row ? { ...y, castAb: ct.ab } : y)) };
      if (x.castAb === 'none' && ct.ab !== 'str' && ct.ab !== 'dex' && ct.ab !== 'con') x = { ...x, castAb: ct.ab };
    }
    if (ct?.prepared) {
      const was = c.classes.find((y) => y.id === row)?.prep ?? 0, t0 = tableAt(x, ct.prepared, r0.lvl - 1), t1 = tableAt(x, ct.prepared, r0.lvl);
      const key: LevelKey = `row.${row}.prep`;
      if (was === t0 || use(key)) x = { ...x, classes: x.classes.map((y) => (y.id === row ? { ...y, prep: t1 } : y)) };
      else if (was !== t1) kept.push({ key, table: t1 });
    }
  }
  if (cat) {
    const s0 = slotsFor(c, cat), s1 = slotsFor(x, cat);
    if (same(c.slotMax, s0) || use('slotMax')) x = { ...x, slotMax: s1, slotUsed: x.slotUsed.map((n, i) => Math.min(n, s1[i])) };
    else if (!same(c.slotMax, s1)) kept.push({ key: 'slotMax', table: s1 });
    const p0 = pactFor(c, cat), p1 = pactFor(x, cat);
    if (c.pactMax === p0.max || use('pactMax')) x = { ...x, pactMax: p1.max };
    else if (c.pactMax !== p1.max) kept.push({ key: 'pactMax', table: p1.max });
    if (c.pactLvl === p0.lvl || use('pactLvl')) x = { ...x, pactLvl: p1.lvl };
    else if (c.pactLvl !== p1.lvl) kept.push({ key: 'pactLvl', table: p1.lvl });
    // Spells picked for the cantrip and prepare steps: tied to this class, with its ability; prepared ones prepared.
    const rr = x.classes.find((y) => y.id === row)!;
    for (const s of plan.steps.filter((y) => y.kind === 'cantrips' || y.kind === 'prepare')) {
      // An answer the step no longer offers (its subclass answer changed) is not applied.
      const offered = new Set(levelSpellOptions(cat, c, s).map((e) => e.id)), done: string[] = [];
      for (const id of ans.spells[s.key] ?? []) {
        if (!offered.has(id)) continue;
        done.push(id);
        const e = cat.byId.get(id);
        if (e?.kind !== 'spell' || hasSpell(x, e)) continue;
        const ids = new Set(x.spells.map((sp) => sp.id));
        x = addFromCatalog(x, cat, e, { picks: {}, counted: {}, links: {} });
        x = { ...x, spells: x.spells.map((sp) => (ids.has(sp.id) ? sp : { ...spellForRow(sp, rr), ...(sp.lvl > 0 ? { prep: true } : {}) })) };
      }
      if (done.length) picks[s.key] = done;
    }
  }
  // HP last, with the final CON (PHB p.42). Level 1 of the first class is the die's maximum; a new character starts at
  // full HP. Otherwise current HP rises by the change in the unfloored maximum, and only when above 0: a level never
  // revives (the book only raises the maximum; the sheet raises both so a level isn't gained at a deficit).
  const r = x.classes.find((y) => y.id === row)!;
  if (!first && !ans.hp) throw new Error('Hit points: choose the fixed value or type a roll');
  const hp: NonNullable<LevelRecord['hp']> = first ? { mode: 'max', val: r.hd, gain: 0 } : { mode: ans.hp!.mode, val: ans.hp!.val, gain: 0 };
  hp.gain = hpGain(hp.val, abilityMod(x, 'con'), c.conBase);
  x = { ...x, maxHp: x.maxHp + hp.gain, ...(x.origOn ? { origHp: x.origHp + hp.gain } : {}) };
  x = { ...x, hp: first ? maxHpOf(x) : c.hp > 0 ? x.hp + maxHpRaw(x) - maxHpRaw(c) : x.hp };
  x = { ...x, res: followMax(c, x) };
  const before = refsOf(c);
  const added = [...refsOf(x)].filter((ref) => !before.has(ref));
  const rec: LevelRecord = { n: totalLevel(x), cls: row, hp, added, picks, set: levelSet(c, x) };
  return { c: normalize({ ...x, levels: [...x.levels, rec] }), kept };
}

// ---- Undo ----

// The record undo takes: the last one, unless it is a baseline or the one that reached level 1 (the character would
// have no class).
const undoable = (c: Character): LevelRecord | null => { const rec = c.levels.at(-1); return rec && !rec.base && rec.n > 1 ? rec : null; };
const toRef = (s: string): Ref => { const i = s.indexOf(':'); return { kind: s.slice(0, i) as RefKind, id: s.slice(i + 1) }; };
const listOf = (kind: RefKind) => LISTS.find(([, k]) => k === kind)![0];
const entryOf = (c: Character, r: Ref) => (c[listOf(r.kind)] as { id: string; name: string }[]).find((x) => x.id === r.id);
function fieldOf(c: Character, key: LevelKey): unknown {
  const m = /^row\.(.+)\.(\w+)$/.exec(key);
  if (!m) return c[key as 'castAb'];
  return (c.classes.find((r) => r.id === m[1]) as Record<string, unknown> | undefined)?.[m[2]] ?? '';
}
// Writes a field back; '' for a row's optional castAb deletes the key.
function writeField(c: Character, key: LevelKey, v: unknown): Character {
  const m = /^row\.(.+)\.(\w+)$/.exec(key);
  if (!m) return { ...c, [key]: v };
  return { ...c, classes: c.classes.map((r) => (r.id !== m[1] ? r : m[2] === 'castAb' && v === '' ? withoutKeys(r, ['castAb']) : { ...r, [m[2]]: v })) };
}

// A swap the level made: the record pick 'swap:<owner feature id>/<choice id>' → [old catalog id, new, old entry id].
// The old option comes back only from the catalog, under the feature that owned the choice, and only while it asks no
// questions of its own; otherwise why it can't. One helper for the preview and the undo, so they never disagree.
function swapsOf(rec: LevelRecord) {
  return Object.entries(rec.picks).filter(([k, v]) => k.startsWith('swap:') && v.length === 3)
    .map(([k, [old, , oldId]]) => ({ owner: k.slice(5, k.lastIndexOf('/')), old, oldId }));
}
function canRestore(c: Character, cat: Catalog | null, sw: { owner: string; old: string }): { entry: Entry } | { lost: string } {
  const e = cat?.byId.get(sw.old);
  const name = e?.name ?? titled(sw.old.split('/').at(-1) ?? sw.old);
  if (!e) return { lost: name + ' can’t be restored: its catalog entry isn’t on this device' };
  if (!c.feats.some((f) => f.id === sw.owner)) return { lost: name + ' can’t be restored: the feature it came from is gone' };
  if (choicesOf(e).length) return { lost: name + ' can’t be restored: it now asks questions of its own' };
  if (!repeats(e) && c.feats.some((f) => f.cid === sw.old && f.from === 'feature:' + sw.owner)) return { lost: name + ' can’t be restored: it is on your sheet already' };
  return { entry: e };
}

// What undoing the last level removes (the entries it added that are still there, and what goes with them) and the
// fields it changed that were edited since (left as they are). lost: options a swap replaced that can't come back.
// Null when nothing can be undone.
export function undoPreview(c: Character, cat: Catalog | null = null): { summary: { goes: string[]; keep: string[] }; unrestored: LevelKey[]; lost: string[] } | null {
  const rec = undoable(c);
  if (!rec) return null;
  const goes: string[] = [], keep: string[] = [];
  let x = c;
  for (const r of rec.added.map(toRef)) {
    const e = entryOf(x, r);
    if (!e) continue;
    const sum = removalSummary(x, r);
    goes.push(e.name, ...sum.goes);
    keep.push(...sum.keep);
    x = removeRef(x, r);
  }
  const lost = swapsOf(rec).map((sw) => canRestore(x, cat, sw)).flatMap((r) => ('lost' in r ? [r.lost] : []));
  return { summary: { goes: [...new Set(goes)], keep: [...new Set(keep)] }, unrestored: rec.set.filter((e) => !same(fieldOf(c, e.key), e.now)).map((e) => e.key), lost };
}

// Takes the last level back: removes what it added (an entry already gone is skipped), restores each field
// still holding the level's value, takes off its HP, lowers the class level (a row at 0 goes, and spells tied to it
// lose the tie), clamps each Hit Dice pool (so the level's die comes back unspent when gained again), drops its
// Weapon Mastery picks, restores the options its swaps replaced (canRestore; with no catalog none), and pops the record.
export function undoLevel(c: Character, cat: Catalog | null = null): Character {
  const rec = undoable(c);
  if (!rec) return c;
  let x = c;
  for (const r of rec.added.map(toRef)) if (entryOf(x, r)) x = removeRef(x, r);
  for (const e of rec.set) if (same(fieldOf(x, e.key), e.now)) x = writeField(x, e.key, e.was);
  const gain = rec.hp?.gain ?? 0;
  x = { ...x, maxHp: x.maxHp - gain, ...(x.origOn ? { origHp: x.origHp - gain } : {}) };
  const row = x.classes.find((r) => r.id === rec.cls);
  if (row) {
    x = row.lvl > 1
      ? { ...x, classes: x.classes.map((r) => (r === row ? { ...r, lvl: r.lvl - 1 } : r)) }
      : { ...x, classes: x.classes.filter((r) => r !== row), spells: x.spells.map((sp) => (sp.cls === row.id ? withoutKeys(sp, ['cls']) : sp)) };
  }
  // The replaced options come back with their old entry id and source, so the level that first added one still removes it.
  for (const sw of swapsOf(rec)) {
    const r = canRestore(x, cat, sw);
    if ('entry' in r) try { x = addFromCatalog(x, cat!, r.entry, { ...buildChoices(cat!, x, r.entry, {}, {}, { noLinks: true }), from: 'feature:' + sw.owner }, sw.oldId); } catch { /* lost, as the preview says */ }
  }
  // Current HP falls by the drop in the unfloored maximum, taken now; it stays above 0 when it was (normalize clamps).
  const drop = maxHpRaw(c) - maxHpRaw(x);
  const hp = c.hp > 0 ? Math.max(1, c.hp - drop) : c.hp;
  const pool = (d: Die) => x.classes.filter((r) => r.hd === d).reduce((t, r) => t + r.lvl, 0);
  const hdUsed = Object.fromEntries(Object.entries(x.hdUsed).map(([d, n]) => [d, Math.min(n ?? 0, pool(Number(d) as Die))]).filter(([d, n]) => n || pool(Number(d) as Die)));
  const gone = rec.picks['mastery'] ?? [];
  return normalize({ ...x, res: followMax(c, x), hp, hdUsed, mastery: x.mastery.filter((k) => !gone.includes(k)), levels: x.levels.slice(0, -1) });
}
