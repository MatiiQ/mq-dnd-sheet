import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkVersion } from './check-version.ts';

const pkg = (version: unknown) => JSON.stringify({ version });
const zero = '0'.repeat(40);
const line = (local: string, remote: string, ref = 'refs/heads/main', localRef = ref) => `${localRef} ${local} ${ref} ${remote}`;

const repo = (baseText: string | null = pkg('1.1.0')) => {
  const dir = mkdtempSync(join(tmpdir(), 'ver-'));
  // -c settings keep the user's global git config (signing, hooks) out of the throwaway repo
  const git = (...a: string[]) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main'); git('config', 'user.email', 't@t'); git('config', 'user.name', 't');
  const write = (text: string | null) => (text === null ? rmSync(join(dir, 'package.json'), { force: true }) : writeFileSync(join(dir, 'package.json'), text));
  const commit = (text: string | null) => { write(text); git('add', '-A'); git('commit', '-qm', 'c', '--allow-empty'); return git('rev-parse', 'HEAD'); };
  const base = commit(baseText);
  const check = (local: string, remote = base) => checkVersion([line(local, remote)], dir);
  return { dir, write, commit, base, check };
};

describe('checkVersion', () => {
  it('a higher version passes', () => {
    for (const v of ['1.1.1', '1.2.0', '2.0.0']) {
      const { commit, check } = repo();
      expect(check(commit(pkg(v)))).toBeNull();
    }
  });
  it('1.10.0 is higher than 1.9.0', () => {
    const { commit, check } = repo(pkg('1.9.0'));
    expect(check(commit(pkg('1.10.0')))).toBeNull();
  });
  it('the same version is blocked', () => {
    const { commit, check } = repo();
    expect(check(commit(pkg('1.1.0')))).toBe(`Push blocked: the app version is 1.1.0, and GitHub already has 1.1.0.
Pick a higher one, commit package.json and package-lock.json, then push again:
  npm version 1.1.1 --no-git-tag-version   # fix
  npm version 1.2.0 --no-git-tag-version   # new feature
  npm version 2.0.0 --no-git-tag-version   # big change`);
  });
  it('a lower version is blocked', () => {
    const { commit, check } = repo(pkg('1.2.3'));
    const msg = check(commit(pkg('1.1.9')));
    for (const part of ['is 1.1.9, and GitHub already has 1.2.3', 'npm version 1.2.4', 'npm version 1.3.0', 'npm version 2.0.0']) expect(msg).toContain(part);
  });
  it('a bump that was not committed does not count', () => {
    const { commit, write, check } = repo();
    const head = commit(pkg('1.1.0'));
    write(pkg('1.1.1'));
    expect(check(head)).toBe('Push blocked: the version bump to 1.1.1 is not committed.\nCommit package.json and package-lock.json, then push again.');
  });
  it('a folder bump does not count for another commit', () => {
    const { commit, check } = repo();
    const old = commit(pkg('1.1.0'));
    commit(pkg('1.2.0'));
    expect(check(old)).toContain('already has 1.1.0');
  });
  it('a broken package.json in the folder gives the usual message', () => {
    const { commit, write, check } = repo();
    const head = commit(pkg('1.1.0'));
    write('{');
    expect(check(head)).toContain('already has 1.1.0');
  });
  it('an invalid pushed version is blocked', () => {
    const { commit, check } = repo();
    expect(check(commit(pkg('1.2.0-beta')))).toBe('Push blocked: package.json in the pushed commit has no valid version (found "1.2.0-beta"). Use three numbers, for example 1.2.0.');
  });
  it('a number as the version is blocked', () => {
    const { commit, check } = repo();
    expect(check(commit(pkg(2)))).toContain('no valid version (found "2")');
  });
  it('no version is blocked', () => {
    for (const text of ['{}', '<<<<<<< HEAD', null]) {
      const { commit, check } = repo();
      expect(check(commit(text))).toContain('(found none)');
    }
  });
  it('an unreadable version on GitHub passes', () => {
    for (const text of ['{', null]) {
      const { commit, check } = repo(text);
      expect(check(commit(pkg('1.1.0')))).toBeNull();
    }
  });
  it('HEAD:main is checked', () => {
    const { commit, base, dir } = repo();
    expect(checkVersion([line(commit(pkg('1.1.0')), base, 'refs/heads/main', 'HEAD')], dir)).not.toBeNull();
  });
  it('other refs are not checked', () => {
    const { commit, base, dir } = repo();
    const head = commit(pkg('1.1.0'));
    expect(checkVersion([line(head, base, 'refs/heads/x'), line(head, base, 'refs/tags/v1')], dir)).toBeNull();
  });
  it('a deletion and the first push are not checked', () => {
    const { commit, check } = repo();
    const head = commit(pkg('1.1.0'));
    expect(check(zero)).toBeNull();
    expect(check(head, zero)).toBeNull();
  });
  it('every ref line is checked', () => {
    const { commit, base, dir } = repo();
    const head = commit(pkg('1.1.0'));
    expect(checkVersion([line(head, base, 'refs/heads/x'), line(head, base)], dir)).not.toBeNull();
  });
  it('blank input passes', () => {
    const { dir } = repo();
    expect(checkVersion([], dir)).toBeNull();
    expect(checkVersion(['', '  '], dir)).toBeNull();
  });
  it('a remote commit that is missing here is blocked', () => {
    const { commit, check } = repo();
    expect(check(commit(pkg('1.2.0')), '1'.repeat(40))).toBe("Push blocked: GitHub's main has commits this clone does not have.\nRun git fetch, merge or rebase onto origin/main, then push again.");
  });
});
