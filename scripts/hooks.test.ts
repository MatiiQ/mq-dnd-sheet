// Runs the real scripts/hooks/pre-push with stub node and npm first on PATH. (Kept outside scripts/hooks/, which git
// reads as the hooks folder.)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const hook = fileURLToPath(new URL('./hooks/pre-push', import.meta.url));
const input = 'refs/heads/main aaa refs/heads/main bbb\nrefs/heads/x ccc refs/heads/x ddd\n';

const run = (fail = '', reference = true) => {
  const dir = mkdtempSync(join(tmpdir(), 'hook-'));
  for (const d of ['app', 'dnd-sheet-resources/reference', 'bin', 'log']) mkdirSync(join(dir, d), { recursive: true });
  if (!reference) rmSync(join(dir, 'dnd-sheet-resources'), { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: join(dir, 'app') });
  // the node stub logs what a script got as arguments and on stdin, under the script's name
  writeFileSync(join(dir, 'bin/node'), '#!/bin/sh\nname=$(basename "$1" .ts)\necho "$*" > "$LOG/$name-args"\ncat > "$LOG/$name"\n[ "$FAIL" != "$name" ]\n', { mode: 0o755 });
  writeFileSync(join(dir, 'bin/npm'), '#!/bin/sh\ncat > "$LOG/npm"\necho "$*" > "$LOG/npm-args"\n[ "$FAIL" != audit-catalog ]\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, LOG: join(dir, 'log'), FAIL: fail };
  const { status } = spawnSync(hook, { cwd: join(dir, 'app'), input, env });
  const has = (f: string) => existsSync(join(dir, 'log', f));
  const log = (f: string) => readFileSync(join(dir, 'log', f), 'utf8');
  return { status, has, log };
};

describe('pre-push hook', () => {
  it('both checks get every ref line, and the audit gets none', () => {
    const { status, log } = run();
    expect(status).toBe(0);
    expect(log('check-version')).toBe(input);
    expect(log('check-phb')).toBe(input);
    expect(log('check-phb-args')).toBe('scripts/check-phb.ts --pre-push\n'); // without the flag, check-phb skips the pushed commits
    expect(log('npm')).toBe('');
    expect(log('npm-args')).toBe('run audit-catalog\n');
  });
  it('each failing check stops the push', () => {
    for (const fail of ['check-version', 'audit-catalog', 'check-phb']) {
      const { status, has } = run(fail);
      expect(status, fail).not.toBe(0);
      if (fail === 'check-version') expect([has('npm-args'), has('check-phb')]).toEqual([false, false]);
    }
  });
  it('without reference/ the version check still runs', () => {
    const { status, has } = run('', false);
    expect(status).toBe(0);
    expect([has('check-version'), has('check-phb'), has('npm-args')]).toEqual([true, true, false]);
  });
});
