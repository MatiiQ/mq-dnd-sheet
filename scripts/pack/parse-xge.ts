// Xanathar's Guide to Everything (XGE) markdown in reference/xanathar/ → catalog entries with src 'xge', built into the
// same pack as the PHB. The files are condensed, and their 2014 text stays as printed; only the fields that code reads
// (casting time, school, damage type) take the catalog's spelling. Grants come from the reference/authored/xge-*.json
// overlays.
import { catalogId, DAMAGE_TYPES, slug, type ChoiceSpec, type FeatEntry, type FeatureEntry, type GrantSpec, type ItemEntry, type Spec, type SpellEntry, type SubclassEntry } from '../../src/catalog/schema.ts';
import { ab, atkOrSave, blocks, clean, fields, named, none, plain, table, under } from './parse.ts';
import { castTime, DAMAGE_ANY_CASE, join, upper } from './parse-tce.ts';

// ---- Spells (XGE p.147–171) ----

const SPELL_FIELDS = ['Level/School', 'Classes', 'Casting Time', 'Range', 'Components', 'Duration', 'Effect'];
const LEVEL = /^(?:(\d) (\w+)|Cantrip (\w+))( \(ritual\))?$/;
export function parseXgeSpellsMd(md: string): SpellEntry[] {
  return under(blocks(md), /^Spell Descriptions/).filter((b) => b.depth === 3).map((b) => named(b, () => {
    const f = fields(b.lines), missing = SPELL_FIELDS.find((k) => f[k] === undefined);
    if (missing) throw new Error(`no ${missing}`);
    const ls = LEVEL.exec(f['Level/School']);
    if (!ls) throw new Error(`bad Level/School ${JSON.stringify(f['Level/School'])}`);
    const lvl = Number(ls[1] ?? 0), effect = clean(f.Effect);
    const classes = f.Classes.split(/,\s*/).filter(Boolean).map(slug).join(',');
    if (!classes) throw new Error('no class');
    // One field holds the cantrip upgrade or, for a leveled spell, the higher-level text.
    const up = none(f['Higher Levels / Cantrip Upgrade']) ? undefined : clean(f['Higher Levels / Cantrip Upgrade']);
    const upgrade = lvl === 0 ? up : undefined, higher = lvl > 0 ? up : undefined;
    // What the Effect line leads into: its indented lines, up to the next field.
    const at = b.lines.findIndex((l) => l.startsWith('- **Effect:**'));
    const after = b.lines.slice(at + 1), end = after.findIndex((l) => /^- \*\*/.test(l));
    const dmg = DAMAGE_ANY_CASE.exec(effect);
    const e: SpellEntry = {
      id: catalogId('spell', b.title), kind: 'spell', name: b.title, src: 'xge',
      desc: join([effect, ...plain(end < 0 ? after : after.slice(0, end)), upgrade && `Cantrip Upgrade: ${upgrade}`, higher && `Higher Levels: ${higher}`]),
      lvl, school: upper(ls[2] ?? ls[3]), classes, time: castTime(f['Casting Time']),
      range: f.Range, comp: f.Components, dur: f.Duration, conc: /^Concentration/.test(f.Duration), ritual: !!ls[4], fx: dmg ? 'damage' : 'other'
    };
    Object.assign(e, atkOrSave(effect));
    if (dmg) {
      e.dice = dmg[1].replace(/ /g, '');
      e.dtype = DAMAGE_TYPES.find((t) => t.toLowerCase() === dmg[2].toLowerCase());
      const slotDice = higher && /\+?(\d+d\d+) (?:per|for each) (?:spell )?slot level above/.exec(higher)?.[1];
      if (lvl === 0 && upgrade) e.scale = 'cantrip';
      else if (slotDice) e.scale = `${slotDice}/slot`;
    }
    if (higher) e.higher = higher;
    return e;
  }));
}

// ---- Racial feats (XGE p.73–75) ----

// The race a feat asks for, as the book prints it after "Prerequisite: ", → a prereq term. The 2024 species stand in for
// the 2014 races; Half-elf has no 2024 species, Half-orc becomes Orc, and kin count as their parent race (the Monsters of
// the Multiverse and Astral elves as Elf, the Deep Gnome as Gnome, the Duergar as Dwarf). An Elf lineage is the 2024
// lineage trait of that name.
const ELF = 'species=elf|eladrin|sea-elf|shadar-kai|astral-elf';
export const RACE_PREREQ: Record<string, string> = {
  Dragonborn: 'species=dragonborn', Dwarf: 'species=dwarf|duergar', 'Dwarf or a Small race': 'species=dwarf|duergar|small',
  'Elf (drow)': 'feature=drow', 'Elf (high)': 'feature=high-elf', 'Elf (wood)': 'feature=wood-elf', 'Elf or half-elf': ELF,
  Gnome: 'species=gnome|deep-gnome', 'Half-elf, half-orc or human': 'species=human|orc', 'Half-orc': 'species=orc',
  Halfling: 'species=halfling', Tiefling: 'species=tiefling'
};
// A 2014 racial trait the feat names, and the 2024 trait the sheet has for it.
const FEAT_NOTES: Record<string, string> = {
  'Bountiful Luck': 'the Lucky trait is the Halfling\u2019s Luck trait.',
  'Dragon Fear': 'the Breath Weapon is the 2024 Dragonborn\u2019s.',
  'Orcish Fury': 'Relentless Endurance is the Orc\u2019s trait.'
};
const ABIL_NAME: Record<string, string> = { str: 'STR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'WIS', cha: 'CHA' };
// "+1 Constitution." → one abil grant; "+1 Strength, Constitution or Charisma." → a choice of one, as the SRD's Grappler.
export function increaseOf(line: string): Spec | undefined {
  const m = /^\+1 (.+?)\.?$/.exec(line.trim());
  if (!m) return undefined;
  const abs = m[1].split(/, | or /).map((n) => ab(n));
  if (abs.some((a) => !a)) return undefined;
  const one = (a: string, id: string): GrantSpec => ({ id, kind: 'abil', name: `${ABIL_NAME[a]} +1`, ab: a, val: '1', cap: 20 });
  if (abs.length === 1) return one(abs[0], 'asi');
  const ch: ChoiceSpec = { kind: 'choice', id: 'asi', name: 'Ability Score Increase', pick: 1, options: abs.map((a, i) => one(a, 'o' + (i + 1))) };
  return ch;
}
const PREREQ = /^\*Prerequisite: (.+)\*$/;
export function parseXgeFeatsMd(md: string): FeatEntry[] {
  return blocks(md).filter((b) => b.lines.some((l) => PREREQ.test(l.trim()))).map((b) => named(b, () => {
    const race = b.lines.map((l) => PREREQ.exec(l.trim())?.[1]).find(Boolean)!;
    const prereq = RACE_PREREQ[race];
    if (!prereq) throw new Error(`unknown race ${race}`);
    const bullets = plain(b.lines.filter((l) => !PREREQ.test(l.trim())));
    const inc = bullets.map(increaseOf).find(Boolean);
    const note = FEAT_NOTES[b.title];
    return {
      id: catalogId('feat', b.title), kind: 'feat', name: b.title, src: 'xge', cat: 'general', prereq,
      desc: join([...bullets, note && `On this sheet: ${note}`]), grants: inc ? [inc] : []
    };
  }));
}

// ---- Common magic items (XGE p.136–140) ----

// The table under Common Magic Items, one item per row. Only the three items no other book prints are kept (the rest
// drop as reprints), so only the arrow needs a base (magic ammunition: 'ammo' of the arrows); charges come from the overlay.
export function parseXgeItemsMd(md: string): ItemEntry[] {
  const b = blocks(md).find((x) => x.depth === 2 && x.title === 'Common Magic Items');
  return table(b?.lines ?? []).map((r) => named({ title: r.Item, depth: 3, lines: [] }, () => {
    if (!r.Type || !r.Attunement || r.Effect === undefined) throw new Error('bad row');
    const by = /^Yes, (by .+)$/.exec(r.Attunement)?.[1];
    return {
      id: catalogId('item', r.Item), kind: 'item', name: r.Item, src: 'xge',
      desc: join([by && `Requires attunement ${by}.`, clean(r.Effect)]), cat: 'magic', rarity: 'Common',
      ...(r.Attunement.startsWith('Yes') ? { attune: true } : {}), ...(r.Type === 'Weapon (arrow)' ? { base: 'ammo', baseOf: 'item/arrows' } : {})
    };
  }));
}

// ---- Subclasses (XGE p.9–60) ----

// A line "On this sheet: …" on the features the app handles differently from the book, by id without 'feature/'.
const FOCUS = 'it spends Focus Points (the 2014 book says ki points).';
const BLESSED = 'not in your numbers, because the 2024 Cleric\u2019s Blessed Strikes covers it.';
export const SHEET_NOTES: Record<string, string> = {
  'barbarian/path-of-the-storm-herald/storm-aura': 'switch its effect on while you rage; the sheet doesn\u2019t tie it to Rage.',
  'cleric/forge-domain/divine-strike': BLESSED,
  'cleric/grave-domain/potent-spellcasting': BLESSED,
  'monk/way-of-the-drunken-master/tipsy-sway': FOCUS,
  'monk/way-of-the-drunken-master/drunkards-luck': FOCUS,
  'monk/way-of-the-kensei/one-with-the-blade': FOCUS,
  'monk/way-of-the-kensei/sharpen-the-blade': FOCUS,
  'monk/way-of-the-sun-soul/radiant-sun-bolt': `it rolls your Martial Arts die; the 2014 book prints a d4 that scales the same way. Its second attack ${FOCUS}`,
  'monk/way-of-the-sun-soul/searing-arc-strike': FOCUS,
  'monk/way-of-the-sun-soul/searing-sunburst': FOCUS,
  'warlock/the-hexblade/expanded-spell-list': 'the spells are always prepared.'
};
// Headings under a class that are not subclasses: the Druid's beast shapes and the Warlock's invocation table.
const NOT_SUBCLASS = new Set(['Learning Beast Shapes', 'Eldritch Invocations']);
// The spells a domain or oath gets have no level in the heading: the subclass's first one.
const FIRST: Record<string, number> = { cleric: 1, paladin: 3 };
// '## <Class>: <group>', then '### <Subclass>' and '#### Level N: <Feature>'. Arcane Shot Options is skipped with its
// text: the Arcane Archer is a reprint and drops. Another '####' belongs to the feature before it.
export function parseXgeSubclassesMd(md: string): [SubclassEntry[], FeatureEntry[]] {
  const subs: SubclassEntry[] = [], feats: FeatureEntry[] = [];
  let cls = '', sub: SubclassEntry | null = null, own: FeatureEntry[] = [];
  const close = () => {
    if (!sub) return;
    for (const e of own) { const note = SHEET_NOTES[e.id.slice('feature/'.length)]; if (note) e.desc = join([e.desc, `On this sheet: ${note}`]); }
    sub.desc = 'Features: ' + own.map((e) => `${e.name} (level ${e.lvl})`).join(', ');
    subs.push(sub); feats.push(...own); sub = null; own = [];
  };
  for (const b of blocks(md)) named(b, () => {
    if (b.depth <= 2) { close(); cls = b.depth === 2 ? slug(b.title.split(':')[0]) : ''; return; }
    if (b.depth === 3) {
      close();
      if (!cls) throw new Error('no class');
      if (!NOT_SUBCLASS.has(b.title)) sub = { id: catalogId('subclass', b.title, [cls]), kind: 'subclass', name: b.title, src: 'xge', cls, desc: '' };
      return;
    }
    if (!sub) return;
    const m = /^Level (\d+): (.+)$/.exec(b.title), spells = /^(Domain|Oath) Spells$/.test(b.title);
    if (b.title === 'Arcane Shot Options') return;
    if (m || spells) {
      const lvl = m ? Number(m[1]) : FIRST[cls];
      if (!lvl) throw new Error(`no first level for ${cls}`);
      const name = m ? m[2] : b.title;
      own.push({ id: catalogId('feature', name, [cls, sub.name]), kind: 'feature', name, src: 'xge', cls, sub: slug(sub.name), lvl, desc: join(plain(b.lines)), grants: [] });
      return;
    }
    const e = own[own.length - 1];
    if (!e) throw new Error('no level');
    e.desc = join([e.desc, b.title, ...plain(b.lines)]);
  });
  close();
  return [subs, feats];
}
// Every note names a feature. Xanathar's notes are spread over two files, so this runs on both files' features together; parse-bhb.ts's notes use it too.
export function checkSheetNotes(feats: FeatureEntry[], notes: Record<string, string> = SHEET_NOTES): void {
  const ids = new Set(feats.map((e) => e.id.slice('feature/'.length)));
  const unused = Object.keys(notes).filter((k) => !ids.has(k));
  if (unused.length) throw new Error(`SHEET_NOTES with no feature: ${unused.join(', ')}`);
}

// ---- Eldritch Invocations (XGE p.56–57) ----

// One term of the table's Prerequisite cell: "Nth level" or "Pact of the X" become prereq terms, a term naming a spell
// ("*eldritch blast*", "*hex* spell or a warlock feature that curses") stays text, because no prereq term reads spells.
function invocationTerm(t: string): string | null {
  const lvl = /^(\d+)(?:st|nd|rd|th) level$/.exec(t);
  if (lvl) return `lvl>=${lvl[1]}`;
  if (/^Pact of the \w+$/.test(t)) return `feature=${slug(t)}`;
  if (/^\*[^*]+\*/.test(t)) return null;
  throw new Error(`unknown prerequisite "${t}"`);
}
// The table under '### Eldritch Invocations'. A cell splits on ', ' only before a level, a pact or a *spell*, so the text
// after a spell ("or a warlock feature that curses") stays in its term. lvl is the level term's, else 1 (as the SRD's Armor of Shadows).
export function parseXgeInvocationsMd(md: string): FeatureEntry[] {
  const head = blocks(md).find((b) => b.title === 'Eldritch Invocations');
  if (!head) return [];
  return table(head.lines).map((r) => named({ title: r.Invocation, depth: head.depth, lines: [] }, () => {
    const cell = r.Prerequisite === '—' ? '' : r.Prerequisite, terms = cell ? cell.split(/, (?=\d|Pact |\*)/).map(invocationTerm) : [];
    const prereq = terms.filter((t): t is string => !!t).join(';'), lvl = Number(/lvl>=(\d+)/.exec(prereq)?.[1] ?? 1);
    const text = terms.includes(null) ? `Prerequisite: ${cell.replace(/\*/g, '')}.` : '';
    return { id: catalogId('feature', r.Invocation, ['warlock']), kind: 'feature', name: r.Invocation, src: 'xge', cls: 'warlock', lvl, of: 'invocation',
      ...(prereq ? { prereq } : {}), desc: join([clean(r.Effect), text]), grants: [] } satisfies FeatureEntry;
  }));
}
