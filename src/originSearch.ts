// Finding a background or a species in the creator, and a feat on a level: text search and the ability filter. Pure.
import { choicesOf, optionGroups } from './catalog/copy';
import { entriesOf, type Catalog } from './catalog/merge';
import type { BackgroundEntry, FeatEntry, GrantSpec, SpeciesEntry } from './catalog/schema';
import { normName } from './logic';
import type { Ability } from './types';

// Each text on its own, so a match never spans two of them.
const finds = (texts: string[], query: string) => { const q = normName(query); return texts.some((t) => normName(t).includes(q)); };

// The names of a background's skills and tools, from its `prof` grants and tool choices.
export function backgroundProfs(e: BackgroundEntry): { skills: string[]; tools: string[] } {
  const grants = e.grants ?? [];
  const profs = (cat: string) => grants.filter((g): g is GrantSpec => g.kind === 'prof' && g.cat === cat).map((g) => g.name);
  return { skills: profs('skill'), tools: profs('tool').concat(grants.filter((g) => g.kind === 'choice' && g.pool?.startsWith('tool:')).map((g) => g.name)) };
}

// The abilities a background can raise.
export const backgroundAbilities = (e: BackgroundEntry): Ability[] =>
  [...new Set((choicesOf(e).find((ch) => ch.id === 'abil')?.options ?? []).flatMap((o) => (o.ab ? [o.ab as Ability] : [])))];

// abs: the background must offer all of them.
export function backgroundMatches(cat: Catalog, e: BackgroundEntry, query: string, abs: Ability[]): boolean {
  const offered = backgroundAbilities(e), { skills, tools } = backgroundProfs(e);
  return abs.every((k) => offered.includes(k)) && finds([e.name, e.desc, cat.byId.get(e.feat.split(':')[0])?.name ?? '', ...skills, ...tools], query);
}

// The abilities a feat can raise. An increase is a grant of its own, an option of a choice, or takes its ability from a
// choice of the feat ('$<choice id>'). An ability used only for the feat's spells raises nothing.
export function featAbilities(e: FeatEntry): Ability[] {
  const pools = new Map(choicesOf(e).map((ch) => ['$' + ch.id, ch.pool?.startsWith('ability:') ? ch.pool.slice(8).split('|') : []]));
  const ups = (e.grants ?? []).flatMap((g) => (g.kind === 'choice' ? g.options ?? [] : [g])).filter((g) => g.kind === 'abil');
  return [...new Set(ups.flatMap((g) => pools.get(g.ab ?? '') ?? (g.ab ? [g.ab] : [])))] as Ability[];
}

// abs: the feat must offer all of them.
export function featMatches(e: FeatEntry, query: string, abs: Ability[]): boolean {
  const offered = featAbilities(e);
  return abs.every((k) => offered.includes(k)) && finds([e.name, e.desc], query);
}

// A species by its traits' names and texts and the names of the options in them (a lineage). Not an option's own text.
export function speciesMatches(cat: Catalog, e: SpeciesEntry, query: string): boolean {
  const traits = entriesOf(cat, 'trait').filter((t) => 'species/' + t.species === e.id);
  return finds([e.name, ...traits.flatMap((t) => (t.of ? [t.name] : [t.name, t.desc, ...choicesOf(t).flatMap((ch) => optionGroups(ch).map((g) => g.label))]))], query);
}

// The entries that fit; a picked one that doesn't comes first, so a filter never hides the pick.
export function withPicked<T extends { id: string }>(all: T[], fits: (e: T) => boolean, picked?: string): T[] {
  const fit = all.filter(fits), sel = all.find((e) => e.id === picked);
  return sel && !fit.includes(sel) ? [sel, ...fit] : fit;
}
