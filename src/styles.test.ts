import { describe, expect, it } from 'vitest';
import css from './styles.css?raw';

describe('the welcome screen', () => {
  it('the sticky heading covers the top of the screen, so the list never shows above it', () => {
    expect(css).toMatch(/\.wizard\.barred, \.wizard\.welcome \{ padding-top: 0; \}/);
    expect(css).toMatch(/\.wizard-head \{[^}]*padding: calc\(24px \+ env\(safe-area-inset-top\)\) 0 8px;/);
  });
});

describe('the installed app keeps its content out of the band iPadOS blurs', () => {
  const at = css.indexOf('@media (display-mode: standalone) {');
  const browser = css.slice(0, at), installed = css.slice(at);
  it('the block is there once and last, so its rules win over the ones they override', () => {
    expect(at).toBeGreaterThan(-1);
    expect(css.split('display-mode: standalone')).toHaveLength(2);
    expect(installed.trimEnd()).toMatch(/\n\}$/);
    expect(installed.match(/^\}/gm)).toHaveLength(1);
  });
  it('the name is drawn lower and lets taps through to the class link under it', () => {
    expect(installed).toMatch(/\.topbar \.char-name \{ position: relative; top: 10px; pointer-events: none; \}/);
  });
  it('the wizard bar starts lower, and a tile scrolled into view stays clear of it', () => {
    expect(installed).toMatch(/\.wizard-bar \{ padding-top: calc\(24px \+ env\(safe-area-inset-top\)\); \}/);
    expect(installed).toMatch(/\.wizard \.tile \{ scroll-margin-top: calc\(136px \+ env\(safe-area-inset-top\)\); \}/);
  });
  it('in the browser the name and the wizard bar stay where they were', () => {
    expect(browser).not.toContain('.topbar .char-name');
    expect(browser).toMatch(/\.wizard-bar \{[^}]*padding: calc\(8px \+ env\(safe-area-inset-top\)\) 0 6px;/);
    expect(browser).toMatch(/\.wizard \.tile \{ scroll-margin-top: calc\(120px \+ env\(safe-area-inset-top\)\); \}/);
  });
});
