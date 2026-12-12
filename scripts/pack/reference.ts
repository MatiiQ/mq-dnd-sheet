// The one list of reference/ files the pack and the catalog audit parse, so they can never parse different sets.
// read: a file's text by its path under reference/; list: the file names in a directory under reference/.
import type { Entry, ItemEntry } from '../../src/catalog/schema.ts';
import { copyBase } from '../srd/items.ts';
import { parseClassMd, parseEquipmentMd, parseFeatsMd, parseOriginsMd, parseSpellsMd } from './parse.ts';
import { parseAuBackgroundsMd, parseAuFeatsMd, parseAuItemsMd, parseAuSpellsMd, parseAuSubclassesMd } from './parse-au.ts';

export function parseReference(read: (path: string) => string, list: (dir: string) => string[]): Entry[] {
  return [
    ...parseSpellsMd(read('07-spells-a.md') + '\n' + read('07-spells-b.md')),
    ...parseFeatsMd(read('05-feats.md')),
    ...parseOriginsMd(read('04-origins.md')),
    ...parseEquipmentMd(read('06-equipment.md')),
    ...list('classes/').filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort()
      .flatMap((f) => {
        try { const [c, subs, feats] = parseClassMd(read(`classes/${f}`)); return [c, ...subs, ...feats]; } catch (e) { throw new Error(`${f}: ${e instanceof Error ? e.message : e}`); }
      }),
    // Arcana Unleashed (chapters 1, 2 and 5), after the PHB.
    ...parseAuSubclassesMd(read('arcana-unleashed/01-subclasses.md')).flat(),
    ...parseAuBackgroundsMd(read('arcana-unleashed/02-backgrounds.md')),
    ...parseAuFeatsMd(read('arcana-unleashed/03-feats.md')),
    ...parseAuSpellsMd(read('arcana-unleashed/04-spells.md')),
    ...parseAuItemsMd(read('arcana-unleashed/07-magic-items.md'))
  ];
}

// An AU entry whose id the SRD has would be dropped by the pack's SRD filter without a word: a build error instead.
export function checkAuIds(entries: Entry[], srdIds: Set<string>): void {
  const clash = entries.filter((e) => e.src === 'au' && srdIds.has(e.id)).map((e) => e.id);
  if (clash.length) throw new Error('Arcana Unleashed ids the SRD has: ' + clash.join(', '));
}

// An AU magic weapon or armor that names its base (Weapon (Dagger)) takes the base's fields from the SRD item, as the
// SRD builder does (copyBase, which also checks every baseOf id). The pack and the audit both run it on the parsed list.
export function auBases(entries: Entry[], srdItems: Entry[]): Entry[] {
  const isItem = (e: Entry): e is ItemEntry => e.kind === 'item';
  const au = entries.filter((e): e is ItemEntry => isItem(e) && e.src === 'au');
  const based = new Map(copyBase([...srdItems.filter(isItem), ...au]).filter((e) => e.src === 'au').map((e) => [e.id, e]));
  return entries.map((e) => (e.src === 'au' && based.get(e.id)) || e);
}

