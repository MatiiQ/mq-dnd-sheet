import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bookBases, buildReference, checkRefs, dropReprints, parseReference } from './reference.ts';
import { SOURCES, type Entry } from '../../src/catalog/schema.ts';
import srdEntries from '../../src/data/srd/index.ts';

// A book after AU, for the order of books. Vitest loads modules per test file, so the row stays in this file.
(SOURCES as Record<string, unknown>).zzz = { name: 'Test Book', tag: 'ZZ', cite: 'ZZ' };

const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
// The reference/ paths the parsers read, mapped to the committed fixtures (invented text in the same layouts).
const FILES: Record<string, string> = {
  '07-spells-a.md': 'spells.md', '05-feats.md': 'feats.md', '04-origins.md': 'origins.md', '06-equipment.md': 'equipment.md', 'classes/x.md': 'class.md',
  'arcana-unleashed/01-subclasses.md': 'au-subclasses.md', 'arcana-unleashed/02-backgrounds.md': 'au-backgrounds.md', 'arcana-unleashed/03-feats.md': 'au-feats.md',
  'arcana-unleashed/04-spells.md': 'au-spells.md', 'arcana-unleashed/07-magic-items.md': 'au-items.md', 'dmg/01-items-a-c.md': 'dmg-items.md',
  'tasha/03-spells.md': 'tce-spells.md', 'tasha/01-feats.md': 'tce-feats.md', 'tasha/04-magic-items.md': 'tce-items.md', 'tasha/classes/rogue.md': 'tce-subclasses.md',
  'xanathar/07-spells.md': 'xge-spells.md', 'xanathar/03-racial-feats.md': 'xge-feats.md',
  'xanathar/06-magic-items.md': 'xge-items.md', 'xanathar/01-subclasses-b.md': 'xge-subclasses.md',
  'bolo-homebrew/05-spells.md': 'bhb-spells.md', 'bolo-homebrew/06-magic-items.md': 'bhb-items.md', 'bolo-homebrew/07-origins.md': 'bhb-origins.md',
  'bolo-homebrew/04-other-subclasses.md': 'bhb-subclasses.md',
  'bolo-homebrew/01-witch.md': 'bhb-class.md', 'bolo-homebrew/02-witch-covens.md': 'bhb-covens.md', 'bolo-homebrew/03-charms-and-curses.md': 'bhb-hexes.md'
};
const EMPTY = ['xanathar/01-subclasses-a.md', '07-spells-b.md', 'dmg/01-items-d-h.md', 'dmg/01-items-i-q.md', 'dmg/01-items-r-s.md', 'dmg/01-items-t-z.md'];
const read = (p: string) => (p in FILES ? fx(FILES[p]) : EMPTY.includes(p) ? '' : (() => { throw new Error('unexpected read ' + p); })());
// read throws on the Artificer's file: it is listed, and must never be read.
const list = (dir: string) => (dir === 'classes/' ? ['x.md', '_index.md', 'notes.txt'] : dir === 'tasha/classes/' ? ['artificer.md', 'rogue.md'] : []);

describe('parseReference', () => {
  it('parseReference reads the PHB files through the given reader', () => {
    const kinds = new Set(parseReference(read, list).map((e) => e.kind));
    for (const k of ['spell', 'feat', 'background', 'item', 'class', 'feature']) expect(kinds).toContain(k);
  });
  it('adds the later books after the PHB, in the order of SOURCES', () => {
    const all = parseReference(read, list), order = all.map((e) => e.src).filter((s, i, a) => s !== a[i - 1]);
    expect(order).toEqual(['phb', 'au', 'dmg', 'bhb', 'tce', 'xge']);
    const kinds = (src: string) => new Set(all.filter((e) => e.src === src).map((e) => e.kind));
    expect(kinds('au')).toEqual(new Set(['subclass', 'feature', 'background', 'feat', 'spell', 'item']));
    expect(kinds('tce')).toEqual(new Set(['spell', 'feat', 'item', 'subclass', 'feature']));
    expect(kinds('dmg')).toEqual(new Set(['item']));
    expect(kinds('bhb')).toEqual(new Set(['spell', 'item', 'species', 'trait', 'background', 'feat', 'class', 'subclass', 'feature']));
  });
  it('names the class file a parse error comes from', () => {
    expect(() => parseReference((p) => (p === 'classes/x.md' ? '# broken' : read(p)), list)).toThrow(/^x\.md: /);
  });
  it('names the Tasha class file and the heading a parse error comes from', () => {
    const broken = '## Kite Guard\n### High Kite\n### Low Kite (3rd level)\n';
    expect(() => parseReference((p) => (p === 'tasha/classes/rogue.md' ? broken : read(p)), list)).toThrow(/^tasha\/classes\/rogue\.md: High Kite: no level/);
  });
});

describe('dropReprints', () => {
  const e = (id: string, src: string, extra: object = {}) => ({ id, kind: id.split('/')[0], name: id, src, ...extra }) as unknown as Entry;
  const run = (entries: Entry[], srd: string[] = [], renamed: Record<string, string> = {}) => {
    const r = dropReprints(entries, new Set(srd), renamed);
    return { kept: r.kept.map((x) => `${x.src} ${x.id}`), dropped: r.reprints.map((x) => `${x.entry.src} ${x.entry.id}` + (x.of ? ` → ${x.of}` : '')) };
  };
  it('drops a later book’s entry whose id the SRD or an earlier book has', () => {
    expect(run([e('spell/a', 'au'), e('spell/b', 'phb'), e('spell/b', 'au'), e('spell/c', 'au')], ['spell/a']))
      .toEqual({ kept: ['phb spell/b', 'au spell/c'], dropped: ['au spell/a', 'au spell/b'] });
  });
  it('keeps a PHB entry with an SRD id', () => {
    expect(run([e('spell/a', 'phb')], ['spell/a'])).toEqual({ kept: ['phb spell/a'], dropped: [] });
  });
  it('a DMG item that TCE also prints keeps the DMG copy, with also: tce', () => {
    const { kept, reprints } = dropReprints([e('item/natures-mantle', 'tce'), e('item/natures-mantle', 'dmg')], new Set(), {});
    expect(kept).toEqual([{ ...e('item/natures-mantle', 'dmg'), also: 'tce' }]);
    expect(reprints.map((r) => r.entry.src)).toEqual(['tce']);
  });
  it('a renamed DMG item is dropped for its SRD id', () => {
    const { kept, reprints } = dropReprints([e('item/quaals-feather-token', 'dmg')], new Set(['item/feather-token']), { 'item/quaals-feather-token': 'item/feather-token' });
    expect(kept).toEqual([]);
    expect(reprints[0].of).toBe('item/feather-token');
  });
  it('lets the first book in the table win, whatever the order of the list', () => {
    expect(run([e('spell/a', 'zzz'), e('spell/a', 'au')])).toEqual({ kept: ['au spell/a'], dropped: ['zzz spell/a'] });
  });
  it('a dropped subclass takes its features, of its own book only', () => {
    const f = (name: string, src: string) => e(`feature/ranger/stalker/${name}`, src, { cls: 'ranger', sub: 'stalker' }), s = (src: string) => e('subclass/ranger/stalker', src, { cls: 'ranger' });
    expect(run([s('phb'), f('new', 'phb'), s('zzz'), f('old', 'zzz'), f('extra', 'au')])).toEqual({
      kept: ['phb subclass/ranger/stalker', 'phb feature/ranger/stalker/new', 'au feature/ranger/stalker/extra'],
      dropped: ['zzz subclass/ranger/stalker', 'zzz feature/ranger/stalker/old'] });
  });
  it('a dropped class takes only its features without a subclass', () => {
    expect(run([e('class/tinker', 'zzz'), e('feature/tinker/own', 'zzz', { cls: 'tinker' }), e('feature/tinker/smith/deep', 'zzz', { cls: 'tinker', sub: 'smith' }), e('class/tinker', 'au')]))
      .toEqual({ kept: ['zzz feature/tinker/smith/deep', 'au class/tinker'], dropped: ['zzz class/tinker', 'zzz feature/tinker/own'] });
  });
  it('a dropped species takes its traits', () => {
    expect(run([e('species/elf', 'zzz'), e('trait/elf/keen', 'zzz', { species: 'elf' })], ['species/elf'])).toEqual({ kept: [], dropped: ['zzz species/elf', 'zzz trait/elf/keen'] });
  });
  it('a renamed subclass goes with its features, found by its own slug', () => {
    const kept = 'subclass/druid/circle-of-the-stars', old = 'subclass/druid/circle-of-stars';
    expect(run([e(kept, 'phb', { cls: 'druid' }), e(old, 'zzz', { cls: 'druid' }), e('feature/druid/circle-of-stars/map', 'zzz', { cls: 'druid', sub: 'circle-of-stars' })], [], { [old]: kept }))
      .toEqual({ kept: [`phb ${kept}`], dropped: [`zzz ${old} → ${kept}`, 'zzz feature/druid/circle-of-stars/map'] });
  });
  it('refuses the same id twice in one book', () => {
    for (const src of ['zzz', 'phb']) expect(() => run([e('spell/a', src), e('spell/a', src)])).toThrow(`${src} has spell/a twice`);
  });
  it('refuses replace in a later book', () => {
    expect(() => run([e('spell/a', 'au', { replace: true })])).toThrow('spell/a: only the PHB may use replace');
  });
  it('names an entry whose source is missing, misspelled or the SRD, never drops it', () => {
    expect(() => run([e('spell/a', 'tcee')])).toThrow('spell/a: unknown source tcee');
    expect(() => run([e('spell/a', undefined as unknown as string)])).toThrow('spell/a: unknown source undefined');
    for (const srd of [['spell/a'], []]) expect(() => run([e('spell/a', 'srd')], srd)).toThrow('spell/a: SRD entries don\'t belong in the pack');
  });
  it('refuses a rename row whose left id no later book has, or whose right id no earlier book has', () => {
    expect(() => run([e('spell/a', 'phb'), e('spell/x', 'phb')], [], { 'spell/x': 'spell/a' })).toThrow('REPRINT_OF: no book has spell/x');
    expect(() => run([e('spell/b', 'zzz')], [], { 'spell/b': 'spell/y' })).toThrow('REPRINT_OF: spell/b → spell/y, which no earlier book has');
    expect(() => run([e('spell/b', 'au'), e('spell/y', 'zzz')], [], { 'spell/b': 'spell/y' })).toThrow('REPRINT_OF: spell/b → spell/y, which no earlier book has');
  });
  it('writes also on a later book’s entry that won, not on an SRD or PHB one, and never changes its input', () => {
    const won = e('spell/a', 'au'), all = [won, e('spell/a', 'zzz'), e('spell/b', 'phb'), e('spell/b', 'zzz'), e('spell/c', 'zzz')];
    const { kept } = dropReprints(all, new Set(['spell/c']), {});
    expect(kept.map((x) => [x.id, x.also])).toEqual([['spell/a', 'zzz'], ['spell/b', undefined]]);
    expect(won.also).toBeUndefined();
  });
  it('names each other book once, in the table’s order, also for a renamed reprint', () => {
    const { kept } = dropReprints([e('spell/a', 'zzz'), e('spell/old', 'zzz'), e('spell/a', 'tce'), e('spell/a', 'au')], new Set(), { 'spell/old': 'spell/a' });
    expect(kept.map((x) => [x.id, x.also])).toEqual([['spell/a', 'tce,zzz']]);
  });
  it('a kept subclass, class or species passes also on to what belongs to it in its own book', () => {
    const own = (src: string) => [e('subclass/ranger/stalker', src, { cls: 'ranger' }), e(`feature/ranger/stalker/${src}`, src, { cls: 'ranger', sub: 'stalker' }),
      e('class/tinker', src), e(`feature/tinker/${src}`, src, { cls: 'tinker' }), e('species/moth', src), e(`trait/moth/${src}`, src, { species: 'moth' })];
    const { kept } = dropReprints([...own('au'), ...own('zzz'), e('feature/ranger/stalker/extra', 'tce', { cls: 'ranger', sub: 'stalker' })], new Set(), {});
    expect(kept.filter((x) => x.src === 'au').map((x) => x.also)).toEqual(Array(6).fill('zzz'));
    expect(kept.find((x) => x.src === 'tce')!.also).toBeUndefined();
  });
});

describe('buildReference', () => {
  // The last argument, {}: the fixtures have none of the renamed reprints, and an unmatched row stops the build.
  it('adds the authored entries, leaves them out of the parsed list, and drops their reprints', () => {
    const before = parseReference(read, list), taken = before.find((e) => e.kind === 'spell' && e.src === 'phb')!;
    const own = { ...taken, id: 'spell/invented-chime', name: 'Invented Chime', src: 'zzz' }, reprint = { ...taken, src: 'zzz' };
    const out = buildReference((p) => (p === 'authored/entries/one.json' ? JSON.stringify([own, reprint]) : read(p)), (d) => (d === 'authored/entries/' ? ['one.json'] : list(d)), srdEntries, {});
    const ids = (es: Entry[]) => es.map((e) => `${e.src} ${e.id}`), all = ids(before);
    expect(ids(out.parsed)).toEqual(all);
    expect(ids(out.entries)).toEqual([...all, 'zzz spell/invented-chime']);
    expect(ids(out.reprints.map((r) => r.entry))).toEqual([`zzz ${taken.id}`]);
  });
  it('refuses a new entry that has another entry’s id, instead of dropping it as a reprint', () => {
    const taken = parseReference(read, list).find((e) => e.kind === 'spell' && e.src === 'phb')!;
    const wrong = { ...taken, name: 'Invented Chime', src: 'zzz' };
    expect(() => buildReference((p) => (p === 'authored/entries/one.json' ? JSON.stringify([wrong]) : read(p)), (d) => (d === 'authored/entries/' ? ['one.json'] : list(d)), srdEntries, {}))
      .toThrow(`${taken.id}: id should be spell/invented-chime`);
  });
  it('an authored entry that gets also is still not counted as parsed', () => {
    const before = parseReference(read, list), taken = before.find((x) => x.kind === 'spell' && x.src === 'phb')!;
    const own = { ...taken, id: 'spell/invented-chime', name: 'Invented Chime', src: 'au' }, reprint = { ...own, src: 'zzz' };
    const out = buildReference((p) => (p === 'authored/entries/one.json' ? JSON.stringify([own, reprint]) : read(p)), (d) => (d === 'authored/entries/' ? ['one.json'] : list(d)), srdEntries, {});
    expect(out.entries.find((x) => x.id === own.id)!.also).toBe('zzz');
    expect(out.parsed.map((x) => x.id)).not.toContain(own.id);
  });
});

describe('bookBases', () => {
  const dagger = { id: 'item/dagger', kind: 'item', name: 'Dagger', src: 'srd', desc: '', cat: 'weapon', dmg: '1d4', dtype: 'Piercing' } as unknown as Entry;
  it('gives a later book’s item the fields of the SRD item it names, and leaves the rest alone', () => {
    const knife = { id: 'item/tin-knife', kind: 'item', name: 'Tin Knife', src: 'au', desc: '', cat: 'magic', base: 'item/dagger' } as unknown as Entry;
    const later = { ...knife, id: 'item/tin-dirk', name: 'Tin Dirk', src: 'zzz' } as unknown as Entry;
    const spellE = { id: 'spell/x', kind: 'spell', name: 'X', src: 'au' } as unknown as Entry;
    const out = bookBases([spellE, knife, later], [dagger]);
    expect(out[0]).toBe(spellE);
    expect(out[1]).toMatchObject({ id: 'item/tin-knife', src: 'au', cat: 'magic', dmg: '1d4', dtype: 'Piercing' });
    expect(out[2]).toMatchObject({ id: 'item/tin-dirk', src: 'zzz', dmg: '1d4' });
  });
});
describe('checkRefs', () => {
  const witch = (spellList: string) => ({ id: 'class/witch', kind: 'class', name: 'Witch', src: 'au', spellList }) as unknown as Entry;
  const b = { id: 'spell/b', kind: 'spell', name: 'B', src: 'phb' } as unknown as Entry;
  it('names every listed spell that is in no book', () => {
    expect(() => checkRefs([witch('spell/a,spell/b,spell/c,spell/d'), b], new Set(['spell/a']))).toThrow('class/witch: spellList ids in no book: spell/c, spell/d');
    expect(() => checkRefs([witch('spell/a,spell/b'), b], new Set(['spell/a']))).not.toThrow();
  });
  it('names a granted or cast spell, also in a choice’s options, and a background’s feat that are in no book', () => {
    const feat = (...grants: object[]) => ({ id: 'feat/gift', kind: 'feat', name: 'Gift', src: 'au', grants }) as unknown as Entry;
    const bg = (f: string) => ({ id: 'background/hermit', kind: 'background', name: 'Hermit', src: 'au', feat: f, grants: [] }) as unknown as Entry;
    const option = (spell: string) => ({ kind: 'choice', id: 'c', options: [{ kind: 'spell', id: 'o', spell }] });
    expect(() => checkRefs([feat({ kind: 'spell', spell: 'spell/x' }, { kind: 'resource', casts: 'spell/y' }, option('spell/z'))], new Set())).toThrow('feat/gift: grant ids in no book: spell/x, spell/y, spell/z');
    expect(() => checkRefs([bg('feat/lost:one')], new Set())).toThrow('background/hermit: feat ids in no book: feat/lost');
    expect(() => checkRefs([feat({ kind: 'spell', spell: 'spell/b' }, { kind: 'spell', spell: '$c' }, option('spell/b')), bg('feat/gift:one'), b], new Set())).not.toThrow();
  });
});

describe('Tasha’s optional class features', () => {
  const one = (text: string) => parseReference((p) => (p === 'tasha/classes/bard.md' ? text : read(p)), (dir) => (dir === 'tasha/classes/' ? ['bard.md'] : list(dir)));
  it('come with the class file', () => {
    const e = one('## Optional Class Features\n### Magical Inspiration (2nd level)\nInvented.\n').find((x) => x.id === 'feature/bard/magical-inspiration');
    expect(e).toMatchObject({ src: 'tce', optional: true, lvl: 2, desc: 'Invented.' });
  });
  it('name the class file that lacks one', () => {
    expect(() => one('## Optional Class Features\n')).toThrow('tasha/classes/bard.md: no optional feature Magical Inspiration');
  });
});

describe('Tasha’s options for existing pools', () => {
  it('come with the class file, and name the one that lacks one', () => {
    const one = (text: string) => parseReference((p) => (p === 'tasha/classes/fighter.md' ? text : read(p)), (dir) => (dir === 'tasha/classes/' ? ['fighter.md'] : list(dir)));
    const md = '## Optional Class Features\n### Fighting Style Options (1st level)\n- **Superior Technique.** Invented.\n## Maneuver Options\n- **Brace.** Invented.\n- **Grappling Strike.** Invented.\n- **Quick Toss.** Invented.\n';
    expect(one(md).filter((e) => e.src === 'tce' && e.desc === 'Invented.').map((e) => e.id)).toEqual(['feat/superior-technique', 'feature/fighter/battle-master/brace',
      'feature/fighter/battle-master/grappling-strike', 'feature/fighter/battle-master/quick-toss']);
    expect(() => one(md.replace('Quick Toss', 'Slow Toss'))).toThrow('tasha/classes/fighter.md: no option Quick Toss');
  });
});
