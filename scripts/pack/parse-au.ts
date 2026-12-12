// Arcana Unleashed (AU) markdown in reference/arcana-unleashed/ → catalog entries with src 'au', built into the same
// pack as the PHB. The AU files are the book's full text, so descriptions keep the rules and drop flavour: blockquotes,
// a subclass's tagline and intro, a background's faction prose (spec 2026-12-09 §3a). Grants come from the
// reference/authored/au-*.json overlays. (AU p.N) is the PDF page of resources/Arcana Unleashed.pdf, with no −1.
import { catalogId, slug, type BackgroundEntry, type FeatEntry, type FeatureEntry, type ItemEntry, type SpellEntry, type SubclassEntry } from '../../src/catalog/schema.ts';
import { ab, blocks, clean, DAMAGE, named, plain, prereqMd, saveOf, table, type Block } from './parse.ts';

// Page markers, the source comment, blockquotes (quotes and their speakers) and the transcriber's "*(Extraction note: …)*"
// asides go before anything is parsed.
const prep = (md: string) => md.split('\n').filter((l) => !/^\s*<!--.*-->\s*$/.test(l) && !l.startsWith('>') && !l.startsWith('*(Extraction note')).join('\n');
const text = (lines: string[]) => plain(lines).join('\n');
const firstAt = (b: Block) => b.lines.findIndex((l) => l.trim());
const boldFields = (lines: string[]) => Object.fromEntries(lines.map((l) => /^\*\*(.+?):\*\* ?(.*)$/.exec(l.trim())).filter((m) => !!m).map((m) => [m![1], m![2].trim()]));

// ---- Subclasses (AU p.12–25) ----

// "### Arcane Archer (Fighter)": a subclass. Any other ### inside a subclass is a stat block (Vestige Companion, AU p.18).
const SUB_HEAD = /^(.+) \(([A-Z][a-z]+)\)$/;
// The Warrior of the Mystic Arts table's slot-level column header, which the extraction put in its first data row (AU p.15).
const SLOT_HEADER_ROW = /^\|\s*1\s*\|\s*2\s*\|\s*3\s*\|\s*4\s*\|/;
// The one block of options in AU's subclasses: Arcane Shot Options (AU p.14), learned from Fighter level 3.
const OPTIONS = / Options$/;
const OPTIONS_LVL = 3;
export function parseAuSubclassesMd(md: string): [SubclassEntry[], FeatureEntry[]] {
  const subs: SubclassEntry[] = [], feats: FeatureEntry[] = [];
  let sub: { name: string; cls: string } | undefined, last: FeatureEntry | undefined;
  for (const b0 of blocks(prep(md))) {
    const b = { ...b0, lines: b0.lines.filter((l) => !SLOT_HEADER_ROW.test(l.trim())) };
    named(b, () => {
      const head = b.depth === 3 ? SUB_HEAD.exec(b.title) : null;
      if (head) {
        sub = { name: head[1], cls: head[2] };
        last = undefined;
        // The tagline and intro prose are flavour: the description is the subclass's features, filled in below.
        subs.push({ id: catalogId('subclass', sub.name, [sub.cls]), kind: 'subclass', name: sub.name, src: 'au', cls: slug(sub.cls), desc: '' });
        return;
      }
      if (!sub || b.depth < 3) return;
      const lv = b.depth === 4 ? /^Level (\d+): (.+)$/.exec(b.title) : null;
      if (lv) {
        last = { id: catalogId('feature', lv[2], [sub.cls, sub.name]), kind: 'feature', name: lv[2], src: 'au', cls: slug(sub.cls), sub: slug(sub.name),
          lvl: Number(lv[1]), desc: text(b.lines), grants: [] };
        feats.push(last);
        return;
      }
      if (b.depth === 4 && OPTIONS.test(b.title)) {
        // Each "**Name.** …" paragraph is one option; the paragraphs after it, up to the next name, are its text.
        let opt: FeatureEntry | undefined;
        for (const l of b.lines.filter((x) => x.trim())) {
          const m = /^\*\*(.+?)\.\*\* ?(.*)$/.exec(l.trim());
          if (m) {
            opt = { id: catalogId('feature', m[1], [sub.cls, sub.name]), kind: 'feature', name: m[1], src: 'au', cls: slug(sub.cls), sub: slug(sub.name),
              lvl: OPTIONS_LVL, of: 'arcane-shot', desc: clean(m[2]), grants: [] };
            feats.push(opt);
          } else if (opt) opt.desc += '\n' + clean(l);
        }
        return;
      }
      // A table, a "Recovering …" heading or a stat block without "Level N:" belongs to the feature before it.
      if (last) last.desc = [last.desc, b.title, text(b.lines)].filter(Boolean).join('\n');
    });
  }
  for (const s of subs) {
    const own = feats.filter((f) => f.cls === s.cls && f.sub === s.id.split('/')[2] && !f.of);
    s.desc = 'Features: ' + own.map((f) => `${f.name} (level ${f.lvl})`).join(', ');
  }
  return [subs, feats];
}

// ---- Feats (AU p.31–40) ----

// The line under each feat's heading: "General Feat (Prerequisite: Level 4+, Spellcasting or Pact Magic Feature)".
const FEAT_LINE = /^(Origin|General|Fighting Style|Epic Boon) Feat(?: \(Prerequisite: (.+)\))?$/;
const FEAT_CAT: Record<string, FeatEntry['cat']> = { Origin: 'origin', General: 'general', 'Fighting Style': 'style', 'Epic Boon': 'boon' };
export function parseAuFeatsMd(md: string): FeatEntry[] {
  const out: FeatEntry[] = [];
  for (const b of blocks(prep(md))) {
    if (b.depth !== 4) continue;
    named(b, () => {
      const at = firstAt(b), m = at < 0 ? null : FEAT_LINE.exec(b.lines[at].trim());
      if (m) {
        const rest = b.lines.slice(at + 1);
        const e: FeatEntry = { id: catalogId('feat', b.title), kind: 'feat', name: b.title, src: 'au', cat: FEAT_CAT[m[1]], desc: text(rest), grants: [] };
        const pre = prereqMd(m[2]);
        if (pre) e.prereq = pre;
        if (rest.some((l) => l.startsWith('**Repeatable.**'))) e.repeat = true;
        out.push(e);
        return;
      }
      // "<School> Adept Spells" (AU p.34–39) is its feat's table; the Feat List (AU p.31) is no feat.
      const owner = out.find((f) => b.title === f.name + ' Spells');
      if (owner) owner.desc = [owner.desc, b.title, text(b.lines)].join('\n');
    });
  }
  return out;
}

// ---- Backgrounds (AU p.26–30) ----

// Bold field lines without list dashes; equipment is one line, "Choose A or B: (A) …; or (B) …". The faction prose
// after the fields is flavour and dropped.
export function parseAuBackgroundsMd(md: string): BackgroundEntry[] {
  const gp = (s: string | undefined) => Number(/(\d+) GP$/.exec(s ?? '')?.[1] ?? 0);
  return blocks(prep(md)).filter((b) => b.depth === 3 && b.lines.some((l) => l.startsWith('**Ability Scores:**'))).map((b) => named(b, () => {
    const f = boldFields(b.lines);
    const feat = /^(.+?)(?: \((\w+)\))?$/.exec(f.Feat)!;
    const eq = /^Choose A or B: \(A\) (.+); or \(B\) (.+)$/.exec(f.Equipment ?? '');
    if (!eq) throw new Error('no "Choose A or B" equipment line');
    return { id: catalogId('background', b.title), kind: 'background', name: b.title, src: 'au',
      desc: b.lines.filter((l) => /^\*\*.+?:\*\*/.test(l.trim())).map(clean).join('\n'),
      feat: catalogId('feat', feat[1]) + (feat[2] ? `:${slug(feat[2])}` : ''),
      equip: `A: ${eq[1]}; B: ${eq[2]}`, gpA: gp(eq[1]), gpB: gp(eq[2]), grants: [] } satisfies BackgroundEntry;
  }));
}

// ---- Spells (AU p.42–57) ----

// The line under a spell's heading: "Level 7 Abjuration (Sorcerer, Warlock, Wizard)" or "Evocation Cantrip (…)". A
// ### without it is a stat block (Battle Familiar, Dinosaur Spirit, Plant Spirit), kept in its spell's text.
const LEVEL_LINE = /^(?:Level (\d) (\w+)|(\w+) Cantrip) \((.+)\)$/;
const HIGHER = '**Using a Higher-Level Spell Slot.**';
export function parseAuSpellsMd(md: string): SpellEntry[] {
  const out: SpellEntry[] = [];
  for (const b of blocks(prep(md))) {
    if (b.depth !== 3) continue;
    named(b, () => {
      const at = firstAt(b), m = at < 0 ? null : LEVEL_LINE.exec(b.lines[at].trim());
      const last = out.at(-1);
      if (!m) { if (last) last.desc += '\n' + [b.title, text(b.lines)].join('\n'); return; }
      const rest = b.lines.slice(at + 1), f = boldFields(rest);
      const body = rest.filter((l) => !/^\*\*(Casting Time|Range|Components|Duration):\*\*/.test(l.trim()));
      const hi = body.find((l) => l.startsWith(HIGHER));
      const higher = hi ? clean(hi.slice(HIGHER.length)) : undefined;
      const effect = text(body.filter((l) => l !== hi));
      const lvl = m[1] ? Number(m[1]) : 0;
      const time = f['Casting Time'] ?? '';
      const dmg = DAMAGE.exec(effect), heal = /regains? [^.]*?(\d+d\d+(?: ?\+ ?\d+)?)/.exec(effect);
      const fx = dmg && (!heal || dmg.index <= heal.index) ? 'damage' : heal ? 'healing' : 'other';
      const atk = /\b(melee|ranged) spell attack/i.exec(effect), save = saveOf(effect);
      const e: SpellEntry = {
        id: catalogId('spell', b.title), kind: 'spell', name: b.title, src: 'au',
        desc: [effect, higher && `Higher Levels: ${higher}`].filter(Boolean).join('\n'),
        lvl, school: m[2] ?? m[3], classes: m[4].split(/,\s*/).map(slug).join(','), time: time.replace(/ or Ritual$/, ''),
        range: f.Range ?? '', comp: f.Components ?? '', dur: f.Duration ?? '', conc: /^Concentration/.test(f.Duration ?? ''), ritual: / or Ritual$/.test(time), fx
      };
      if (atk && (!save || atk.index < save.index)) e.atk = atk[1].toLowerCase() as 'melee' | 'ranged';
      else if (save) e.save = ab(save.ab);
      if (fx === 'damage') { e.dice = dmg![1].replace(/ /g, ''); e.dtype = dmg![2]; }
      if (fx === 'healing') e.dice = heal![1].replace(/ /g, '');
      const slotDice = higher && /(\d+d\d+) for each (?:spell )?slot level above/.exec(higher)?.[1];
      if (slotDice) e.scale = `${slotDice}/slot`;
      if (higher) e.higher = higher;
      out.push(e);
    });
  }
  return out;
}

// ---- Magic items (AU p.124–139) ----

// "Wondrous Item, Rare (Requires Attunement by a Wizard)", in four items followed on the same line by the first sentence
// (split after the attunement group, or after the rarity without one). A ### without it is no item: the group and
// evolution rule headings, and the four Complex Evolution examples (spec §3).
const TYPE = /^(Armor|Weapon|Wondrous Item|Potion|Ring|Rod|Scroll|Staff|Wand)(?: \(([^)]*)\))?, (Very Rare|Uncommon|Common|Rare|Legendary|Artifact|Rarity Varies)(?: \((Requires Attunement[^)]*)\))?\s*(.*)$/;
// An evolving item's stage: "**Budding (Uncommon).**" (AU p.137).
const STAGE = /^\*\*(.+?) \((Very Rare|Uncommon|Common|Rare|Legendary)\)\.\*\*/;
// The base a typed item names: one item, "Any Ammunition", "Any Light or Medium" or a list to choose from.
function baseOf(type: string, typed: string | undefined): Pick<ItemEntry, 'base' | 'baseOf'> {
  if (!typed) return {};
  if (/^Any Ammunition$/i.test(typed)) return { base: 'ammo' };
  const kind = type === 'Armor' ? 'armor' : 'weapon';
  if (/^Any\b/i.test(typed)) return { base: kind };
  const names = typed.split(/,\s*(?:or\s+)?|\s+or\s+/);
  return names.length > 1 ? { base: kind, baseOf: names.map((n) => catalogId('item', n)).join(',') } : { base: catalogId('item', typed) };
}
// Numbers read from the text, as the SRD item parser reads them: charges and their recharge, the weapon bonus (the last
// one named: an evolving stage's bonus replaces the lower one, AU p.137), a staff wielded as a Quarterstaff.
function numbers(e: ItemEntry): ItemEntry {
  const charges = /(?:has|have|starts with) (\d+d\d+(?: ?\+ ?\d+)?|\d+) charges/.exec(e.desc);
  if (charges) e.charges = charges[1].replace(/ /g, '');
  const regain = /regains? (\d+d\d+(?: ?\+ ?\d+)?|\d+|all) expended charges? daily at dawn/.exec(e.desc);
  if (regain) { e.recharge = 'dawn'; if (regain[1] !== 'all') { e.regain = regain[1].replace(/ /g, ''); e.regainOn = 'dawn'; } }
  else if (charges) e.recharge = 'none';
  const bonus = [...e.desc.matchAll(/\+(\d) bonus to attack rolls and damage rolls|bonus to attack rolls and damage rolls[^.]*? increases to \+(\d)/g)].at(-1);
  if (bonus) e.magic = Number(bonus[1] ?? bonus[2]);
  if (!e.base && /wielded as a magic Quarterstaff/.test(e.desc)) e.base = 'item/quarterstaff';
  return e;
}
export function parseAuItemsMd(md: string): ItemEntry[] {
  const out: ItemEntry[] = [];
  for (const b of blocks(prep(md))) {
    if (b.depth !== 3) continue;
    named(b, () => {
      const at = firstAt(b), m = at < 0 ? null : TYPE.exec(b.lines[at].trim());
      if (!m) return;
      const [, type, typed, rarity, attune, first] = m;
      const restrict = attune && / by /.test(attune) ? [attune] : [];
      const body = [...(first ? [first] : []), ...b.lines.slice(at + 1)];
      const item = (name: string, r: string, lines: string[], extra: string[] = []): ItemEntry => numbers({
        id: catalogId('item', name), kind: 'item', name, src: 'au', desc: [...restrict, text(lines), ...extra].filter(Boolean).join('\n'),
        cat: 'magic', rarity: r, ...(attune ? { attune: true } : {}), ...baseOf(type, typed) });
      const starts = body.flatMap((l, i) => (STAGE.test(l.trim()) ? [i] : []));
      const rows = table(body).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [clean(k), clean(v)]))).filter((r) => r.Rarity);
      if (rarity === 'Rarity Varies' && starts.length) {
        // One entry per stage: the shared intro and every stage up to this one, with this stage's rarity.
        starts.forEach((s, n) => {
          const [, stage, r] = STAGE.exec(body[s].trim())!;
          out.push(item(`${stage} ${b.title}`, r, body.slice(0, starts[n + 1] ?? body.length)));
        });
      } else if (rarity === 'Rarity Varies' && rows.length) {
        // One entry per row of the item's table (the Necklace's gems, AU p.131), with that row's other columns.
        const lines = body.filter((l) => !l.trim().startsWith('|'));
        for (const r of rows) {
          const [key, ...cols] = Object.keys(r);
          out.push(item(`${b.title} (${r[key]})`, r.Rarity, lines, cols.filter((k) => k !== 'Rarity').map((k) => `${k}: ${r[k]}`)));
        }
      } else out.push(item(b.title, rarity, body));
    });
  }
  return out;
}
