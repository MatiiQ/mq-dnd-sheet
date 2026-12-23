// The Replace spells screen of a level-up: a row per replacement the level allows, closed at first. An open row works like
// SwapScreen: the spell to replace, then the one that takes its place; Keep all clears it. Always optional.
import { useState } from 'react';
import type { Catalog } from '../catalog/merge';
import type { SpellEntry } from '../catalog/schema';
import { respellTaken, type LevelAnswers, type Plan, type Step } from '../levelup';
import { respellOptions, type RespellRow } from '../respell';
import type { Character } from '../types';
import { SpellTabs, takenItem } from './SpellTabs';
import { Caret } from './ui';

export function RespellScreen({ cat, raised, plan, step, answers, set }: {
  cat: Catalog; raised: Character; plan: Plan; step: Step; answers: LevelAnswers; set: (f: (a: LevelAnswers) => LevelAnswers) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = step.rows ?? [], ans = answers.respells ?? {};
  const name = (id: string) => cat.byId.get(id)?.name ?? id;
  const put = (key: string, v: { out: string; in: string } | undefined) => set((a) => {
    const { [key]: _old, ...rest } = a.respells ?? {};
    return { ...a, respells: v ? { ...rest, [key]: v } : rest };
  });
  // Every row is in one step, so each list's key names its row and its side: no tab or search carries over.
  const body = (row: RespellRow) => {
    const cur = ans[row.key], o = respellOptions(cat, raised, rows, row, ans), taken = respellTaken(cat, raised, plan, answers, row.key);
    return (
      <div className="col gap-8">
        <h4 className="block-title">Replace</h4>
        <SpellTabs key={row.key + '/out'} cat={cat} items={o.out.map((sp) => ({ entry: cat.byId.get(sp.cid!) as SpellEntry }))} chosen={cur ? [cur.out] : []}
          onToggle={(id) => put(row.key, cur?.out === id ? undefined : { out: id, in: '' })} />
        {cur && <>
          <h4 className="block-title">With</h4>
          {o.in.length ? <SpellTabs key={row.key + '/in'} cat={cat} items={o.in.map((e) => takenItem(e, taken))} chosen={cur.in ? [cur.in] : []} lists={row.lists}
            onToggle={(id) => { if (cur.in === id || !taken.has(id)) put(row.key, { out: cur.out, in: cur.in === id ? '' : id }); }} /> : <span className="small">No option qualifies.</span>}
        </>}
        <div className="row"><button type="button" className="btn" aria-pressed={!cur} onClick={() => put(row.key, undefined)}>Keep all</button></div>
      </div>
    );
  };
  return (
    <div className="col gap-8">
      <h3 className="block-title">{step.title}</h3>
      <span className="small">Optional: replace a spell you know with another, or keep them all.</span>
      {rows.map((row) => {
        const cur = ans[row.key], on = open === row.key;
        return (
          <div key={row.key} className="respell-row col gap-8">
            <button type="button" className="respell-head" aria-expanded={on} onClick={() => setOpen(on ? null : row.key)}>
              <span>{row.title}</span><span className="small">{cur ? `${name(cur.out)} → ${cur.in ? name(cur.in) : '…'}` : 'Keep all'}</span><Caret open={on} />
            </button>
            {on && body(row)}
          </div>
        );
      })}
    </div>
  );
}
