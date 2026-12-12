import { describe, expect, it } from 'vitest';
import type { Entry } from '../../src/catalog/schema.ts';
import { validateEntry } from '../../src/catalog/schema.ts';
import { applyOverlay, bookOverlays } from './overlay.ts';

it('overlays grants and fields by id, and fails on an id with no entry', () => {
  const e = { id: 'spell/aid', kind: 'spell', name: 'Aid', src: 'srd', desc: 'x' } as Entry;
  expect(applyOverlay([e], { 'spell/aid': { desc: 'y' } })[0].desc).toBe('y');
  expect(() => applyOverlay([e], { 'spell/ayd': { desc: 'y' } })).toThrow(/spell\/ayd/);
});

it('removes a field the overlay sets to null and keeps the rest', () => {
  const e = {
    id: 'spell/haste', kind: 'spell', name: 'Haste', src: 'srd', desc: 'x', lvl: 3, school: 'Transmutation',
    time: '1 action', range: '30 feet', comp: 'V, S, M', dur: '1 minute', conc: true, ritual: false,
    classes: 'Wizard', fx: 'other', save: 'dex',
  } as unknown as Entry;
  const [out] = applyOverlay([e], { 'spell/haste': { save: null, desc: 'y' } });
  expect('save' in out).toBe(false);
  expect(out.desc).toBe('y');
  expect((out as { lvl: number }).lvl).toBe(3);
  expect(validateEntry(out)).toEqual([]);
});
describe('bookOverlays', () => {
  const e = (id: string, src: string) => ({ id, kind: 'spell', name: id, src, desc: 'x' }) as unknown as Entry;
  const entries = [e('spell/aid', 'phb'), e('spell/glow', 'au')];
  it('takes a file without a book prefix as the PHB’s and <src>- as that book’s', () => {
    expect(bookOverlays([['spells.json', { 'spell/aid': { desc: 'y' } }], ['au-spells.json', { 'spell/glow': { desc: 'z' } }]], entries))
      .toEqual({ 'spell/aid': { desc: 'y' }, 'spell/glow': { desc: 'z' } });
  });
  it('refuses to change another book’s entry', () => {
    expect(() => bookOverlays([['au-spells.json', { 'spell/aid': { desc: 'y' } }]], entries)).toThrow('au-spells.json: spell/aid is a phb entry');
    expect(() => bookOverlays([['spells.json', { 'spell/glow': { desc: 'y' } }]], entries)).toThrow('spells.json: spell/glow is a au entry');
  });
  it('lets only the PHB replace an SRD entry', () => {
    expect(() => bookOverlays([['spells.json', { 'spell/aid': { replace: true } }]], entries)).not.toThrow();
    expect(() => bookOverlays([['au-spells.json', { 'spell/glow': { replace: true } }]], entries)).toThrow('au-spells.json: spell/glow: only the PHB may use replace');
  });
  it('refuses an id two files change, and leaves an id with no entry to applyOverlay', () => {
    expect(() => bookOverlays([['a.json', { 'spell/aid': {} }], ['b.json', { 'spell/aid': {} }]], entries)).toThrow('spell/aid is overlaid twice');
    expect(bookOverlays([['a.json', { 'spell/ayd': {} }]], entries)).toEqual({ 'spell/ayd': {} });
  });
});
