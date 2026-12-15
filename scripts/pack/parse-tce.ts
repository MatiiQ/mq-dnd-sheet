// Tasha's Cauldron of Everything (TCE) markdown in reference/tasha/ → catalog entries with src 'tce', built into the same
// pack as the PHB. The files are condensed, and their 2014 text stays as printed; only the fields that code reads (casting
// time, school, damage type, rarity) take the catalog's spelling. The Artificer isn't in the app, so nothing here names
// it. Grants come from the reference/authored/tce-*.json overlays.
import { catalogId, DAMAGE_TYPES, slug, type FeatEntry, type FeatureEntry, type ItemEntry, type SpellEntry, type SubclassEntry } from '../../src/catalog/schema.ts';
import { ab, atkOrSave, blocks, clean, DAMAGE, fields, named, none, plain, prereqMd, table, under } from './parse.ts';

export const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
export const join = (lines: (string | undefined)[]) => lines.filter(Boolean).join('\n');

// ---- Spells (TCE p.105–117) ----

const LEVEL = /^(?:(\d)(?:st|nd|rd|th)-level (\w+)|(\w+) cantrip)$/;
const SPELL_FIELDS = ['Level/School', 'Classes', 'Casting Time', 'Range', 'Components', 'Duration', 'Effect'];
export const DAMAGE_ANY_CASE = new RegExp(DAMAGE.source, 'i');
// "1 bonus action" → "Bonus Action": the catalog's spelling, which econOf reads.
export const castTime = (t: string) => t.replace(/^1 (bonus action|action|reaction)/, (_, x: string) => x.split(' ').map(upper).join(' '));
export function parseTceSpellsMd(md: string): SpellEntry[] {
  const all = blocks(md), out: SpellEntry[] = [];
  const summon = all.find((b) => b.title === 'Shared summon rules');
  for (const b of under(all, /^Spell Descriptions$/)) {
    // The stat block of the spell before it.
    if (b.depth > 3) { const e = out[out.length - 1]; e.desc = join([e.desc, b.title, ...plain(b.lines)]); continue; }
    out.push(named(b, () => {
      const f = fields(b.lines), missing = SPELL_FIELDS.find((k) => !f[k]);
      if (missing) throw new Error(`no ${missing}`);
      const ls = LEVEL.exec(f['Level/School']);
      if (!ls) throw new Error(`bad Level/School ${JSON.stringify(f['Level/School'])}`);
      const lvl = Number(ls[1] ?? 0), effect = clean(f.Effect);
      const upgrade = none(f['Cantrip Upgrade']) ? undefined : clean(f['Cantrip Upgrade']);
      const higher = none(f['Higher Levels']) ? undefined : clean(f['Higher Levels']);
      const classes = f.Classes.split(/,\s*/).filter((c) => c !== 'Artificer').map(slug).join(',');
      if (!classes) throw new Error('no class');
      const shared = /Shared summon rules apply/.test(effect);
      if (shared && !summon) throw new Error('no "Shared summon rules" paragraph');
      // A cantrip cast through a weapon is that weapon's attack with a rider: its dice aren't the spell's own (TCE p.106–107).
      const byWeapon = /weapon used in the casting/.test(effect);
      const dmg = byWeapon ? null : DAMAGE_ANY_CASE.exec(effect);
      const e: SpellEntry = {
        id: catalogId('spell', b.title), kind: 'spell', name: b.title, src: 'tce',
        desc: join([...(shared ? plain(summon!.lines) : []), effect, ...plain(b.lines.filter((l) => !/^- \*\*.+?:\*\*/.test(l))),
          upgrade && `Cantrip Upgrade: ${upgrade}`, higher && `Higher Levels: ${higher}`]),
        lvl, school: upper(ls[2] ?? ls[3]), classes, time: castTime(f['Casting Time']),
        range: f.Range, comp: f.Components, dur: f.Duration, conc: /^Concentration/.test(f.Duration), ritual: false, fx: dmg ? 'damage' : 'other'
      };
      if (!byWeapon) Object.assign(e, atkOrSave(effect));
      if (dmg) {
        e.dice = dmg[1].replace(/ /g, '');
        e.dtype = DAMAGE_TYPES.find((t) => t.toLowerCase() === dmg[2].toLowerCase());
        const slotDice = higher && /(\d+d\d+) for each (?:spell )?slot level above/.exec(higher)?.[1];
        if (lvl === 0 && upgrade) e.scale = 'cantrip';
        else if (slotDice) e.scale = `${slotDice}/slot`;
      }
      if (higher) e.higher = higher;
      return e;
    }));
  }
  return out;
}

// ---- Feats (TCE p.79–81) ----

const PREREQ = /^\*Prerequisite: (.+)\*$/;
// The table at the top of the file has the ability increases, the headings have the text.
export function parseTceFeatsMd(md: string): FeatEntry[] {
  const all = blocks(md), feats = all.filter((b) => b.depth === 2);
  const increase = new Map(table(all.find((b) => b.depth === 1)?.lines ?? []).map((r) => [r.Feat, r['Ability increase']]));
  for (const b of feats) if (!increase.has(b.title)) throw new Error(`${b.title}: not in the summary table`);
  for (const name of increase.keys()) if (!feats.some((b) => b.title === name)) throw new Error(`${name}: in the summary table, no heading`);
  return feats.filter((b) => b.title !== 'Artificer Initiate').map((b) => named(b, () => {
    const pre = b.lines.map((l) => PREREQ.exec(l.trim())?.[1]).find(Boolean);
    // Only a fixed ability gives a grant. Every feat with a choice of abilities is a reprint, and the build drops it.
    const one = /^(Str|Dex|Con|Int|Wis|Cha) \+1$/.exec(increase.get(b.title)!)?.[1];
    return {
      id: catalogId('feat', b.title), kind: 'feat', name: b.title, src: 'tce', cat: 'general',
      desc: join(plain(b.lines.filter((l) => !PREREQ.test(l.trim())))), ...(pre ? { prereq: prereqMd(pre) } : {}),
      grants: one ? [{ id: 'asi', kind: 'abil', name: `${one.toUpperCase()} +1`, ab: ab(one), val: '1', cap: 20 }] : []
    };
  }));
}

// ---- Magic items (TCE p.117–137) ----

const TYPE = /^\*(Wondrous item|Weapon)(?: \(([^)]*)\))?, (.+?)(?: \((requires attunement[^)]*)\))?\*$/;
const CHARGES = /(\d+) charges(?:, | \()regain(?:s|ing) (\d+d\d+|all) (?:daily )?at dawn/;
// A text that the book prints once for many items, and the items it belongs to.
interface Shared { name: string; lines: string[]; of: (body: string, typed: string) => boolean; used?: boolean }
export function parseTceItemsMd(md: string): ItemEntry[] {
  const all = blocks(md), out: ItemEntry[] = [];
  const section = (title: string) => all.find((b) => b.depth === 2 && b.title === title)?.lines ?? [];
  const tattoos = section('Magic Tattoos'), coverage = tattoos.findIndex((l) => l.startsWith('**Magic Tattoo Coverage**'));
  const texts: Shared[] = [
    { name: 'Tattoo Attunement', lines: tattoos.filter((l) => l.startsWith('**Tattoo Attunement**')), of: (body) => body.includes('Tattoo Attunement applies') },
    { name: 'Magic Tattoo Coverage', lines: coverage < 0 ? [] : tattoos.slice(coverage).filter((l, i) => i === 0 || l.startsWith('|')), of: (_, typed) => typed === 'tattoo' },
    { name: 'Spellbook items', lines: section('Spellbook items'), of: (body) => body.includes('Spellbook item (') },
    { name: 'Sorcerer shards', lines: section('Sorcerer shards'), of: (body) => body.includes('Sorcerer shard (') }
  ];
  for (const b of under(all, /^Magic Item Descriptions$/)) {
    // The stat block of the item before it.
    if (b.depth > 3) { const e = out[out.length - 1]; e.desc = join([e.desc, b.title, ...plain(b.lines)]); continue; }
    named(b, () => {
      const at = b.lines.findIndex((l) => l.trim()), m = TYPE.exec(b.lines[at]?.trim() ?? '');
      if (!m) throw new Error('no type line');
      const [, type, typed = '', rarity, attune] = m, body = b.lines.slice(at + 1);
      if (/by an artificer/.test(attune ?? '')) return;
      const shared = texts.filter((t) => t.of(body.join('\n'), typed));
      for (const t of shared) {
        if (!t.lines.some((l) => l.trim())) throw new Error(`no "${t.name}" paragraph`);
        t.used = true;
      }
      const lines = [...body, ...shared.flatMap((t) => t.lines)];
      const e: ItemEntry = {
        id: catalogId('item', b.title), kind: 'item', name: b.title, src: 'tce',
        desc: join([attune && / by /.test(attune) ? upper(attune) : undefined, ...plain(lines)]),
        cat: 'magic', rarity: rarity.replace(/\b[a-z]/g, (c) => c.toUpperCase()), ...(attune ? { attune: true } : {})
      };
      // A table's row can name charges of its own (one tooth of the Teeth of Dahlver-Nar, TCE p.136).
      const charges = CHARGES.exec(plain(lines.filter((l) => !l.trim().startsWith('|'))).join('\n'));
      if (charges) {
        e.charges = charges[1];
        e.recharge = 'dawn';
        if (charges[2] !== 'all') { e.regain = charges[2]; e.regainOn = 'dawn'; }
      }
      if (type === 'Weapon') {
        e.base = catalogId('item', typed);
        if (rarity.includes('(+1)')) e.magicPick = true;
      }
      out.push(e);
    });
  }
  const unused = texts.find((t) => !t.used && t.lines.length);
  if (unused) throw new Error(`"${unused.name}" paragraph: no item uses it`);
  return out;
}

// ---- Subclasses and optional class features (TCE p.24–78) ----

// What the sheet does differently from the book, in the app's own words: feature id without "feature/" → sentence.
const FOCUS = 'it spends Focus Points (the 2014 book says ki points).';
const PREPARED = 'these spells are always prepared, as a 2024 patron’s are. The 2014 book only adds them to your list.';
const BLESSED = 'not in your numbers, because the 2024 Cleric’s Blessed Strikes covers it.';
const GIANT = 'Giant’s Might shows the larger die by itself.';
const HARNESS = 'one use takes from two counters: the action row spends a Channel Divinity use, and you lower this feature’s own counter by hand.';
export const SHEET_NOTES: Record<string, string> = {
  'cleric/harness-divine-power': HARNESS,
  'cleric/order-domain/divine-strike': BLESSED,
  'cleric/twilight-domain/divine-strike': BLESSED,
  'cleric/peace-domain/potent-spellcasting': BLESSED,
  'fighter/rune-knight/rune-carver': 'every rune you know counts as carried.',
  'fighter/rune-knight/great-stature': GIANT,
  'fighter/rune-knight/runic-juggernaut': GIANT,
  'fighter/rune-knight/master-of-runes': 'each rune’s counter goes to 2 by itself.',
  'monk/ki-fueled-attack': 'it works after you spend Focus Points (the 2014 book says ki points). It costs none itself.',
  'monk/quickened-healing': FOCUS,
  'monk/focused-aim': `${FOCUS} Lower the counter by hand.`,
  'monk/way-of-the-astral-self/arms-of-the-astral-self': FOCUS,
  'monk/way-of-the-astral-self/visage-of-the-astral-self': FOCUS,
  'monk/way-of-the-astral-self/awakened-astral-self': FOCUS,
  'paladin/harness-divine-power': HARNESS,
  'ranger/favored-foe': 'it takes the place of Favored Enemy, which you remove by hand. Start and end Concentration by hand too.',
  'ranger/primal-awareness': 'these spells are always prepared. It replaces a 2014 feature that the 2024 Ranger doesn’t have, so you remove nothing for it.',
  'ranger/swarmkeeper/mighty-swarm': 'Gathered Swarm shows the larger die by itself.',
  'rogue/phantom/tokens-of-the-departed': 'switch the effect on while you carry a trinket, and again after each Long Rest, which switches it off. Count the trinkets by hand.',
  'warlock/the-fathomless/expanded-spell-list': PREPARED,
  'warlock/the-genie/expanded-spell-list': `${PREPARED} Your genie’s own column comes with Genie’s Vessel. Wish can be your level 9 Mystic Arcanum: add it by hand.`,
  'warlock/the-genie/elemental-gift': 'the Resistance comes from the genie picked on Genie’s Vessel.',
  'warlock/pact-of-the-talisman': 'it is one of your Eldritch Invocations, as the 2024 pacts are.',
  'warlock/far-scribe': 'Sending is always prepared. Cast it without lowering a slot.',
  'warlock/undying-servitude': 'Animate Dead is always prepared, so a spell slot can cast it too.',
  'wizard/bladesinging/song-of-victory': 'the damage counts while Bladesong is switched on.'
};
const sheetNote = (e: FeatureEntry) => { const note = SHEET_NOTES[e.id.slice('feature/'.length)]; return note && `On this sheet: ${note}`; };

// The optional class features the app has, by class slug. The rest of each section is left out: the 2024 class has it
// already, it is a swap made by hand, or it is a list of options, which `OPTIONS` reads.
export const OPTIONAL: Record<string, string[]> = {
  bard: ['Magical Inspiration'], cleric: ['Harness Divine Power'], monk: ['Dedicated Weapon', 'Ki-Fueled Attack', 'Quickened Healing', 'Focused Aim'],
  paladin: ['Harness Divine Power'], ranger: ['Favored Foe', 'Primal Awareness'], sorcerer: ['Magical Guidance']
};
const OPTIONAL_FEATURE = /^.+ \((\d+)(?:st|nd|rd|th) level(?:; replaces .+)?\)$/;
// The named features of one class file; cls is the class's slug. A name without a heading stops the build.
export function parseTceOptionalMd(md: string, cls: string, names: string[] = OPTIONAL[cls] ?? []): FeatureEntry[] {
  const missing = new Set(names), out: FeatureEntry[] = [];
  for (const b of under(blocks(md), /^Optional Class Features?$/)) {
    const name = names.find((n) => b.title === n || b.title.startsWith(n + ' ('));
    if (!name) continue;
    missing.delete(name);
    out.push(named(b, () => {
      const m = OPTIONAL_FEATURE.exec(b.title);
      if (!m) throw new Error('no level');
      const e: FeatureEntry = { id: catalogId('feature', name, [cls]), kind: 'feature', name, src: 'tce', cls, lvl: Number(m[1]), optional: true, desc: '', grants: [] };
      e.desc = join([...plain(b.lines), sheetNote(e)]);
      return e;
    }));
  }
  if (missing.size) throw new Error(`no optional feature ${[...missing].join(', ')}`);
  return out;
}

// The options that pools the app has already offer (TCE p.41–42, p.70–71), by class slug. Named, because the same lists
// hold options of the 2024 PHB, and two Fighting Styles that are no feats in 2024 (Blessed Warrior, Druidic Warrior).
export const OPTIONS: Record<string, string[]> = {
  fighter: ['Brace', 'Grappling Strike', 'Quick Toss', 'Superior Technique'],
  warlock: ['Pact of the Talisman', 'Bond of the Talisman', 'Far Scribe', 'Protection of the Talisman', 'Rebuke of the Talisman', 'Undying Servitude']
};
const OPTION = /^(?:- )?\*\*(.+?)\.\*\* (.+)$/;
const PACT = /^Pact Boon Option \((\d+)(?:st|nd|rd|th) level\)$/;
// One prerequisite term of the invocation table: "12th-level warlock" or "Pact of the X".
function prereqTerm(t: string): string {
  const lvl = /^(\d+)(?:st|nd|rd|th)-level warlock$/.exec(t);
  if (lvl) return `lvl>=${lvl[1]}`;
  if (/^Pact of the \w+$/.test(t)) return `feature=${slug(t)}`;
  throw new Error(`unknown prerequisite "${t}"`);
}
// The named options of one class file; cls is the class's slug. Fighting styles become style feats, the pact and the
// invocations Eldritch Invocations, the maneuvers Battle Master maneuvers. A name without an option stops the build.
export function parseTceOptionsMd(md: string, cls: string, names: string[] = OPTIONS[cls] ?? []): (FeatureEntry | FeatEntry)[] {
  const missing = new Set(names), out: (FeatureEntry | FeatEntry)[] = [];
  for (const b of blocks(md)) {
    const pact = PACT.exec(b.title), style = b.title.startsWith('Fighting Style Options');
    if (!pact && !style && b.title !== 'Maneuver Options' && b.title !== 'Eldritch Invocation Options') continue;
    const rows = table(b.lines);
    for (const l of b.lines) {
      const m = OPTION.exec(l.trim());
      if (!m || !missing.has(m[1])) continue;
      const [, name, text] = m;
      missing.delete(name);
      out.push(named(b, () => {
        if (style) return { id: catalogId('feat', name), kind: 'feat', name, src: 'tce', cat: 'style', prereq: 'feature=fighting-style', desc: clean(text), grants: [] } satisfies FeatEntry;
        if (b.title === 'Maneuver Options')
          return { id: catalogId('feature', name, [cls, 'Battle Master']), kind: 'feature', name, src: 'tce', cls, sub: 'battle-master', lvl: 3, of: 'maneuver', desc: clean(text), grants: [] } satisfies FeatureEntry;
        let cell: string | undefined, prereq: string;
        if (pact) prereq = `lvl>=${pact[1]}`;
        else {
          const row = rows.find((r) => r.Invocation === name);
          if (!row) throw new Error(`${name}: not in the table`);
          cell = none(row.Prerequisite) ? undefined : row.Prerequisite;
          try { prereq = cell ? cell.split(', ').map(prereqTerm).join(';') : ''; } catch (e) { throw new Error(`${name}: ${e instanceof Error ? e.message : e}`); }
        }
        const lvl = Number(/lvl>=(\d+)/.exec(prereq)?.[1] ?? 1);
        const e: FeatureEntry = { id: catalogId('feature', name, [cls]), kind: 'feature', name, src: 'tce', cls, lvl, of: 'invocation', ...(prereq ? { prereq } : {}), desc: '', grants: [] };
        e.desc = join([cell && `Prerequisite: ${cell}`, clean(text), sheetNote(e)]);
        return e;
      }));
    }
  }
  if (missing.size) throw new Error(`no option ${[...missing].join(', ')}`);
  return out;
}

const FEATURE = /^(.+) \((\d+)(?:st|nd|rd|th) level\)$/;
// Sections whose features have levels, but that are no subclass: options for every member of the class (the Rogue's
// heading is singular), and the Beast Master's companion (TCE p.61), which the 2024 Beast Master has.
const NO_SUBCLASS = /^(?:Optional Class Features?|Beast Master Companions)$/;
const RUNE = /^- \*\*(.+? Rune)(?: \((\d+)th level or higher\))?\.\*\* (.+)$/;
const RUNE_LVL = 3;
// One class file; cls is the class's slug, the file's name.
export function parseTceSubclassesMd(md: string, cls: string): [SubclassEntry[], FeatureEntry[]] {
  const all = blocks(md), subs: SubclassEntry[] = [], feats: FeatureEntry[] = [];
  all.forEach((head, at) => {
    if (head.depth !== 2 || NO_SUBCLASS.test(head.title)) return;
    const end = all.findIndex((b, i) => i > at && b.depth <= 2), inside = all.slice(at + 1, end < 0 ? all.length : end);
    if (!inside.some((b) => b.depth === 3 && FEATURE.test(b.title))) return;
    const own: FeatureEntry[] = [];
    const feature = (name: string, lvl: number, desc: string): FeatureEntry =>
      ({ id: catalogId('feature', name, [cls, head.title]), kind: 'feature', name, src: 'tce', cls, sub: slug(head.title), lvl, desc, grants: [] });
    for (const b of inside) named(b, () => {
      // A stat block belongs to the feature before it.
      if (b.depth > 3) { const e = own[own.length - 1]; e.desc = join([e.desc, b.title, ...plain(b.lines)]); return; }
      const m = FEATURE.exec(b.title);
      if (!m) throw new Error('no level');
      const carver = m[1] === 'Rune Carver', runes = carver ? b.lines.map((l) => RUNE.exec(l)).filter((r) => !!r) : [];
      if (carver && !runes.length) throw new Error('no runes');
      own.push(feature(m[1], Number(m[2]), join(plain(carver ? b.lines.filter((l) => !RUNE.test(l)) : b.lines))));
      for (const [, name, lvl, text] of runes) own.push({ ...feature(name, Number(lvl ?? RUNE_LVL), clean(text)), of: 'rune', ...(lvl ? { prereq: `lvl>=${lvl}` } : {}) });
    });
    for (const e of own) e.desc = join([e.desc, sheetNote(e)]);
    // The intro and the deities are flavour: the description is the subclass's features.
    subs.push({ id: catalogId('subclass', head.title, [cls]), kind: 'subclass', name: head.title, src: 'tce', cls,
      desc: 'Features: ' + own.filter((e) => !e.of).map((e) => `${e.name} (level ${e.lvl})`).join(', ') });
    feats.push(...own);
  });
  return [subs, feats];
}
