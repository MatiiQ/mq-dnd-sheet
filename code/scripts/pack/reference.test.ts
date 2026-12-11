import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auBases, checkAuIds, parseReference } from './reference.ts';
import type { Entry } from '../../src/catalog/schema.ts';

const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
// The reference/ paths the parsers read, mapped to the committed fixtures (invented text in the same layouts).
const FILES: Record<string, string> = {
  '07-spells-a.md': 'spells.md', '05-feats.md': 'feats.md', '04-origins.md': 'origins.md', '06-equipment.md': 'equipment.md', 'classes/x.md': 'class.md',
  'arcana-unleashed/01-subclasses.md': 'au-subclasses.md', 'arcana-unleashed/02-backgrounds.md': 'au-backgrounds.md', 'arcana-unleashed/03-feats.md': 'au-feats.md',
  'arcana-unleashed/04-spells.md': 'au-spells.md', 'arcana-unleashed/07-magic-items.md': 'au-items.md'
};
const read = (p: string) => (p in FILES ? fx(FILES[p]) : p === '07-spells-b.md' ? '' : (() => { throw new Error('unexpected read ' + p); })());
const list = (dir: string) => (dir === 'classes/' ? ['x.md', '_index.md', 'notes.txt'] : []);

describe('parseReference', () => {
  it('parseReference reads the PHB files through the given reader', () => {
    const kinds = new Set(parseReference(read, list).map((e) => e.kind));
    for (const k of ['spell', 'feat', 'background', 'item', 'class', 'feature']) expect(kinds).toContain(k);
  });
  it('adds the Arcana Unleashed files after the PHB ones', () => {
    const all = parseReference(read, list), first = all.findIndex((e) => e.src === 'au');
    expect(first).toBeGreaterThan(0);
    expect(all.slice(first).every((e) => e.src === 'au')).toBe(true);
    expect(new Set(all.slice(first).map((e) => e.kind))).toEqual(new Set(['subclass', 'feature', 'background', 'feat', 'spell', 'item']));
  });
  it('names the class file a parse error comes from', () => {
    expect(() => parseReference((p) => (p === 'classes/x.md' ? '# broken' : read(p)), list)).toThrow(/^x\.md: /);
  });
});

describe('checkAuIds', () => {
  const e = (id: string, src: 'phb' | 'au') => ({ id, src }) as Entry;
  it('throws on an Arcana Unleashed id the SRD has, never on a PHB one', () => {
    expect(() => checkAuIds([e('spell/a', 'phb'), e('spell/b', 'au')], new Set(['spell/a']))).not.toThrow();
    expect(() => checkAuIds([e('spell/a', 'au'), e('feat/c', 'au')], new Set(['spell/a', 'feat/c']))).toThrow('Arcana Unleashed ids the SRD has: spell/a, feat/c');
  });
});

describe('auBases', () => {
  const dagger = { id: 'item/dagger', kind: 'item', name: 'Dagger', src: 'srd', desc: '', cat: 'weapon', dmg: '1d4', dtype: 'Piercing' } as unknown as Entry;
  it('gives an AU item the fields of the SRD item it names, and leaves the rest alone', () => {
    const knife = { id: 'item/tin-knife', kind: 'item', name: 'Tin Knife', src: 'au', desc: '', cat: 'magic', base: 'item/dagger' } as unknown as Entry;
    const spellE = { id: 'spell/x', kind: 'spell', name: 'X', src: 'au' } as unknown as Entry;
    const out = auBases([spellE, knife], [dagger]);
    expect(out[0]).toBe(spellE);
    expect(out[1]).toMatchObject({ id: 'item/tin-knife', src: 'au', cat: 'magic', dmg: '1d4', dtype: 'Piercing' });
  });
});

