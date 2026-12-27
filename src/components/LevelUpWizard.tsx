// The level-up wizard: which class gets the level, the level's steps from levelPlan, then a
// summary that is a dry run of applyLevel (pure), and Finish. Full screen. The steps read the sheet with the class level
// already raised (withLevel), so ChoiceFlow and the lists ask the counts of the new level; answers never touch the sheet
// until Finish.
import { useEffect, useState, type ReactNode } from 'react';
import { visibleCatalog } from '../catalog/books';
import { blocksPick, choicesOf, poolOptions, titled, weaponRules, type PoolOption } from '../catalog/copy';
import { togglePick, type FlowAnswers } from '../catalog/flow';
import { entriesOf, type Catalog } from '../catalog/merge';
import type { ChoiceSpec, ClassEntry } from '../catalog/schema';
import { useCatalog } from '../catalog/useCatalog';
import { acBonusLine, applyLevel, asks, finishBlock, fixedHp, hasAnswers, hexOptions, hexTaken, keepHexPicks, levelPlan, levelScreens, levelSpellOptions, masteryList, prereqCheck, stepCharacter, swapOptions, takenSpells, undoLevel, undoNeedsCatalog, undoPreview, withLevel, type ClassPick, type LevelAnswers, type LevelScreenSpec, type MasteryList, type Plan, type Step } from '../levelup';
import { abilityMod, maxHpOf, maxHpRaw, totalLevel } from '../logic';
import { featMatches, withPicked } from '../originSearch';
import { respellNotes } from '../respell';
import { Sheet, useSheet } from '../sheet';
import type { Ability, Character, Die, LevelKey } from '../types';
import { HexScreen } from './HexScreen';
import { Overlay } from './Overlay';
import { ChoiceFlow } from './pickers/ChoiceFlow';
import { RespellScreen } from './RespellScreen';
import { SpellTabs, takenItem } from './SpellTabs';
import { ChoiceTile, descTile, firstSentence, ListFilter, type StepperStage } from './ui';
import { WizardBar } from './WizardBar';

const EMPTY: LevelAnswers = { flows: {}, spells: {} };
const DICE: Die[] = [6, 8, 10, 12];

export function LevelUpWizard({ c, onApply, onClose, cat: given }: {
  c: Character; onApply: (next: Character) => void; onClose: () => void; cat?: Catalog | null;
}) {
  const state = useCatalog(given === undefined);
  const [without, setWithout] = useState(false);
  // undefined: still loading, or failed and not yet "without it"; null: level up without the catalog.
  const cat = without ? null : given !== undefined ? given ?? undefined : state.status === 'ready' ? state.cat : undefined;
  const failed = given === null || state.status === 'error';
  const title = 'Level up' + (c.ch.name ? ' · ' + c.ch.name : '');
  return (
    <Overlay className="wizard barred" label="Level up">
      {cat === undefined && <WizardBar title={title} onClose={onClose} />}
      {cat !== undefined ? <LevelSteps c={c} cat={cat} title={title} onClose={onClose} onFinish={onApply} />
        : failed ? (
          <div role="status" className="col gap-8">
            <span>Level-up needs the class catalog, which couldn’t be loaded.</span>
            <div className="row wrap gap-8">
              {state.status === 'error' && <button type="button" className="btn" onClick={state.retry}>Retry</button>}
              <button type="button" className="btn" onClick={() => setWithout(true)}>Level up without it</button>
            </div>
          </div>
        ) : <span className="muted">Loading the rules…</span>}
    </Overlay>
  );
}

// The class pick, then the level's screens (levelScreens) under the WizardBar, whose last button is Finish. The creator
// reuses LevelScreen for its levels. The class screen offers the books shown for the sheet as it is; the level's screens
// read the raised sheet, so a first level in a class already offers that class's whole list. onFinish also gets the
// class pick and the answers.
export function LevelSteps({ c, cat: full, title, onClose, onFinish }: { c: Character; cat: Catalog | null; title: string; onClose: () => void; onFinish: (next: Character, pick: ClassPick, answers: LevelAnswers) => void }) {
  const only = c.classes.length === 1 ? c.classes[0] : undefined;
  const [pick, setPick] = useState<ClassPick | null>(only ? { row: only.id } : null);
  const [answers, setAll] = useState<LevelAnswers>(EMPTY);
  const [at, setAt] = useState(-1);   // -1: the class screen
  if (totalLevel(c) >= 20) return <><WizardBar title={title} onClose={onClose} /><div role="status">Level 20: nothing more to gain.</div></>;
  const raised = pick ? withLevel(c, pick, full).c : c;
  const cat = full && visibleCatalog(full, raised);
  const plan = pick ? levelPlan(c, pick, cat, answers) : null;
  const screens = plan ? levelScreens(raised, plan, cat, answers, { summary: true, review: true, hexes: true }) : [];
  // After every change the pick of a hex the answers no longer bring goes, so it never comes back with the hex.
  const setAnswers = (f: (a: LevelAnswers) => LevelAnswers) => setAll((a) => {
    const next = f(a), now = cat && pick && next.hexPicks ? levelPlan(c, pick, cat, next) : null;
    return now ? keepHexPicks(cat!, raised, now, next) : next;
  });
  const choose = (p: ClassPick) => { setPick(p); setAll(EMPTY); };
  const prereq = plan?.steps.find((s) => s.kind === 'prereq');
  const classOk = !!plan && (!prereq?.warn || !!answers.anyway);
  const idx = at < 0 || !plan ? -1 : Math.min(at, screens.length - 1);
  const go = (i: number) => setAt(Math.max(-1, Math.min(screens.length - 1, i)));
  // A stage is open when every screen before it is ready.
  const openUpTo = screens.findIndex((x) => !x.ready);
  const stages: StepperStage[] = [
    { id: 'class', label: 'Class', state: idx < 0 ? 'current' : 'done', enabled: true },
    ...screens.map((x, i): StepperStage => ({ id: x.key, label: x.title, state: i === idx ? 'current' : x.ready && i < idx ? 'done' : 'ahead',
      enabled: classOk && (openUpTo < 0 || i <= openUpTo) }))
  ];
  const screen = idx >= 0 ? screens[idx] : null;
  const summary = screen?.kind === 'summary';
  let dry: ReturnType<typeof applyLevel> | null = null, error = '';
  if (summary) { try { dry = applyLevel(c, plan!, answers, cat); } catch (e) { error = e instanceof Error ? e.message : String(e); } }
  const block = summary ? finishBlock(screens) : undefined;
  const next = !screen ? (classOk ? () => setAt(0) : undefined)
    : summary ? (dry && !block ? () => onFinish(dry.c, pick!, answers) : undefined)
    : screen.ready ? () => go(idx + 1) : undefined;
  const missing = !pick ? 'Choose a class' : !screen ? (classOk ? undefined : prereq?.warn) : summary ? block ?? (error || undefined) : screen.ready ? undefined : screen.missing;
  const bar = <WizardBar title={title} onClose={onClose} ask={hasAnswers(answers) ? 'Discard this level-up?' : undefined} steps={{
    stages, onJump: (id) => (id === 'class' ? setAt(-1) : go(screens.findIndex((x) => x.key === id))),
    at: screen?.key ?? 'class', line: screen ? `${screen.title} · ${idx + 1} of ${screens.length}` : 'Class',
    back: screen ? () => go(idx - 1) : undefined, next: summary ? 'Finish' : 'Next', go: next, longest: 'Finish', missing
  }} />;

  let body: ReactNode;
  if (!screen || !plan) {
    body = (
      <>
        <ClassScreen c={c} cat={full && visibleCatalog(full, c)} pick={pick} onPick={choose} />
        {prereq && <div role="status" className={prereq.warn ? 'notice notice-blue col gap-6' : 'muted'}>
          <span>{prereq.warn ?? prereq.title}</span>
          {prereq.warn && <label className="check"><input type="checkbox" checked={!!answers.anyway} onChange={(e) => setAnswers((a) => ({ ...a, anyway: e.target.checked || undefined }))} />Do it anyway</label>}
        </div>}
      </>
    );
  } else if (summary) {
    body = dry ? <Summary c={c} dry={dry} plan={plan.steps} cat={cat} useTable={answers.useTable ?? []} setUseTable={(u) => setAnswers((a) => ({ ...a, useTable: u }))} />
      : <><h3 className="block-title">Summary</h3><span>This level can’t be applied.</span></>;
  } else body = <LevelScreen cat={cat} c={raised} plan={plan} screen={screen} answers={answers} set={setAnswers} />;
  return <>{bar}<div className="col gap-12">{body}</div></>;
}

// One screen of a level (levelScreens), shared by the level-up wizard and the creator. c: the raised character, which
// the screens read through the Sheet context. review: false when the screens were listed without the link questions
// (the creator). header: shown above the features screen.
export function LevelScreen({ cat, c, plan, screen, answers, set, header, review = true }: {
  cat: Catalog | null; c: Character; plan: Plan; screen: LevelScreenSpec; answers: LevelAnswers;
  set: (f: (a: LevelAnswers) => LevelAnswers) => void; header?: ReactNode; review?: boolean;
}) {
  const ctx = { c: screen.kind === 'flow' ? stepCharacter(c, plan, screen.step, answers) : c, update: () => {}, edit: false, form: null, setForm: () => {}, focus: null, reveal: () => {}, markFocusUsed: () => {} };
  let body: ReactNode = null;
  if (screen.kind === 'features') body = <FeaturesScreen plan={plan} header={header} />;
  else if (screen.kind === 'step') {
    const s = screen.step;
    if (s.kind === 'hp') {
      // The row gaining the level, found as withLevel finds it from the pick.
      const pk = plan.pick;
      const row = 'row' in pk ? c.classes.find((r) => r.id === pk.row) : 'cls' in pk ? c.classes.find((r) => r.clsId === pk.cls) : c.classes.find((r) => !r.clsId && r.name === pk.name);
      body = <HpScreen die={row?.hd ?? 8} con={abilityMod(c, 'con')} value={answers.hp} onChange={(hp) => set((a) => ({ ...a, hp }))} />;
    } else if (s.kind === 'subclass') body = <SubclassScreen cat={cat} raised={c} step={s} value={answers.sub} onChange={(sub) => set((a) => ({ ...a, sub }))} />;
    else if (s.kind === 'asi' && cat) body = <AsiScreen cat={cat} raised={c} step={s} value={answers.asi} onChange={(asi) => set((a) => ({ ...a, asi }))} />;
    else if (s.kind === 'cantrips' || s.kind === 'prepare') body = <SpellScreen cat={cat} step={s} taken={cat ? takenSpells(cat, c, plan, answers, s.key) : new Map()} value={answers.spells[s.key] ?? []} onChange={(ids) => set((a) => ({ ...a, spells: { ...a.spells, [s.key]: ids } }))} />;
    else if (s.kind === 'mastery') body = <MasteryScreen cat={cat} list={masteryList(cat, c, s, answers, plan)} onChange={(m) => set((a) => ({ ...a, mastery: m }))} />;
    else if (s.kind === 'swap' && cat) body = <SwapScreen cat={cat} raised={c} step={s} answers={answers} set={set} />;
    else if (s.kind === 'respell' && cat) body = <RespellScreen cat={cat} raised={c} plan={plan} step={s} answers={answers} set={set} />;
  } else if (screen.kind === 'flow' && cat) {
    const s = screen.step, key = s.key;
    const flow = screen.store === 'asi' ? answers.asi?.flow ?? {} : answers.flows[key] ?? {};
    const onAnswers = (u: (cur: FlowAnswers) => FlowAnswers) => set((a) => (screen.store === 'asi'
      ? (a.asi ? { ...a, asi: { ...a.asi, flow: u(a.asi.flow) } } : a)
      : { ...a, flows: { ...a.flows, [key]: u(a.flows[key] ?? {}) } }));
    const own = screen.store === 'flows';
    body = (
      <>
        {s.warn && <div role="status" className="notice notice-blue">{s.warn}</div>}
        <ChoiceFlow key={screen.key} entry={screen.entry} cat={cat} at={screen.at} answers={flow} onAnswers={onAnswers} onDone={() => {}} onCancel={() => {}}
          noCounts noLinks={!review} {...(screen.held ? { held: screen.held } : {})} {...(own && s.choice && s.owed !== undefined ? { pick: { [s.choice.id]: s.owed } } : {})}
          {...(plan.cls ? { ctx: { castAb: plan.cls.castAb, className: plan.cls.name } } : {})} />
      </>
    );
  }
  else if (screen.kind === 'hex' && cat) {
    const { hex } = screen;
    body = <HexScreen key={screen.key} cat={cat} title={screen.title} desc={hex.entry.desc} options={hexOptions(cat, c, plan, answers, hex)} taken={hexTaken(cat, c, plan, answers, hex.key)} value={answers.hexPicks?.[hex.key]}
      onChange={(v) => set((a) => { const { [hex.key]: _old, ...rest } = a.hexPicks ?? {}; return { ...a, hexPicks: v ? { ...rest, [hex.key]: v } : rest }; })} />;
  }
  return <Sheet.Provider value={ctx}><div className="col gap-8">{body}</div></Sheet.Provider>;
}

// What the level gives: one tile per feature of the plan, then the warnings of steps that have no screen of their own.
function FeaturesScreen({ plan, header }: { plan: Plan; header?: ReactNode }) {
  const feats = plan.steps.filter((s) => s.kind === 'feature' && s.entry);
  const warns = plan.steps.filter((s) => s.warn && !asks(s) && s.kind !== 'prereq');
  return (
    <div className="col gap-8">
      {header}
      <h3 className="block-title">What level {plan.n} gives</h3>
      {feats.length > 0 ? (
        <div className="tile-grid">
          {feats.map((s) => {
            const desc = s.entry!.desc ?? '';
            return <ChoiceTile key={s.key} title={s.title} selected={false} body={desc ? firstSentence(desc) : undefined} more={desc && firstSentence(desc) !== desc.trim() ? desc : undefined} />;
          })}
        </div>
      ) : <span className="muted">No new features at this level.</span>}
      {warns.map((s) => <div key={s.key} role="status" className="notice notice-blue">{s.warn}</div>)}
    </div>
  );
}

// Which class gets the level: a card per current class, then "+ Add a class" (the catalog's other classes, or with no
// catalog a typed name and its hit die).
export function ClassScreen({ c, cat, pick, onPick }: { c: Character; cat: Catalog | null; pick: ClassPick | null; onPick: (p: ClassPick) => void }) {
  // A new class picked already (the creator's stored pick): the class list starts open, so its pressed tile shows.
  const [adding, setAdding] = useState(!!pick && 'cls' in pick && !c.classes.some((r) => r.clsId === pick.cls));
  const [name, setName] = useState('');
  const [die, setDie] = useState<Die>(8);
  const others = cat ? entriesOf(cat, 'class').filter((e) => !c.classes.some((r) => r.clsId === e.id)) : [];
  const picked = (p: ClassPick) => JSON.stringify(p) === JSON.stringify(pick);
  return (
    <div className="col gap-8">
      <h3 className="block-title">Which class gets the level?</h3>
      <div className="row wrap gap-6">
        {c.classes.map((r) => (
          <button key={r.id} type="button" className="pick-opt" aria-pressed={picked({ row: r.id })} onClick={() => onPick({ row: r.id })}>
            <span className="col"><span>{(r.name || 'Level') + ' ' + r.lvl + ' → ' + (r.lvl + 1)}</span><span className="small">d{r.hd}{r.sub ? ' · ' + r.sub : ''}</span></span>
          </button>
        ))}
        <button type="button" className="btn btn-add" aria-expanded={adding} onClick={() => setAdding(!adding)}>+ Add a class</button>
      </div>
      {adding && cat && (
        <div className="row wrap gap-6">
          {others.map((e: ClassEntry) => (
            <button key={e.id} type="button" className="pick-opt" aria-pressed={picked({ cls: e.id })} onClick={() => onPick({ cls: e.id })}>
              <span className="col"><span>{e.name}</span><span className="small">d{e.hd}{prereqCheck(c, e, cat).ok ? '' : ' · prerequisite not met'}</span></span>
            </button>
          ))}
        </div>
      )}
      {adding && !cat && (
        <div className="row wrap gap-8" style={{ alignItems: 'flex-end' }}>
          <label className="field">Class name<input type="text" className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field">Hit die
            <select className="input" value={String(die)} onChange={(e) => setDie(Number(e.target.value) as Die)}>{DICE.map((d) => <option key={d} value={d}>d{d}</option>)}</select>
          </label>
          <button type="button" className="btn" aria-disabled={!name.trim()} onClick={() => name.trim() && onPick({ name: name.trim(), hd: die })}>Use this class</button>
        </div>
      )}
    </div>
  );
}

// HP for the level: the fixed value or a typed roll of the die (no dice in the app), shown with CON and its minimum of 1.
function HpScreen({ die, con, value, onChange }: { die: Die; con: number; value: LevelAnswers['hp']; onChange: (hp: LevelAnswers['hp']) => void }) {
  const [text, setText] = useState(value?.mode === 'roll' ? String(value.val) : '');
  const fixed = fixedHp(die);
  const typed = (v: string) => {
    setText(v);
    const n = Number(v);
    onChange(v.trim() && Number.isInteger(n) && n >= 1 && n <= die ? { mode: 'roll', val: n } : undefined);
  };
  return (
    <div className="col gap-8">
      <h3 className="block-title">Hit points</h3>
      <div className="row wrap gap-8" style={{ alignItems: 'center' }}>
        <button type="button" className="pick-opt" aria-pressed={value?.mode === 'fixed'} onClick={() => { setText(''); onChange({ mode: 'fixed', val: fixed }); }}>Fixed ({fixed})</button>
        <span className="muted">or</span>
        <label className="row gap-6">Rolled (1–{die})
          <input type="text" inputMode="numeric" className="input input-num" aria-label="HP roll" value={text} onChange={(e) => typed(e.target.value)} />
        </label>
      </div>
      {value && <span>+{Math.max(1, value.val + con)} HP with CON ({con >= 0 ? '+' : '−'}{Math.abs(con)}), at least 1</span>}
    </div>
  );
}

function SubclassScreen({ cat, raised, step, value, onChange }: { cat: Catalog | null; raised: Character; step: Step; value?: string; onChange: (v: string) => void }) {
  const opts = cat && step.choice?.pool ? poolOptions(cat, raised, step.choice.pool, {}) : [];
  const typed = value?.startsWith('name:') ? value.slice(5) : '';
  return (
    <div className="col gap-8">
      <h3 className="block-title">Subclass</h3>
      <div className="tile-grid">
        {opts.map((o) => <ChoiceTile key={o.value} title={o.label} src={o.entry?.src} selected={value === o.value} {...descTile(o.entry?.desc)} onSelect={() => onChange(o.value)} />)}
      </div>
      <label className="field">Other: type a name
        <input type="text" className="input" value={typed} onChange={(e) => onChange('name:' + e.target.value)} />
      </label>
      {typed && <span className="small picker-warn">A typed subclass adds no features: add them by hand.</span>}
    </div>
  );
}

// Ability Score Improvement or a feat (Epic Boon at 19): pick the feat; its choices follow as their own screens. A feat
// already on the sheet (not repeatable) can be tapped out, never in.
function AsiScreen({ cat, raised, step, value, onChange }: { cat: Catalog; raised: Character; step: Step; value: LevelAnswers['asi']; onChange: (v: LevelAnswers['asi']) => void }) {
  const ch = step.entry ? choicesOf(step.entry)[0] as ChoiceSpec | undefined : undefined;
  const [query, setQuery] = useState('');
  const [abs, setAbs] = useState<Ability[]>([]);
  const opts = (ch?.pool ? poolOptions(cat, raised, ch.pool, {}) : []).map((o) => ({ ...o, id: o.value }));
  const fits = (o: PoolOption) => o.entry?.kind === 'feat' && featMatches(o.entry, query, abs);
  const cur = value ? [value.feat] : [];
  // Three groups, names sorted: held first decides (held and unmet goes last), then unmet.
  const sorted = [...opts].sort((x, y) => x.label.localeCompare(y.label));
  const isHeld = (o: PoolOption) => blocksPick(o.value, { option: o });
  const all: [string, typeof opts][] = [['Available', sorted.filter((o) => !isHeld(o) && !o.unmet)], ['Needs a prerequisite', sorted.filter((o) => !isHeld(o) && o.unmet)],
    ['Already on your sheet', sorted.filter(isHeld)]];
  // Filtered per group, so a picked feat that doesn't match stays in its own.
  const groups = all.map(([name, list]) => [name, withPicked(list, fits, value?.feat)] as const);
  const tap = (o: PoolOption) => {
    if (!ch) return;
    const next = togglePick(ch, cur, o.value, { blocked: blocksPick(o.value, { option: o }) });
    if (next) onChange(next.length ? { feat: next[0], flow: {} } : undefined);
  };
  return (
    <div className="col gap-8">
      <h3 className="block-title">{step.title}</h3>
      {step.warn && <div role="status" className="notice notice-blue">{step.warn}</div>}
      <ListFilter label="Search the feats" query={query} setQuery={setQuery} abs={abs} setAbs={setAbs} none={opts.some(fits) ? undefined : 'No feat matches.'} />
      {groups.map(([name, list]) => list.length > 0 && (
        <div key={name} className="col gap-6">
          <h4 className="block-title">{name}</h4>
          <div className="tile-grid">
            {list.map((o) => {
              const held = blocksPick(o.value, { option: o });
              return <ChoiceTile key={o.value} title={o.label} src={o.entry?.src} selected={cur.includes(o.value)} held={held} picked={cur.includes(o.value)} warn={!!o.unmet}
                meta={o.unmet ? 'Needs ' + o.unmet.join(', ') : undefined} {...descTile(o.entry?.desc)} onSelect={() => tap(o)} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// New cantrips or spells to prepare: the class's list, and the lists a feature adds, up to the highest level it prepares
// on its own (PHB p.45). taken: the spells another step of the level gives (its title), which can be tapped out, never in.
function SpellScreen({ cat, step, taken, value, onChange }: { cat: Catalog | null; step: Step; taken: Map<string, string>; value: string[]; onChange: (ids: string[]) => void }) {
  const { c } = useSheet();
  const spells = levelSpellOptions(cat, c, step);
  // Only picks the step still offers count and hold a slot (a subclass answer that changed drops its list).
  const offered = new Set(spells.map((e) => e.id)), chosen = value.filter((id) => offered.has(id));
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : !taken.has(id) && chosen.length < (step.owed ?? 0) ? [...chosen, id] : chosen);
  return (
    <div className="col gap-8">
      <h3 className="block-title">{step.title}</h3>
      {step.source && <span className="small">{step.source}</span>}
      {step.warn && <span className="small">{step.warn}</span>}
      <span className="muted">{chosen.length} of {step.owed} chosen. You can also add spells later in the Spells tab.</span>
      <SpellTabs key={step.key} cat={cat} items={spells.map((entry) => takenItem(entry, taken))} chosen={chosen} onToggle={toggle} lists={step.lists} />
    </div>
  );
}

// A Weapon Mastery slot gained at this level: pick the weapon kinds (the Weapon Mastery rules, PHB p.91) among those the
// character may choose (masteryList). A tap writes back only the picks that count, so one that no longer fits goes.
function MasteryScreen({ cat, list, onChange }: { cat: Catalog | null; list: MasteryList; onChange: (m: string[]) => void }) {
  const { owned, options, chosen, need } = list;
  const toggle = (k: string) => onChange(chosen.includes(k) ? chosen.filter((x) => x !== k) : chosen.length < need ? [...chosen, k] : chosen);
  // The catalog's name, not an inventory item's ("Holy Avenger (Longsword)").
  const ownedName = (k: string) => {
    const e = cat?.byId.get('item/' + k);
    return e?.kind === 'item' ? e.name + (e.mastery ? ' (' + titled(e.mastery) + ')' : '') : titled(k);
  };
  const groups = ([['Melee', 'melee'], ['Ranged', 'ranged']] as const)
    .map(([title, range]) => ({ title, items: options.filter((e) => e.wrange === range).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length);
  return (
    <div className="col gap-8">
      <h3 className="block-title">Weapon Mastery{options.length ? ` · choose ${need}` : ''}</h3>
      {owned.length > 0 && <span className="small">You already have: {owned.map(ownedName).join(', ')}</span>}
      {!options.length && <span className="muted">No other weapon can be chosen.</span>}
      {groups.map((g) => (
        <div key={g.title} className="col gap-8">
          <h4 className="block-title">{g.title}</h4>
          <div className="tile-grid">
            {g.items.map((e) => {
              const k = e.id.split('/')[1];
              return <ChoiceTile key={k} title={e.name} meta={titled(e.mastery!)} selected={chosen.includes(k)} {...descTile(cat ? weaponRules(cat, undefined, e.mastery)[0]?.desc : undefined)} onSelect={() => toggle(k)} />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// Replacing one known option (AU p.13; PHB p.93, p.141, p.153): the option to replace, then the one that takes its place
// (read without the first); Skip keeps every option. Options with questions of their own are never offered.
function SwapScreen({ cat, raised, step, answers, set }: { cat: Catalog; raised: Character; step: Step; answers: LevelAnswers; set: (f: (a: LevelAnswers) => LevelAnswers) => void }) {
  const cur = answers.swaps?.[step.key];
  const opts = swapOptions(cat, raised, step, answers);
  const put = (v: { out: string; in: string } | undefined) => set((a) => {
    const { [step.key]: _old, ...rest } = a.swaps ?? {};
    return { ...a, swaps: v ? { ...rest, [step.key]: v } : rest };
  });
  const tiles = (list: typeof opts.out, on: string | undefined, pick: (v: string) => void) => (
    <div className="tile-grid">{list.map((o) => <ChoiceTile key={o.value} title={o.label} src={o.entry?.src} selected={on === o.value} {...descTile(o.entry?.desc)} onSelect={() => pick(o.value)} />)}</div>
  );
  return (
    <div className="col gap-8">
      <h3 className="block-title">{step.title}</h3>
      <span className="small">Optional: replace one you know with another, or skip.</span>
      <h4 className="block-title">Replace</h4>
      {opts.out.length ? tiles(opts.out, cur?.out, (v) => put(cur?.out === v ? undefined : { out: v, in: '' })) : <span className="small">None can be replaced.</span>}
      {cur?.out && <>
        <h4 className="block-title">With</h4>
        {opts.in.length ? tiles(opts.in, cur.in, (v) => put({ out: cur.out, in: cur.in === v ? '' : v })) : <span className="small">No option qualifies.</span>}
      </>}
      <div className="row"><button type="button" className="btn" aria-pressed={!cur} onClick={() => put(undefined)}>Skip</button></div>
    </div>
  );
}

// Every change the level makes, from the dry run: HP with the final CON, what is added, the slots, and fields kept
// because they were edited by hand (each with "Use the table instead").
function Summary({ c, dry, plan, cat, useTable, setUseTable }: {
  c: Character; dry: ReturnType<typeof applyLevel>; plan: Step[]; cat: Catalog | null; useTable: LevelKey[]; setUseTable: (u: LevelKey[]) => void;
}) {
  const x = dry.c, rec = x.levels.at(-1)!;
  const names = rec.added.map((ref) => {
    const [kind, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
    const list = ({ feature: x.feats, spell: x.spells, item: x.inv, sense: x.senses, defense: x.defenses, res: x.res, attack: x.attacks } as Record<string, { id: string; name: string }[]>)[kind];
    return list?.find((e) => e.id === id)?.name;
  }).filter((s): s is string => !!s);
  const acLine = acBonusLine(c, x);
  const slots = JSON.stringify(c.slotMax) !== JSON.stringify(x.slotMax);
  return (
    <div className="col gap-8">
      <h3 className="block-title">Summary</h3>
      <span>HP {maxHpOf(c)} → {maxHpOf(x)}</span>
      {x.classes.map((r) => <span key={r.id} className="small">{(r.name || 'Level') + ' ' + r.lvl}{r.sub ? ' (' + r.sub + ')' : ''}</span>)}
      {respellNotes(c, x).map((n) => <span key={n}>{n}</span>)}
      {names.length > 0 && <span>Added: {[...new Set(names)].join(', ')}</span>}
      {acLine && <span role="status" className="notice notice-blue">{acLine}</span>}
      {slots && <span>Spell slots: {x.slotMax.slice(1).map((n, i) => (n ? `${n}×${i + 1}` : '')).filter(Boolean).join(', ')}</span>}
      {(x.pactMax !== c.pactMax || x.pactLvl !== c.pactLvl) && <span>Pact slots: {x.pactMax} at level {x.pactLvl}</span>}
      {dry.kept.map((k) => (
        <label key={k.key} className="check">
          <input type="checkbox" checked={useTable.includes(k.key)} onChange={(e) => setUseTable(e.target.checked ? [...useTable, k.key] : useTable.filter((y) => y !== k.key))} />
          {k.key === 'slotMax' ? 'Spell slots' : k.key} edited by hand, not changed (the table gives {Array.isArray(k.table) ? (k.table as number[]).slice(1).filter(Boolean).join('/') : String(k.table)}). Use the table instead
        </label>
      ))}
      {(!cat || plan.some((s) => s.kind === 'nocat')) && <span role="status" className="picker-warn">Features are added by hand.</span>}
    </div>
  );
}

// Undoing the last level: what goes, what stays, and fields edited since that stay as they are; then confirm. A level
// that needs the catalog to be undone (undoNeedsCatalog): only then the prompt loads it, and Undo waits for it (an
// early tap would lose what the catalog restores); a failed load lists what can't come back and still undoes.
// A pop-up over the sheet. The Overlay is inside the check that the level can still be undone, because it locks the page.
export function UndoLevelPrompt({ c, onConfirm, onCancel }: { c: Character; onConfirm: (cat: Catalog | null) => void; onCancel: () => void }) {
  const rec = c.levels.at(-1);
  const needCat = undoNeedsCatalog(c);
  const state = useCatalog(needCat);
  const waiting = needCat && (state.status === 'idle' || state.status === 'loading');
  const cat = needCat && state.status === 'ready' ? state.cat : null;
  const p = undoPreview(c, cat);
  // Another window can undo this level or add one while the question is open. Then it closes: it never asks about another
  // level, where a tap would undo a second one. onCancel tells the owner, or the question would come back at the next level.
  const [opened] = useState(c.levels.length);
  const gone = !p || !rec || c.levels.length !== opened;
  useEffect(() => { if (gone) onCancel(); }, [gone]);
  if (gone) return null;
  const row = c.classes.find((r) => r.id === rec.cls);
  return (
    <Overlay className="popup" label="Undo level" onOutside={onCancel}>
      <div className="popup-body compact">
        <strong>Undo level {rec.n}{row ? ' (' + (row.name || 'Level') + ' ' + row.lvl + ')' : ''}?</strong>
        {/* The real drop: the level's stored gain plus its CON part (conHpPart), not rec.hp.gain alone; unfloored, as maxHpOf's floor at 1 would hide it. */}
        <span>HP maximum −{maxHpRaw(c) - maxHpRaw(undoLevel(c, cat))}.</span>
        {p.summary.goes.length > 0 && <span>Removes: {p.summary.goes.join(', ')}.</span>}
        {p.summary.keep.map((k) => <span key={k} className="small">{k}</span>)}
        {p.unrestored.length > 0 && <span className="small">Edited since, left as they are: {p.unrestored.map((k) => (k === 'slotMax' ? 'spell slots' : k)).join(', ')}.</span>}
        {waiting ? <span role="status" className="small">Loading the rules…</span>
          : [...p.lost, ...p.notes].map((l) => <span key={l} className="small picker-warn">{l}</span>)}
        <div className="row wrap gap-8">
          <button type="button" className="btn btn-danger" aria-disabled={waiting || undefined} onClick={() => { if (!waiting) onConfirm(cat); }}>Undo the level</button>
          <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </Overlay>
  );
}
