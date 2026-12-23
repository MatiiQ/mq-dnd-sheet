import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// The page is locked while at least one layer is open.
let locks = 0, savedY = 0;
function lockPage(): () => void {
  const s = document.body.style;
  if (locks++ === 0) { savedY = window.scrollY; Object.assign(s, { position: 'fixed', top: `-${savedY}px`, left: '0', width: '100%' }); }
  return () => {
    if (--locks > 0) return;
    Object.assign(s, { position: '', top: '', left: '', width: '' });
    window.scrollTo({ top: savedY, behavior: 'instant' });   // html scrolls smoothly by default
  };
}

// A full-screen layer. While it is open, the page below is inert and can't scroll; closing it gives back the scroll
// position and the focus. A portal, because iPad Safari can keep sending a touch to a scrolling ancestor.
export function Overlay({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layer = ref.current!, opener = document.activeElement;
    const below = [...document.body.children].filter((x) => x !== layer && !x.hasAttribute('inert'));
    below.forEach((x) => x.setAttribute('inert', ''));
    const unlock = lockPage();
    layer.focus({ preventScroll: true });
    return () => {
      below.forEach((x) => x.removeAttribute('inert'));
      unlock();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(<div ref={ref} role="dialog" aria-modal="true" aria-label={label} className={className} tabIndex={-1}>{children}</div>, document.body);
}
