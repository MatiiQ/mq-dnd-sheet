// @vitest-environment happy-dom
import { act, StrictMode, useState } from 'react';
import { expect, it, vi } from 'vitest';
import css from '../styles.css?raw';
import { btn, label, mount, tap } from '../test-dom';
import { Overlay } from './Overlay';

const below = () => document.body.firstElementChild!;
const Page = ({ open }: { open: boolean }) => <><button type="button">Below</button>{open && <Overlay label="Top" className="wizard"><button type="button">In</button></Overlay>}</>;
function Live() { const [open, setOpen] = useState(false); return <><button type="button" onClick={() => setOpen(!open)}>Toggle</button><Page open={open} /></>; }

it('while open the page below is inert and fixed at its scroll position, and closing gives both back', () => {
  const to = vi.spyOn(window, 'scrollTo');
  Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
  mount(<StrictMode><Live /></StrictMode>);
  tap(btn('Toggle'));
  expect(below().hasAttribute('inert')).toBe(true);
  expect(label('Top')!.closest('[inert]')).toBeNull();
  expect([document.body.style.position, document.body.style.top]).toEqual(['fixed', '-120px']);
  tap(btn('Toggle'));
  expect(below().hasAttribute('inert')).toBe(false);
  expect(document.body.style.position).toBe('');
  expect(to).toHaveBeenLastCalledWith({ top: 120, behavior: 'instant' });
});
it('focus moves into the layer and returns to the element that opened it', () => {
  mount(<Live />);
  const t = btn('Toggle')!; act(() => t.focus()); tap(t);
  expect(document.activeElement).toBe(label('Top'));
  tap(t);
  expect(document.activeElement).toBe(t);
});
it('scrolling does not chain out of a wizard', () => {
  expect(css).toMatch(/\.wizard \{[^}]*overscroll-behavior:\s*contain/);
});
