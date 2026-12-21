import { useState } from 'react';
import { visibleCatalog } from '../catalog/books';
import { applyRepick, repickOptions, type Repick } from '../catalog/repick';
import { useCatalog } from '../catalog/useCatalog';
import { normName } from '../logic';
import { useSheet } from '../sheet';
import { ChoiceTile, firstSentence } from './ui';

// A pick changed on the sheet, on its feature's row: what is chosen, and the options while it is open. The catalog loads
// when the options are opened.
export function RepickCard({ r }: { r: Repick }) {
  const { c, update } = useSheet();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const showing = open && r.open;
  const state = useCatalog(showing);
  const cat = showing && state.status === 'ready' ? visibleCatalog(state.cat, c) : null;
  const all = cat ? repickOptions(cat, c, r) : [], q = normName(query);
  const shown = q ? all.filter((o) => normName(o.label).includes(q)) : all;
  const close = () => { setOpen(false); setQuery(''); };
  return (
    <div role="group" aria-label={r.grant.name} className="col gap-8">
      <div className="row wrap gap-8">
        <span className="grow">{r.grant.name}: {r.name ?? <span className="muted">Nothing chosen</span>}</span>
        {r.open ? <button type="button" className="btn" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>{r.name ? 'Change' : 'Choose'}</button>
          : <span className="small">Locked until a Long Rest</span>}
      </div>
      {showing && r.grant.opens === 'long' && <span className="small">Once chosen, it stays until your next Long Rest.</span>}
      {showing && !cat && (state.status === 'error'
        ? <div role="status" className="row wrap gap-8"><span>The rules couldn’t be loaded.</span><button type="button" className="btn" onClick={state.retry}>Retry</button></div>
        : <span className="muted">Loading the rules…</span>)}
      {cat && (all.length === 0 ? <span className="muted">No option qualifies.</span> : (
        <div className="col gap-6">
          {all.length > 12 && <input type="search" className="input" aria-label="Search the options" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />}
          <div className="tile-grid">
            {shown.map((o) => {
              const desc = o.entry?.desc ?? '';
              return <ChoiceTile key={o.value} title={o.label} src={o.entry?.src} selected={o.value === r.current} held={o.taken} meta={o.taken ? 'On the sheet' : undefined}
                body={desc ? firstSentence(desc) : undefined} more={desc && firstSentence(desc) !== desc.trim() ? desc : undefined}
                onSelect={() => { if (o.taken) return; update((p) => applyRepick(p, cat, r, o.value)); close(); }} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
