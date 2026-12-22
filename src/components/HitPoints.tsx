import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { activeGrants, sourceLabel } from '../links';
import { abilityMod, applyDamage, capital, classLevel, conHpPart, damageHitDie, maxHpOf, num, applyHeal, applySetTemp, clearHpUndo, fmt, hdPools, healHitDie, hitDieRoll, hpColor, hpRingStops, isDead, setHp, setMaxHp, setTempHitDie, spendHitDie, undoHp } from '../logic';
import { useWide } from '../layout';
import { useSheet } from '../sheet';
import type { Character, Die } from '../types';
import { FormBanner } from './Companions';
import { DieBadge, MarkPips, Notice, NumInput, Step, TypeInNumber, XIcon } from './ui';

const HP_UNDO_MS = 5000;

export function HitPoints({ hdPrompt, setHdPrompt }: { hdPrompt: boolean; setHdPrompt: (on: boolean) => void }) {
  const { c, update, edit } = useSheet();
  const wide = useWide();
  // Bumping the key remounts the amount field, dropping whatever was half-typed.
  const [amtKey, setAmtKey] = useState(0);
  const ring = hpRingStops(c);
  // The delta is in typed values; the max and the original show with HP-per-level grants added (Tough), so a typed
  // 40 with original 44 and Tough at level 5 reads "/ 50 … max −4 (original 54)".
  // The panel works with the CON part included (setMaxHp takes that value); the stored maxHp leaves it out.
  const conPart = conHpPart(c), typed = c.maxHp + conPart;
  const delta = c.maxHp - c.origHp;
  const max = maxHpOf(c), origShown = maxHpOf({ ...c, maxHp: c.origHp, soulCost: undefined });
  const perLevel = activeGrants(c, 'hpLvl'), flat = activeGrants(c, 'hpFlat');
  const hasParts = perLevel.length > 0 || flat.length > 0 || conPart !== 0;
  const [maxOpen, setMaxOpen] = useState(false);
  // Hit Dice by die size (PHB p.45). The die to spend is UI state: the chosen pool while it has a die left, else the
  // first pool that has one.
  const pools = hdPools(c);
  const [dieChoice, setDieChoice] = useState<Die | null>(null);
  const pool = pools.find((p) => p.die === dieChoice && p.used < p.size) ?? pools.find((p) => p.used < p.size) ?? pools[0];
  const dead = isDead(c);
  const canSpendHD = !!pool && pool.used < pool.size && c.hp > 0 && !dead;
  const hdRoll = hitDieRoll(c, c.hdLast ?? pool?.die ?? 8);
  const stable = c.hp === 0 && c.ds >= 3 && c.df < 3 && !dead;
  // A closed Stable or Dead notice stays hidden until that state ends; it isn't saved.
  const stateNotice = c.hp === 0 && dead ? 'dead' : stable ? 'stable' : null;
  const [closedNotice, setClosedNotice] = useState<string | null>(null);
  useEffect(() => { if (closedNotice !== stateNotice) setClosedNotice(null); }, [stateNotice]);
  // These edit the typed value; with an HP-per-level grant it differs from the max shown, so say so.
  const maxName = max !== typed ? 'base max HP' : 'max HP';
  const deltaColor = delta < 0 ? 'var(--danger)' : delta > 0 ? 'var(--blue)' : 'var(--muted)';

  // The undo row hides itself after a few seconds; a newer HP action restarts the wait.
  useEffect(() => {
    const shown = c.hpUndo;
    if (!shown) return;
    const t = setTimeout(() => update((p) => clearHpUndo(p, shown)), HP_UNDO_MS);
    return () => clearTimeout(t);
  }, [c.hpUndo]);

  const act = (fn: (c: Character) => Character) => { update(fn); setAmtKey((k) => k + 1); setHdPrompt(false); };
  const setAmount = (v: number) => { update({ amount: v }); setAmtKey((k) => k + 1); };
  const spendHD = () => {
    if (!canSpendHD) return;
    // Render the emptied Amount field now, so it can be focused within the tap: iPad only opens the keypad then.
    flushSync(() => {
      update((p) => spendHitDie(p, pool!.die));
      setHdPrompt(true);
      setAmtKey((k) => k + 1);
    });
    const el = document.getElementById('hp-amount');
    // In two columns the card is always in view, so scrolling would only jump the page.
    el?.focus({ preventScroll: wide });
    if (!wide) el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  return (
    <section id="sec-hp" aria-label="Hit points" className="card section gap-10 hp-card">
      {c.restMsg && (
        <div role="status" className="row gap-8" style={{ alignItems: 'flex-start', borderRadius: 10, padding: '8px 4px 8px 12px', background: 'var(--warm-bg)', color: 'var(--warm-fg)' }}>
          <div className="col grow gap-4" style={{ paddingTop: 4, gap: 2 }}>
            <strong>{c.restMsg.title}</strong>
            <span style={{ fontSize: 14, whiteSpace: 'pre-line' }}>{c.restMsg.body}</span>
          </div>
          <button type="button" className="icon-btn" style={{ color: 'var(--warm-fg)' }} aria-label="Dismiss notice" onClick={() => update({ restMsg: null })}><XIcon /></button>
        </div>
      )}

      <div className="row gap-12">
        <div className="hp-ring" style={{ background: `conic-gradient(${hpColor(c)} 0 ${ring.hp}%, var(--blue) ${ring.hp}% ${ring.hp + ring.temp}%, var(--well) ${ring.hp + ring.temp}% 100%)` }}>
          <TypeInNumber className="hp-now hp-input" aria-label="Current HP" style={{ color: hpColor(c) }} value={c.hp} onCommit={(n) => update((p) => setHp(p, n))} />
        </div>
        <div className="col grow" style={{ gap: 2 }}>
          <div className="block-title area-title hp-title">Hit points</div>
          {hasParts
            ? <button type="button" className="hp-max link-btn" aria-expanded={maxOpen} aria-label={'Max HP ' + max + '. Show breakdown.'} onClick={() => setMaxOpen(!maxOpen)}>/ {max}</button>
            : <span className="hp-max">/ {max}</span>}
          {maxOpen && hasParts && (
            <span className="small">Base {c.maxHp}{conPart !== 0 ? ' · CON ×level ' + fmt(conPart) : ''}{perLevel.map((g) => ' · ' + g.name + ' ' + fmt(num(c, g.val, g) * classLevel(c, g)) + ' (' + fmt(num(c, g.val, g)) + ' × level ' + classLevel(c, g) + (sourceLabel(c, g) ? ', ' + sourceLabel(c, g) : '') + ')')}{flat.map((g) => ' · ' + g.name + ' ' + fmt(num(c, g.val, g)) + (sourceLabel(c, g) ? ' (' + sourceLabel(c, g) + ')' : ''))}</span>
          )}
          {!edit && c.origOn && delta !== 0 && <span className="hp-delta" style={{ color: deltaColor }}>max {fmt(delta)} (original {origShown})</span>}
          {!!c.soulCost && <span className="small">Soul cast {fmt(-c.soulCost)} until a Long Rest</span>}
        </div>
        {c.temp > 0 && <div className="hp-temp"><strong>+{c.temp}</strong>temp HP</div>}
      </div>
      <FormBanner />

      <div className="row wrap gap-8">
        <div className="row amount">
          <Step label="Decrease amount" onClick={() => setAmount(Math.max(1, c.amount - 1))}>−</Step>
          <label className="col" style={{ alignItems: 'center', width: 64, fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>Amount
            <NumInput key={amtKey} id="hp-amount" value={c.amount} min={0} max={999} initialDraft={hdPrompt && !c.amount ? '' : null} emptyValue={0} onCommit={(v) => update({ amount: v })}
              style={{ width: 56, font: '700 18px var(--sans)', textAlign: 'center', background: 'transparent', border: 'none', padding: 0 }} />
          </label>
          <Step label="Increase amount" onClick={() => setAmount(Math.min(999, c.amount + 1))}>+</Step>
        </div>
        <button type="button" className="btn btn-act btn-damage" onClick={() => act(hdPrompt ? damageHitDie : applyDamage)}>Damage</button>
        <button type="button" className="btn btn-act btn-heal" aria-disabled={dead} onClick={() => act(hdPrompt ? healHitDie : applyHeal)}>Heal</button>
        <button type="button" className="btn btn-act" onClick={() => act(hdPrompt ? setTempHitDie : applySetTemp)}>Set Temp</button>
      </div>

      {c.hpUndo && (
        <div role="status" className="row wrap" style={{ gap: '8px 12px', borderRadius: 10, padding: '6px 6px 6px 12px', background: 'var(--raised)' }}>
          <span style={{ flex: '1 1 200px', fontSize: 14 }}>{c.hpUndo.text}</span>
          <button type="button" className="btn" style={{ color: 'var(--accent)', padding: '0 16px' }} onClick={() => update(undoHp)}>Undo</button>
        </div>
      )}
      {c.concCheck && <Notice className="notice-blue" label="Dismiss concentration check" onClose={() => update({ concCheck: null })}>{c.concCheck}</Notice>}

      {edit && (
        <div className="dashed-box">
          <div className="row gap-6">
            <span className="muted">{capital(maxName)}</span>
            <Step label={'Decrease ' + maxName} onClick={() => update((p) => setMaxHp(p, p.maxHp + conHpPart(p) - 1))}>−</Step>
            <TypeInNumber className="input input-num" aria-label={capital(maxName)} value={typed} onCommit={(n) => update((p) => setMaxHp(p, n))} />
            <Step label={'Increase ' + maxName} onClick={() => update((p) => setMaxHp(p, p.maxHp + conHpPart(p) + 1))}>+</Step>
          </div>
          {!c.origOn && (
            <button type="button" className="btn btn-add" style={{ fontSize: 14, padding: '0 12px' }} onClick={() => update((p) => ({ origOn: true, origHp: p.maxHp }))}>+ Original max HP</button>
          )}
          {c.origOn && (
            <div className="row wrap gap-8">
              <label className="row gap-6 muted">Original max
                <NumInput className="input input-num" value={c.origHp + conPart} min={1} max={999} onCommit={(v) => update((p) => ({ origHp: v - conHpPart(p) }))} />
              </label>
              <span style={{ fontSize: 13, fontWeight: 600, color: deltaColor }}>{delta === 0 ? 'Matches original' : fmt(delta) + ' from original'}</span>
              {delta !== 0 && (
                <button type="button" className="btn" style={{ fontSize: 14, padding: '0 12px' }}
                  onClick={() => update((p) => setMaxHp(p, p.origHp + conHpPart(p)))}>Reset to original</button>
              )}
              <button type="button" className="icon-btn faint" aria-label="Hide original max HP field" onClick={() => update({ origOn: false })}><XIcon /></button>
            </div>
          )}
        </div>
      )}

      {/* A count per die size instead of one pip per die, so each stays on one row up to level 20. */}
      {pools.map((p, i) => (
        <div key={p.die} className="row gap-10">
          <DieBadge value={'d' + p.die} />
          <div className="col" role="group" aria-label={'d' + p.die + ' Hit Dice: ' + (p.size - p.used) + ' of ' + p.size + ' left'} style={{ lineHeight: 1.1 }}>
            <span><span className="hd-count">{p.size - p.used}</span> <span className="muted">/ {p.size}</span></span>
            <span className="small hd-sub">left · CON {fmt(abilityMod(c, 'con'))}</span>
          </div>
          <div className="row amount">
            <Step label={'Remove a d' + p.die + ' Hit Die'} onClick={() => update((x) => ({ hdUsed: { ...x.hdUsed, [p.die]: Math.min(p.size, p.used + 1) } }))}>−</Step>
            <Step label={'Restore a d' + p.die + ' Hit Die'} onClick={() => update((x) => ({ hdUsed: { ...x.hdUsed, [p.die]: Math.max(0, p.used - 1) } }))}>+</Step>
          </div>
          {/* Spend sits on the first die row; with several die sizes the select picks which one it spends. */}
          {i === 0 && (
            <div className="row gap-10" style={{ marginLeft: 'auto' }}>
              {pools.length > 1 && (
                <select className="input" aria-label="Hit Die size" value={String(pool?.die ?? '')} onChange={(e) => setDieChoice(Number(e.target.value) as Die)}>
                  {pools.map((q) => <option key={q.die} value={q.die} disabled={q.used >= q.size}>d{q.die}</option>)}
                </select>
              )}
              <button type="button" className="btn" style={{ fontSize: 14, padding: '0 12px' }} aria-disabled={!canSpendHD} onClick={spendHD}>Spend Hit Die</button>
            </div>
          )}
        </div>
      ))}
      {hdPrompt && <Notice className="notice-blue" label="Dismiss Hit Die note" onClose={() => setHdPrompt(false)}>Hit Die spent. Roll {hdRoll} (minimum 1), type the total in Amount above, then tap Heal.</Notice>}

      {c.hp === 0 && (
        <div className="col gap-6" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <div className="row wrap" style={{ gap: '4px 12px' }}>
            <span className="label" style={{ color: 'var(--danger)' }}>Death saves</span>
            <span className="muted">Roll <strong style={{ color: 'var(--text)' }}>d20</strong> · 10+ success · 1 = two failures · 20 = regain 1 HP</span>
          </div>
          <div className="row wrap" style={{ gap: '4px 16px' }}>
            <div className="row">
              <span className="muted" style={{ marginRight: 2 }}>Successes</span>
              <MarkPips n={c.ds} color="var(--blue)" noun="success" onChange={(n) => update({ ds: n })} />
            </div>
            <div className="row">
              <span className="muted" style={{ marginRight: 2 }}>Failures</span>
              <MarkPips n={c.df} color="var(--danger)" noun="failure" onChange={(n) => update({ df: n })} />
            </div>
          </div>
          {stable && closedNotice !== 'stable' && <Notice className="notice-stable" label="Dismiss Stable notice" onClose={() => setClosedNotice('stable')}>Stable. Stop rolling death saves. You stay at 0 HP, unconscious, and regain 1 HP after 1d4 hours unless healed sooner.</Notice>}
          {/* At Exhaustion 6 with HP above 0, only the Conditions card shows the death. */}
          {dead && closedNotice !== 'dead' && <Notice className="notice-dead" label="Dismiss Dead notice" onClose={() => setClosedNotice('dead')}>Dead. {c.exh >= 6 ? 'Exhaustion level 6.' : 'Three failed death saves.'} Only magic such as Revivify can bring the character back: {c.exh >= 6 ? 'lower Exhaustion' : 'clear the failures'}, then Heal.</Notice>}
        </div>
      )}
    </section>
  );
}
