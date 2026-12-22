// Blocks a push to main unless the app version went up: every push to main deploys, and the version in the menu is how
// a deploy is told apart. Compares commits, not the working folder, so a bump that was not committed does not count.
// Run by the pre-push hook with git's ref lines on stdin.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// stderr ignored: a missing file or commit is expected, and git's 'fatal:' line would look like a second failure.
const git = (args: string[], cwd: string) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const found = (read: () => string): unknown => { try { return JSON.parse(read())?.version; } catch { return undefined; } };
const valid = (v: unknown): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
const higher = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

// Each line: <local ref> <local sha> <remote ref> <remote sha>. Returns the message for the first blocked line.
export function checkVersion(lines: string[], cwd: string): string | null {
  const zero = /^0+$/;
  for (const line of lines.filter((l) => l.trim())) {
    const [, local, ref, remote] = line.trim().split(/\s+/);
    if (ref !== 'refs/heads/main' || zero.test(local) || zero.test(remote)) continue;
    const versionAt = (sha: string) => found(() => git(['show', `${sha}:package.json`], cwd));
    const pushed = versionAt(local);
    if (!valid(pushed)) return `Push blocked: package.json in the pushed commit has no valid version (found ${pushed === undefined ? 'none' : `"${pushed}"`}). Use three numbers, for example 1.2.0.`;
    try { git(['cat-file', '-e', `${remote}^{commit}`], cwd); } catch {
      return "Push blocked: GitHub's main has commits this clone does not have.\nRun git fetch, merge or rebase onto origin/main, then push again.";
    }
    const github = versionAt(remote);
    if (!valid(github) || higher(pushed, github)) continue;
    const folder = found(() => readFileSync(`${cwd}/package.json`, 'utf8'));
    if (local === git(['rev-parse', 'HEAD'], cwd).trim() && valid(folder) && higher(folder, github))
      return `Push blocked: the version bump to ${folder} is not committed.\nCommit package.json and package-lock.json, then push again.`;
    const [major, minor, patch] = github.split('.').map(Number);
    return `Push blocked: the app version is ${pushed}, and GitHub already has ${github}.
Pick a higher one, commit package.json and package-lock.json, then push again:
  npm version ${major}.${minor}.${patch + 1} --no-git-tag-version   # fix
  npm version ${major}.${minor + 1}.0 --no-git-tag-version   # new feature
  npm version ${major + 1}.0.0 --no-git-tag-version   # big change`;
  }
  return null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const blocked = checkVersion(readFileSync(0, 'utf8').split('\n'), fileURLToPath(new URL('../', import.meta.url)));
  if (blocked) console.error(blocked);
  process.exit(blocked ? 1 : 0);
}
