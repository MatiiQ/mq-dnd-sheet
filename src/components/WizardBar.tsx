import { useLayoutEffect, useRef, useState } from 'react';
import { Stepper, type StepperStage } from './ui';

export interface BarSteps {
  stages: StepperStage[]; onJump: (id: string) => void;
  at: string;              // the screen's key: a change scrolls the wizard to the top
  line: string;            // 'Origin: Species · 5 of 7', shown after the title
  back?: () => void;       // absent: Back is shown disabled
  next: string;            // the button's label on this screen
  go?: () => void;         // absent: that button is shown disabled
  longest: string;         // the longest label the button takes in this wizard: the last screen's, which creates or applies
  missing?: string;        // why the button is disabled
}

// The bar on top of a wizard: step circles, Back, Next and Close, then where you are, then why Next is disabled. Its height
// never changes, so an answer moves no tile. ask: the question Close asks first. No steps: the title and Close only.
export function WizardBar({ title, onClose, ask, steps }: { title: string; onClose: () => void; ask?: string; steps?: BarSteps }) {
  const bar = useRef<HTMLDivElement>(null), closeBtn = useRef<HTMLButtonElement>(null), reason = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  // The reason doesn't fit its line: the content shows it in full.
  const [cut, setCut] = useState(false);
  const missing = steps?.missing;
  useLayoutEffect(() => {
    const measure = () => { const el = reason.current; setCut(!!el && el.scrollWidth > el.clientWidth); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [missing]);
  // Compared with the screen before, so StrictMode's second run is no change.
  const at = steps?.at, before = useRef(at), movedAt = useRef(0);
  useLayoutEffect(() => {
    if (before.current === at) return;
    before.current = at;
    movedAt.current = Date.now();
    setAsking(false);
    const wizard = bar.current?.closest('.wizard');
    if (wizard) wizard.scrollTop = 0;
  }, [at]);
  // The last screen's button takes the place of Next, so the second tap of a double tap would create the character or
  // apply the level before the player sees the Summary: a tap that soon after the move does nothing.
  const go = () => { if (steps && !(steps.next === steps.longest && Date.now() - movedAt.current < 400)) steps.go?.(); };
  return (
    <>
      <div ref={bar} className="wizard-bar">
        <div className="wizard-row">
          {steps ? <>
            <Stepper stages={steps.stages} onJump={steps.onJump} />
            <button type="button" className="btn" aria-disabled={!steps.back} onClick={() => steps.back?.()}>Back</button>
            <button type="button" className="btn btn-primary wizard-next" data-longest={steps.longest} aria-disabled={!steps.go} onClick={go}>{steps.next}</button>
          </> : <h2 className="block-title grow">{title}</h2>}
          <button ref={closeBtn} type="button" className="btn wizard-close" onClick={() => (ask ? setAsking(true) : onClose())}>Close</button>
        </div>
        {steps && <>
          <div className="wizard-line">{title} · {steps.line}</div>
          <div ref={reason} className="wizard-missing" role="status">{missing}</div>
        </>}
        {asking && ask && (
          <div role="alertdialog" aria-label={ask} className="wizard-ask">
            <span>{ask}</span>
            <div className="row wrap gap-8">
              <button type="button" className="btn" autoFocus onClick={() => { setAsking(false); closeBtn.current?.focus(); }}>Keep going</button>
              <button type="button" className="btn btn-danger" onClick={onClose}>Discard</button>
            </div>
          </div>
        )}
      </div>
      {cut && missing && <div className="wizard-reason notice notice-blue">{missing}</div>}
    </>
  );
}
