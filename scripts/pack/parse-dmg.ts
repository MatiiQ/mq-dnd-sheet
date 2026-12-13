// Dungeon Master's Guide 2024 (DMG) magic items, chapter 7 "Magic Items A–Z", in reference/dmg/01-items-*.md → catalog
// entries with src 'dmg', built into the same pack as the PHB. The build drops the items the SRD also prints
// (dropReprints), so every type line must parse, not only the kept ones. Grants come from reference/authored/dmg-items.json.
import { catalogId, type ItemEntry } from '../../src/catalog/schema.ts';
import { blocks, named, plain } from './parse.ts';

const TYPE = /^\*(Wondrous Item|Potion|Ring|Rod|Scroll|Staff|Wand|Weapon|Armor)(?: \(([^)]*)\))?, (.+?)(?: \((Requires Attunement[^)]*)\))?\*$/;

// The weapon and armor lists the SRD overlay writes for the same phrases (Flame Tongue, Ammunition +1, Adamantine Armor).
const MELEE = 'item/battleaxe,item/club,item/dagger,item/flail,item/glaive,item/greataxe,item/greatclub,item/greatsword,item/halberd,' +
  'item/handaxe,item/javelin,item/lance,item/light-hammer,item/longsword,item/mace,item/maul,item/morningstar,item/pike,item/quarterstaff,' +
  'item/rapier,item/scimitar,item/shortsword,item/sickle,item/spear,item/trident,item/war-pick,item/warhammer,item/whip';
const AMMO = 'item/arrows,item/bolts,item/firearm-bullets,item/needles,item/sling-bullets';
const MEDIUM_HEAVY = 'item/breastplate,item/chain-mail,item/chain-shirt,item/half-plate-armor,item/plate-armor,item/ring-mail,item/scale-mail,item/splint-armor';
const ANY: Record<string, Pick<ItemEntry, 'base' | 'baseOf'>> = {
  'Any Simple or Martial': { base: 'weapon' },
  'Any Melee Weapon': { base: 'weapon', baseOf: MELEE },
  'Any Ammunition': { base: 'ammo', baseOf: AMMO },
  'Any Ammunition or Melee Weapon': { base: 'weapon', baseOf: MELEE + ',' + AMMO },
  'Any Light, Medium, or Heavy': { base: 'armor' },
  'Any Heavy, Medium, or Light': { base: 'armor' },
  'Any Medium or Heavy, Except Hide Armor': { base: 'armor', baseOf: MEDIUM_HEAVY }
};
// Names the book shortens.
const ALIAS: Record<string, string> = { 'Half Plate': 'item/half-plate-armor' };

// The parenthesis after Weapon or Armor: an "Any …" phrase, one mundane item, or a list of them ("A, B, or C"). A name
// with no mundane item is caught by copyBase in bookBases.
function baseOf(type: string, typed: string): Pick<ItemEntry, 'base' | 'baseOf'> {
  if (ANY[typed]) return ANY[typed];
  if (typed.startsWith('Any ')) throw new Error(`unknown base "${typed}"`);
  const ids = typed.split(/,? or |, /).map((n) => ALIAS[n] ?? catalogId('item', n));
  return ids.length === 1 ? { base: ids[0] } : { base: type === 'Armor' ? 'armor' : 'weapon', baseOf: ids.join(',') };
}

// Charges. A count is "N charges", "1 charge" or "NdM + K doses"; the first one not after "regains" is the count, later
// ones are costs. Only a dawn regain sets the recharge; "all"/"it" refill the item whole.
const X = '\\d+d\\d+(?: \\+ \\d+)?|\\d+';
const COUNT = new RegExp(`\\b(${X}) (?:charges?|doses)\\b`, 'g');
const DAWN = new RegExp(`regains (${X}|all|it)(?: charges)? daily at dawn|Regaining Charges\\. (${X}|All) daily at dawn`, 'i');
// Regains that are not at dawn: after a figurine's rest, and the roll of 20 after a staff's last charge. Their trigger
// stays in the text.
const OTHER = new RegExp(`regains all charges|on a 20 it regains (?:${X}) charges`, 'i');
const nospace = (s: string) => s.replace(/ /g, '');
function charges(text: string): Pick<ItemEntry, 'charges' | 'recharge' | 'regain' | 'regainOn'> {
  const count = [...text.matchAll(COUNT)].find((m) => !/regains? $/i.test(text.slice(0, m.index)));
  if (!count) return {};
  const lines = text.replace(/Regaining Charges\. /g, '').split(/(?<=[.;])\s+|\n/);
  const unknown = lines.find((s) => /regain/i.test(s) && /charge/i.test(s) && !DAWN.test(s) && !OTHER.test(s));
  if (unknown) throw new Error(`unknown regain "${unknown}"`);
  const out: ReturnType<typeof charges> = { charges: nospace(count[1]) };
  const dawn = DAWN.exec(text), n = dawn && (dawn[1] ?? dawn[2]);
  if (!n) return { ...out, recharge: 'none' };
  return /^(all|it)$/i.test(n) ? { ...out, recharge: 'dawn' } : { ...out, recharge: 'dawn', regain: nospace(n), regainOn: 'dawn' };
}

export function parseDmgItemsMd(md: string): ItemEntry[] {
  return blocks(md).filter((b) => b.depth === 3).map((b) => named(b, () => {
    const at = b.lines.findIndex((l) => l.trim()), m = TYPE.exec(b.lines[at]?.trim() ?? '');
    if (!m) throw new Error('no type line');
    const [, type, typed, rarity, attune] = m, body = b.lines.slice(at + 1);
    const text = plain(body.filter((l) => !l.trim().startsWith('|'))).join('\n');
    const e: ItemEntry = {
      id: catalogId('item', b.title), kind: 'item', name: b.title, src: 'dmg',
      // Who may attune stays in the text, as the SRD's items keep it.
      desc: [attune && / by /.test(attune) ? attune : undefined, ...plain(body)].filter(Boolean).join('\n'),
      cat: 'magic', rarity, ...(attune ? { attune: true } : {}),
      ...(typed ? baseOf(type, typed) : {}), ...charges(text)
    };
    if (['(+1)', '(+2)', '(+3)'].every((p) => rarity.includes(p))) e.magicPick = true;
    const magic = /\+(\d) (?:bonus )?to attack and damage rolls/.exec(text);
    if (magic) e.magic = Number(magic[1]);
    // A staff, rod or wand that is wielded as a magic weapon ("Magic Quarterstaff with +2", "a magic Mace with +3",
    // DMG p.300 and p.320): its type line names no weapon, so the text gives the base.
    const wielded = ['Staff', 'Rod', 'Wand'].includes(type) && /[Mm]agic (Quarterstaff|Mace)\b/.exec(text);
    if (wielded) e.base = catalogId('item', wielded[1]);
    return e;
  }));
}
