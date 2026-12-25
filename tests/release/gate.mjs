// Decides whether a release may go on. Run by publish.yml, from main's copy of this file:
//   node tests/release/gate.mjs --tag v1.6.1 [--commit <sha>]
// Prints commit=<sha> and version=<x.y.z> for $GITHUB_OUTPUT, or fails with the reasons.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

/** The tag names a version, points to a commit in origin/main, and that commit is ready for this version. */
export function checkTag(tag, { cwd = process.cwd(), commit: expected } = {}) {
  if (!/^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(tag)) throw new Error(`"${tag}" is not a version tag such as v1.6.1`);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const version = tag.slice(1);

  let commit;
  try { commit = git('rev-parse', '--verify', `refs/tags/${tag}^{commit}`); } catch { throw new Error(`There is no tag ${tag}`); }
  if (expected && commit !== expected) throw new Error(`${tag} was moved from ${expected} to ${commit} after the checks`);
  try { git('merge-base', '--is-ancestor', commit, 'refs/remotes/origin/main'); } catch { throw new Error(`${tag} points to ${commit}, which is not in main`); }

  const project = git('show', `${commit}:src/Folio.AspNetCore/Folio.AspNetCore.csproj`).match(/<Version>(.*?)<\/Version>/)?.[1];
  if (project !== version) throw new Error(`${tag} does not match <Version>${project}</Version>`);
  const heading = git('show', `${commit}:CHANGELOG.md`).split(/\r?\n/).find(l => l.startsWith(`## [${version}] - `));
  if (!/ - \d{4}-\d{2}-\d{2}$/.test(heading || '')) throw new Error(`CHANGELOG.md has no dated section for ${version}`);
  return { commit, version };
}

/**
 * The settings in .github/RELEASING.md: publishing waits for a person, only main can reach the
 * NuGet key, and the key is not stored where any other workflow could read it.
 */
export function checkSettings({ environment, branches, keyOutside }) {
  const errors = [];
  const reviewers = environment?.protection_rules?.find(r => r.type === 'required_reviewers')?.reviewers || [];
  if (!environment) errors.push('The environment "release" does not exist');
  else {
    if (!reviewers.length) errors.push('The environment "release" has no required reviewers');
    // Anything but a clear "no", a missing answer too, counts as "yes"
    if (environment.can_admins_bypass !== false) errors.push('Administrators can skip the approval in the environment "release"');
    const names = (branches?.branch_policies || []).map(b => `${b.type || 'branch'} ${b.name}`);
    if (!environment.deployment_branch_policy?.custom_branch_policies || names.join() !== 'branch main') {
      errors.push(`The environment "release" must allow the branch main and nothing else (now: ${names.join(', ') || 'no rule'})`);
    }
  }
  if (keyOutside) errors.push('NUGET_API_KEY is a repository secret; it must exist only in the environment "release"');
  if (errors.length) throw new Error(`${errors.join('\n')}\nSee .github/RELEASING.md`);
}

async function api(path) {
  const res = await fetch(`${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/${path}`, {
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub returned ${res.status} for ${path}`);
  return res.json();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values: opt } = parseArgs({ options: { tag: { type: 'string' }, commit: { type: 'string' } } });
    if (process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Start this workflow from the branch main');
    checkSettings({
      environment: await api('environments/release'),
      branches: await api('environments/release/deployment-branch-policies'),
      keyOutside: process.env.KEY_OUTSIDE !== 'false',
    });
    const { commit, version } = checkTag(opt.tag || '', { commit: opt.commit });
    console.log(`commit=${commit}\nversion=${version}`);
  } catch (e) {
    for (const line of e.message.split('\n')) console.error(`::error::${line}`);
    process.exit(1);
  }
}
