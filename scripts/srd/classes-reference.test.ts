// Compares the built SRD class data with the class tables in reference/classes/*.md (PHB 2024). reference/ is
// outside this public repo, so this runs only on a machine that has it.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ClassEntry, Entry, FeatureEntry } from '../../src/catalog/schema.ts';
import { valueAt } from '../../src/catalog/value.ts';

const REF = new URL('../../../dnd-sheet-resources/reference/classes/', import.meta.url);
const data: Entry[] = JSON.parse(readFileSync(new URL('../../src/data/srd/classes.json', import.meta.url), 'utf8'));
const norm = (s: string) => s.trim().replace(/’/g, "'");
const CLASSES = data.filter((e): e is ClassEntry => e.kind === 'class');
// Class table columns that count a resource, by class: column → the feature whose grant holds it.
const RESOURCE_COLUMNS: Record<string, [string, string]> = {
  Barbarian: ['Rages', 'feature/barbarian/rage'], Cleric: ['Channel Divinity', 'feature/cleric/channel-divinity'], Druid: ['Wild Shape', 'feature/druid/wild-shape'],
  Fighter: ['Second Wind', 'feature/fighter/second-wind'], Monk: ['Focus Points', 'feature/monk/monks-focus'], Paladin: ['Channel Divinity', 'feature/paladin/channel-divinity'],
  Ranger: ['Favored Enemy', 'feature/ranger/favored-enemy'], Sorcerer: ['Sorcery Points', 'feature/sorcerer/font-of-magic']
};

// The 20 rows of the class table, as header → cell.
function table(md: string): Record<string, string>[] {
  const lines = md.split('\n'), h = lines.findIndex((l) => l.startsWith('| Level |'));
  const cells = (l: string) => l.split('|').slice(1, -1).map((c) => c.trim());
  const head = cells(lines[h]);
  return lines.slice(h + 2, h + 22).map((l) => Object.fromEntries(cells(l).map((c, i) => [head[i], c])));
}

describe.skipIf(!existsSync(REF))('SRD classes against reference/classes', () => {
  if (!existsSync(REF)) return; // a skipped describe still runs its body, which reads the files
  const rowsOf = new Map(CLASSES.map((c) => [c.name, table(readFileSync(new URL(`${c.name.toLowerCase()}.md`, REF), 'utf8'))]));
  // One value per class, so a failure shows every class that differs.
  const perClass = <T>(value: (c: ClassEntry, rows: Record<string, string>[]) => T) => Object.fromEntries(CLASSES.map((c) => [c.name, value(c, rowsOf.get(c.name)!)]));

  it('have every feature of the table at its levels', () => {
    const missing = perClass((c, rows) => {
      const feats = data.filter((e): e is FeatureEntry => e.kind === 'feature' && e.cls === c.id.split('/')[1] && !e.sub);
      const levels = (f: FeatureEntry) => [f.lvl, ...(f.again ? f.again.split(',').map(Number) : [])];
      return rows.flatMap((r, i) => r['Class Features'].split(/,\s*/).map((x) => norm(x.replace(/\s*\(.*\)$/, '')))
        .filter((name) => !['—', '-', 'Subclass feature'].includes(name) && !feats.some((f) => norm(f.name) === name && levels(f).includes(i + 1)))
        .map((name) => `${i + 1}: ${name}`));
    });
    expect(missing).toEqual(perClass(() => []));
  });
  it('have the table’s spell slots and cantrips', () => {
    const want = perClass((c, rows) => {
      const slotCols = Object.keys(rows[0]).filter((k) => /^\d(st|nd|rd|th)?$/.test(k));
      const slots = rows.map((r) => {
        if (c.pact) { const s = Array(9).fill(0); s[Number(r['Slot Level']) - 1] = Number(r['Spell Slots']); return s; }
        return [...slotCols.map((k) => (/^\d+$/.test(r[k]) ? Number(r[k]) : 0)), ...Array(9 - slotCols.length).fill(0)];
      });
      return { slots: slotCols.length || c.pact ? slots : [], cantrips: 'Cantrips' in rows[0] ? rows.map((r) => Number(r.Cantrips)) : undefined };
    });
    const at = (cantrips: string, l: number) => Number(cantrips.split(',').map((s) => s.split(':').map(Number)).filter(([lv]) => lv <= l).pop()![1]);
    expect(perClass((c, rows) => ({ slots: c.slots, cantrips: c.cantrips === undefined ? undefined : rows.map((_, i) => at(c.cantrips!, i + 1)) }))).toEqual(want);
  });
  it('have the table’s resource count at every level', () => {
    const counted = Object.entries(RESOURCE_COLUMNS);
    const got = counted.map(([name, [, id]]) => {
      const f = data.find((e): e is FeatureEntry => e.id === id)!;
      const grant = f.grants!.find((g) => g.kind === 'resource' && 'max' in g) as unknown as { max: string };
      return [name, rowsOf.get(name)!.map((_, i) => (i + 1 < f.lvl ? 0 : valueAt(grant.max, { level: i + 1, pb: 0, mod: () => 0 })))];
    });
    expect(got).toEqual(counted.map(([name, [column]]) => [name, rowsOf.get(name)!.map((r) => (/^[—-]$/.test(r[column]) ? 0 : Number(r[column])))]));
  });
});
