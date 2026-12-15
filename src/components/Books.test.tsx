// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import type { Catalog } from '../catalog/merge';
import type { Entry } from '../catalog/schema';
import { blankCharacter } from '../defaults';
import { label, mount, tap } from '../test-dom';
import type { Character } from '../types';

const state = vi.hoisted(() => ({ cat: null as unknown }));
vi.mock('../catalog/useCatalog', () => ({ useCatalog: () => ({ status: 'ready', cat: state.cat }) }));

const catOf = (...srcs: string[]): Catalog => {
  const list = srcs.map((src) => ({ id: 'feat/' + src, kind: 'feat', name: src, src, desc: '', cat: 'general', grants: [] }) as unknown as Entry);
  return { list, byId: new Map(list.map((e) => [e.id, e])) };
};
const openMenu = async (cat: Catalog, p: Partial<Character> = {}) => {
  state.cat = cat;
  localStorage.setItem('dnd-index-v3', JSON.stringify({ active: 'x', list: [{ id: 'x', name: 'Ann' }] }));
  localStorage.setItem('dnd-sheet-v3:x', JSON.stringify({ ...blankCharacter(), ch: { ...blankCharacter().ch, name: 'Ann' }, ...p }));
  mount(<App />);
  tap(label('Menu: rests and characters'));
  await act(async () => {});
};
const rows = () => [...document.querySelectorAll('[aria-label="Books for Ann"] label')].map((l) => {
  const i = l.querySelector('input')!;
  return [l.textContent, i.checked, i.disabled];
});
const box = (start: string) => [...document.querySelectorAll('[aria-label="Books for Ann"] label')].find((l) => l.textContent!.startsWith(start))!.querySelector('input');
const saved = (): Character => JSON.parse(localStorage.getItem('dnd-sheet-v3:x')!);
beforeEach(() => localStorage.clear());

describe('Books in the menu', () => {
  it('lists the SRD and PHB as fixed, 2024 books on, 2014 books off', async () => {
    await openMenu(catOf('srd', 'phb', 'au', 'dmg', 'tce'));
    expect(rows()).toEqual([['SRD', true, true], ['PHB data', true, true], ['Arcana Unleashed', true, false], ['Dungeon Master’s Guide', true, false], ['Heroes of Faerûn · not in your book data', true, false], ['Bolo: HomeBrew (homebrew) · not in your book data', false, false], ['Tasha’s Cauldron of Everything (2014 rules)', false, false], ['Astral Adventurer’s Guide (2014 rules) · not in your book data', false, false], ['Mordenkainen Presents: Monsters of the Multiverse (2014 rules) · not in your book data', false, false], ['Xanathar’s Guide to Everything (2014 rules) · not in your book data', false, false]]);
    expect(document.body.textContent).toContain('A hidden book isn’t offered. What is already on the sheet stays. Books with 2014 rules and homebrew are hidden until you tick them.');
  });
  it('labels a homebrew book', async () => {
    await openMenu(catOf('srd', 'phb', 'bhb'));
    expect(rows().find((r) => String(r[0]).startsWith('Bolo'))).toEqual(['Bolo: HomeBrew (homebrew)', false, false]);
  });
  it('says when a book is not in the loaded data', async () => {
    await openMenu(catOf('srd', 'phb', 'au'));
    expect(rows().slice(-4).map((r) => r[0])).toEqual(['Tasha’s Cauldron of Everything (2014 rules) · not in your book data', 'Astral Adventurer’s Guide (2014 rules) · not in your book data', 'Mordenkainen Presents: Monsters of the Multiverse (2014 rules) · not in your book data', 'Xanathar’s Guide to Everything (2014 rules) · not in your book data']);
  });
  it('is not shown without a book after the PHB', async () => {
    await openMenu(catOf('srd', 'phb'));
    expect(label('Books for Ann')).toBeNull();
  });
  it('stores a tick, and removes the key when the default is back', async () => {
    await openMenu(catOf('srd', 'phb', 'au', 'tce'));
    tap(box('Tasha'));
    expect(saved().books).toEqual({ tce: true });
    tap(box('Tasha'));
    expect(saved()).not.toHaveProperty('books');
  });
  it('keeps a stored book this version does not know', async () => {
    await openMenu(catOf('srd', 'phb', 'au', 'tce'), { books: { later: true } });
    tap(box('Arcana'));
    expect(saved().books).toEqual({ later: true, au: false });
  });
});
