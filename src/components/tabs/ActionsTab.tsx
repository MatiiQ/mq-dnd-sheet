import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  addLabel, attacksPerAction, extraDamage, extraText, featureActions, labelOf, lightExtra, masteryKind, masterySlots, masteryText, moveLabel, otherWeapons, removeLabel, renameLabel, setRowLabel, spellActions, switchFeatureEffect, unarmedStrike, weaponAttacks,
  type FeatureAction, type SpellAction, type WeaponAttack
} from '../../actions';
import { capWords, dtypeText, titled, weaponRules } from '../../catalog/copy';
import { entriesOf } from '../../catalog/merge';
import { useCatalog } from '../../catalog/useCatalog';
import { RuleNotes } from '../RuleNotes';
import { canLoad, hasProp, isWeapon, NO_SHIELD, putAway, putInHand, shieldOn as shieldOf, twoHanded, versatile, weaponKind, weaponsHeld } from '../../hands';
import { isOn, linkOf, sourceLabel } from '../../links';
import { advWord, castSpell, COMBAT_ACTIONS, ECON_LABEL, itemOfSpell, pactLeft, fmt, freeCastsOf, ORDINAL, regainFeatureDie, regainTo, removeRef, slotsLeft, spellAtkAdv, spendFeatureDie, spellUsable, toggled, type AcPart } from '../../logic';
import { patchEntry, removeEntry, saveEntry, useEntryForm, useSheet } from '../../sheet';
import type { Attack, Character, Die, Econ, Item, Rider, Spell } from '../../types';
import { afterSummonCast } from '../Companions';
import { AcTargetSwitch, AddButton, AtWillButton, Caret, DieBadge, EffectSwitch, EntryForm, EntryRow, FreeCastButton, ItemCastButtons, MenuIcon, SectionMenu, Step, TextField, useCast } from '../ui';

type Filter = 'all' | 'action' | 'bonus' | 'reaction';
const FILTERS: [Filter, string][] = [['all', 'All'], ['action', 'Action'], ['bonus', 'Bonus'], ['reaction', 'Reaction']];
const USE_LABEL: Record<WeaponAttack['use'], string> = { melee: '', thrown: 'thrown', ranged: '', 'two-handed': 'two hands' };
const propsText = (p: string) => p.split(',').filter(Boolean).map(capWords).join(', ');

const ATTACK_BLANK = { name: '', hit: '', dmg: '', info: '', mastery: '', econ: 'action' as Econ, group: 'other' as 'weapon' | 'other' };
const RIDER_BLANK = { name: '', dice: '' };
// A typed action's timing: an old one without econ counts as an Action (typed attacks were attacks).
const econOfAttack = (a: Attack): Econ => a.econ ?? 'action';
const weaponName = (a: WeaponAttack) => a.name + (USE_LABEL[a.use] ? ' · ' + USE_LABEL[a.use] : '');
// A row that can have a label. key: its entry, as in Character.actionLabels.of; sec: its section without a label.
interface Row { key: string; sec: 'held' | 'typed' | 'damage' | 'save' | 'healing' | 'other'; econ: Econ; name: string; node: (picker: ReactNode) => ReactNode }
// The label field that is open (one at a time): a new label for a row, or a label's new name.
type LabelDraft = { kind: 'new'; key: string; name: string } | { kind: 'rename'; id: string; name: string; taken?: boolean };

function EconTag({ econ }: { econ: Econ }) {
  return <span className={'econ-tag econ-' + econ}>{ECON_LABEL[econ]}</span>;
}
function Parts({ label, parts }: { label: string; parts: AcPart[] }) {
  return <span className="muted">{label}: {parts.map((p) => p.label + ' ' + fmt(p.value) + (p.note ? ' (' + p.note + ')' : '')).join(' · ') || 'none'}</span>;
}
// An attack's two numbers, read out by name.
// A feature's effect from its Actions row: switching on spends a use (switchFeatureEffect); greyed at 0 uses.
function FeatureEffectSwitch({ link, name, resId }: { link: string; name: string; resId?: string }) {
  const { c, update } = useSheet();
  const on = isOn(c, link), next = switchFeatureEffect(c, link, resId);
  return (
    <button type="button" aria-pressed={on} aria-label={on ? 'Switch off ' + name : next ? 'Use ' + name + ' and switch it on' : name + ': no uses left'}
      className={'btn btn-sm toggle-btn' + (on ? ' on' : '')} disabled={!next} onClick={() => next && update(next)}>{on ? 'On' : 'Off'}</button>
  );
}
// A feature's Hit Point Dice: the dice left of the size picked (asked only with two pools or more) and its button.
function HdControl({ name, hd }: { name: string; hd: NonNullable<FeatureAction['hd']> }) {
  const { c, update } = useSheet();
  const [die, setDie] = useState<Die | null>(null);
  const pool = hd.pools.find((p) => p.die === die) ?? hd.pools[0];
  if (!pool) return null;
  const button = (word: string, next: (p: Character) => Character) => {
    const off = next(c) === c;
    return <button type="button" className="btn btn-sm" aria-label={`${word} a d${pool.die} Hit Point Die, ${name}`} aria-disabled={off || undefined} onClick={() => { if (!off) update(next); }}>{word}</button>;
  };
  return (
    <div className="row wrap gap-6">
      {hd.pools.length > 1 && (
        <select className="input" style={{ width: 'auto' }} aria-label={'Hit Point Die for ' + name} value={pool.die} onChange={(e) => setDie(Number(e.target.value) as Die)}>
          {hd.pools.map((p) => <option key={p.die} value={p.die}>d{p.die}</option>)}
        </select>
      )}
      <span style={{ fontWeight: 700 }}><span className="sr-only">d{pool.die} Hit Point Dice left: </span>{pool.size - pool.used} / {pool.size}</span>
      {hd.regain ? button('Regain', (p) => regainFeatureDie(p, pool.die)) : button('Spend', (p) => spendFeatureDie(p, pool.die, hd.at0))}
    </div>
  );
}
function AttackNums({ hit, dmg }: { hit: string; dmg: string }) {
  return (
    <div className="row wrap gap-10 act-nums">
      <span className="sr-only">To hit</span><DieBadge value={hit} />
      <span className="sr-only">Damage</span><span className="act-dmg">{dmg}</span>
    </div>
  );
}
// One computed row: taps open its details; `side` holds its numbers and buttons, `extra` lines under it.
function ActRow({ name, sub, econ, side, body, extra }: { name: ReactNode; sub?: ReactNode; econ?: Econ; side?: ReactNode; body?: ReactNode; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="well entry">
      <div className="entry-row">
        <button type="button" className="entry-head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="row wrap gap-6" style={{ alignItems: 'baseline' }}><strong>{name}</strong>{econ && <EconTag econ={econ} />}</span>
          {sub && <span className="muted">{sub}</span>}
        </button>
        {side}
      </div>
      {extra && <div className="entry-extra">{extra}</div>}
      {open && body && <div className="entry-body">{body}</div>}
    </div>
  );
}
// The text field for a label's name.
function LabelField({ label, value, error, onChange, onSave, onCancel }: { label: string; value: string; error?: string; onChange: (v: string) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <form className="row wrap gap-6 sec-rename" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSave(); }}>
      <TextField id="label-name" label={label} value={value} style={{ flex: '1 1 160px' }} onChange={onChange} />
      <button type="submit" className="btn btn-sm btn-primary" disabled={!value.trim()}>Save</button>
      <button type="button" className="btn btn-sm" onClick={onCancel}>Cancel</button>
      {error && <span role="alert" className="small" style={{ flexBasis: '100%' }}>{error}</span>}
    </form>
  );
}
// head: shown in place of the plain heading. keep: shows the section with no rows too.
export function Section({ title, children, aside, head, keep }: { title: string; children: ReactNode[]; aside?: ReactNode; head?: ReactNode; keep?: boolean }) {
  const rows = children.filter(Boolean);
  // Hidden when the filter left no rows: its header lines (aside) alone don't make it show.
  if (!rows.length && !keep) return null;
  return (
    <section className="block col gap-6">
      {head ?? <h3 className="block-title">{title}</h3>}
      {aside}
      {rows}
    </section>
  );
}

export function ActionsTab() {
  const { c, update, edit, reveal } = useSheet();
  const [filter, setFilter] = useState<Filter>('all');
  const [othersOpen, setOthersOpen] = useState(false);
  const [masteryOpen, setMasteryOpen] = useState(false);
  const [rulesWanted, setRulesWanted] = useState(false);
  const catState = useCatalog(masteryOpen || rulesWanted);
  const cat = catState.status === 'ready' ? catState.cat : null;
  const fa = useEntryForm('attack', ATTACK_BLANK, 'attack', 'Add an attack');
  const fr = useEntryForm('rider', RIDER_BLANK, 'extra damage', 'Add extra damage');
  const shows = (econ: Econ) => filter === 'all' || econ === filter;
  const [field, setField] = useState<LabelDraft | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
  const changeTiming = (k: Filter) => {
    if (k === filter) return;
    setFilter(k);
    setField(null);
    setMenuOpen(null);
  };
  // The label filter, and the fold of the chosen label's weapons that are not held: open each time one is chosen.
  const [label, setLabel] = useState<string | null>(null);
  const [labelFoldOpen, setLabelFoldOpen] = useState(true);
  const changeLabel = (id: string) => {
    setLabel(label === id ? null : id);
    setLabelFoldOpen(true);
    setField(null);
    setMenuOpen(null);
  };
  // Focuses an element by its id after the next render, or the All button when it isn't on screen then. Not before:
  // the change may move or hide its row.
  const focusNext = useRef<string | null>(null);
  const focusLater = (domId: string) => { focusNext.current = domId; };
  useEffect(() => {
    if (!focusNext.current) return;
    const el = document.getElementById(focusNext.current) ?? document.getElementById('actions-all');
    focusNext.current = null;
    el?.focus({ preventScroll: true });
  });

  // ---- labels ----
  const rowLabelPicker = (key: string, name: string) => {
    const dom = 'label-of-' + key;
    const done = (change: (p: Character) => Character) => { update(change); setField(null); focusLater(dom); };
    return <>
      <select id={dom} className="input" aria-label={'Label for ' + name} value={labelOf(c, key) ? 'id:' + labelOf(c, key) : ''}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'new') { setField({ kind: 'new', key, name: '' }); focusLater('label-name'); }
          else done((p) => setRowLabel(p, key, v ? v.slice(3) : null));
        }}>
        <option value="">No label</option>
        {c.actionLabels?.list.map((l) => <option key={l.id} value={'id:' + l.id}>{l.name}</option>)}
        <option value="new">New label…</option>
      </select>
      {field?.kind === 'new' && field.key === key && (
        <LabelField label="New label" value={field.name} onChange={(v) => setField({ ...field, name: v })}
          onSave={() => done((p) => addLabel(p, field.name, key))} onCancel={() => { setField(null); focusLater(dom); }} />
      )}
    </>;
  };
  // A label's heading: its name or the Rename field, and in Edit mode its options. Only with every label section on
  // screen, so that a move never swaps with a hidden one.
  const labelsEditable = () => edit && filter === 'all' && chosen === null;
  const labelHead = ({ id, name }: { id: string; name: string }, i: number, all: unknown[]) => {
    const title = <h3 className="block-title label-title">{name}</h3>;
    if (!labelsEditable()) return title;
    const dom = 'label-options-' + id, menu = 'label-menu-' + id;
    const saveName = (to: string) => {
      if (!renameLabel(c, id, to)) { setField({ kind: 'rename', id, name: to, taken: true }); return; }
      update((p) => renameLabel(p, id, to) ?? p);
      setField(null);
      focusLater(dom);
    };
    return <>
      <div className="sec-head">
        {field?.kind === 'rename' && field.id === id ? (
          <LabelField label="Label name" value={field.name} error={field.taken ? 'You already have a label with this name.' : undefined}
            onChange={(v) => setField({ kind: 'rename', id, name: v })} onSave={() => saveName(field.name)} onCancel={() => { setField(null); focusLater(dom); }} />
        ) : title}
        <button type="button" id={dom} className="icon-btn" aria-label={'Label options for ' + name} aria-expanded={menuOpen === id}
          onClick={() => setMenuOpen(menuOpen === id ? null : id)}><MenuIcon /></button>
      </div>
      {menuOpen === id && (
        <SectionMenu first={i === 0} last={i === all.length - 1} note="Its actions go back to their usual sections." id={menu}
          onRename={() => { setField({ kind: 'rename', id, name }); setMenuOpen(null); focusLater('label-name'); }}
          // The browser drops the focus of a section that moves in the page.
          onMove={(dir) => { update((p) => moveLabel(p, id, dir)); focusLater(menu + (dir < 0 ? '-up' : '-down')); }}
          onRemove={() => { setMenuOpen(null); setField(null); update((p) => removeLabel(p, id)); focusLater('actions-all'); }} />
      )}
    </>;
  };

  // ---- hands ----
  const shieldOn = shieldOf(c);
  const take = (it: Item, two = false) => {
    if (putInHand(c, it.id, two).blocked) return;
    update((p) => putInHand(p, it.id, two).c);
  };
  const handButtons = (it: Item) => {
    const n = c.hands.filter((x) => x === it.id).length;
    const btn = (label: string, pressed: boolean | undefined, onClick: () => void, blocked = false, aria?: string) => (
      <button key={label} type="button" className="btn btn-sm hand-btn" aria-pressed={pressed} aria-disabled={blocked || undefined}
        aria-label={aria ?? label + ': ' + it.name} title={blocked ? NO_SHIELD : undefined} onClick={() => { if (!blocked) onClick(); }}>{label}</button>
    );
    const buttons = versatile(it) ? [
      btn('1 hand', n === 1, () => (n === 1 ? update((p) => putAway(p, it.id)) : take(it))),
      btn('2 hands', n === 2, () => (n === 2 ? update((p) => putAway(p, it.id)) : take(it, true)), shieldOn && n !== 2)
    ] : [
      // Equipping a weapon includes drawing it, unequipping includes stowing it (PHB p.361).
      btn(n > 0 ? 'Stow' : 'Draw', undefined, () => (n > 0 ? update((p) => putAway(p, it.id)) : take(it)), twoHanded(it) && shieldOn && n === 0,
        (n > 0 ? 'Stow ' : 'Draw ') + it.name),
      ...(n === 1 && it.qty >= 2 && !twoHanded(it) ? [btn('Other hand too', false, () => take(it), false, 'Take a second ' + it.name + ' in the other hand')] : [])
    ];
    const blockedHint = shieldOn && (twoHanded(it) || versatile(it)) && n < 2;
    return (
      <div className="row wrap gap-6" role="group" aria-label={'Hands for ' + it.name}>
        {buttons}
        {blockedHint && <span className="small">{NO_SHIELD} to use it in two hands</span>}
        {!it.eq && <span className="small">Carried: drawing it equips it</span>}
      </div>
    );
  };
  // The ammunition a weapon with the Ammunition property shoots: the items in inv it can load, outside any
  // container, or None. Its magic adds to the ranged attack. The count is the item's own quantity, the same number
  // as on the Inventory tab.
  const ammoPicker = (it: Item) => {
    const fits = c.inv.filter((x) => !x.in && canLoad(it, x));
    if (!hasProp(it, 'ammunition') || (!fits.length && !it.load)) return null;
    const loaded = c.inv.find((x) => x.id === it.load);
    const add = (id: string, n: number) => update((p) => ({ ...p, inv: patchEntry(p.inv, id, (x) => ({ qty: Math.max(0, x.qty + n) })) }));
    return (
      <div className="row gap-8" style={{ alignItems: 'flex-end' }}>
        <label className="field grow">Ammunition
          <select className="input" aria-label={'Ammunition for ' + it.name} value={it.load ?? ''}
            onChange={(e) => update((p) => ({ ...p, inv: patchEntry(p.inv, it.id, { load: e.target.value || undefined }) }))}>
            <option value="">None</option>
            {fits.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        {loaded && (
          <div className="row gap-4">
            <button type="button" className="step" style={{ fontSize: 18 }} aria-label={'Decrease ' + loaded.name + ' for ' + it.name}
              aria-disabled={loaded.qty <= 0 || undefined} onClick={() => add(loaded.id, -1)}>−</button>
            <span style={{ minWidth: 32, textAlign: 'center', fontWeight: 700 }}>{loaded.qty}</span>
            <button type="button" className="step" style={{ fontSize: 18 }} aria-label={'Increase ' + loaded.name + ' for ' + it.name}
              onClick={() => add(loaded.id, 1)}>+</button>
          </div>
        )}
      </div>
    );
  };
  const weaponRow = (it: Item, a: WeaponAttack, controls: boolean, picker: ReactNode) => (
    <ActRow key={it.id + a.use} econ={a.econ}
      name={weaponName(a)}
      sub={[a.range, propsText(a.props), a.mastery && 'Mastery: ' + titled(a.mastery), a.crit].filter(Boolean).join(' · ')}
      side={<AttackNums hit={fmt(a.hit)} dmg={a.dmg + ' ' + a.dtype} />}
      extra={controls || picker ? <>{controls && handButtons(it)}{controls && a.use === 'ranged' && ammoPicker(it)}{picker}</> : undefined}
      body={<>
        <Parts label="To hit" parts={a.hitParts} />
        <Parts label="Damage" parts={a.dmgParts} />
        {it.desc && <span className="entry-desc">{it.desc}</span>}
        <RuleNotes pick={(cat) => weaponRules(cat, a.props, a.mastery)} />
        <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => reveal({ kind: 'item', id: it.id })}>Open in Inventory</button>
      </>} />
  );

  // Weapon uses in hand: a Versatile weapon shows its one-handed or two-handed use as it is held.
  const heldIds = [...new Set(weaponsHeld(c).map((w) => w.id))];
  const heldRows = heldIds.flatMap((id): Row[] => {
    const it = c.inv.find((i) => i.id === id);
    if (!it) return [];
    const two = c.hands.filter((x) => x === id).length >= 2;
    const uses = weaponAttacks(c, it).filter((a) => (versatile(it) ? (a.use === 'two-handed') === two || a.use === 'thrown' : true));
    return uses.map((a, i) => ({ key: 'item:' + id, sec: 'held', econ: a.econ, name: weaponName(a), node: (picker) => weaponRow(it, a, i === 0, picker) }));
  });
  const others = otherWeapons(c);
  const unarmed = unarmedStrike(c);
  const extra = lightExtra(c);
  const perAction = attacksPerAction(c);

  // ---- mastery ----
  const slots = masterySlots(c);
  const kindName = (kind: string) => masteryKind(c, cat ?? undefined, kind).name;
  const kindMastery = (kind: string) => masteryKind(c, cat ?? undefined, kind).mastery;
  const masteryLine = masteryText(c, cat ?? undefined);
  const options = [...new Set([
    ...(cat ? entriesOf(cat, 'item').filter((e) => e.cat === 'weapon' && e.mastery).map((e) => e.id.split('/').pop()!) : []),
    ...c.inv.filter((i) => isWeapon(i) && i.mastery).map(weaponKind), ...c.mastery
  ])].sort((a, b) => kindName(a).localeCompare(kindName(b)));
  const toggleMastery = (kind: string) => update((p) => ({ mastery: toggled(p.mastery, kind) }));
  const masteryBox = (slots > 0 || c.mastery.length > 0) && (
    <div className="col gap-6">
      <div className="row wrap gap-8">
        <span className="muted grow">Mastery: {masteryLine || 'none chosen'}</span>
        <button type="button" className="btn btn-sm row gap-4" aria-expanded={masteryOpen} onClick={() => setMasteryOpen(!masteryOpen)}>
          Choose<Caret open={masteryOpen} />
        </button>
      </div>
      {masteryOpen && (
        <div className="col gap-6 dashed-box">
          <span className="muted">{Math.min(c.mastery.length, slots)} of {slots} chosen. Change these when you finish a Long Rest.</span>
          {catState.status === 'loading' && <span className="small">Loading the weapon list…</span>}
          <div className="row wrap gap-6" role="group" aria-label="Weapon mastery kinds">
            {options.map((k) => {
              const i = c.mastery.indexOf(k), on = i >= 0;
              return (
                <button key={k} type="button" className="filter-btn tall" aria-pressed={on} onClick={() => toggleMastery(k)}>
                  {kindName(k)}{kindMastery(k) ? ' (' + titled(kindMastery(k)!) + ')' : ''}{on && i >= slots ? ' · not counting' : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  // ---- manual actions ----
  const saveAttack = () => {
    const d = fa.draft, name = d.name.trim();
    if (!name) return;
    let hit = d.hit.trim();
    if (/^\d+$/.test(hit)) hit = '+' + hit;
    update((p) => ({ ...p, attacks: saveEntry<Attack>(p.attacks, { name, hit, dmg: d.dmg.trim(), info: d.info.trim(), mastery: d.mastery.trim(), econ: d.econ, group: d.group }, fa.editingId) }));
    fa.close();
  };
  const saveRider = () => {
    const name = fr.draft.name.trim();
    if (!name) return;
    update((p) => ({ riders: saveEntry<Rider>(p.riders, { name, dice: fr.draft.dice.trim() }, fr.editingId) }));
    fr.close();
  };
  const attackForm = fa.isOpen && (
    <EntryForm kind="attack" title={fa.title} saveLabel={fa.saveLabel} onSave={saveAttack} onCancel={fa.close}>
      <div className="grid">
        <TextField label="Name" value={fa.draft.name} placeholder="e.g. Dagger" onChange={(v) => fa.set({ name: v })} />
        <TextField label="To hit bonus" value={fa.draft.hit} placeholder="e.g. +7" onChange={(v) => fa.set({ hit: v })} />
        <TextField label="Damage" value={fa.draft.dmg} placeholder="e.g. 1d4 +4 Piercing" onChange={(v) => fa.set({ dmg: v })} />
        <TextField label="Range & properties" value={fa.draft.info} placeholder="e.g. 20/60 ft · Finesse, Light" onChange={(v) => fa.set({ info: v })} />
        <TextField label="Mastery (optional)" value={fa.draft.mastery} placeholder="e.g. Nick: extra Light attack" onChange={(v) => fa.set({ mastery: v })} />
        <label className="field">Timing
          <select className="input" value={fa.draft.econ} onChange={(e) => fa.set({ econ: e.target.value as Econ })}>
            {(Object.keys(ECON_LABEL) as Econ[]).map((k) => <option key={k} value={k}>{ECON_LABEL[k]}</option>)}
          </select>
        </label>
        <label className="field">Section
          <select className="input" value={fa.draft.group} onChange={(e) => fa.set({ group: e.target.value as 'weapon' | 'other' })}>
            <option value="weapon">Weapon attacks</option><option value="other">Other</option>
          </select>
          {fa.editingId && labelOf(c, 'attack:' + fa.editingId) && <span className="small">With a label, this only sets its place inside the label’s section.</span>}
        </label>
      </div>
    </EntryForm>
  );
  const manualRow = (a: Attack, picker: ReactNode) => (fa.editingId === a.id ? <div key={a.id}>{attackForm}</div> : (
    <EntryRow key={a.id} name={a.name}
      head={<>
        <span className="row wrap gap-6" style={{ alignItems: 'baseline' }}><strong>{a.name}</strong><EconTag econ={econOfAttack(a)} /></span>
        {a.info && <span className="muted">{a.info}</span>}
        {a.mastery && <span className="muted"><strong style={{ color: 'var(--accent)' }}>Mastery</strong> · {a.mastery}</span>}
      </>}
      side={<AttackNums hit={a.hit} dmg={a.dmg || '—'} />}
      body={sourceLabel(c, a) ? <span className="muted">Source: {sourceLabel(c, a)}</span> : undefined}
      onEdit={() => fa.openEdit(a.id, { name: a.name, hit: a.hit || '', dmg: a.dmg || '', info: a.info || '', mastery: a.mastery || '', econ: econOfAttack(a), group: a.group ?? 'other' })}
      onRemove={() => update((p) => removeRef(p, { kind: 'attack', id: a.id }))}>{picker}</EntryRow>
  ));

  // ---- spells ----
  const atkAdvWord = advWord(spellAtkAdv(c));
  const spellRow = (x: SpellAction, picker: ReactNode) => {
    const sp = c.spells.find((s) => s.id === x.spellId)!;
    return (
      <ActRow key={`${x.spellId}:${x.part ?? 'main'}`} econ={x.econ} name={x.name} extra={picker}
        sub={[sp.lvl ? ORDINAL[sp.lvl] + ' level' : 'Cantrip', x.range, x.note].filter(Boolean).join(' · ')}
        side={<div className="row wrap gap-8 act-nums">
          {x.hit !== undefined && <><span className="sr-only">Spell attack</span><DieBadge value={fmt(x.hit)} />{atkAdvWord && <span className="act-dc">{atkAdvWord === 'Advantage' ? 'Adv' : 'Dis'}</span>}</>}
          {x.dc !== undefined && <span className="act-dc">DC {x.dc}{x.save ? ' ' + x.save.toUpperCase() : ''}</span>}
          {x.dice && <span className="act-dmg">{x.dice}{dtypeText(x) ? ' ' + dtypeText(x) : ''}</span>}
          {x.part === undefined && <CastButtons sp={sp} effect={!!x.effect} />}
        </div>}
        // A part's row shows numbers only: one casting, from the spell's own row, spends one slot.
        body={<>
          {x.part === undefined && <>
            {sp.desc && <span className="entry-desc">{sp.desc}</span>}
            {x.upcast && <span className="muted">At higher levels: {x.upcast}</span>}
            {(sp.comp || sp.dur) && <span className="muted">{[sp.comp, sp.dur].filter(Boolean).join(' · ')}</span>}
            {x.source && <span className="muted">Source: {x.source}</span>}
          </>}
          <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => reveal({ kind: 'spell', id: x.spellId })}>Open in Spells</button>
        </>} />
    );
  };
  const spells = spellActions(c);
  const spellRows = (sec: SpellAction['group']) =>
    spells.filter((x) => x.group === sec).map((x): Row => ({ key: 'spell:' + x.spellId, sec, econ: x.econ, name: x.name, node: (picker) => spellRow(x, picker) }));

  // ---- features ----
  const featureRow = (f: FeatureAction, picker: ReactNode) => {
    const r = f.resId ? c.res.find((x) => x.id === f.resId) : undefined;
    return (
      <ActRow key={f.grantId} econ={f.econ} name={f.name} extra={picker} sub={[f.dice, f.note].filter(Boolean).join(' · ') || undefined}
        side={(r || f.dc !== undefined || f.effect || f.hd) && <div className="row gap-4">
          {f.dc !== undefined && <span className="act-dc">DC {f.dc}</span>}
          {f.effect && <FeatureEffectSwitch link={f.effect} name={f.name} resId={f.resId} />}
          {f.hd && <HdControl name={f.name} hd={f.hd} />}
          {r && <>
          {f.regainTo !== undefined && <button type="button" className="btn btn-sm" aria-label={'Regain ' + r.name} onClick={() => update((p) => regainTo(p, r.id, f.regainTo!))}>Regain</button>}
          <Step label={'Use ' + r.name} onClick={() => update((p) => ({ res: patchEntry(p.res, r.id, (x) => ({ count: Math.max(0, x.count - 1) })) }))}>−</Step>
          <span style={{ fontWeight: 700, minWidth: 36, textAlign: 'center' }} aria-label={r.name + ' uses left'}>{r.count}</span>
          <Step label={'Restore ' + r.name} onClick={() => update((p) => ({ res: patchEntry(p.res, r.id, (x) => ({ count: x.count + 1 })) }))}>+</Step>
          </>}
        </div>}
        body={(f.source || r) ? <>
          {f.source && <span className="muted">Source: {f.source}</span>}
          {r && <span className="muted">Uses {r.name}{r.note ? ' · ' + r.note : ''}</span>}
        </> : undefined} />
    );
  };

  // ---- rows that can have a label ----
  const typedRows = (sec: 'typed' | 'other') => c.attacks.filter((a) => (a.group === 'weapon') === (sec === 'typed'))
    .map((a): Row => ({ key: 'attack:' + a.id, sec, econ: econOfAttack(a), name: a.name, node: (picker) => manualRow(a, picker) }));
  // In the tab's order, which they keep inside a label's section.
  const rows: Row[] = [
    ...heldRows, ...typedRows('typed'), ...spellRows('damage'), ...spellRows('save'), ...spellRows('healing'), ...spellRows('other'),
    ...featureActions(c).map((f): Row => ({ key: 'grant:' + f.grantId, sec: 'other', econ: f.econ, name: f.name, node: (picker) => featureRow(f, picker) })), ...typedRows('other')
  ];
  const visible = rows.filter((r) => shows(r.econ));
  // In Edit mode each entry has one picker, on its first row: a thrown weapon or a spell with parts has several rows.
  const draw = (r: Row) => r.node(edit && visible.find((x) => x.key === r.key) === r ? rowLabelPicker(r.key, r.name) : null);
  const plain = (sec: Row['sec']) => visible.filter((r) => r.sec === sec && !labelOf(c, r.key)).map(draw);
  const hasLabel = (id: string) => (r: { key: string }) => labelOf(c, r.key) === id;
  const otherOf = (id: string) => others.filter((it) => hasLabel(id)({ key: 'item:' + it.id }));
  // The labels with a row on the tab, whatever the timing, or with a weapon that isn't held.
  const filterLabels = (c.actionLabels?.list ?? []).filter((l) => rows.some(hasLabel(l.id)) || otherOf(l.id).length > 0);
  const chosen = filterLabels.some((l) => l.id === label) ? label : null;
  // Cleared, not only ignored: the filter stays off when the label gets a row again.
  if (label !== null && chosen === null) setLabel(null);
  // What is in view: all, or the chosen label's part.
  const inView = chosen === null ? visible : visible.filter(hasLabel(chosen));
  const foldItems = !shows('action') ? [] : chosen === null ? others : otherOf(chosen);
  const [foldOpen, setFoldOpen] = chosen === null ? [othersOpen, setOthersOpen] : [labelFoldOpen, setLabelFoldOpen];
  const fold = foldItems.length > 0 && (
    <div key="others" className="col gap-6">
      <button type="button" className="btn btn-sm row gap-4" style={{ alignSelf: 'flex-start' }} aria-expanded={foldOpen} onClick={() => setFoldOpen(!foldOpen)}>
        Weapons not held ({foldItems.length})<Caret open={foldOpen} />
      </button>
      {foldOpen && foldItems.map((it) => {
        const a = weaponAttacks(c, it)[0];
        return weaponRow(it, a, true, edit && rowLabelPicker('item:' + it.id, weaponName(a)));
      })}
    </div>
  );
  const pickerShown = (key: string) => (inView.some((r) => r.key === key) && key !== 'attack:' + fa.editingId)
    || (foldOpen && foldItems.some((it) => 'item:' + it.id === key));
  // An open field with nowhere to show is cancelled, not hidden: it would come back with its row.
  if (field && !(edit && (field.kind === 'new' ? pickerShown(field.key) : c.actionLabels?.list.some((l) => l.id === field.id)))) setField(null);
  if (menuOpen && !edit) setMenuOpen(null);

  // ---- combat actions ----
  const rules = cat ? entriesOf(cat, 'rule').filter((e) => e.cat === 'action') : [];
  const combat: [string, Econ][] = [...COMBAT_ACTIONS.map((n): [string, Econ] => [n, 'action']), ['Opportunity Attack', 'reaction']];

  // The extra damage rows don't count: no timing hides them.
  const matched = inView.length > 0 || foldItems.length > 0
    || (chosen === null && ((!!extra && shows(extra.econ)) || combat.some(([, e]) => shows(e))));

  return (
    <div className="col gap-12">
      <div role="group" aria-label="Show actions by timing" className="row wrap gap-6">
        {FILTERS.map(([k, label]) => <button key={k} id={'actions-' + k} type="button" className="filter-btn tall" aria-pressed={filter === k} onClick={() => changeTiming(k)}>{label}</button>)}
      </div>
      {filterLabels.length > 0 && (
        <div role="group" aria-label="Show actions by label" className="row wrap gap-6 label-filters">
          {filterLabels.map((l) => <button key={l.id} type="button" className="filter-btn tall" aria-pressed={chosen === l.id} onClick={() => changeLabel(l.id)}>{l.name}</button>)}
        </div>
      )}
      {!matched && <span className="muted">No actions match.</span>}

      {chosen === null && <Section title="Weapon attacks" aside={<>
        {shows('action') && <span className="muted"><strong>Attack</strong> · {perAction} {perAction === 1 ? 'attack' : 'attacks'}</span>}
        {masteryBox}
      </>}>
        {[...plain('held'),
          shows('action') && (
            <ActRow key="unarmed" econ="action" name="Unarmed Strike" sub={[unarmed.range, unarmed.crit].filter(Boolean).join(' · ')}
              side={<AttackNums hit={fmt(unarmed.hit)} dmg={unarmed.dmg + ' ' + unarmed.dtype} />}
              body={<>
                <Parts label="To hit" parts={unarmed.hitParts} />
                <Parts label="Damage" parts={unarmed.dmgParts} />
                <span className="muted">Grapple or Shove: the target makes a Strength or Dexterity save (its choice), DC {unarmed.dc}.</span>
              </>} />
          ),
          extra && shows(extra.econ) && (
            <ActRow key="light" econ={extra.econ} name={'Light extra attack · ' + extra.name} sub={[extra.note, extra.crit].filter(Boolean).join(' · ')}
              side={<AttackNums hit={fmt(extra.hit)} dmg={extra.dmg + ' ' + extra.dtype} />}
              body={<Parts label="Damage" parts={extra.dmgParts} />} />
          ),
          fold,
          ...plain('typed')]}
      </Section>}

      {chosen === null && <>
        <Section title="Spells · damage">{plain('damage')}</Section>
        <Section title="Spells · save">{plain('save')}</Section>
        <Section title="Spells · healing">{plain('healing')}</Section>
      </>}
      {c.actionLabels?.list.map((l, i, all) => (chosen === null || chosen === l.id) && (
        <Section key={l.id} title={l.name} head={labelHead(l, i, all)} keep={labelsEditable()}>{[...visible.filter(hasLabel(l.id)).map(draw), chosen === l.id && fold]}</Section>
      ))}
      {chosen === null && <Section title="Other">{plain('other')}</Section>}
      {chosen === null && !fa.isOpen && <AddButton onClick={fa.openAdd}>+ Add attack</AddButton>}
      {/* The edit form too, while its row is hidden: no filter hides an open form. */}
      {!inView.some((r) => r.key === 'attack:' + fa.editingId) && attackForm}

      {(chosen === null || fr.isOpen) && <section className="block col gap-6">
        <h3 className="block-title">Extra damage on a hit</h3>
        {chosen !== null ? riderForm(fr, saveRider) : <>
          {extraDamage(c).filter((x) => !x.manual).map((x) => (
            <ActRow key={x.key} name={x.name} sub={x.when || undefined} side={<strong className="act-dmg">+{extraText(x)}</strong>}
              body={x.source ? <span className="muted">Source: {x.source}</span> : undefined} />
          ))}
          {c.riders.map((r) => (fr.editingId === r.id ? <div key={r.id}>{riderForm(fr, saveRider)}</div> : (
            <EntryRow key={r.id} name={r.name} head={<span>{r.name}</span>} side={<strong style={{ marginRight: 4 }}>{r.dice}</strong>}
              onEdit={() => fr.openEdit(r.id, { name: r.name, dice: r.dice || '' })}
              onRemove={() => update((p) => ({ riders: removeEntry(p.riders, r.id) }))} />
          )))}
          {!fr.isOpen && <AddButton onClick={fr.openAdd}>+ Add extra damage</AddButton>}
          {fr.isOpen && !fr.editingId && riderForm(fr, saveRider)}
        </>}
      </section>}

      {chosen === null && <Section title="Actions in combat">
        {combat.filter(([, e]) => shows(e)).map(([n, e]) => {
          const rule = rules.find((r) => r.name === n);
          return (
            <div key={n} onClickCapture={() => setRulesWanted(true)}>
              <ActRow name={n} econ={e} body={rule ? <span className="entry-desc">{rule.desc}</span>
                : <span className="small">{catState.status === 'error' ? 'The rules text couldn’t load.' : 'Loading the rules text…'}</span>} />
            </div>
          );
        })}
      </Section>}
    </div>
  );
}

function riderForm(fr: ReturnType<typeof useEntryForm<typeof RIDER_BLANK>>, onSave: () => void) {
  return (
    <EntryForm kind="rider" inline title={fr.title} saveLabel={fr.saveLabel} onSave={onSave} onCancel={fr.close}>
      <div className="row wrap gap-6">
        <input type="text" className="input" style={{ flex: '2 1 180px', width: 180, padding: '0 10px' }} aria-label="Extra damage source"
          placeholder="Source, e.g. Sneak Attack" value={fr.draft.name} onChange={(e) => fr.set({ name: e.target.value })} />
        <input type="text" className="input" style={{ flex: '1 1 110px', width: 110, padding: '0 10px' }} aria-label="Extra damage dice"
          placeholder="Dice, e.g. +3d6" value={fr.draft.dice} onChange={(e) => fr.set({ dice: e.target.value })} />
      </div>
    </EntryForm>
  );
}

// A spell's Cast button (its lowest level with a slot left), its free casts, or an effect's On/Off switch, as in the
// Spells tab.
function CastButtons({ sp, effect }: { sp: Spell; effect: boolean }) {
  const { c, update, reveal, setForm } = useSheet();
  const cast = useCast();
  const link = linkOf('spell', sp.id);
  // A spell that makes a creature or a form: after a cast that happened, the same step as on the Spells tab (R23):
  // its summon step opens under the spell row there, the Companions editor opens in place for a spent scroll (R21),
  // and nothing opens when a dismissed card was summoned. Computed from the render's c (R36).
  const onCast = sp.makes ? (l: number, r: Partial<Character>) => {
    const s = afterSummonCast(c, sp, l, r);
    if (s.patch.creatures) update(s.patch);
    if (s.form?.kind === 'summon') { const { kind: _, id: __, ...summon } = s.form; reveal({ kind: 'spell', id: sp.id, summon }); }
    else setForm(s.form);
  } : undefined;
  if (effect && !sp.c) return <EffectSwitch link={link} name={sp.name} />;
  if (itemOfSpell(c, sp)) return <><AcTargetSwitch sp={sp} /><ItemCastButtons sp={sp} short onCast={onCast} /></>;
  const lvl = sp.lvl || 0;
  const slots = lvl > 0 && !sp.noSlot && spellUsable(c, sp);
  const first = slots ? [lvl, 2, 3, 4, 5, 6, 7, 8, 9].filter((l) => l >= lvl).find((l) => c.slotMax[l] && slotsLeft(c, l) > 0) : undefined;
  const pact = slots && c.pactLvl >= lvl && pactLeft(c) > 0;
  return <>
    <AcTargetSwitch sp={sp} />
    {freeCastsOf(c, sp.id).map((r) => <FreeCastButton key={r.id} sp={sp} r={r} short onCast={onCast} />)}
    <AtWillButton sp={sp} onCast={onCast} />
    {first !== undefined && (
      <button type="button" className="btn btn-sm toggle-btn" aria-label={'Cast ' + sp.name + ' with a level ' + first + ' slot, ' + slotsLeft(c, first) + ' left'}
        onClick={() => cast(sp, { by: 'slot', lvl: first }, castSpell(c, sp, first), first, onCast)}>Cast {ORDINAL[first]}</button>
    )}
    {/* With no regular slot left, a pact slot (PHB p.45). */}
    {first === undefined && pact && (
      <button type="button" className="btn btn-sm toggle-btn" aria-label={'Cast ' + sp.name + ' with a level ' + c.pactLvl + ' pact slot, ' + pactLeft(c) + ' left'}
        onClick={() => cast(sp, { by: 'pact' }, castSpell(c, sp, c.pactLvl, 'pact'), c.pactLvl, onCast)}>Cast {ORDINAL[c.pactLvl]} (pact)</button>
    )}
  </>;
}
