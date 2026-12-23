// The pick of one hex (a `repick` grant), asked in the level-up after the hex and in the creator after its last level: a
// spell from the shared list or a skill, or Choose later, which leaves it open on the sheet.
import type { PoolOption } from '../catalog/copy';
import type { Catalog } from '../catalog/merge';
import { LATER } from '../catalog/repick';
import type { SpellEntry } from '../catalog/schema';
import { SpellTabs, takenItem } from './SpellTabs';
import { ChoiceTile } from './ui';

// taken: an option's value → what else gives it now; it can be tapped out, never in.
export function HexScreen({ cat, title, desc, options, taken, value, onChange }: {
  cat: Catalog | null; title: string; desc?: string; options: PoolOption[]; taken: Map<string, string>; value?: string; onChange: (v: string | undefined) => void;
}) {
  const tap = (v: string) => { if (v === value) onChange(undefined); else if (!taken.has(v)) onChange(v); };
  const chosen = value && value !== LATER ? [value] : [];
  return (
    <div className="col gap-8">
      <h3 className="block-title">{title}</h3>
      {desc && <span className="small">{desc}</span>}
      {options.length === 0 ? <span className="muted">No option qualifies.</span> : (
        <>
          <div className="row"><button type="button" className="btn" aria-pressed={value === LATER} onClick={() => tap(LATER)}>Choose later</button></div>
          {options[0].entry?.kind === 'spell' ? <SpellTabs cat={cat} items={options.map((o) => takenItem(o.entry as SpellEntry, taken))} chosen={chosen} onToggle={tap} /> : (
            <div className="tile-grid">
              {options.map((o) => {
                const by = taken.has(o.value) ? 'From ' + taken.get(o.value) : undefined, on = value === o.value;
                return <ChoiceTile key={o.value} title={o.label} selected={on} picked={on} held={!!by} heldBy={by} meta={by} onSelect={() => tap(o.value)} />;
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
