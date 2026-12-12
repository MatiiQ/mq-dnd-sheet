import { expect, it } from 'vitest';
import srdEntries from '../data/srd/index';
import { packSummary, parsePackFile } from './pack';
import { catalogId, PHB_TO_SRD, slug, type Entry } from './schema';

const validEntry: Entry = { id: 'spell/glimmer', kind: 'spell', name: 'Glimmer', src: 'phb', desc: 'x', lvl: 0, school: 'Evocation', classes: 'wizard',
  time: 'Action', range: '60 feet', comp: 'V', dur: 'Instantaneous', conc: false, ritual: false, fx: 'other' };
const file = (entries: unknown[], version = 1) => JSON.stringify({ app: 'dnd-character-sheet', kind: 'catalog-pack', version, entries });

it('accepts a valid pack and rejects anything else with a message', () => {
  expect(parsePackFile(file([validEntry]))).toEqual({ ok: true, entries: [validEntry] });
  for (const bad of ['{', '{"app":"dnd-character-sheet","version":1,"characters":[]}', file([], 2), file([{ id: 'x' }]), file([{ ...validEntry, src: 'srd' }]),
    '{"app":"dnd-character-sheet","kind":"catalog-pack","version":1,"entries":[{"id":"spell/gl']) {
    expect(parsePackFile(bad)).toMatchObject({ ok: false, error: expect.any(String) });
  }
});
it('accepts a pack built before an alias was added, with the entry moved to the SRD id', () => {
  const [phb, srdName] = Object.entries(PHB_TO_SRD).find(([, s]) => srdEntries.some((e) => e.id === catalogId('spell', s)))!; // a spell alias
  const stale = { ...validEntry, id: 'spell/' + slug(phb), name: phb };
  expect(parsePackFile(file([stale]))).toMatchObject({ ok: true, entries: [{ id: catalogId('spell', srdName) }] });
  // the same entry under its PHB and its SRD name lands on one id after re-keying: rejected, not listed twice
  const twin = { ...validEntry, id: catalogId('spell', srdName), name: srdName };
  expect(parsePackFile(file([stale, twin]))).toMatchObject({ ok: false, error: expect.stringContaining(catalogId('spell', srdName)) });
});
it('summarises a pack by kind', () => {
  expect(packSummary([validEntry])).toBe('PHB data: 1 spell loaded');
  const feat = { id: 'feat/a', kind: 'feat', name: 'a', src: 'phb', desc: 'x', cat: 'general', grants: [] } as Entry;
  expect(packSummary([validEntry, { ...validEntry, id: 'spell/b', name: 'b' }, feat])).toBe('PHB data: 2 spells, 1 feat loaded');
});
it('accepts au entries', () => {
  const feat = { id: 'feat/a', kind: 'feat', name: 'a', src: 'au', desc: 'x', cat: 'general', grants: [] } as Entry;
  expect(parsePackFile(file([validEntry, feat]))).toMatchObject({ ok: true, entries: [validEntry, feat] });
});
it('rejects srd', () => {
  expect(parsePackFile(file([{ ...validEntry, src: 'srd' }]))).toEqual({ ok: false, error: `${validEntry.id} isn’t book data.` });
});
it('packSummary counts AU apart', () => {
  const au = { ...validEntry, id: 'spell/c', name: 'c', src: 'au' } as Entry;
  const auFeat = { id: 'feat/a', kind: 'feat', name: 'a', src: 'au', desc: 'x', cat: 'general', grants: [] } as Entry;
  const phb2 = { ...validEntry, id: 'spell/b', name: 'b' };
  expect(packSummary([validEntry, phb2, au, auFeat])).toBe('PHB data: 2 spells · Arcana Unleashed: 1 spell, 1 feat loaded');
  expect(packSummary([validEntry, phb2])).toBe('PHB data: 2 spells loaded');
  expect(packSummary([au])).toBe('Arcana Unleashed: 1 spell loaded');
});
const UPDATE = 'If the app is older than the data, update the app first.';
it('an unknown book asks for an app update, before the entry is checked', () => {
  // The second entry is broken too: the book is what the player needs to hear about.
  expect(parsePackFile(file([validEntry, { id: 'x', src: 'nope' }]))).toEqual({ ok: false,
    error: 'This data has a book this version of the app doesn’t know (nope). Open the app online to update it, then import again.' });
  expect(parsePackFile(file([{ ...validEntry, src: 'toString' }]))).toMatchObject({ ok: false, error: expect.stringContaining('(toString)') });
  expect(parsePackFile(file([{ ...validEntry, src: 'au', also: 'tce,nope' }]))).toMatchObject({ ok: false, error: expect.stringContaining('(nope)') });
});
it('any other broken entry says to update an older app', () => {
  const { src: _, ...noSrc } = validEntry;
  for (const bad of [noSrc, { ...validEntry, lvl: 99 }, null]) {
    const r = parsePackFile(file([bad]));
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.error).toMatch(/^The data has a broken entry/); expect(r.error.endsWith(' ' + UPDATE)).toBe(true); }
  }
});
it('names book data when the file is something else', () => {
  expect(parsePackFile('{"app":"dnd-character-sheet","version":1,"characters":[]}')).toEqual({ ok: false, error: 'This is a character backup, not book data. Import it under Backup.' });
  expect(parsePackFile('{}')).toEqual({ ok: false, error: 'This file isn’t book data for this app.' });
});
