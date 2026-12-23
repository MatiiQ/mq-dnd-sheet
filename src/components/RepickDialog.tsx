// The pop-up where a hex's pick is made or changed on the sheet: a tap on a tile only selects it, and Confirm applies it,
// because an Adept or Master pick is locked until a Long Rest. The catalog loads when it opens.
import { useState } from 'react';
import { visibleCatalog } from '../catalog/books';
import { applyRepick, repickOptions, type Repick } from '../catalog/repick';
import type { SpellEntry } from '../catalog/schema';
import { useCatalog } from '../catalog/useCatalog';
import { useSheet } from '../sheet';
import { Overlay } from './Overlay';
import { SpellTabs } from './SpellTabs';
import { ChoiceTile } from './ui';

export function RepickDialog({ r, title, onClose }: { r: Repick; title: string; onClose: () => void }) {
  const { c, update } = useSheet();
  const state = useCatalog(true);
  const [sel, setSel] = useState(r.current);
  const cat = state.status === 'ready' ? visibleCatalog(state.cat, c) : null;
  // Without what the character has from elsewhere, which would be refused.
  const options = cat ? repickOptions(cat, c, r).filter((o) => !o.taken) : [];
  const tap = (v: string) => setSel(v === sel ? undefined : v);
  const ok = !!cat && !!sel && sel !== r.current;
  const confirm = () => { if (!ok) return; update((p) => applyRepick(p, cat, r, sel)); onClose(); };
  return (
    <Overlay className="popup" label={title} onOutside={onClose}>
      <div className="popup-body">
        <div className="popup-head">
          <h2 className="block-title grow">{title}</h2>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
        <div className="popup-main">
          {!cat ? (state.status === 'error'
            ? <div role="status" className="row wrap gap-8"><span>The rules couldn’t be loaded.</span><button type="button" className="btn" onClick={state.retry}>Retry</button></div>
            : <span className="muted">Loading the rules…</span>)
            : options.length === 0 ? <span className="muted">No option qualifies.</span>
            : options[0].entry?.kind === 'spell' ? <SpellTabs cat={cat} items={options.map((o) => ({ entry: o.entry as SpellEntry }))} chosen={sel ? [sel] : []} onToggle={tap} />
            : <div className="tile-grid">{options.map((o) => <ChoiceTile key={o.value} title={o.label} selected={o.value === sel} onSelect={() => tap(o.value)} />)}</div>}
        </div>
        <div className="popup-foot">
          <button type="button" className="btn btn-primary" aria-disabled={!ok} onClick={confirm}>Confirm</button>
          {r.grant.opens === 'long' && <span className="small">Once confirmed, it stays until your next Long Rest.</span>}
        </div>
      </div>
    </Overlay>
  );
}
