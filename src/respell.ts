// Replacing known spells on a level-up: the rows of the Replace spells step, what each offers, and why an answer can't
// stand. Which class, feature or feat may replace what is catalog data (replaces, replaceOn). Applying the
// answers and undoing them. Pure. Imports nothing from levelup.ts, which adds the step around these functions.
import { addFromCatalog, addWithSpells, choicesOf, hasSpell, poolOptions, spellFromEntry, titled } from './catalog/copy';
import { entriesOf, type Catalog } from './catalog/merge';
import type { ChoiceSpec, Entry, FeatureEntry, GrantSpec, SpellEntry } from './catalog/schema';
import { linkOf, sourceOf } from './links';
import { addGrants, castingRows, isPreparedFor, newId, normName, ownFreeCasts, prepLimitOf, preparedCount, removeChip, removeRef, withoutKeys } from './logic';
import type { Character, ClassRow, Feature, Respell, Spell } from './types';

export type RespellAnswers = Record<string, { out: string; in: string }>;   // row key → catalog ids; absent = Keep all; in '' = not chosen yet
export interface RespellRow {
  key: string;            // 'class:<class id>/spell', 'class:<class id>/cantrip', 'feature:<entry id>#<copy, from 1>' (a class feature: always 1)
  title: string;          // 'Bard spell', 'Eldritch Knight cantrip', or the feature's name on the sheet
  out: string[];          // entry ids (Spell.id) offered under Replace
  row?: string;           // a class row: the ClassRow id
  lists?: string[]; maxLvl?: number;            // a class row: the lists of With; the highest level, 0 for cantrips
  entry?: string;         // a feature row: the feature's catalog id
  pools?: { choice: string; pool: string }[];   // a feature row: its replaceOn choices, the spell list filled in
}
export interface RespellCtx {
  row: ClassRow; replaces: string; who: string; maxLvl: number;
  listsOf: (rowId: string, cantrip: boolean) => string[];   // the class lists of any class row
}
// What this level's other steps do, as catalog ids. given: spells they grant or link. named: cantrips an option picked now names.
export interface LevelGives { given: Set<string>; named: Set<string> }

const spellOf = (cat: Catalog, id: string | undefined) => { const e = id ? cat.byId.get(id) : undefined; return e?.kind === 'spell' ? (e as SpellEntry) : undefined; };
const onLists = (e: SpellEntry, lists: string[]) => e.classes.split(',').some((k) => lists.includes(k));
const entryOf = (cat: Catalog, f: Feature | undefined): Entry | undefined => (f?.cid ? cat.byId.get(f.cid) : undefined);
// Sources named by hand that are no class: such a spell isn't the class's own.
const HAND_SOURCES = ['feat', 'species', 'background', 'item'];

// ---- A feature's pools ----

// The lists a feat's list choice stands for on the sheet: the one in the feature's name ("Magic Initiate (Cleric)"), or,
// when the name was edited, those that hold all of its spells. None: the list can't be told.
function listsIn(cat: Catalog, x: Character, f: Feature, list: ChoiceSpec): string[] {
  const all = poolOptions(cat, x, list.pool!, {}), label = /\(([^()]*)\)\s*$/.exec(f.name)?.[1];
  const named = all.find((o) => label !== undefined && normName(o.label) === normName(label));
  if (named) return [named.value];
  const spells = x.spells.filter((sp) => sp.from === linkOf('feature', f.id)).flatMap((sp) => spellOf(cat, sp.cid) ?? []);
  return spells.length ? all.map((o) => o.value).filter((v) => spells.every((e) => onLists(e, [v]))) : [];
}
const listChoice = (e: Entry) => choicesOf(e).find((ch) => ch.pool?.startsWith('list:'));
// A choice's pool with its spell list filled in; undefined when the list can't be told.
function filledPool(cat: Catalog, x: Character, f: Feature, ch: ChoiceSpec): string | undefined {
  const pool = ch.pool!;
  const of = ch.listOf ? x.feats.filter((y) => y.cid === ch.listOf) : pool.includes('$') ? [f] : null;
  if (!of) return pool;
  const lists = [...new Set(of.flatMap((y) => { const own = entryOf(cat, y), l = own && listChoice(own); return l ? listsIn(cat, x, y, l) : []; }))];
  return lists.length ? pool.replace(/\blist=[^;]+/, 'list=' + lists.join('|')) : undefined;
}
// The choice a feature's spell sits in: the first whose spell levels fit. Its list isn't read, because a cantrip
// replaced in the class's row stays tied to the feature without being on the feature's lists.
const poolFor = (cat: Catalog, x: Character, pools: NonNullable<RespellRow['pools']>, e: SpellEntry) =>
  pools.find((p) => poolOptions(cat, x, 'spell:' + p.pool.slice('spell:'.length).split(';').filter((t) => t.startsWith('lvl')).join(';'), {}).some((o) => o.value === e.id));

// ---- The rows ----

// The rows of a level: the class's spell and cantrip, then one per class feature and per copy of a feat. A class feature
// gained at several levels replaces one spell in all (Mystic Arcanum, SRD 5.2.1). x: the raised character without this
// level's additions; short: the slug of the class that gains the level; ctx: null when that class replaces nothing, or
// its Spellcasting comes on this level.
export function respellRows(cat: Catalog, x: Character, short: string, gives: LevelGives, ctx: RespellCtx | null): RespellRow[] {
  const out: RespellRow[] = [];
  // Simplification: a cantrip that another option names (Agonizing Blast) can't be replaced, whatever its source,
  // because the option's bonus would silently stop.
  const named = new Set([...gives.named, ...x.grants.flatMap((g) => (g.kind === 'dmgBonus' && g.spell ? [g.spell] : []))]);
  if (ctx) for (const kind of ['spell', 'cantrip'].filter((y) => ctx.replaces.split(',').includes(y))) {
    const cantrip = kind === 'cantrip', { row } = ctx, lists = ctx.listsOf(row.id, cantrip);
    const casting = castingRows(x);
    // An untied spell belongs to each class that has it on its lists; on no casting class's list, to the first one.
    const belongs = (sp: Spell, e: SpellEntry) => (sp.cls ? sp.cls === row.id
      : onLists(e, lists) || (casting[0]?.id === row.id && !casting.some((r) => onLists(e, ctx.listsOf(r.id, cantrip)))));
    // "One of your cantrips" (SRD 5.2.1, Bard, Cleric, Druid) also covers a cantrip of a classCantrip choice of the class.
    // Simplification: a cantrip from any other source (Magic Initiate, a species) is left out, though the wording covers it.
    const classCantrip = (sp: Spell) => {
      const e = cantrip && !sp.linked ? entryOf(cat, x.feats.find((f) => linkOf('feature', f.id) === sp.from)) : undefined;
      return e?.kind === 'feature' && e.cls === short && choicesOf(e).some((ch) => ch.classCantrip);
    };
    // The class's own: not always prepared, no source. So a class spell a feature links is only in the feature's row
    // (simplification), and the Witch's Arcane Inclination and Arcane Student spells don't count among her Spells Known
    // (the app's reading, bHB, 01-witch.md, Spells Known).
    const own = (sp: Spell, e: SpellEntry) => !sp.always && !sp.from && !HAND_SOURCES.includes(sp.srcKind ?? '') && !gives.given.has(e.id) && belongs(sp, e);
    const ids = x.spells.filter((sp) => {
      const e = spellOf(cat, sp.cid);
      return !!e && (e.lvl === 0) === cantrip && !named.has(e.id) && (classCantrip(sp) || own(sp, e));
    }).map((sp) => sp.id);
    out.push({ key: `class:${row.clsId}/${kind}`, title: `${ctx.who} ${kind}`, out: ids, row: row.id, lists, maxLvl: cantrip ? 0 : ctx.maxLvl });
  }
  const copies = new Map<string, number>();
  for (const f of x.feats) {
    const e = entryOf(cat, f);
    if (!e) continue;
    const n = (copies.get(e.id) ?? 0) + 1;
    copies.set(e.id, n);
    const pools = choicesOf(e).filter((ch) => ch.replaceOn === 'level' || (ch.replaceOn === 'class' && (e as FeatureEntry).cls === short))
      .flatMap((ch) => { const pool = filledPool(cat, x, f, ch); return pool ? [{ choice: ch.id, pool }] : []; });
    if (!pools.length) continue;
    const ids = x.spells.filter((sp) => {
      const s = sp.from === linkOf('feature', f.id) ? spellOf(cat, sp.cid) : undefined;
      return !!s && !named.has(s.id) && !!poolFor(cat, x, pools, s);
    }).map((sp) => sp.id);
    const key = `feature:${e.id}#${e.kind === 'feature' ? 1 : n}`, same = out.find((r) => r.key === key);
    if (same) same.out.push(...ids);
    else out.push({ key, title: f.name, out: ids, entry: e.id, pools });
  }
  return out.filter((r) => r.out.some((id) => insteadOf(cat, x, r, x.spells.find((sp) => sp.id === id)!).length > 0));
}

// What can take a spell's place in a row: the row's lists or the pool of the spell's choice, without the spells on the
// sheet. A pool that names exact levels keeps the old spell's (Magic Initiate, PHB p.201; Mystic Arcanum, PHB p.155).
function insteadOf(cat: Catalog, x: Character, row: RespellRow, old: Spell | undefined): SpellEntry[] {
  if (row.lists) return entriesOf(cat, 'spell').filter((e) => onLists(e, row.lists!) && (row.maxLvl === 0 ? e.lvl === 0 : e.lvl >= 1 && e.lvl <= row.maxLvl!) && !hasSpell(x, e));
  const was = spellOf(cat, old?.cid), at = was && poolFor(cat, x, row.pools ?? [], was);
  if (!at) return [];
  const exact = /(^|[:;])lvl=/.test(at.pool);
  return poolOptions(cat, x, at.pool, {}).filter((o) => !o.taken).map((o) => o.entry as SpellEntry).filter((e) => !exact || e.lvl === was.lvl);
}

// The sheet's entry a row's answer replaces.
export const respellOld = (x: Character, row: RespellRow, ans: RespellAnswers): Spell | undefined => x.spells.find((sp) => row.out.includes(sp.id) && sp.cid === ans[row.key]?.out);

// What a row offers. out: its spells, without those another row's answer replaces, by name. in: what can take the place of
// the answered `out` (a class row's list is the same for every spell of it).
export function respellOptions(cat: Catalog, x: Character, rows: RespellRow[], row: RespellRow, ans: RespellAnswers): { out: Spell[]; in: SpellEntry[] } {
  const gone = new Set(rows.flatMap((r) => (r.key !== row.key && ans[r.key]?.out ? respellOld(x, r, ans)?.id ?? [] : [])));
  return {
    out: x.spells.filter((sp) => row.out.includes(sp.id) && !gone.has(sp.id)).sort((a, b) => a.name.localeCompare(b.name)),
    in: insteadOf(cat, x, row, respellOld(x, row, ans)).filter((e) => e.id !== ans[row.key]?.out)
  };
}

// ---- Applying a replacement and taking it back ----

const freeName = (spell: string) => spell + ' (free cast)';
// The place of a spell, which the one that replaces it takes over.
const PLACE = ['cls', 'castAb', 'prep', 'always', 'srcKind', 'srcName'] as const;
const placeOf = (x: Pick<Spell, (typeof PLACE)[number]>) => Object.fromEntries(PLACE.flatMap((k) => (x[k] === undefined ? [] : [[k, x[k]]]))) as Partial<Pick<Spell, (typeof PLACE)[number]>>;
const inPlace = (c: Character, id: string, place: Partial<Spell>): Character => ({ ...c, spells: c.spells.map((sp) => (sp.id === id ? { ...withoutKeys(sp, [...PLACE]), ...place } : sp)) });
const pointFree = (c: Character, free: Respell['free'], casts: string, name: string): Character =>
  (free ? { ...c, res: c.res.map((r) => (r.id === free.id ? { ...r, casts, name } : r)) } : c);

// Replaces the spells the answers name, each new one in the old one's place: its class, ability, source and prepared
// state. An untied spell's replacement is tied to the class that gains the level, with the spell's own ability or the
// class's. Only what the rows offer is applied. x: the character with the level's other additions.
export function applyRespells(x: Character, cat: Catalog, rows: RespellRow[], ans: RespellAnswers): { c: Character; done: Respell[] } {
  const todo = rows.flatMap((row) => {
    const a = ans[row.key];
    if (!a?.out || !a.in) return [];
    const o = respellOptions(cat, x, rows, row, ans), old = o.out.find((sp) => sp.cid === a.out), into = o.in.find((e) => e.id === a.in);
    return old && into ? [{ row, old, into }] : [];
  });
  const done: Respell[] = [];
  let c = x;
  for (const { row, old, into } of todo) {
    if (done.some((d) => d.new === into.id)) continue;
    const res = old.from ? c.res.find((r) => r.from === old.from && r.casts === old.id) : undefined;
    const free = res && { id: res.id, name: res.name }, id = newId();
    const rec: Respell = { old: old.cid!, new: into.id, oldId: old.id, ...(old.from ? { from: old.from } : {}), ...(old.linked ? {} : { was: old }), ...(free ? { free } : {}) };
    if (old.linked) {
      // What the feature's grant for this choice promises; its ability is the one it gave the linked spell.
      const e = cat.byId.get(row.entry!)!, choice = poolFor(cat, c, row.pools!, cat.byId.get(old.cid!) as SpellEntry)!.choice;
      const g = 'grants' in e ? e.grants?.find((y): y is GrantSpec => y.kind === 'spell' && y.spell === '$' + choice) : undefined;
      const gives = { ...(g?.always ? { always: true } : {}), ...(g?.castAb && old.castAb ? { castAb: old.castAb } : {}) };
      c = removeChip(c, { kind: 'spell', id: old.id });
      const had = new Set(c.spells.map((sp) => sp.id));
      c = addWithSpells(c, cat, old.from!, [{ spec: { id: 'pick', kind: 'spell', name: into.name, spell: into.id, ...gives }, spell: spellFromEntry(into) }]);
      c = pointFree(c, free, c.spells.find((sp) => !had.has(sp.id))!.id, freeName(into.name));
      done.push({ ...rec, linked: true, ...gives });
      continue;
    }
    const [own] = ownFreeCasts(c, old.id), at = c.spells.findIndex((sp) => sp.id === old.id);
    const cls = !old.cls && !old.from ? c.classes.find((r) => r.id === row.row) : undefined, castAb = old.castAb ?? cls?.castAb;
    c = removeRef(c, { kind: 'spell', id: old.id });
    c = addFromCatalog(c, cat, into, { picks: {}, counted: {}, links: {}, ...(old.from ? { from: old.from } : {}) }, id);
    c = inPlace(c, id, { ...placeOf(old), ...(cls ? { cls: cls.id, ...(castAb ? { castAb } : {}) } : {}) });
    const added = c.spells.find((sp) => sp.id === id)!, rest = c.spells.filter((sp) => sp.id !== id);
    c = pointFree({ ...c, spells: [...rest.slice(0, at), added, ...rest.slice(at)] }, free, id, freeName(into.name));
    done.push({ ...rec,
      ...(own ? { own: { name: own.name, count: own.count, ...(own.max !== undefined ? { max: own.max } : {}), ...(own.maxV !== undefined ? { maxV: own.maxV } : {}), recharge: own.recharge ?? 'none' } } : {}) });
  }
  return { c, done };
}

// Brings the replaced spells back once the level's additions are gone; lost: why one can't be. A spell that had only
// lost its link is linked again, which needs no catalog.
export function undoRespells(x: Character, cat: Catalog | null, list: Respell[]): { c: Character; lost: string[] } {
  const lost: string[] = [];
  let c = x;
  for (const r of list) {
    const e = cat ? spellOf(cat, r.old) : undefined, here = c.spells.find((sp) => sp.id === r.oldId);
    const no = (why: string) => lost.push(`${e?.name ?? (r.linked && here?.name) ?? titled(r.old.split('/').at(-1) ?? r.old)} can’t be ${r.linked ? 'linked again' : 'restored'}: ${why}`);
    if (!r.linked && !e) { no('its catalog entry isn’t on this device'); continue; }
    if (r.from && !sourceOf(c, r.from)) { no('the feature it came from is gone'); continue; }
    if (r.linked) {
      if (!here) { no('it isn’t on your sheet'); continue; }
      if (here.from) { no('another feature gives it now'); continue; }
      c = addGrants(c, r.from!, [{ link: r.oldId, spec: { id: 'pick', kind: 'spell', name: here.name, spell: r.old, ...(r.always ? { always: true } : {}), ...(r.castAb ? { castAb: r.castAb } : {}) } }]);
    } else {
      // A copy of its own from another feature was there before the level, so only the player's own copy is in the way.
      if (here || c.spells.some((sp) => sp.cid === r.old && (!sp.from || sp.from === r.from))) { no('it is on your sheet already'); continue; }
      c = addFromCatalog(c, cat!, e!, { picks: {}, counted: {}, links: {}, ...(r.from ? { from: r.from } : {}) }, r.oldId);
      // The catalog gives what comes with the spell (its effects); the spell itself is as the player had it.
      const was = r.was && (c.classes.some((y) => y.id === r.was!.cls) ? r.was : withoutKeys(r.was, ['cls']));
      if (was) c = { ...c, spells: c.spells.map((sp) => (sp.id === r.oldId ? was : sp)) };
      if (r.own) c = { ...c, res: [...c.res, { id: newId(), ...r.own, casts: r.oldId, from: linkOf('spell', r.oldId), srcKind: 'spell' }] };
    }
    if (r.free) c = pointFree(c, r.free, r.oldId, r.free.name);
  }
  return { c, lost };
}

// The Summary's lines for the level just applied: each replacement, a free cast that went with the old spell, and an
// unlinked spell that counts again and puts its class over its number. The app unprepares nothing: the player chooses.
export function respellNotes(before: Character, after: Character): string[] {
  return (after.levels.at(-1)?.respells ?? []).flatMap((r) => {
    const old = before.spells.find((sp) => sp.id === r.oldId)?.name ?? r.old, now = after.spells.find((sp) => sp.cid === r.new)?.name ?? r.new;
    const kept = r.linked && after.usePrep ? after.spells.find((sp) => sp.id === r.oldId) : undefined;
    const over = kept ? after.classes.flatMap((row) => {
      const n = preparedCount(after, row), { limit } = prepLimitOf(after, row);
      return isPreparedFor(after, kept, row.id) && limit && n > limit ? [`${old} counts as prepared again: ${n} of ${limit}`] : [];
    }) : [];
    return [`${old} → ${now}`, ...(r.own ? [`${r.own.name} goes with ${old}`] : []), ...over];
  });
}
