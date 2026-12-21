// Bolo: HomeBrew (bHB) markdown in reference/bolo-homebrew/ → catalog entries with src 'bhb', built into the same pack as
// the PHB: spells, magic items, origins, the subclasses of the PHB's classes, and the Witch
// with its Covens and its Charms and Curses. The homebrew has no pages, so citations name the file and heading: (bHB, 07-origins.md, Carcosian). Grants and
// the fields the text doesn't state come from the reference/authored/bhb-*.json overlays.
import { catalogId, CLASS_SLUGS, DAMAGE_TYPES, slug, type BackgroundEntry, type ChoiceSpec, type ClassEntry, type Entry, type FeatEntry, type FeatureEntry, type GrantSpec, type ItemEntry, type SpeciesEntry, type SpellEntry, type SubclassEntry, type TraitEntry } from '../../src/catalog/schema.ts';
import { skillKey } from '../lib/skills.ts';
import { toolsOf } from '../srd/classes.ts';
import { ab, blocks, clean, fields, named, plain, table, under, type Block } from './parse.ts';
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
// The classes by slug, each one the app has.
function classesOf(list: string): string {
  const out = list.split(/,\s*/).filter(Boolean).map((name) => {
    const s = slug(name);
    if (!CLASS_SLUGS.includes(s)) throw new Error(`unknown class ${name}`);
    return s;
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

// ---- Subclasses (bHB, 04-other-subclasses.md, 02-witch-covens.md) ----

// "On this sheet: …" lines for what the sheet doesn't track, hexes included (feature id without 'feature/' → text).
export const SHEET_NOTES: Record<string, string> = {
  'monk/warrior-of-the-islands/battle-meditation': 'spend its Focus Point by hand.',
  'monk/warrior-of-the-islands/gift-of-the-islands': 'the Speed ignores this armor rule.',
  'monk/warrior-of-the-islands/know-your-armor': 'any armor counts, proficient or not.',
  'monk/warrior-of-the-islands/deflection': 'any armor counts, proficient or not.',
  'monk/warrior-of-the-islands/not-a-burden': 'add the Light armor Speed by hand.',
  'monk/warrior-of-the-islands/all-pieces-of-self': 'goes with Battle Meditation; roll by hand.',
  'monk/warrior-of-the-islands/ghost-in-the-shell': 'any armor counts, proficient or not.',
  'cleric/wind-of-change/heart-of-the-storm': 'the d8 is on Guiding Breeze.',
  'cleric/wind-of-change/eye-of-the-hurricane': 'the d10 is on Guiding Breeze.',
  'warlock/shadow-patron/shadow-spells': 'Destructive Wave is Necrotic only.',
  'warlock/shadow-patron/shadow-lingers': 'switch on with Whirlpool; cover by hand.',
  'warlock/shadow-patron/shadow-walker': 'Shadow Walk is cast only with these uses.',
  'warlock/grand-coven/bestial-nature': 'count the bonus by hand.',
  'warlock/grand-coven/shaman-of-chaos': 'add the reach by hand.',
  'barbarian/path-of-the-medium/psionic-rage': 'roll the table by hand.',
  'barbarian/path-of-the-medium/psychic-backlash': 'add the Rage Damage by hand.',
  'paladin/deathguard/aura-of-despair': 'apply the penalty by hand.',
  'paladin/deathguard/abyssal-resolve': 'Temporary HP by hand.',
  'paladin/deathguard/death-incarnate': 'the 19 counts weapons and Unarmed Strikes only.',
  'wizard/shadowmaster/shadow-puppet': 'add the Shadows as companions by hand.',
  'wizard/shadowmaster/eyes-of-mirk': 'add 30 ft to other Darkvision by hand.',
  'wizard/shadowmaster/shadow-gate': 'its shadow rule and damage stay text.',
  'sorcerer/quantum-sorcery/quantum-state': 'roll the table by hand.',
  'sorcerer/quantum-sorcery/i-can-see-all-the-doors': 'Detect Magic here spends no slot.',
  'sorcerer/quantum-sorcery/probability-savant': 'roll twice by hand.',
  'sorcerer/quantum-sorcery/quantum-wave': 'roll the table by hand.',
  'sorcerer/quantum-sorcery/quantum-field': 'roll the table by hand.',
  'sorcerer/quantum-sorcery/quantum-superposition': 'roll the table by hand.',
  'sorcerer/slayer-sorcery/cold-fury': 'switch on with Innate Sorcery; Advantage by hand.',
  'sorcerer/slayer-sorcery/extra-attack': 'the cantrip in place of an attack is by hand.',
  'sorcerer/slayer-sorcery/reaping-punisher': 'goes with Innate Sorcery; heal by hand.',
  'sorcerer/slayer-sorcery/churning-blood': 'goes with Innate Sorcery; attack by hand.',
  'sorcerer/slayer-sorcery/apex-predator': 'switch on with Innate Sorcery.',
  'rogue/planeprism/planar-superposition': 'roll the table by hand.',
  'rogue/planeprism/planeswalker-extraordinaire': 'Plane Shift is cast only with these uses.',
  'rogue/planeprism/distorted-angel': 'goes with Planar Superposition; attack by hand.',
  'bard/college-of-chameleon/aptitude-focus': 'apply the focus by hand.',
  'bard/college-of-chameleon/mimic-class-feature': 'apply the mimicked feature by hand.',
  'bard/college-of-chameleon/rapid-refocus': 'apply the focus by hand.',
  'bard/college-of-chameleon/double-aptitude': 'apply both foci by hand.',
  'ranger/dream-nomad/sweet-dreams': 'roll the Temporary HP by hand.',
  'ranger/dream-nomad/mind-of-a-dreamer': 'track both Concentrations by hand.',
  'druid/circle-of-the-souls/reaper-form': 'reroll by hand.',
  'druid/circle-of-the-souls/reaping-season': 'goes with Reaper Form.',
  'fighter/inquisitor/witchcraft-unearthing': 'Detect Magic is cast only with these uses.',
  'fighter/inquisitor/concealment-riddance': 'See Invisibility is cast only with these uses.',
  'fighter/inquisitor/diablerie-abolition': 'Dispel Magic is cast only with these uses.',
  'fighter/inquisitor/channeling-acceleration': 'pick the casting time by hand.',
  'witch/bestial-transformation': 'add the form by hand.',
  'witch/charm-of-protection': 'the attacker’s save is by hand.',
  'witch/charm-of-the-ability': 'change the skill here; it takes 1 minute.',
  'witch/charm-of-the-swollen-hag': 'add the frog as a companion by hand.',
  'witch/curse-of-blood': 'roll the damage by hand.',
  'witch/curse-of-disgust': 'roll the damage of later turns by hand.',
  'witch/fey-servant': 'add the spirit as a companion by hand.',
  'witch/one-with-the-forest': 'keep the Armor Class at 16 or more by hand.',
  'witch/crone/arcane-inclination': 'tap P on the extra spells you prepare; the limit counts Spells Known too.',
  'witch/whispess/the-whisperer': 'leave out the components by hand.',
  'witch/whispess/knowing-touch': 'add the healing by hand.',
  'witch/whispess/everlasting-spark': 'the maximum healing is by hand.',
  'witch/zorya/knowledge-of-the-well': 'the refill is on Destiny Dice.',
  'witch/zorya/master-weaver': 'tap each row that you combine.',
  'witch/weavess/improved-enchantment': 'use the Enchant Item row.',
  'witch/weavess/perfected-enchantment': 'use the Enchant Item row.',
  'witch/brewess/cauldronsavy': 'a multiclass Witch without the Herbalism Kit adds it by hand.',
  'witch/brewess/expanded-cookbook': 'use the Potionmaker row.',
  'witch/brewess/high-heat': 'the refill is on Potionmaker.',
  'witch/brewess/improved-recipe': 'use the Potionmaker row.',
  'witch/puppeteer/soul-splinter': 'add the Specter as a companion by hand.',
  'witch/puppeteer/splinter-collector': 'add the Specters as companions by hand.'
};
function addNotes(feats: FeatureEntry[], notes: Record<string, string>): void {
  for (const e of feats) { const note = notes[e.id.slice('feature/'.length)]; if (note) e.desc = join([e.desc, `On this sheet: ${note}`]); }
}
// '## <Short> (<Class> subclass)', then '### Level N: <Feature>'. A subclass takes the name of its first feature, its
// introduction at level 3, as the PHB's do. The Artificer isn't in the app: its section is skipped.
const SUB_HEADING = /^(.+) \((\w+) subclass\)$/;
export function parseBhbSubclassesMd(md: string, notes: Record<string, string> = SHEET_NOTES): [SubclassEntry[], FeatureEntry[]] {
  const subs: SubclassEntry[] = [], feats: FeatureEntry[] = [];
  let cls = '', skip = false, own: FeatureEntry[] = [];
  const close = () => {
    if (!cls || skip) return;
    addNotes(own, notes);
    const name = own[0].name;
    subs.push({ id: catalogId('subclass', name, [cls]), kind: 'subclass', name, src: 'bhb', cls, desc: 'Features: ' + own.map((e) => `${e.name} (level ${e.lvl})`).join(', ') });
    feats.push(...own); own = [];
  };
  for (const b of blocks(md)) named(b, () => {
    if (b.depth === 1) return;
    if (b.depth === 2) {
      close();
      const m = SUB_HEADING.exec(b.title);
      if (!m) throw new Error('bad subclass heading');
      skip = m[2] === 'Artificer';
      cls = slug(m[2]);
      if (!skip && !CLASS_SLUGS.includes(cls)) throw new Error(`unknown class ${m[2]}`);
      return;
    }
    if (!cls || skip) return;
    const m = b.depth === 3 ? /^Level (\d+): (.+)$/.exec(b.title) : null;
    if (m) {
      const lvl = Number(m[1]), fname = m[2];
      if (!own.length && lvl !== 3) throw new Error('no introduction');
      const sub = own[0]?.name ?? fname;
      own.push({ id: catalogId('feature', fname, [cls, sub]), kind: 'feature', name: fname, src: 'bhb', cls, sub: slug(sub), lvl, desc: join(plain(b.lines)), grants: [] });
      return;
    }
    const e = own[own.length - 1];
    if (!e) throw new Error('no level');
    e.desc = join([e.desc, b.title, ...plain(b.lines)]);
  });
  close();
  return [subs, feats];
}

// ---- The Witch (bHB, 01-witch.md) ----

const TRAITS = ['Primary ability', 'Hit Point die', 'Saving throw proficiencies', 'Skill proficiencies', 'Weapon proficiencies', 'Tool proficiencies',
  'Starting equipment', 'Spellcasting ability', 'Caster progression', 'Spells', 'Multiclass prerequisite', 'Subclass'];
const SLOT_COLUMNS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
// Charms and Curses, the hexes known, has no field on a class: the overlay's pickAt holds it.
const COLUMNS = ['Level', 'Proficiency Bonus', 'Class Features', 'Charms and Curses', 'Cantrips', 'Spells Known', ...SLOT_COLUMNS];
const EQUIPMENT: Record<string, string> = { Daggers: 'item/dagger', 'Arcane Focus (Quarterstaff)': 'item/arcane-focus-staff', Robe: 'item/robe', "Dungeoneer's Pack": 'item/dungeoneers-pack' };
// A 2014 name on the spell list → its 2024 name.
const RENAMED: Record<string, string> = { Feeblemind: 'Befuddlement' };
// "(A) 2 Daggers, Robe, and 5 GP; or (B) 55 GP" → package A's items, and the coins of both.
function startingEquipment(text: string): Pick<ClassEntry, 'equipA' | 'gpA' | 'gpB'> {
  const m = /\(A\) (.+), and (\d+) GP; or \(B\) (\d+) GP$/.exec(text);
  if (!m) throw new Error(`bad Starting equipment ${JSON.stringify(text)}`);
  const equipA = m[1].split(', ').map((x) => {
    const [, n, name] = /^(?:(\d+) )?(.+)$/.exec(x)!;
    if (!Object.hasOwn(EQUIPMENT, name)) throw new Error(`unknown equipment ${name}`);
    return EQUIPMENT[name] + (n ? `*${n}` : '');
  }).join(';');
  return { equipA, gpA: Number(m[2]), gpB: Number(m[3]) };
}
// The names under each "### <level> (<count>)", without book suffixes ("(XGE)"), as spell ids.
function spellListOf(groups: Block[]): string {
  const ids = groups.flatMap((b) => named(b, () => {
    const names = plain(b.lines).filter((l) => !l.startsWith('Total:')).flatMap((l) => l.split(', ')).map((n) => n.replace(/ \([A-Za-z]+\)$/, ''));
    if (!b.title.endsWith(` (${names.length})`)) throw new Error(`${names.length} spells`);
    return names.map((n) => catalogId('spell', RENAMED[n] ?? n));
  }));
  return [...new Set(ids)].join(',');
}
export function parseBhbClassMd(md: string): [ClassEntry, FeatureEntry[]] {
  const all = blocks(md), name = all[0].title.replace(/ \(class\)$/, ''), cls = slug(name);
  const section = (title: string) => all.find((b) => b.depth === 2 && b.title === title)?.lines ?? [];
  const t = Object.fromEntries(table(section('Core Traits')).map((r) => [r.Trait, clean(r.Value)])), rows = table(section(`The ${name} Table`));
  for (const k of Object.keys(t)) if (!TRAITS.includes(k)) throw new Error(`unknown trait ${k}`);
  for (const k of TRAITS) if (!t[k]) throw new Error(`no trait ${k}`);
  if (rows.length !== 20) throw new Error(`${rows.length} levels in the table`);
  for (const k of Object.keys(rows[0])) if (!COLUMNS.includes(k)) throw new Error(`unknown column ${k}`);
  for (const k of COLUMNS) if (!(k in rows[0])) throw new Error(`no column ${k}`);
  if (t['Multiclass prerequisite'] !== `${t['Primary ability']} 13`) throw new Error(`bad Multiclass prerequisite ${t['Multiclass prerequisite']}`);
  const skills = /^Choose (\d+): (.+)$/.exec(t['Skill proficiencies']);
  if (!skills) throw new Error(`bad Skill proficiencies ${t['Skill proficiencies']}`);
  const levels = (k: string) => rows.flatMap((r, i) => (r[k] !== rows[i - 1]?.[k] ? [`${i + 1}:${r[k]}`] : [])).join(',');

  // A feature gained at several levels has a heading at each: the first one holds it, `again` the rest. "Coven Feature"
  // points to the Coven's own features. The level engine finds the subclass pick by its id's end, so it takes that name.
  const feats: FeatureEntry[] = [], headings = new Set<string>();
  for (const { b, subs } of groups(under(all, /^Class Features$/), 3)) named(b, () => {
    const m = /^Level (\d+): (.+)$/.exec(b.title);
    if (!m) throw new Error('no level');
    const lvl = Number(m[1]), coven = m[2] === 'Coven', fname = coven ? `${name} Subclass` : m[2];
    headings.add(`${lvl} ${m[2]}`);
    if (m[2] === 'Coven Feature') return;
    const id = catalogId('feature', fname, [name]), first = feats.find((f) => f.id === id);
    if (first) { first.again = [first.again, lvl].filter(Boolean).join(','); return; }
    feats.push({ id, kind: 'feature', name: fname, src: 'bhb', cls, lvl, desc: join([coven ? m[2] : undefined, ...plain(b.lines), ...subText(subs)]), grants: [] });
  });
  rows.forEach((r, i) => {
    for (const f of r['Class Features'].split(', ')) if (f !== '—' && !headings.has(`${i + 1} ${f}`)) throw new Error(`level ${i + 1} has no heading ${f}`);
  });
  return [{
    id: catalogId('class', name), kind: 'class', name, src: 'bhb', desc: `Primary Ability: ${t['Primary ability']}\nStarting Equipment: ${t['Starting equipment']}`,
    hd: Number(/^D(\d+)/.exec(t['Hit Point die'])?.[1]), saves: t['Saving throw proficiencies'].split(', ').map(ab).join(','),
    skills: { kind: 'choice', id: 'skills', name: 'Skill proficiencies', pick: Number(skills[1]), pool: `skill:${skills[2].split(', ').map(skillKey).join('|')}` },
    armor: '', weapons: `${t['Weapon proficiencies']} weapons`, tools: toolsOf(t['Tool proficiencies']), castAb: ab(t['Spellcasting ability']), primary: ab(t['Primary ability']), multi: {},
    cantrips: levels('Cantrips'), prepared: levels('Spells Known'), slots: rows.map((r) => SLOT_COLUMNS.map((k) => (r[k] === '—' ? 0 : Number(r[k])))),
    ...startingEquipment(t['Starting equipment']), spellList: spellListOf(under(all, /Spell List$/))
  }, feats];
}

// ---- Charms and Curses (bHB, 03-charms-and-curses.md) ----

// '## <Hex>', a "Prerequisite: level N Witch" line, then its text. The level is the Witch level, as an invocation's is the Warlock's.
export function parseBhbHexesMd(md: string, notes: Record<string, string> = SHEET_NOTES): FeatureEntry[] {
  const hexes = groups(blocks(md), 2).map(({ b, subs }) => named(b, () => {
    const { Prerequisite: pre } = fields(b.lines), lvl = Number(/^level (\d+) Witch$/.exec(pre ?? '')?.[1]);
    if (!lvl) throw new Error(`bad prerequisite ${JSON.stringify(pre)}`);
    return { id: catalogId('feature', b.title, ['witch']), kind: 'feature', name: b.title, src: 'bhb', cls: 'witch', lvl, of: 'hex', prereq: `lvl>=${lvl}`,
      desc: join([`Prerequisite: Level ${lvl}+ Witch`, ...textOf(b.lines), ...subText(subs)]), grants: [] } satisfies FeatureEntry;
  }));
  addNotes(hexes, notes);
  return hexes;
}

// ---- The whole book ----

// The app's readings of what the homebrew leaves open, appended as a last line "Derived: …" (entry id → text).
export const DERIVED: Record<string, string> = {
  'spell/bloodmoon-beam': 'the damage increases by 1d6 for each slot level above 3rd.',
  'trait/carcosian/spells-of-the-black-stars': 'the spellcasting ability is Intelligence, Wisdom or Charisma, picked when the species is added.',
  'background/islander': 'ability scores from all six, +2 to one and +1 to another or +1 to three; agree the abilities with your GM. '
    + 'Origin feat: Tough. Equipment B: 50 GP.',
  'feature/rogue/planeprism/quantum-entanglement': 'at least 1 use.',
  'feature/ranger/dream-nomad/dream-logic': 'at least 1 use.',
  'feature/ranger/dream-nomad/welcome-to-the-nightmare': 'at least 1 use.',
  'feature/rogue/planeprism/planeswalker-extraordinaire': 'at least 1 use; Plane Shift uses the chosen ability.',
  'class/witch': 'no proficiencies as a multiclass character; the likes, complexity and Standard Array are the app’s.',
  'feature/witch/soul-of-magic': 'the cost isn’t damage: Temporary Hit Points don’t absorb it, and it asks for no Concentration save.',
  'feature/witch/charm-of-protection': 'the save is against your spell save DC.',
  'feature/witch/crone/arcane-inclination': 'the first extra spell comes at Witch 3, each of a level you have Witch spell slots for; you can prepare at least 1 spell.',
  ...Object.fromEntries(['whispess', 'zorya', 'brewess', 'puppeteer'].map((s) => [`feature/witch/${s}/expanded-spell-list`, 'the spells of levels 1 to 5 come at Witch levels 3, 3, 5, 7 and 9.'])),
  'feature/witch/zorya/destiny-dice': 'the Reaction rolls the Destiny Die of your level, not always a d6.',
  'feature/witch/weavess/heartstone': 'at least 1 curing charge.',
  'feature/witch/brewess/cauldronsavy': 'every Witch has the Herbalism Kit, so pick Alchemist’s Supplies or another artisan’s tool.',
  'feature/witch/brewess/chefs-kiss': 'half of the spent Hit Point Dice is rounded down.',
  'feature/witch/puppeteer/dollmaker': 'you regain all String Points on a Long Rest.',
  'feature/witch/puppeteer/string-splicer': 'each Hit Point Die gives 1 String Point.',
  ...Object.fromEntries(['abjuration', 'conjuration', 'divination', 'enchantment', 'evocation', 'illusion', 'necromancy', 'transmutation'].flatMap((s) => ['adept', 'master']
    .map((k) => [`feature/witch/${s}-${k}`, 'a level 1+ spell of a level you have Witch spell slots for; the first pick can be made as soon as you learn this hex.'])))
};
export function parseBhbMd(spells: string, items: string, origins: string, subclasses: string, witch: { cls: string; covens: string; hexes: string },
  derived: Record<string, string> = DERIVED): Entry[] {
  return [...parseBhbSpellsMd(spells), ...parseBhbItemsMd(items), ...parseBhbOriginsMd(origins), ...parseBhbSubclassesMd(subclasses).flat(),
    ...parseBhbClassMd(witch.cls).flat(), ...parseBhbSubclassesMd(witch.covens).flat(), ...parseBhbHexesMd(witch.hexes)]
    .map((e) => (derived[e.id] ? { ...e, desc: join([e.desc, `Derived: ${derived[e.id]}`]) } : e));
}
// Every DERIVED row names an entry. The build runs it on the real files (the fixtures have none of these ids).
export function checkDerived(entries: Entry[]): void {
  const ids = new Set(entries.map((e) => e.id)), unused = Object.keys(DERIVED).filter((k) => !ids.has(k));
  if (unused.length) throw new Error(`DERIVED with no entry: ${unused.join(', ')}`);
}
