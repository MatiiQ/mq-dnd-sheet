import { useState } from 'react';
import { diceRange } from '../catalog/value';
import type { RestEvent, RollAsk } from '../logic';

const TITLES: Record<RestEvent, string> = { short: 'Short Rest', long: 'Long Rest', dawn: 'Dawn' };

// Before a rest or Dawn whose counters regain a die roll: one number per counter, then the rest runs with them. The
// button works once every number fits its dice, so a roll left out never loses the regain.
export function RestPrompt({ event, asks, onDone, onCancel }: { event: RestEvent; asks: RollAsk[]; onDone: (rolls: Record<string, number>) => void; onCancel: () => void }) {
  const [rolls, setRolls] = useState<Record<string, string>>({});
  const rows = asks.map((a) => { const [lo, hi] = diceRange(a.dice) ?? [0, 99]; return { ...a, lo: Math.max(0, lo), hi: Math.max(0, hi) }; });
  const ok = rows.every((a) => { const t = rolls[a.key] ?? ''; return t !== '' && Number(t) >= a.lo && Number(t) <= a.hi; });
  return (
    <section aria-label={TITLES[event] + ': roll regains'} className="block notice notice-blue col gap-8">
      <strong>{TITLES[event]}: roll first</strong>
      {rows.map((a) => (
        <label key={a.key} className="row gap-8">
          <span className="grow">Rolled {a.dice.replaceAll('-', '−')} for {a.name} ({a.lo}–{a.hi})</span>
          <input type="text" inputMode="numeric" className="input input-num" value={rolls[a.key] ?? ''}
            onChange={(e) => { const v = e.target.value.replace(/[^0-9]/g, '').slice(0, 3); setRolls((r) => ({ ...r, [a.key]: v })); }} />
        </label>
      ))}
      <div className="row gap-8">
        <button type="button" className="btn" aria-disabled={!ok} onClick={() => { if (ok) onDone(Object.fromEntries(rows.map((a) => [a.key, Number(rolls[a.key])]))); }}>{TITLES[event]}</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  );
}
