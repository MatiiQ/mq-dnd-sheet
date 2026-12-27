// reference/ markdown (PHB 2024, condensed) → catalog entries with src 'phb'. Descriptions are the condensed
// reference/ text, never the OCR file. Grants come from reference/authored/ (outside this public repo), applied by build.ts.
import {
  catalogId, SCHEMA_STANDARD_ARRAY, slug, type BackgroundEntry, type ChoiceSpec, type ClassEntry, type Entry, type FeatEntry, type FeatureEntry, type ItemEntry,
  type SpeciesEntry, type SpellEntry, type SubclassEntry, type TraitEntry
} from '../../src/catalog/schema.ts';
import type { Ability, ArmorKind } from '../../src/types.ts';
import { skillKey } from '../lib/skills.ts';
import { CITES } from '../lib/text.ts';
import { optionPrereq, profList, toolsOf } from '../srd/classes.ts';
import { playName, pounds, weaponProps } from '../srd/items.ts';
import { ABIL_ALT, DAMAGE_ALT } from '../srd/spells.ts';

const ABILITY: Record<string, Ability> = { str: 'str', dex: 'dex', con: 'con', int: 'int', wis: 'wis', cha: 'cha' };
export const ab = (name: string) => ABILITY[name.trim().slice(0, 3).toLowerCase()];
// Markdown markup and page citations out: bullets, bold, italics and "(PHB p.97)" or "(AU p.13)".
const CITE = new RegExp(`\\s*\\((?:${CITES}) p\\.[^)]*\\)`, 'g');
export const clean = (l: string) => l.replace(/^\s*- /, '').replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/\*/g, '').replace(CITE, '').trim();

// A block's lines as plain text lines: a table row's cells joined, its rule row dropped. The app shows text as typed.
export const plain = (lines: string[]) => lines.filter((l) => l.trim() && !/^\s*\|[\s|:-]+\|\s*$/.test(l) && l.trim() !== '---')
  .map((l) => (l.trim().startsWith('|') ? l.trim().slice(1, -1).split('|').map((c) => clean(c)).join(' — ') : clean(l)));

export interface Block { title: string; depth: number; lines: string[] }
const HEAD = new RegExp(`^(#{1,4}) (.+?)(?: \\((?:${CITES}) p\\.\\d+[^)]*\\))?\\s*$`);
// The document split at every heading; each block holds the lines up to the next heading of any depth.
export function blocks(md: string): Block[] {
  const out: Block[] = [];
  for (const l of md.split('\n')) {
    const m = HEAD.exec(l);
    if (m) out.push({ title: m[2].trim(), depth: m[1].length, lines: [] });
    else out[out.length - 1]?.lines.push(l);
  }
  return out;
}
// The blocks under a depth-2 heading whose title starts with `section`, up to the next depth-2 heading.
export function under(all: Block[], section: RegExp): Block[] {
  const a = all.findIndex((b) => b.depth === 2 && section.test(b.title));
  if (a < 0) return [];
  const z = all.findIndex((b, i) => i > a && b.depth <= 2);
  return all.slice(a + 1, z < 0 ? all.length : z);
}
export const fields = (lines: string[]) => Object.fromEntries(lines.map((l) => /^- \*\*(.+?):\*\* ?(.*)$/.exec(l)).filter((m) => !!m).map((m) => [m![1], m![2].trim()]));
// Rows of the first markdown table in the lines, as header → cell.
export function table(lines: string[]): Record<string, string>[] {
  const rows = lines.filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  if (rows.length < 2) return [];
  return rows.slice(2).map((r) => Object.fromEntries(r.map((c, i) => [rows[0][i], c])));
}
// Runs a block's parser; an error names the heading it came from.
export function named<T>(b: Block, f: () => T): T {
  try { return f(); } catch (e) { throw new Error(`${b.title}: ${e instanceof Error ? e.message : String(e)}`); }
}
export const none = (v: string | undefined) => !v || v === '—' || v === '-' || /^none$/i.test(v);

export const DAMAGE = new RegExp(`(\\d+d\\d+(?: ?\\+ ?\\d+)?) (${DAMAGE_ALT}) damage`);
// The spell's own save: the first "<Ability> save" whose ability (or list of abilities) isn't given Advantage or
// Disadvantage ("Advantage on Str, Dex, and Con saving throws" is a buff). A Disadvantage after the save doesn't count.
const AB = '(?:Str|Dex|Con|Int|Wis|Cha)[a-z]*\\.?';
const SAVES = new RegExp(`\\b(${AB}(?:, ${AB})*(?:,? (?:and|or) ${AB})?) (?:saves?|saving throws?)`, 'g');
function saveOf(effect: string): { index: number; ab: string } | null {
  for (const m of effect.matchAll(SAVES)) {
    if (/\b(?:Advantage|Disadvantage|Adv\.|Disadv\.) on (?:the )?$/i.test(effect.slice(0, m.index))) continue;
    return { index: m.index, ab: m[1].slice(0, 3) };
  }
  return null;
}
// Whether the spell makes an attack roll or forces a save: the one its text names first.
export function atkOrSave(effect: string): Pick<SpellEntry, 'atk' | 'save'> {
  const atk = /\b(melee|ranged) spell attack/i.exec(effect), save = saveOf(effect);
  if (atk && (!save || atk.index < save.index)) return { atk: atk[1].toLowerCase() as 'melee' | 'ranged' };
  return save ? { save: ab(save.ab) } : {};
}
// Named exceptions, so no other spell's parse changes.
// Its per-slot line lists the Clenched Fist's die first, and that row is the spell's damage (PHB p.246). A wider regex
// would give Animate Objects, whose die depends on size, a wrong 1d4/slot.
const SLOT_DICE: Record<string, string> = { "Bigby's Hand": '2d8' };
// Healing comes first in its text, but its damage is what the SRD's fields describe.
const DAMAGE_FIRST = ['Conjure Celestial'];
// The first save in its text is the Blinded one; the damage is against the layers' save.
const SAVE_OF: Record<string, Ability> = { 'Prismatic Wall': 'dex' };
export function parseSpellsMd(md: string): SpellEntry[] {
  return blocks(md).filter((b) => b.depth === 3 && b.lines.some((l) => l.startsWith('- **Level/School:**'))).map((b) => named(b, () => {
    const f = fields(b.lines);
    const ls = /^(?:(\d) (\w+)|Cantrip (\w+))( \(Ritual\))?$/.exec(f['Level/School'])!;
    const lvl = ls[1] ? Number(ls[1]) : 0;
    const upgrade = f['Cantrip Upgrade'] ?? (lvl === 0 ? f['Higher Levels / Cantrip Upgrade'] : undefined);
    const higher = f['Higher Levels'] ?? (lvl > 0 ? f['Higher Levels / Cantrip Upgrade'] : undefined);
    const effect = clean(f.Effect);
    // What the Effect line leads into: stat blocks, tables and option lists, up to the next field.
    const at = b.lines.findIndex((l) => l.startsWith('- **Effect:**'));
    const after = b.lines.slice(at + 1), end = after.findIndex((l) => /^- \*\*/.test(l) || l.trim() === '---');
    const extra = plain(end < 0 ? after : after.slice(0, end));
    const dmg = DAMAGE.exec(effect), heal = /regains? [^.]*?(\d+d\d+(?: ?\+ ?\d+)?)/.exec(effect);
    const fx = dmg && (!heal || dmg.index <= heal.index || DAMAGE_FIRST.includes(b.title)) ? 'damage' : heal ? 'healing' : 'other';
    const e: SpellEntry = {
      id: catalogId('spell', b.title), kind: 'spell', name: b.title, src: 'phb',
      desc: [effect, ...extra, upgrade && `Cantrip Upgrade: ${clean(upgrade)}`, higher && `Higher Levels: ${clean(higher)}`].filter(Boolean).join('\n'),
      lvl, school: ls[2] ?? ls[3], classes: f.Classes.split(/,\s*/).map(slug).join(','), time: f['Casting Time'].replace(/ or Ritual$/, ''),
      range: f.Range, comp: f.Components, dur: f.Duration, conc: /^Concentration/.test(f.Duration), ritual: / or Ritual$/.test(f['Casting Time']) || !!ls[4], fx
    };
    Object.assign(e, atkOrSave(effect));
    if (e.save) e.save = SAVE_OF[b.title] ?? e.save;
    if (fx === 'damage') { e.dice = dmg![1].replace(/ /g, ''); e.dtype = dmg![2]; }
    if (fx === 'healing') e.dice = heal![1].replace(/ /g, '');
    const slotDice = higher && (SLOT_DICE[b.title] ?? /(\d+d\d+) per (?:spell )?slot level/.exec(higher)?.[1]);
    if (lvl === 0 && upgrade && /\b5\b/.test(upgrade)) e.scale = 'cantrip';
    else if (slotDice) e.scale = `${slotDice}/slot`;
    if (higher) e.higher = clean(higher);
    // Healing that adds the modifier ("regains 2d8 + your spellcasting ability modifier Hit Points"). Sets a flag only.
    if (fx === 'healing' && /(?:\+|plus) (?:your )?spellcasting ability modifier/.test(effect)) e.healMod = true;
    return e;
  }));
}

const FEAT_CAT: Record<string, FeatEntry['cat']> = { Origin: 'origin', General: 'general', 'Fighting Style': 'style', 'Epic Boon': 'boon' };
// "Level 4+; Intelligence, Wisdom, or Charisma 13+" → 'lvl>=4;int|wis|cha>=13'; features and armor training alike.
export function prereqMd(text: string | undefined): string | undefined {
  if (none(text)) return undefined;
  const t = text!, terms: string[] = [];
  const lvl = /Level (\d+)\+/.exec(t);
  if (lvl) terms.push(`lvl>=${lvl[1]}`);
  const abil = new RegExp(`((?:(?:${ABIL_ALT})(?:, or |, | or ))*(?:${ABIL_ALT})) (\\d+)\\+`).exec(t);
  if (abil) terms.push(`${abil[1].split(/, or |, | or /).map(ab).join('|')}>=${abil[2]}`);
  const feat = /((?:Spellcasting|Fighting Style|Pact Magic)(?: or (?:Spellcasting|Fighting Style|Pact Magic))*) feature/i.exec(t);
  if (feat) terms.push(`feature=${feat[1].split(' or ').map(slug).join('|')}`);
  const armor = /(Light|Medium|Heavy) Armor training|(Shield) training/i.exec(t);
  if (armor) terms.push(`armor=${(armor[1] ?? armor[2]).toLowerCase()}`);
  if (/proficiency with a martial weapon/i.test(t)) terms.push('prof=martial');
  if (!terms.length) throw new Error(`unknown prerequisite ${JSON.stringify(t)}`);
  return terms.join(';');
}

export function parseFeatsMd(md: string): FeatEntry[] {
  const all = blocks(md);
  return all.flatMap((b, i) => (b.depth === 3 && b.lines.some((l) => l.startsWith('- **Category:**')) ? [[b, i] as const] : [])).map(([b, i]) => named(b, () => {
    const f = fields(b.lines);
    const benefits = b.lines.filter((l) => /^ {2,}- /.test(l)).map(clean);
    // Sub-headings under a feat hold its tables (Crafter's Fast Crafting, PHB p.200).
    const next = all.findIndex((x, k) => k > i && x.depth <= 3);
    const tables = all.slice(i + 1, next < 0 ? all.length : next).flatMap((x) => [x.title, ...plain(x.lines)]);
    const benefit = f.Benefit || f.Benefits;
    const e: FeatEntry = { id: catalogId('feat', b.title), kind: 'feat', name: b.title, src: 'phb', cat: FEAT_CAT[f.Category],
      desc: [...(none(f.ASI) ? [] : [`ASI: ${f.ASI}`]), ...(benefit ? [clean(benefit)] : []), ...benefits, ...tables].join('\n'), grants: [] };
    const pre = prereqMd(f.Prerequisite);
    if (pre) e.prereq = pre;
    if (/^Yes/.test(f.Repeatable ?? '')) e.repeat = true;
    return e;
  }));
}

// What each background's table row names. Only tests read it: they check every background's grants against the PHB table.
export function parseBackgroundFields(md: string): { id: string; abils: string; skills: string; tool: string }[] {
  return under(blocks(md), /^Backgrounds/).filter((b) => b.depth === 3).flatMap((b) => {
    const f = fields(b.lines);
    if (!f['Ability Scores']) return [];
    const tool = f['Tool Proficiency'].replace(/^Choose one kind of /, '').replace(/\s*\(.*\)$/, '');
    return [{ id: catalogId('background', b.title), abils: f['Ability Scores'].split(/,\s*/).map(ab).join(','),
      skills: f['Skill Proficiencies'].split(/,\s*|\s+and\s+/).map(skillKey).join(','), tool: slug(tool) }];
  });
}

export function parseOriginsMd(md: string): Entry[] {
  const all = blocks(md), out: Entry[] = [];
  for (const b of under(all, /^Backgrounds/).filter((x) => x.depth === 3)) {
    const f = fields(b.lines);
    if (!f['Ability Scores']) continue;
    const feat = /^(.+?)(?: \((\w+)\))?$/.exec(f.Feat)!;
    out.push({ id: catalogId('background', b.title), kind: 'background', name: b.title, src: 'phb',
      desc: b.lines.filter((l) => l.trim() && l.trim() !== '---').map(clean).join('\n'),
      feat: catalogId('feat', feat[1]) + (feat[2] ? `:${slug(feat[2])}` : ''),
      equip: [f['Equipment A'] && `A: ${f['Equipment A']}`, f['Equipment B'] && `B: ${f['Equipment B']}`].filter(Boolean).join('; '), grants: [] } satisfies BackgroundEntry);
  }
  const species = under(all, /^Species/);
  species.forEach((b, i) => {
    if (b.depth !== 3) return;
    const f = fields(b.lines);
    if (!f.Speed) return;
    const name = b.title;
    out.push({ id: catalogId('species', name), kind: 'species', name, src: 'phb',
      sizes: ['tiny', 'small', 'medium', 'large'].filter((z) => new RegExp(`\\b${z}\\b`, 'i').test(f.Size.replace(/\([^)]*\)/g, ''))).join(','),
      speed: Number(/(\d+)/.exec(f.Speed)![1]), desc: b.lines.filter((l) => l.trim() && !/^ {2,}- /.test(l) && !l.startsWith('- **Traits')).map(clean).join('\n') } satisfies SpeciesEntry);
    const traits: TraitEntry[] = [];
    for (const l of b.lines) {
      const m = /^ {2}- \*\*(.+?)\.\*\* ?(.*)$/.exec(l);
      if (m) {
        const lv = /^(.+?) \(character level (\d+)\)$/.exec(m[1]);
        const tname = lv ? lv[1] : m[1];
        traits.push({ id: catalogId('trait', tname, [name]), kind: 'trait', name: tname, src: 'phb', species: slug(name),
          lvl: lv ? Number(lv[2]) : 1, desc: clean(m[2]), grants: [] });
      } else if (/^ {4,}- /.test(l) && traits.length) traits[traits.length - 1].desc += '\n' + clean(l);
    }
    // A lineage table (#### heading inside the species) lists options of the trait that points to "the table".
    for (const t of species.slice(i + 1).filter((x, k, arr) => x.depth === 4 && arr.slice(0, k).every((y) => y.depth === 4))) {
      const parent = traits.find((tr) => /\btable\b/.test(tr.desc));
      if (!parent) continue;
      for (const r of table(t.lines).filter((x) => 'Level 1' in x)) {
        const [first, ...cols] = Object.values(r);
        traits.push({ id: catalogId('trait', first, [name]), kind: 'trait', name: first, src: 'phb', species: slug(name), lvl: 1, of: parent.id,
          desc: [clean(cols[0]), `Level 3: ${clean(cols[1])}`, `Level 5: ${clean(cols[2])}`].join('\n'), grants: [] });
      }
    }
    out.push(...traits);
  });
  return out;
}

// Tables with a heading of their own, and the feature whose text they belong to.
const TABLE_HOME: Record<string, string> = { 'Wild Magic Surge Table': 'Wild Magic Surge', 'Primal Companion Stat Blocks': 'Primal Companion' };
export function parseClassMd(md: string): [ClassEntry, SubclassEntry[], FeatureEntry[]] {
  const all = blocks(md);
  const name = /^(\w+)/.exec(all[0].title)![1];
  const core = Object.fromEntries(table(all.find((b) => /^Core Traits/.test(b.title))!.lines).map((r) => [r.Trait, r.Value]));
  const rows = table(all.find((b) => /Features Table/.test(b.title))!.lines);
  const head = Object.keys(rows[0]);
  const num = (v: string) => (/^\d+$/.test(v) ? Number(v) : 0);
  const slotCols = head.filter((k) => /^\d(st|nd|rd|th)?$/.test(k));
  const pact = head.includes('Slot Level');
  const levelTable = (k: string) => rows.map((r, i) => [i + 1, r[k]] as const).filter(([, v], i) => num(v) && v !== rows[i - 1]?.[k]).map(([l, v]) => `${l}:${v}`).join(',');
  const skill = /^Choose (any )?(\d+)(?: skills)?:? ?(.*)$/.exec(core['Skill Proficiencies'])!;
  const skills: ChoiceSpec = { kind: 'choice', id: 'skills', name: 'Skill proficiencies', pick: Number(skill[2]),
    pool: skill[1] ? 'skill:any' : `skill:${skill[3].split(/,\s*(?:or\s+)?|\s+or\s+/).map(skillKey).join('|')}` };
  const cast = new RegExp(`(${ABIL_ALT}) is (?:your|the) spellcasting ability`).exec(md);
  const cls: ClassEntry = {
    id: catalogId('class', name), kind: 'class', name, src: 'phb',
    desc: `Primary Ability: ${core['Primary Ability']}`, hd: Number(/d(\d+)/i.exec(core['Hit Point Die'])![1]),
    saves: core['Saving Throw Proficiencies'].split(/,\s*|\s+and\s+/).map(ab).join(','), skills,
    armor: profList(core['Armor Training']), weapons: profList(core['Weapon Proficiencies']),
    slots: pact ? rows.map((r) => { const s = Array(9).fill(0); s[num(r['Slot Level']) - 1] = num(r['Spell Slots']); return s; })
      : slotCols.length ? rows.map((r) => [...slotCols.map((k) => num(r[k])), ...Array(9 - slotCols.length).fill(0)]) : []
  };
  if (!none(core['Tool Proficiencies'])) cls.tools = toolsOf(core['Tool Proficiencies']);
  if (cast) cls.castAb = ab(cast[1]);
  if (pact) cls.pact = true;
  if (head.includes('Cantrips')) cls.cantrips = levelTable('Cantrips');
  if (head.includes('Prepared Spells')) cls.prepared = levelTable('Prepared Spells');

  const norm = (s: string) => s.replace(/’/g, "'").replace(/\s*\(.*\)$/, '').trim();
  const levelsOf = (fname: string) => rows.flatMap((r, i) => (r['Class Features'].split(/,\s*/).some((x) => norm(x) === norm(fname)) ? [i + 1] : []));
  const option = (oname: string, of: FeatureEntry['of'], desc: string, lvl: number, sub?: string): FeatureEntry => ({
    id: catalogId('feature', oname, [name, sub]), kind: 'feature', name: oname, src: 'phb', cls: slug(name), ...(sub ? { sub: slug(sub) } : {}), lvl, of, desc: clean(desc), grants: [] });
  const feature = (b: Block, sub?: string): FeatureEntry | null => {
    const m = /^Level (\d+): (.+)$/.exec(b.title);
    if (!m || /^subclass feature$/i.test(m[2])) return null; // a pointer to the subclass, not a feature
    const e: FeatureEntry = { id: catalogId('feature', m[2], [name, sub]), kind: 'feature', name: m[2], src: 'phb', cls: slug(name),
      lvl: Number(m[1]), desc: plain(b.lines).join('\n'), grants: [] };
    if (sub) e.sub = slug(sub);
    else { const again = levelsOf(m[2]).filter((l) => l > e.lvl); if (again.length) e.again = again.join(','); }
    return e;
  };
  // A feature gained at several levels can have a heading at each; the first one holds it, `again` the rest.
  const feats = under(all, /^Class Features/).filter((b) => b.depth === 3).map((b) => feature(b))
    .filter((f, i, arr): f is FeatureEntry => !!f && arr.findIndex((x) => x?.id === f.id) === i);
  const subs: SubclassEntry[] = [];
  let sub: string | undefined;
  for (const b of under(all, /^Subclasses/)) {
    if (b.depth === 3) {
      sub = b.title;
      subs.push({ id: catalogId('subclass', sub, [name]), kind: 'subclass', name: sub, src: 'phb', cls: slug(name),
        desc: plain(b.lines).join('\n') });
    } else if (b.depth === 4 && sub) {
      if (b.title === 'Maneuver Options') {
        feats.push(...table(b.lines).map((r) => option(r.Maneuver, 'maneuver', `${r['Trigger / Action']}: ${r.Effect}`, 3, sub)));
        continue;
      }
      const home = TABLE_HOME[b.title];
      const owner = home && feats.find((x) => x.name === home && x.sub === slug(sub!));
      if (owner) { owner.desc = [owner.desc, b.title, ...plain(b.lines)].join('\n'); continue; }
      const f = feature(b, sub);
      if (f && !feats.some((x) => x.id === f.id)) feats.push(f);
    }
  }
  const inv = all.find((b) => b.depth === 2 && /^Eldritch Invocation Options/.test(b.title));
  if (inv) {
    for (const r of table(inv.lines)) {
      const pre = none(r.Prerequisite) ? {} : optionPrereq(r.Prerequisite);
      feats.push({ ...option(r.Invocation, 'invocation', [none(r.Prerequisite) ? '' : `Prerequisite: ${r.Prerequisite}`, r.Effect].filter(Boolean).join('\n'), pre.lvl ?? 1), ...pre,
        ...(/^Yes/.test(r.Repeatable) ? { repeat: true } : {}) });
    }
  }
  const meta = all.find((b) => b.depth === 2 && /^Metamagic Options/.test(b.title));
  if (meta) for (const r of table(meta.lines)) feats.push(option(r.Option, 'metamagic', `Cost: ${r['Cost (SP)']} Sorcery Point${r['Cost (SP)'] === '1' ? '' : 's'}\n${r.Effect}`, 2));
  return [cls, subs, feats];
}

// The Class Overview (PHB p.33: likes, complexity; Primary Ability is ignored) and the Standard Array by Class
// (PHB p.38) tables, keyed by class name. Headings are matched by prefix. Throws on a row that isn't a permutation
// of the Standard Array and on a class found in one table only.
export function parseClassTablesMd(md: string): Record<string, { likes: string; complexity: string; stdArray: Record<Ability, number> }> {
  const all = blocks(md);
  const rows = (prefix: string) => {
    const b = all.find((x) => x.depth === 3 && x.title.startsWith(prefix));
    if (!b) throw new Error(`no "${prefix}" table`);
    return table(b.lines);
  };
  const overview = rows('Class Overview'), arrays = rows('Standard Array by Class');
  const out: Record<string, { likes: string; complexity: string; stdArray: Record<Ability, number> }> = {};
  for (const r of overview) {
    const a = arrays.find((x) => x.Class === r.Class);
    if (!a) throw new Error(`${r.Class}: no Standard Array row`);
    const stdArray = Object.fromEntries(['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'].map((k) => [ab(k), Number(a[k])])) as Record<Ability, number>;
    if (![...Object.values(stdArray)].sort((x, y) => y - x).every((n, i) => n === SCHEMA_STANDARD_ARRAY[i])) throw new Error(`${r.Class}: Standard Array row is not a permutation of 15, 14, 13, 12, 10, 8`);
    out[r.Class] = { likes: r.Likes, complexity: r.Complexity, stdArray };
  }
  for (const a of arrays) if (!out[a.Class]) throw new Error(`${a.Class}: no Class Overview row`);
  return out;
}

// A focus row names only its form ("Orb"); the table's heading gives the rest of the catalog name.
const FOCUS_TABLE = /^(Arcane Focus|Druidic Focus|Holy Symbol)/;
const ARMOR_KIND: Record<string, ArmorKind> = { Light: 'light', Medium: 'medium', Heavy: 'heavy', Shield: 'shield' };
export function parseEquipmentMd(md: string): ItemEntry[] {
  const out: ItemEntry[] = [];
  const add = (name: string, f: Omit<ItemEntry, 'id' | 'kind' | 'name' | 'src' | 'desc'> & { desc?: string }) => {
    const n = playName(name.replace(/'/g, '’'));
    if (out.some((e) => e.id === catalogId('item', n))) return;
    out.push({ id: catalogId('item', n), kind: 'item', name: n, src: 'phb', desc: '', ...f });
  };
  const wt = (w: string | undefined) => { const p = pounds(w ?? ''); return p === undefined ? {} : { wt: p }; };
  const cost = (c: string | undefined) => (c && /\d/.test(c) ? { cost: c } : {});
  for (const b of blocks(md)) {
    for (const r of table(b.lines)) {
      if (r.Name && r.Mastery) {
        const e: ItemEntry = { id: '', kind: 'item', name: '', src: 'phb', desc: '', cat: 'weapon' };
        weaponProps(e, r.Properties);
        add(r.Name, { cat: 'weapon', wcat: r.Category.toLowerCase() as 'simple' | 'martial', wrange: r.Type.toLowerCase() as 'melee' | 'ranged', dmg: r.Damage,
          dtype: r['Damage Type'], mastery: slug(r.Mastery), ...wt(r.Weight), ...cost(r.Cost),
          ...Object.fromEntries(Object.entries(e).filter(([k]) => ['props', 'thrown', 'vers', 'ammo'].includes(k))) });
      } else if (r.Armor && r.AC) {
        const kind = ARMOR_KIND[r.Category] ?? (r.Armor === 'Shield' ? 'shield' : 'light');
        add(r.Armor, { cat: kind === 'shield' ? 'shield' : 'armor', armor: kind, acBase: Number(/\d+/.exec(r.AC)![0]), ...wt(r.Weight), ...cost(r.Cost),
          ...(none(r.Strength) ? {} : { strReq: Number(/\d+/.exec(r.Strength)![0]) }), ...(r.Stealth === 'Disadvantage' ? { stealthDis: true } : {}) });
      } else if (r.Tool) add(r.Tool, { cat: 'tool', ...wt(r.Weight), ...cost(r.Cost), desc: [r.Ability && `Ability: ${r.Ability}`, r['Utilize (DC)'] && `Utilize: ${r['Utilize (DC)']}`].filter(Boolean).join('\n') });
      else if (r.Pack) add(r.Pack, { cat: 'pack', ...wt(r.Weight), ...cost(r.Cost), desc: r.Contents ?? '' });
      else if (r.Type && r.Storage) {
        // The table weighs a bundle (20 Arrows, 1 lb.); wt is per piece (PHB p.222).
        const w = pounds(r.Weight ?? '');
        add(r.Type, { cat: 'ammo', ...(w === undefined ? {} : { wt: w / Number(r.Amount) }), ...cost(r.Cost) });
      }
      else if ((r.Focus || r.Symbol) && FOCUS_TABLE.test(b.title)) {
        const form = (r.Focus || r.Symbol).replace(/\s*\(.*\)$/, '').replace(/\b(?!of\b)\w/g, (ch) => ch.toUpperCase());
        add(`${FOCUS_TABLE.exec(b.title)![1]} (${form})`, { cat: 'focus', ...wt(r.Weight), ...cost(r.Cost) });
      } else if (r.Item && 'Mechanical use' in r && r.Item !== 'Ammunition') add(r.Item, { cat: /Pack$/.test(r.Item) ? 'pack' : 'gear', ...wt(r.Weight), ...cost(r.Cost), desc: clean(r['Mechanical use'] ?? '') });
    }
  }
  return out;
}
