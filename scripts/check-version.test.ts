import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkVersion } from './check-version.ts';

const pkg = (version: unknown) => JSON.stringify({ version });
const zero = '0'.repeat(40);
const line = (local: string, remote: string, ref = 'refs/heads/main', localRef = ref) => `${localRef} ${local} ${ref} ${remote}`;

// One throwaway repo for the whole file: checkVersion compares two commits by sha, so their order in the history doesn't matter.
let dir: string;
// -c settings keep the user's global git config (signing, hooks) out of the throwaway repo
const git = (...a: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, encoding: 'utf8' }).trim();
const write = (text: string | null) => (text === null ? rmSync(join(dir, 'package.json'), { force: true }) : writeFileSync(join(dir, 'package.json'), text));
const commit = (text: string | null) => { write(text); git('add', '-A'); git('commit', '-qm', 'c', '--allow-empty'); return git('rev-parse', 'HEAD'); };
const check = (local: string, remote: string) => checkVersion([line(local, remote)], dir);

describe('checkVersion', () => {
  let base: string; // version 1.1.0, what GitHub has
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ver-'));
    git('init', '-q', '-b', 'main'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
    base = commit(pkg('1.1.0'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('a higher version passes, compared by number, and so does an unreadable one on GitHub', () => {
    for (const v of ['1.1.1', '1.2.0', '2.0.0']) expect(check(commit(pkg(v)), base), v).toBeNull();
    expect(check(commit(pkg('1.10.0')), commit(pkg('1.9.0')))).toBeNull();
    for (const text of ['{', null]) expect(check(base, commit(text)), String(text)).toBeNull();
  });
  it('the same or a lower version is blocked, with the versions to pick from', () => {
    expect(check(commit(pkg('1.1.0')), base)).toBe(`Push blocked: the app version is 1.1.0, and GitHub already has 1.1.0.
Pick a higher one, commit package.json and package-lock.json, then push again:
  npm version 1.1.1 --no-git-tag-version   # fix
  npm version 1.2.0 --no-git-tag-version   # new feature
  npm version 2.0.0 --no-git-tag-version   # big change`);
    const msg = check(commit(pkg('1.1.9')), commit(pkg('1.2.3')));
    for (const part of ['is 1.1.9, and GitHub already has 1.2.3', 'npm version 1.2.4', 'npm version 1.3.0', 'npm version 2.0.0']) expect(msg).toContain(part);
  });
  it('a bump only in the folder does not count, and is named only for the commit checked out', () => {
    const head = commit(pkg('1.1.0'));
    write(pkg('1.1.1'));
    expect(check(head, base)).toBe('Push blocked: the version bump to 1.1.1 is not committed.\nCommit package.json and package-lock.json, then push again.');
    write('{');
    expect(check(head, base)).toContain('already has 1.1.0');
    commit(pkg('1.2.0'));
    expect(check(head, base)).toContain('already has 1.1.0');
  });
  it('a pushed commit without a valid version is blocked', () => {
    expect(check(commit(pkg('1.2.0-beta')), base)).toBe('Push blocked: package.json in the pushed commit has no valid version (found "1.2.0-beta"). Use three numbers, for example 1.2.0.');
    expect(check(commit(pkg(2)), base)).toContain('no valid version (found "2")');
    for (const text of ['{}', '<<<<<<< HEAD', null]) expect(check(commit(text), base), String(text)).toContain('(found none)');
  });
  it('every line that updates main is checked, and nothing else', () => {
    const other = line(base, base, 'refs/heads/x');
    expect(checkVersion([line(base, base, 'refs/heads/main', 'HEAD')], dir)).not.toBeNull();
    expect(checkVersion([other, line(base, base)], dir)).not.toBeNull();
    // other refs, a deletion, the first push, blank input
    for (const lines of [[other, line(base, base, 'refs/tags/v1')], [line(zero, base)], [line(base, zero)], [], ['', '  ']]) expect(checkVersion(lines, dir), lines.join()).toBeNull();
  });
  it('a remote commit that is missing here is blocked', () => {
    expect(check(base, '1'.repeat(40))).toBe("Push blocked: GitHub's main has commits this clone does not have.\nRun git fetch, merge or rebase onto origin/main, then push again.");
  });
});
