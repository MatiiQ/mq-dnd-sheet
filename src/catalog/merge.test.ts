import { describe, expect, it } from 'vitest';
import srdEntries from '../data/srd/index';
import { mergeCatalog, rekeyPack, type Catalog } from './merge';
import { catalogId, PHB_TO_SRD, slug, type BackgroundEntry, type ClassEntry, type Entry, type FeatEntry, type SpellEntry } from './schema';

// A minimal spell whose name slugs back to the id's last part, as the builders make it.
const entry = (id: string, src: 'srd' | 'phb'): Entry => ({ id, kind: 'spell', name: id.split('/').pop()!, src, desc: 'x', lvl: 1, school: 'Abjuration',
  classes: 'wizard', time: 'Action', range: 'Self', comp: 'V', dur: 'Instantaneous', conc: false, ritual: false, fx: 'other' });
const witch = (spellList: string): Entry => ({ id: 'class/witch', kind: 'class', name: 'Witch', src: 'au', desc: 'x', hd: 6, saves: 'int,wis',
  skills: { kind: 'choice', id: 's', name: 'Skills', pick: 2, pool: 'skill:any' }, armor: '', weapons: '', spellList });
const spellAlias = () => Object.entries(PHB_TO_SRD).find(([, s]) => srdEntries.some((e) => e.id === catalogId('spell', s)))!;

describe('mergeCatalog', () => {
  it('a dropped pack class gives its likes, complexity and stdArray to a copy of the SRD class', () => {
    const WIZ_ARRAY = { str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 };
    const wizard: ClassEntry = { id: 'class/wizard', kind: 'class', name: 'Wizard', src: 'srd', desc: 'SRD text', hd: 6, saves: 'int,wis',
      skills: { kind: 'choice', id: 's', name: 'Skills', pick: 2, pool: 'skill:any' }, armor: '', weapons: '' };
    const srd: ClassEntry[] = [{ ...wizard, likes: undefined }];
    const pack: ClassEntry[] = [{ ...wizard, src: 'phb', desc: 'PHB text', likes: 'Books', complexity: 'Average', stdArray: WIZ_ARRAY }];
    const cat = mergeCatalog(srd, pack);
    const w = cat.byId.get('class/wizard') as ClassEntry;
    expect([w.likes, w.complexity, w.stdArray, w.desc]).toEqual(['Books', 'Average', WIZ_ARRAY, wizard.desc]);
    expect(srd[0].likes).toBeUndefined();
    expect(cat.list).toContain(w);
  });
  it('keeps the SRD entry unless the pack entry is marked to replace it', () => {
    const srd = [entry('spell/aid', 'srd'), entry('spell/bless', 'srd')];
    expect(mergeCatalog(srd, [entry('spell/aid', 'phb')]).byId.get('spell/aid')!.src).toBe('srd');
    expect(mergeCatalog(srd, [{ ...entry('spell/aid', 'phb'), replace: true }]).byId.get('spell/aid')!.src).toBe('phb');
    expect(mergeCatalog(srd, null).list).toHaveLength(2);
  });
  it('lists entries by kind, then name', () => {
    const feat = { id: 'feat/alert', kind: 'feat', name: 'Alert', src: 'srd', desc: 'x', cat: 'origin', grants: [] } as Entry;
    expect(mergeCatalog([entry('spell/bless', 'srd'), feat, entry('spell/aid', 'srd')], null).list.map((e) => e.id)).toEqual(['feat/alert', 'spell/aid', 'spell/bless']);
  });
  it('re-keys a pack built before an alias existed, so the entry is not listed twice', () => {
    const [phb, srdName] = spellAlias();
    const stale = { ...entry('spell/' + slug(phb), 'phb'), name: phb }; // id from a build without the alias
    const srd = [{ ...entry(catalogId('spell', srdName), 'srd'), name: srdName }];
    const cat = mergeCatalog(srd, [stale]);
    expect(cat.list).toHaveLength(1);
    expect(cat.byId.has('spell/' + slug(phb))).toBe(false);
  });
  it('re-keys references to an aliased spell inside pack entries', () => {
    const [phb, srdName] = spellAlias();
    const old = 'spell/' + slug(phb); // the id an older pack build used
    const feat = { id: 'feat/star-gazer', kind: 'feat', name: 'Star Gazer', src: 'phb', desc: 'x', cat: 'general', grants: [ // invented entry
      { id: 'g1', kind: 'spell', name: phb, spell: old },
      { id: 'g2', kind: 'resource', name: 'Free cast', max: '1', recharge: 'long', casts: old },
      { kind: 'choice', id: 'c1', name: 'Spell', pick: 1, options: [{ id: 'o1', kind: 'spell', name: phb, spell: old }] },
      { id: 'g3', kind: 'spell', name: 'Chosen', spell: '$c1' }] } as Entry;
    const bg = { ...entry('background/stargazer', 'phb'), kind: 'background', name: 'Stargazer', feat: 'feat/star-gazer:wizard' } as unknown as Entry; // feat id kept with its option
    const [f, b] = rekeyPack([feat, bg]) as [FeatEntry, BackgroundEntry];
    const id = catalogId('spell', srdName);
    expect(f.grants).toMatchObject([{ spell: id }, { casts: id }, { options: [{ spell: id }] }, { spell: '$c1' }]);
    expect(b.feat).toBe('feat/star-gazer:wizard');
  });
  it('maps every alias to an SRD entry and never lists two aliases of one entry', () => {
    const ids = new Set(srdEntries.map((e) => e.id));
    expect(Object.keys(PHB_TO_SRD).length).toBeGreaterThan(0); // so the alias test checks something
    for (const srdName of Object.values(PHB_TO_SRD)) expect(ids.has(catalogId('spell', srdName)) || ids.has(catalogId('item', srdName)) || ids.has(catalogId('feat', srdName))).toBe(true);
    expect(new Set(Object.values(PHB_TO_SRD)).size).toBe(Object.keys(PHB_TO_SRD).length);
  });
});
describe('a class with its own spell list', () => {
  const list = (pack: Entry[], srd: Entry[] = [entry('spell/aid', 'srd'), entry('spell/bless', 'srd')]) => mergeCatalog(srd, pack);
  const classesOf = (cat: Catalog, id: string) => (cat.byId.get(id) as SpellEntry).classes;
  it('joins the classes of SRD and pack spells, once, and leaves the SRD entry itself alone', () => {
    const srd = [entry('spell/aid', 'srd'), entry('spell/bless', 'srd'), { ...entry('spell/bare', 'srd'), classes: '' } as Entry, { ...entry('spell/own', 'srd'), classes: 'witch' } as Entry];
    const cat = list([witch('spell/aid,spell/glow,spell/bare,spell/own,spell/nowhere'), entry('spell/glow', 'phb')], srd);
    expect(['aid', 'glow', 'bless', 'bare', 'own'].map((s) => classesOf(cat, 'spell/' + s))).toEqual(['wizard,witch', 'wizard,witch', 'wizard', 'witch', 'witch']);
    expect((srd[0] as SpellEntry).classes).toBe('wizard');
    expect(cat.list).toContain(cat.byId.get('spell/aid'));
    expect(cat.byId.has('spell/nowhere')).toBe(false);
  });
  it('follows a re-keyed spell', () => {
    const [phb, srdName] = spellAlias(), id = catalogId('spell', srdName);
    const cat = list([witch('spell/' + slug(phb))], [{ ...entry(id, 'srd'), name: srdName }]);
    expect(classesOf(cat, id)).toBe('wizard,witch');
  });
});
