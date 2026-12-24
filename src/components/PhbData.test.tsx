// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { loadCatalog } from '../catalog/load';
import { putPack } from '../catalog/pack-db';
import type { Entry } from '../catalog/schema';
import { label, mount, tap } from '../test-dom';

// happy-dom has no IndexedDB: the pack lives in this variable instead.
let stored: Entry[] | null;
vi.mock('../catalog/pack-db', () => ({
  getPack: async () => stored,
  putPack: vi.fn(async (entries: Entry[]) => { stored = entries; }),
  deletePack: async () => { stored = null; },
}));
const glimmer: Entry = { id: 'spell/glimmer', kind: 'spell', name: 'Glimmer', src: 'phb', desc: 'x', lvl: 0, school: 'Evocation', classes: 'wizard',
  time: 'Action', range: '60 feet', comp: 'V', dur: 'Instantaneous', conc: false, ritual: false, fx: 'other' };
beforeEach(() => { localStorage.clear(); stored = null; });

const text = () => document.querySelector('main.welcome')?.textContent ?? '';
const BACKUP = 'main.welcome input[aria-label="Backup file"]', DATA = 'main.welcome input[type="file"]:not([aria-label])';
const pick = async (input: string, data: unknown, file = new File([JSON.stringify(data)], 'x.json')) => {
  const el = document.querySelector(input)!;
  Object.defineProperty(el, 'files', { configurable: true, value: [file] });
  await act(async () => { el.dispatchEvent(new Event('change', { bubbles: true })); });
};
const pack = { app: 'dnd-character-sheet', kind: 'catalog-pack', version: 1, entries: [glimmer] };
const hasGlimmer = async () => (await loadCatalog()).byId.has('spell/glimmer');

describe('PHB data on the welcome screen', () => {
  it('an import stays on the screen and the next catalog has it; a character backup leaves it; Remove takes it out', async () => {
    await act(async () => { mount(<App />); });
    expect(text()).toContain('Not loaded (SRD only)');
    expect(await hasGlimmer()).toBe(false);
    await pick(DATA, pack);
    expect(text()).toContain('PHB data: 1 spell loaded');
    expect(await hasGlimmer()).toBe(true);
    await pick(DATA, { app: 'dnd-character-sheet', version: 1, characters: [] });
    expect(text()).toContain('Import it with the backup import instead. The current PHB data stays.');
    expect(text()).toContain('1 spell loaded');
    expect(await hasGlimmer()).toBe(true);
    tap(label('Remove the PHB data'));
    await act(async () => { tap(label('Tap again to remove the PHB data')); });
    expect(text()).toContain('Not loaded (SRD only)');
    expect(await hasGlimmer()).toBe(false);
  });
  it('refused storage shows its message and the status stays', async () => {
    vi.mocked(putPack).mockRejectedValueOnce(new Error('This browser refused the storage for PHB data.'));
    await act(async () => { mount(<App />); });
    await pick(DATA, pack);
    expect(text()).toContain('This browser refused the storage for PHB data.');
    expect(text()).toContain('Not loaded (SRD only)');
  });
  it('a file that cannot be read shows a message and the data stays', async () => {
    stored = [glimmer];
    await act(async () => { mount(<App />); });
    const file = new File([], 'x.json');
    file.text = () => Promise.reject(new Error('NotReadableError'));
    await pick(DATA, null, file);
    expect(document.querySelector('main.welcome')?.querySelectorAll('[role="status"]')[1]?.textContent).toBe('That file could not be read. The current PHB data stays.');
    expect(text()).toContain('1 spell loaded');
  });
  it('book data picked under Import backup is refused and stores nothing', async () => {
    await act(async () => { mount(<App />); });
    await pick(BACKUP, pack);
    expect(text()).toContain('This is book data, not a character backup. Import it with Import PHB data instead.');
    expect(text()).toContain('Not loaded (SRD only)');
    expect(stored).toBeNull();
  });
});
