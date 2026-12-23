// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { NEW_ANSWERS } from './components/CreatorWizard';
import { writeDraft } from './creator';
import { blankCharacter, sampleCharacter } from './defaults';
import { btn, mount, tap } from './test-dom';
import { withClass } from './test-fixtures';
import type { Character } from './types';

vi.mock('./components/CreatorWizard', async (orig) => {
  const { Overlay } = await import('./components/Overlay');
  return { ...(await orig<typeof import('./components/CreatorWizard')>()),
    CreatorWizard: ({ onCreate }: { onCreate: (c: Character) => void }) =>
      <Overlay className="wizard" label="Create a character"><button type="button" onClick={() => onCreate(sampleCharacter())}>Make</button></Overlay> };
});

beforeEach(() => localStorage.clear());
const named = (name: string) => ({ ...withClass(blankCharacter(), { name: 'Ranger', lvl: 2 }), ch: { ...blankCharacter().ch, name } });
const saveTwo = () => {
  localStorage.setItem('dnd-sheet-v3:a', JSON.stringify(named('Ann')));
  localStorage.setItem('dnd-sheet-v3:b', JSON.stringify(named('Bob')));
  localStorage.setItem('dnd-index-v3', JSON.stringify({ active: 'a', list: [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bob' }] }));
};

it('a created character’s sheet starts at the top, after the page got its scroll back', () => {
  saveTwo();
  writeDraft({ v: 1, step: 'abilities/scores', answers: { ...NEW_ANSWERS(), cls: 'class/ranger' } });
  Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
  const to = vi.spyOn(window, 'scrollTo');
  mount(<App />);
  tap(btn('Continue'));
  tap(btn('Make'));
  expect(to.mock.calls.slice(-2).map((x) => x[0])).toEqual([{ top: 120, behavior: 'instant' }, { top: 0, behavior: 'instant' }]);
});
