// The one list of spells to choose from: a tab per spell level, a search over every level, and a selector when several
// class lists are offered. The caller shows the title and how many are chosen, and decides in onToggle what a tap may do.
// It gives a key per list of spells, so the open tab and the search never carry over to the next one.
import { useState } from 'react';
import { titled } from '../catalog/copy';
import type { Catalog } from '../catalog/merge';
import type { SpellEntry } from '../catalog/schema';
import { normName } from '../logic';
import { ChoiceTile, descTile } from './ui';

// held: can't be tapped in, only out, struck through. heldBy: what gives it ('From Life Domain Spells'). note: shown before the spell's line ('On the sheet').
export interface SpellItem { entry: SpellEntry; held?: boolean; heldBy?: string; note?: string }

// A spell another step of the level gives (taken: its catalog id → that step's title) is held.
export const takenItem = (entry: SpellEntry, taken: Map<string, string>): SpellItem => (taken.has(entry.id) ? { entry, held: true, heldBy: 'From ' + taken.get(entry.id) } : { entry });

const lineOf = (e: SpellEntry) => [e.lvl === 0 ? 'Cantrip' : 'Level ' + e.lvl, e.school, e.time, e.range, e.conc && 'Concentration', e.ritual && 'Ritual'].filter(Boolean).join(' · ');

export function SpellTabs({ cat, items, chosen, onToggle, lists = [] }: { cat: Catalog | null; items: SpellItem[]; chosen: string[]; onToggle: (id: string) => void; lists?: string[] }) {
  const [query, setQuery] = useState('');
  const [pickedList, setList] = useState(lists[0]);
  const list = lists.includes(pickedList) ? pickedList : lists[0];
  const [picked, setTab] = useState(() => items.find((x) => chosen.includes(x.entry.id))?.entry.lvl);
  const onList = lists.length > 1 ? items.filter((x) => x.entry.classes.split(',').includes(list)) : items;
  const levelsOf = (xs: SpellItem[]) => [...new Set(xs.map((x) => x.entry.lvl))].sort((a, b) => a - b);
  const levels = levelsOf(onList), tab = picked !== undefined && levels.includes(picked) ? picked : levels.at(-1);
  const q = normName(query), found = q ? onList.filter((x) => normName(x.entry.name).includes(q)) : [];
  const grid = (xs: SpellItem[]) => (
    <div className="tile-grid">
      {xs.map(({ entry: e, held, heldBy, note }) => (
        <ChoiceTile key={e.id} title={e.name} src={e.src} selected={chosen.includes(e.id)} picked={chosen.includes(e.id)} held={held} heldBy={heldBy}
          meta={heldBy ?? [note, lineOf(e)].filter(Boolean).join(' · ')} {...descTile(e.desc, e.higher)} onSelect={() => onToggle(e.id)} />
      ))}
    </div>
  );
  return (
    <div className="col gap-8">
      {lists.length > 1 && (
        <label className="field">Spell list
          <select className="input" aria-label="Spell list" value={list} onChange={(e) => setList(e.target.value)}>
            {lists.map((k) => <option key={k} value={k}>{cat?.byId.get('class/' + k)?.name ?? titled(k)}</option>)}
          </select>
        </label>
      )}
      {items.length > 12 && <input type="search" className="input" aria-label="Search all levels" placeholder="Search all levels" value={query} onChange={(e) => setQuery(e.target.value)} />}
      {q ? levelsOf(found).map((l) => (
        <div key={l} className="col gap-6">
          <h4 className="block-title">{l === 0 ? 'Cantrips' : `Level ${l} spells`}</h4>
          {grid(found.filter((x) => x.entry.lvl === l))}
        </div>
      )) : (
        <>
          {levels.length > 1 && (
            <div role="tablist" aria-label="Spell level" className="row wrap gap-6">
              {levels.map((l) => {
                // Counted over every list, so a pick from another list is never hidden.
                const n = items.filter((x) => x.entry.lvl === l && chosen.includes(x.entry.id)).length;
                return <button key={l} type="button" role="tab" aria-selected={l === tab} className="spell-tab" onClick={() => setTab(l)}>{l === 0 ? 'Cantrips' : 'Level ' + l}{n ? ` · ${n} ✓` : ''}</button>;
              })}
            </div>
          )}
          {grid(onList.filter((x) => x.entry.lvl === tab))}
        </>
      )}
    </div>
  );
}
