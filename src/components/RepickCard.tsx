import { useEffect, useRef, useState } from 'react';
import type { Repick } from '../catalog/repick';
import { useSheet } from '../sheet';
import { RepickDialog } from './RepickDialog';

// A pick changed on the sheet, on its feature's row: what is chosen, and the button that opens the options while it is open.
export function RepickCard({ r }: { r: Repick }) {
  const { c } = useSheet();
  const [open, setOpen] = useState(false);
  // A confirmed pick can take the button away, so the dialog has nothing to give the focus back to: the row takes it.
  const row = useRef<HTMLDivElement>(null), wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open && document.activeElement === document.body) row.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    <div ref={row} tabIndex={-1} role="group" aria-label={r.grant.name} className="col gap-8">
      <div className="row wrap gap-8">
        <span className="grow">{r.grant.name}: {r.name ?? <span className="muted">Nothing chosen</span>}</span>
        {r.open ? <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>{r.name ? 'Change' : 'Choose'}</button>
          : <span className="small">Locked until a Long Rest</span>}
      </div>
      {open && <RepickDialog r={r} title={c.feats.find((f) => f.id === r.featureId)?.name ?? r.grant.name} onClose={() => setOpen(false)} />}
    </div>
  );
}
