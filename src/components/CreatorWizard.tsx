// The character creator: one guided flow, a screen per question, from Class to Summary, under
// the WizardBar. It holds answers only; every screen, its readiness and the preview come from creatorScreens (replay with the
// creator's temporary answers), and Create replays without them, so the two can't differ. The answers and the screen
// key are saved as a draft after every change.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Catalog } from '../catalog/merge';
import { useCatalog } from '../catalog/useCatalog';
import {
  createBlock, creatorCatalog, creatorScreens, defaultLevel, details, DRAFT_VERSION, dropHexPicks, ensureLevel, firstOpen, isNote, nextOpen, pickedClasses, replay, setBooks, setFirst, setHexPick, setLevelAns, setLevelPick, staleStep, stepperModel,
  toAnswerPick, writeDraft, type CreatorAnswers, type Draft, type Screen
} from '../creator';
import type { ClassPick, LevelAnswers } from '../levelup';
import type { Character } from '../types';
import { BooksGroup } from './Books';
import { Bonus, ClassSkills, ClassTiles, Details, Equipment, Languages, OriginChoice, OriginTiles, Scores, StartLevel, Summary, type ScreenProps } from './CreatorScreens';
import { HexScreen } from './HexScreen';
import { ClassScreen, LevelScreen } from './LevelUpWizard';
import { Overlay } from './Overlay';
import { WizardBar } from './WizardBar';

export const NEW_ANSWERS = (): CreatorAnswers => ({
  cls: '', start: 1, bgFlow: {}, spFlow: {}, skills: [], languages: [], method: 'array', scores: {},
  details: { name: '', align: '', appearance: '', notes: '' }, first: { flows: {}, spells: {} }, levels: []
});
const NO_DETAILS = NEW_ANSWERS().details;

export function CreatorWizard({ initial, onCreate, onClose, cat: given, notice }: {
  initial?: Draft; onCreate: (c: Character) => void; onClose: () => void; cat?: Catalog | null; notice?: string;
}) {
  const state = useCatalog(given === undefined);
  const cat = given !== undefined ? given : state.status === 'ready' ? state.cat : null;
  return (
    <Overlay className="wizard barred" label="Create a character">
      {!cat && <WizardBar title="New character" onClose={onClose} />}
      {cat ? <Creator full={cat} initial={initial} onCreate={onCreate} onClose={onClose} notice={notice} />
        : state.status === 'error' ? (
          <div role="status" className="row wrap gap-8">
            <span>The creator needs the rules data, which couldn’t be loaded.</span>
            <button type="button" className="btn" onClick={state.retry}>Retry</button>
          </div>
        ) : <span className="muted">Loading the rules…</span>}
    </Overlay>
  );
}

function Creator({ full, initial, onCreate, onClose, notice }: { full: Catalog; initial?: Draft; onCreate: (c: Character) => void; onClose: () => void; notice?: string }) {
  const [a, setA] = useState<CreatorAnswers>(initial?.answers ?? NEW_ANSWERS());
  const set = (f: (x: CreatorAnswers) => CreatorAnswers) => setA(f);
  // What the answers' books offer; the same object until the books or the picked classes change.
  const cat = useMemo(() => creatorCatalog(full, a), [full, a.books, pickedClasses(a).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  // The answers removed with a hidden book, shown until the player moves on.
  const [gone, setGone] = useState<string[]>([]);
  const applyBooks = (books: CreatorAnswers['books']) => { const x = setBooks(a, full, books); setA(x.a); setGone(x.dropped); };
  // Answers the catalog no longer offers go: after another class or starting level, or in a draft opened with them.
  useEffect(() => {
    const { dropped } = setBooks(a, full, a.books);
    if (dropped.length) { setA((x) => setBooks(x, full, x.books).a); setGone(dropped); }
  }, [cat]); // eslint-disable-line react-hooks/exhaustive-deps
  // A draft naming catalog ids the catalog no longer has (a pack change) reopens at the first screen that names one.
  const [stale] = useState(() => (initial ? staleStep(cat, initial.answers) : null));
  // The screen list, recomputed when the answers (without the details: typing a name must not replay 20 levels) or the
  // catalog change.
  const { details: _d, passed: _p, ...rest } = a;
  const key = JSON.stringify(rest);
  const r = useMemo(() => creatorScreens(cat, { ...a, details: NO_DETAILS }, { fill: true }), [cat, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const listed = (k?: string | null) => !!k && r.screens.some((x) => x.key === k);
  // A draft saved on Summary reopens where work is left (a screen added since, or an answer gone), else on Summary.
  const [at, setAt] = useState(() => (listed(stale) ? stale! : listed(initial?.step) && initial!.step !== 'summary' ? initial!.step : firstOpen(r.screens)));
  // A hex pick that no longer fits goes, once every level is answered. Added to the notice: hiding a book can drop other
  // answers in the same change.
  useEffect(() => {
    const { hexes } = r.replay;
    if (!hexes) return;
    const x = dropHexPicks(a, full, hexes);
    if (x.a !== a) setA((y) => dropHexPicks(y, full, hexes).a);
    if (x.dropped.length) setGone((g) => [...new Set([...g, ...x.dropped])]);
  }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  // When the current screen leaves the list, the flow moves to the first screen after it that isn't ready.
  const prev = useRef<Screen[]>(r.screens);
  const cur = listed(at) ? at : nextOpen(prev.current, r.screens, at);
  useEffect(() => { prev.current = r.screens; if (cur !== at) setAt(cur); }, [r, cur, at]);
  const [saveFailed, setSaveFailed] = useState(false);
  // The draft follows every answer and every move, so Close or a closed app loses nothing. A new one starts with
  // the first class; one that exists is also saved without a class, so a class that went with its book stays away.
  const hasDraft = useRef(!!initial);
  useEffect(() => {
    if (!a.cls && !hasDraft.current) return;
    hasDraft.current = true;
    setSaveFailed(!writeDraft({ v: DRAFT_VERSION, step: cur, answers: a }));
  }, [a, cur]);
  const created = useRef(false);
  const [refused, setRefused] = useState<string[]>([]);

  const screen = r.screens.find((x) => x.key === cur) ?? r.screens[0];
  const idx = r.screens.indexOf(screen);
  const m = stepperModel(r, screen.key, a.start, a.passed ?? []);
  const blocking = r.replay.dropped.filter((d) => !isNote(d));
  const block = createBlock(r, a);
  const create = () => {
    if (block) return;
    const real = replay(cat, a);
    const bad = real.dropped.filter((d) => !isNote(d));
    if (bad.length) { setRefused(bad); return; }
    // Set only now, after every check: a refused click never locks the button, a second tap never adds a second character.
    if (created.current) return;
    created.current = true;
    onCreate(real.c);
  };
  const move = (k: string) => { setAt(k); setGone([]); };
  const props: ScreenProps = { cat, a, set, r: r.replay };
  const b = screen.body;
  let body: ReactNode = null;
  switch (b.kind) {
    case 'class': body = <div className="col gap-12"><ClassTiles {...props} /><BooksGroup title="Books" cat={full} books={a.books} onChange={applyBooks} /></div>; break;
    case 'start': body = <StartLevel {...props} />; break;
    case 'background': body = <OriginTiles {...props} kind="background" />; break;
    case 'species': body = <OriginTiles {...props} kind="species" />; break;
    case 'origin-choice': body = <OriginChoice {...props} source={b.source} step={b.step} c={b.c} />; break;
    case 'languages': body = <Languages {...props} />; break;
    case 'skills': body = <ClassSkills {...props} />; break;
    case 'scores': body = <Scores {...props} />; break;
    case 'bonus': body = <Bonus {...props} />; break;
    case 'equipment': body = <Equipment {...props} />; break;
    case 'details': body = <Details {...props} />; break;
    case 'level': body = <LevelBody cat={cat} a={a} set={set} screen={screen} title={r.stages.find((x) => x.id === screen.stage)?.title ?? ''} />; break;
    case 'hex': body = <HexScreen cat={cat} title={b.hex.name} desc={b.hex.desc} options={b.hex.options} taken={new Map()} value={b.hex.value} onChange={(v) => set((x) => setHexPick(x, b.hex.key, v))} />; break;
    // Fill only changes unfinished answers, so once every screen is ready the memoized replay is what Create builds.
    case 'summary': body = <Summary a={a} preview={details(r.replay.c, a)} cat={cat} />; break;
  }
  const last = screen.key === 'summary';
  const next = () => {
    // Only Next ticks a screen: a Stepper jump would tick always-ready screens the player never saw.
    set((x) => ({ ...x, passed: x.passed?.includes(screen.key) ? x.passed : [...(x.passed ?? []), screen.key] }));
    move(r.screens[idx + 1].key);
  };
  return (
    <>
      <WizardBar title="New character" onClose={onClose} ask={saveFailed ? 'The draft couldn’t be saved. Discard this character?' : undefined} steps={{
        stages: m.stages, onJump: (id) => m.jump[id] && move(m.jump[id]), at: screen.key, line: m.line,
        back: idx > 0 ? () => move(r.screens[idx - 1].key) : undefined,
        next: last ? 'Create character' : 'Next', longest: 'Create character',
        go: last ? (block ? undefined : create) : screen.ready ? next : undefined,
        missing: last ? block : screen.ready ? undefined : screen.missing
      }} />
      <div className="col gap-12">
        {notice && <div role="status" className="notice notice-blue">{notice}</div>}
        {stale !== null && <div role="status" className="notice notice-blue">Some of this draft’s choices are no longer in the rules data: choose them again from here.</div>}
        {saveFailed && <div role="status" className="notice notice-blue">Draft couldn’t be saved: storage is full. You can still finish, but closing the app loses this character.</div>}
        {(blocking.length > 0 || refused.length > 0) && <div role="status" className="notice notice-blue">No longer fits, left out: {(blocking.length ? blocking : refused).join('; ')}.</div>}
        {gone.length > 0 && <div role="status" className="notice notice-blue">No longer fits, left out: {gone.join('; ')}.</div>}
        <div key={screen.key}>{body}</div>
      </div>
    </>
  );
}

// A level's screen. Level n ≥ 2's features screen creates the level's answers once (an effect, never during render:
// ensureLevel is a no-op on an existing entry), and holds "Change class" with the multiclass prerequisite.
function LevelBody({ cat, a, set, screen, title }: { cat: Catalog; a: CreatorAnswers; set: (f: (x: CreatorAnswers) => CreatorAnswers) => void; screen: Screen; title: string }) {
  const b = screen.body as Extract<Screen['body'], { kind: 'level' }>;
  const n = b.n, features = b.screen.kind === 'features';
  useEffect(() => { if (n >= 2 && features && !a.levels[n - 2]) set((x) => ensureLevel(x, n - 2)); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  const setL = (f: (x: LevelAnswers) => LevelAnswers) => set((x) => (n === 1 ? setFirst(x, f) : setLevelAns(x, n - 2, f)));
  const ans = n === 1 ? a.first : a.levels[n - 2]?.ans ?? defaultLevel(a, n - 2).ans;
  const header = features ? (n === 1 ? <h3 className="block-title">{title}</h3> : <ChangeClass cat={cat} a={a} set={set} n={n} before={b.before} title={title} prereq={b.plan.steps.find((s) => s.kind === 'prereq')} ans={ans} setL={setL} />) : undefined;
  return <LevelScreen cat={cat} c={b.c} plan={b.plan} screen={b.screen} answers={ans} set={setL} header={header} review={false} />;
}

// "Level N: <class>" and, in place, today's class screen: the class of the level defaults to the level before's.
function ChangeClass({ cat, a, set, n, before, title, prereq, ans, setL }: {
  cat: Catalog; a: CreatorAnswers; set: (f: (x: CreatorAnswers) => CreatorAnswers) => void; n: number; before: Character; title: string;
  prereq?: { warn?: string; title: string }; ans: LevelAnswers; setL: (f: (x: LevelAnswers) => LevelAnswers) => void;
}) {
  const [open, setOpen] = useState(false);
  const stored = (a.levels[n - 2] ?? defaultLevel(a, n - 2)).pick;
  // ClassScreen marks a row by its id: the stored pick is mapped back to the row of `before` that it names.
  const row = 'cls' in stored ? before.classes.find((x) => x.clsId === stored.cls) : before.classes.find((x) => !x.clsId && x.name === stored.name);
  const shown: ClassPick = row ? { row: row.id } : stored;
  return (
    <div className="col gap-8">
      <div className="row wrap between gap-8" style={{ alignItems: 'center' }}>
        <h3 className="block-title">{title}</h3>
        <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>Change class</button>
      </div>
      {open && <ClassScreen c={before} cat={cat} pick={shown} onPick={(p) => set((x) => setLevelPick(x, n - 2, toAnswerPick(before, p)))} />}
      {prereq && (prereq.warn || open) && (
        <div role="status" className={prereq.warn ? 'notice notice-blue col gap-6' : 'muted'}>
          <span>{prereq.warn ?? prereq.title}</span>
          {prereq.warn && <label className="check"><input type="checkbox" checked={!!ans.anyway} onChange={(e) => setL((x) => ({ ...x, anyway: e.target.checked || undefined }))} />Do it anyway</label>}
        </div>
      )}
    </div>
  );
}
