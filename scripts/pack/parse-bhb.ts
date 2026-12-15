// Bolo: HomeBrew (bHB) markdown in reference/bolo-homebrew/ → catalog entries with src 'bhb', built into the same pack as
// the PHB. The homebrew has no pages, so citations name the file and heading: (bHB, 07-origins.md, Carcosian). Grants and
// the fields the text doesn't state come from the reference/authored/bhb-*.json overlays.
import { catalogId, CLASS_SLUGS, DAMAGE_TYPES, slug, type BackgroundEntry, type ChoiceSpec, type Entry, type FeatEntry, type GrantSpec, type ItemEntry, type SpeciesEntry, type SpellEntry, type TraitEntry } from '../../src/catalog/schema.ts';
import { ab, blocks, clean, fields, named, plain, type Block } from './parse.ts';
import { castTime, DAMAGE_ANY_CASE, join, upper } from './parse-tce.ts';

// An entry heading and the deeper headings under it, up to the next heading of its depth or less.
interface Group { b: Block; subs: Block[] }
function groups(all: Block[], depth: number): Group[] {
  const out: Group[] = [];
  for (const b of all) {
    if (b.depth === depth) out.push({ b, subs: [] });
    else if (b.depth > depth) out[out.length - 1]?.subs.push(b);
  }
  return out;
}
// A sub-heading belongs to the entry above it: its title, then its text.
const subText = (subs: Block[]) => subs.flatMap((x) => [x.title, ...plain(x.lines)]);
const FIELD = /^- \*\*.+?:\*\*/;
const textOf = (lines: string[]) => plain(lines.filter((l) => !FIELD.test(l)));

// ---- Spells (bHB, 05-spells.md) ----

const SPELL_FIELDS = ['Level/School', 'Classes', 'Casting Time', 'Range', 'Components', 'Duration'];
const HIGHER = /^\*\*At Higher Levels\.\*\* ?(.*)$/;
// A class the app has, by slug. The Witch class comes with its own book step, and its spellList adds itself to the spell.
function classesOf(list: string): string {
  const out = list.split(/,\s*/).filter(Boolean).flatMap((name) => {
    const s = slug(name);
    if (s === 'witch') return [];
    if (!CLASS_SLUGS.includes(s)) throw new Error(`unknown class ${name}`);
    return [s];
  });
  if (!out.length) throw new Error('no class');
  return out.join(',');
}
export function parseBhbSpellsMd(md: string): SpellEntry[] {
  return groups(blocks(md), 2).map(({ b, subs }) => named(b, () => {
    const f = fields(b.lines), missing = SPELL_FIELDS.find((k) => f[k] === undefined);
    if (missing) throw new Error(`no ${missing}`);
    const ls = /^(\d) (\w+)$/.exec(f['Level/School']);
    if (!ls) throw new Error(`bad Level/School ${JSON.stringify(f['Level/School'])}`);
    const hi = b.lines.map((l) => HIGHER.exec(l.trim())?.[1]).find((x) => x !== undefined);
    const text = [...textOf(b.lines.filter((l) => !HIGHER.test(l.trim()))), ...subText(subs)];
    const dmg = DAMAGE_ANY_CASE.exec(text.join('\n'));
    const e: SpellEntry = {
      id: catalogId('spell', b.title), kind: 'spell', name: b.title, src: 'bhb', desc: join(text),
      lvl: Number(ls[1]), school: upper(ls[2]), classes: classesOf(f.Classes), time: castTime(f['Casting Time']),
      range: f.Range, comp: f.Components, dur: f.Duration, conc: /^Concentration/.test(f.Duration), ritual: false, fx: dmg ? 'damage' : 'other'
    };
    if (f['Saving Throw'] !== undefined) {
      const save = ab(f['Saving Throw']);
      if (!save) throw new Error(`bad Saving Throw ${JSON.stringify(f['Saving Throw'])}`);
      e.save = save;
    }
    if (dmg) {
      e.dice = dmg[1].replace(/ /g, '');
      e.dtype = DAMAGE_TYPES.find((t) => t.toLowerCase() === dmg[2].toLowerCase());
    }
    if (hi) e.higher = clean(hi);
    return e;
  }));
}

// ---- Magic items (bHB, 06-magic-items.md) ----

// The curse flag writes nothing: the item schema has no curse field, and the curse stays in the description.
const ITEM_TYPE = /^\*Wondrous item, (Common|Uncommon|Rare|Very Rare|Legendary|Artifact)(, requires attunement)?(, cursed)?\* \(tier: \w+\)$/;
export function parseBhbItemsMd(md: string): ItemEntry[] {
  return groups(blocks(md), 2).map(({ b, subs }) => named(b, () => {
    const lines = b.lines.filter((l) => l.trim()), type = ITEM_TYPE.exec(lines[0]?.trim() ?? '');
    if (!type) throw new Error(`bad type line ${JSON.stringify(lines[0])}`);
    return {
      id: catalogId('item', b.title), kind: 'item', name: b.title, src: 'bhb', desc: join([...plain(lines.slice(1)), ...subText(subs)]),
      cat: 'magic', rarity: type[1], ...(type[2] ? { attune: true } : {})
    } satisfies ItemEntry;
  }));
}

// ---- Species, background and feat (bHB, 07-origins.md) ----

const SIZES = ['tiny', 'small', 'medium', 'large'];
function species({ b, subs }: Group): Entry[] {
  const f = fields(b.lines);
  for (const k of ['Size', 'Creature type', 'Speed']) if (f[k] === undefined) throw new Error(`no ${k}`);
  const name = b.title, sp = slug(name);
  const e: SpeciesEntry = {
    id: catalogId('species', name), kind: 'species', name, src: 'bhb',
    sizes: SIZES.filter((z) => new RegExp(`\\b${z}\\b`, 'i').test(f.Size)).join(','), speed: Number(/(\d+)/.exec(f.Speed)![1]),
    desc: join([`Creature type: ${f['Creature type']}`, `Size: ${f.Size}`, `Speed: ${f.Speed}`])
  };
  // Each '####' under a species is a trait.
  const traits = subs.map((t): TraitEntry => ({ id: catalogId('trait', t.title, [name]), kind: 'trait', name: t.title, src: 'bhb', species: sp, lvl: 1, desc: join(plain(t.lines)), grants: [] }));
  return [e, ...traits];
}
// The feat and the equipment are the overlay's: the homebrew states neither. Suggested Characteristics is left out.
function background({ b, subs }: Group): BackgroundEntry {
  return {
    id: catalogId('background', b.title), kind: 'background', name: b.title, src: 'bhb',
    desc: join([...b.lines.filter((l) => FIELD.test(l)).map(clean), ...plain(b.lines.filter((l) => !FIELD.test(l))), ...subText(subs.filter((x) => x.title !== 'Suggested Characteristics'))]),
    feat: '', equip: '', grants: []
  };
}
const FEAT_CAT: Record<string, FeatEntry['cat']> = { 'Epic Boon': 'boon' };
function prereqTerm(t: string): string {
  const lvl = /^level (\d+)$/.exec(t);
  if (lvl) return `lvl>=${lvl[1]}`;
  if (t === 'the ability to cast a spell') return 'feature=spellcasting|pact-magic';
  throw new Error(`unknown prerequisite "${t}"`);
}
// "one of Strength, …, Charisma (maximum 30)" → a choice of one +1, as the PHB's Epic Boons.
function increase(text: string): ChoiceSpec {
  const m = /^one of (.+) \(maximum (\d+)\)$/.exec(text);
  const abs = m ? m[1].split(', ').map((n) => ab(n)) : [];
  if (!m || !abs.length || abs.some((a) => !a)) throw new Error(`unknown Ability Score Increase "${text}"`);
  const options = abs.map((a, i): GrantSpec => ({ id: 'o' + (i + 1), kind: 'abil', name: `${a!.toUpperCase()} +1`, ab: a, val: '1', cap: Number(m[2]) as GrantSpec['cap'] }));
  return { kind: 'choice', id: 'c1', name: 'Ability Score Increase', pick: 1, options };
}
function feat({ b, subs }: Group): FeatEntry {
  const f = fields(b.lines), cat = FEAT_CAT[f.Category];
  if (!cat) throw new Error(`unknown category ${JSON.stringify(f.Category)}`);
  const asi = f['Ability Score Increase'];
  return {
    id: catalogId('feat', b.title), kind: 'feat', name: b.title, src: 'bhb', cat,
    ...(f.Prerequisite ? { prereq: f.Prerequisite.split(', ').map(prereqTerm).join(';') } : {}),
    desc: join([asi && `Ability Score Increase: ${asi}`, ...textOf(b.lines), ...subText(subs)]), grants: asi ? [increase(asi)] : []
  };
}
const GROUPS: Record<string, (g: Group) => Entry | Entry[]> = { Species: species, Background: background, Feat: feat };
export function parseBhbOriginsMd(md: string): Entry[] {
  const all = blocks(md), out: Entry[] = [];
  all.forEach((g, i) => {
    if (g.depth !== 2) return;
    const read = GROUPS[g.title];
    if (!read) throw new Error(`unknown group ${g.title}`);
    const z = all.findIndex((x, k) => k > i && x.depth <= 2);
    for (const e of groups(all.slice(i + 1, z < 0 ? all.length : z), 3)) out.push(...[named(e.b, () => read(e))].flat());
  });
  return out;
}

// ---- The whole book ----

// The app's readings of what the homebrew leaves open, appended as a last line "Derived: …" (entry id → text).
export const DERIVED: Record<string, string> = {
  'spell/bloodmoon-beam': 'the damage increases by 1d6 for each slot level above 3rd.',
  'trait/carcosian/spells-of-the-black-stars': 'the spellcasting ability is Intelligence, Wisdom or Charisma, picked when the species is added.',
  'background/islander': 'ability scores from all six, +2 to one and +1 to another or +1 to three; agree the abilities with your GM. '
    + 'Origin feat: Tough. Equipment B: 50 GP.'
};
export function parseBhbMd(spells: string, items: string, origins: string, derived: Record<string, string> = DERIVED): Entry[] {
  return [...parseBhbSpellsMd(spells), ...parseBhbItemsMd(items), ...parseBhbOriginsMd(origins)]
    .map((e) => (derived[e.id] ? { ...e, desc: join([e.desc, `Derived: ${derived[e.id]}`]) } : e));
}
// Every DERIVED row names an entry. The build runs it on the real files (the fixtures have none of these ids).
export function checkDerived(entries: Entry[]): void {
  const ids = new Set(entries.map((e) => e.id)), unused = Object.keys(DERIVED).filter((k) => !ids.has(k));
  if (unused.length) throw new Error(`DERIVED with no entry: ${unused.join(', ')}`);
}
