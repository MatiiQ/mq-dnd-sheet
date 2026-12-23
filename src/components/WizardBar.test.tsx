// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import css from '../styles.css?raw';
import { btn, later, mount, tap, unmount } from '../test-dom';
import type { StepperStage } from './ui';
import { WizardBar, type BarSteps } from './WizardBar';

const stages: StepperStage[] = [{ id: 'a', label: 'A', state: 'done', enabled: true }, { id: 'b', label: 'B', state: 'current', enabled: true }];
const steps = (p: Partial<BarSteps> = {}): BarSteps => ({ stages, onJump: () => {}, at: 'b', line: 'B · 2 of 2', next: 'Next', longest: 'Create character', ...p });
const bar = (p: Partial<BarSteps> = {}, rest: { ask?: string; onClose?: () => void } = {}) =>
  <div className="wizard"><WizardBar title="New character" onClose={rest.onClose ?? (() => {})} ask={rest.ask} steps={steps(p)} /></div>;
const reason = () => document.querySelector('.wizard-missing')!;
afterEach(() => { vi.restoreAllMocks(); });

describe('WizardBar', () => {
  it('Back without a target is shown disabled, never removed', () => {
    mount(bar());
    expect(btn('Back')!.getAttribute('aria-disabled')).toBe('true');
  });
  it('the line starts with the title', () => { mount(bar()); expect(document.querySelector('.wizard-line')!.textContent).toBe('New character · B · 2 of 2'); });
  it('the reason line is there with and without a reason', () => {
    mount(bar({ go: () => {} })); expect(reason().textContent).toBe('');
    unmount(); mount(bar({ missing: 'Choose 2' })); expect(reason().textContent).toBe('Choose 2');
    expect(css).toMatch(/\.wizard-missing \{[^}]*height:/);
  });
  it('a cut reason is shown in full in the content, and goes again when a resize makes room', () => {
    const wide = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    mount(bar({ missing: 'A long reason' }));
    expect(document.querySelector('.wizard-reason')!.textContent).toBe('A long reason');
    wide.mockReturnValue(300); act(() => { window.dispatchEvent(new Event('resize')); });
    expect(document.querySelector('.wizard-reason')).toBeNull();
  });
  it('Close closes at once without a question; with one it offers Keep going and Discard', () => {
    const onClose = vi.fn();
    mount(bar({}, { onClose })); tap(btn('Close')); expect(onClose).toHaveBeenCalledOnce();
    unmount(); onClose.mockClear();
    mount(bar({}, { ask: 'Discard this level-up?', onClose }));
    tap(btn('Close')); expect(onClose).not.toHaveBeenCalled(); expect(document.body.textContent).toContain('Discard this level-up?');
    expect(document.activeElement).toBe(btn('Keep going'));
    tap(btn('Keep going')); expect(btn('Discard')).toBeUndefined(); expect(document.activeElement).toBe(btn('Close'));
    tap(btn('Close')); tap(btn('Discard')); expect(onClose).toHaveBeenCalledOnce();
  });
  it('the 760 px content width leaves the bar out', () => { expect(css).toContain('.wizard > div:not(.wizard-head, .wizard-bar)'); });
  it('moving to another screen closes the question and scrolls the wizard to the top', () => {
    function Moving() { const [at, setAt] = useState('b'); return bar({ at, go: () => setAt('c') }, { ask: 'Discard this level-up?' }); }
    mount(<Moving />);
    const w = document.querySelector('.wizard')!;
    w.scrollTop = 200;
    tap(btn('Close')); expect(btn('Discard')).toBeDefined(); expect(w.scrollTop).toBe(200);
    tap(btn('Next'));
    expect(btn('Discard')).toBeUndefined();
    expect(w.scrollTop).toBe(0);
  });
  it('a second tap that lands on the last screen’s button does nothing; a later one works', () => {
    const done = vi.fn();
    function Two() {
      const [last, setLast] = useState(false);
      return bar(last ? { at: 'c', next: 'Create character', go: done } : { go: () => setLast(true) });
    }
    mount(<Two />);
    tap(btn('Next')); tap(btn('Create character'));
    expect(done).not.toHaveBeenCalled();
    later(); tap(btn('Create character'));
    expect(done).toHaveBeenCalledOnce();
  });
  it('the row of circles shows no scrollbar, which would change the height of the bar', () => { expect(css).toMatch(/\.stepper \{[^}]*scrollbar-width:\s*none/); });
  it('without steps: the title and Close only', () => {
    mount(<WizardBar title="Level up" onClose={() => {}} />);
    expect([...document.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Close']);
    expect(document.body.textContent).toContain('Level up');
  });
});
