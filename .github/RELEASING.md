# Releasing

## Settings, once

Publishing refuses to start until all of these are in place.

1. **Settings > Environments > New environment**: `release`.
2. In it, **Required reviewers**: add yourself and save. Leave **Prevent self-review** off if you are the only maintainer.
3. In it, **Deployment branches and tags > Selected branches and tags**: add one rule, **Branch** `main`, and no tag rule.
4. In it, turn off **Allow administrators to bypass configured protection rules**.
5. In it, **Environment secrets > Add**: `NUGET_API_KEY`. A new key from nuget.org is best: push only, for `Folio.AspNetCore` only.
6. **Settings > Secrets and variables > Actions > Repository secrets**: delete `NUGET_API_KEY`, and revoke the old key on nuget.org.

Recommended: **Settings > Rules > Rulesets**, one for the branch `main` (require a pull request and the CI checks, block force pushes) and one for the tags `v*` (block updates and deletions).

## Each release

1. On `main`, the project has the new `<Version>` and `CHANGELOG.md` has its section with a date.
2. Tag that commit: `git tag v1.6.1 && git push origin v1.6.1`. This does not publish anything.
3. **Actions > Publish to NuGet > Run workflow**, branch `main`, and enter the tag.
4. When the checks have passed, open the run, compare the commit and the version, and choose **Review deployments > Approve**. Refuse, or leave it for 30 days, and nothing is published.

A version on nuget.org cannot be replaced. If the run fails after the push, use **Re-run failed jobs**: it goes on only when the published package has exactly the checked content.
