// Builds the local PHB pack from reference/ (../dnd-sheet-resources/reference/, outside the repo): reference/build/phb-pack.json, imported on the
// device from the menu, and reference/build/check-phrases.json for the pre-push PHB check. Run from the repo root: npm run pack.
// Nothing here may write under the repo: the pack is PHB data.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Entry } from '../../src/catalog/schema.ts';
import { applyOverlay, type Overlay } from '../lib/overlay.ts';
import { normText } from '../lib/text.ts';
import { checkEntries } from '../lib/write.ts';
import { parseClassTablesMd } from './parse.ts';
import { auBases, checkAuIds, parseReference } from './reference.ts';

const app = new URL('../../', import.meta.url);
const ref = (p: string) => new URL(`../dnd-sheet-resources/reference/${p}`, app);
const read = (u: URL) => readFileSync(u, 'utf8');
const jsonFiles = (dir: URL) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => new URL(f, dir)) : []);

const srdDir = new URL('src/data/srd/', app);
const srdEntries = jsonFiles(srdDir).flatMap((u) => JSON.parse(read(u)) as Entry[]);
const parsed: Entry[] = auBases(parseReference((p) => read(ref(p)), (d) => readdirSync(ref(d))), srdEntries);
// Whole entries the parser can't produce yet, then the overlays (grants, fields, replace: true).
for (const u of jsonFiles(ref('authored/entries/'))) {
  for (const e of JSON.parse(read(u)) as Entry[]) {
    if (parsed.some((p) => p.id === e.id)) throw new Error(`${u.pathname}: ${e.id} is already parsed`);
    parsed.push(e);
  }
}
const overlay: Overlay = {};
for (const u of jsonFiles(ref('authored/'))) {
  for (const [id, o] of Object.entries(JSON.parse(read(u)) as Overlay)) {
    if (overlay[id]) throw new Error(`${id} is overlaid twice`);
    overlay[id] = o;
  }
}
const entries = applyOverlay(parsed, overlay);
// The Class Overview's likes and complexity and the Standard Array by Class go on each class (the creator's tiles).
const classTables = parseClassTablesMd(read(ref('02-character-creation.md')));
for (const e of entries) if (e.kind === 'class') {
  const t = classTables[e.name];
  if (!t) throw new Error(`${e.id}: not in the Class Overview table`);
  Object.assign(e, t);
}

// The SRD stays by default, so the committed data and every device agree; the pack keeps PHB-only entries and the
// ones the overlay marks to replace their SRD entry. Classes always go in: mergeCatalog keeps the SRD class and takes
// only likes, complexity and stdArray from the pack's.
const srdText = jsonFiles(srdDir).map(read).join('\n');
const srdIds = new Set(srdEntries.map((e) => e.id));
checkAuIds(entries, srdIds);
const written = checkEntries('pack', entries.filter((e) => !srdIds.has(e.id) || e.replace || e.kind === 'class'));
const kinds = [...new Set(entries.map((e) => e.kind))];
for (const k of kinds) {
  const p = entries.filter((e) => e.kind === k).length, w = written.filter((e) => e.kind === k).length, d = entries.filter((e) => e.kind === k && srdIds.has(e.id) && !e.replace && e.kind !== 'class').length;
  if (p - d !== w) throw new Error(`${k}: parsed ${p} − dropped ${d} ≠ written ${w}`);
  console.log(`${k.padEnd(10)} parsed ${String(p).padStart(4)}  dropped ${String(d).padStart(4)}  written ${String(w).padStart(4)}`);
}
mkdirSync(ref('build/'), { recursive: true });
writeFileSync(ref('build/phb-pack.json'), JSON.stringify({ app: 'dnd-character-sheet', kind: 'catalog-pack', version: 1, builtAt: new Date().toISOString(), entries: written }, null, 1) + '\n');

// Check phrases: 8 words from the start of every PHB-only description, and 8 from its middle when it has 24 or more.
// A phrase the committed SRD data or the app's own text also contains is skipped, so shared wording never blocks.
const appText = (function walk(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(new URL(`${d.name}/`, dir)) : /\.tsx?$/.test(d.name) ? [read(new URL(d.name, dir))] : []));
})(new URL('src/', app)).join('\n');
const shared = normText(srdText + '\n' + appText);
const phrases = new Set<string>();
// Table rows are skipped (their cells are short and generic), and a phrase needs six words of three letters or more.
for (const e of written) {
  const words = e.desc.split('\n').filter((l) => !l.trim().startsWith('|')).join(' ').split(/\s+/).filter(Boolean);
  const picks = [words.slice(0, 8), ...(words.length >= 24 ? [words.slice(Math.floor(words.length / 2) - 4, Math.floor(words.length / 2) + 4)] : [])];
  for (const w of picks) {
    const p = normText(w.join(' '));
    if (w.length === 8 && w.filter((x) => /[a-z]{3}/i.test(x)).length >= 6 && !shared.includes(p)) phrases.add(p);
  }
}
if (phrases.size < 100) throw new Error(`only ${phrases.size} check phrases`);
writeFileSync(ref('build/check-phrases.json'), JSON.stringify([...phrases].sort(), null, 1) + '\n');
console.log(`pack: ${written.length} entries; ${phrases.size} check phrases`);
