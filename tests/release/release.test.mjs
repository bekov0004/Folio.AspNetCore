import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { checkSettings, checkTag } from './gate.mjs';
import { compare, isListed } from './published.mjs';

const temp = [];
const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-release-test-')); temp.push(d); return d; };
after(() => temp.forEach(d => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })));

describe('the tag', () => {
  let cwd;
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const commit = (version, heading) => {
    fs.mkdirSync(path.join(cwd, 'src/Folio.AspNetCore'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'src/Folio.AspNetCore/Folio.AspNetCore.csproj'), `<Version>${version}</Version>\r\n`);
    fs.writeFileSync(path.join(cwd, 'CHANGELOG.md'), `# Changelog\r\n\r\n## [${version}] - ${heading}\r\n`);
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', version + heading);
    return git('rev-parse', 'HEAD');
  };
  before(() => {
    cwd = folder();
    git('init', '-q', '-b', 'main');
    commit('1.0.0', 'Unreleased'); git('tag', 'v1.0.0');
    commit('1.1.0', '2026-12-25'); git('tag', 'v1.1.0'); git('tag', 'v1.2.0'); git('tag', 'latest');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'tag', '-a', 'v1.1.0-annotated', '-m', 'x');
    commit('1.3.0', '2026-12-26');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    git('checkout', '-q', '-b', 'side');
    commit('2.0.0', '2026-12-27'); git('tag', 'v2.0.0');
  });

  test('on main, also when main has moved on', () => {
    assert.deepEqual(checkTag('v1.1.0', { cwd }), { commit: git('rev-parse', 'v1.1.0'), version: '1.1.0' });
  });
  test('on another branch is refused', () => assert.throws(() => checkTag('v2.0.0', { cwd }), /not in main/));
  test('of another version is refused', () => assert.throws(() => checkTag('v1.2.0', { cwd }), /does not match <Version>1\.1\.0/));
  test('without a date in the changelog is refused', () => assert.throws(() => checkTag('v1.0.0', { cwd }), /no dated section/));
  test('that does not exist is refused', () => assert.throws(() => checkTag('v9.9.9', { cwd }), /no tag/));
  test('that is not a version is refused', () => {
    for (const tag of ['latest', 'main', '', 'v1', 'v1.1.0; echo x', '--help', 'v1.1.0\nversion=2']) assert.throws(() => checkTag(tag, { cwd }), /not a version tag/);
  });
  test('moved after the checks is refused', () => {
    const checked = checkTag('v1.1.0', { cwd }).commit;
    git('tag', '-f', 'v1.1.0', 'origin/main');
    assert.throws(() => checkTag('v1.1.0', { cwd, commit: checked }), /was moved/);
    git('tag', '-f', 'v1.1.0', checked);
    assert.equal(checkTag('v1.1.0', { cwd, commit: checked }).commit, checked);
  });
});

describe('the GitHub settings', () => {
  const good = () => ({
    environment: {
      can_admins_bypass: false,
      protection_rules: [{ type: 'required_reviewers', reviewers: [{ type: 'User' }] }, { type: 'branch_policy' }],
      deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
    },
    branches: { branch_policies: [{ name: 'main', type: 'branch' }] },
    keyOutside: false,
  });
  const refuses = (change, message) => { const s = good(); change(s); assert.throws(() => checkSettings(s), message); };

  test('as documented are accepted', () => checkSettings(good()));
  test('without the environment are refused', () => refuses(s => { s.environment = null; }, /does not exist/));
  test('without a reviewer are refused', () => {
    refuses(s => { s.environment.protection_rules = []; }, /no required reviewers/);
    refuses(s => { s.environment.protection_rules[0].reviewers = []; }, /no required reviewers/);
  });
  test('that let administrators skip the approval are refused', () => refuses(s => { s.environment.can_admins_bypass = true; }, /skip the approval/));
  test('that let anything but main in are refused', () => {
    refuses(s => { s.environment.deployment_branch_policy = null; s.branches = null; }, /nothing else/);
    refuses(s => { s.branches.branch_policies.push({ name: 'v*', type: 'tag' }); }, /tag v\*/);
    refuses(s => { s.branches.branch_policies = [{ name: '*', type: 'branch' }]; }, /nothing else/);
    refuses(s => { s.branches.branch_policies = [{ name: 'main', type: 'tag' }]; }, /nothing else/);
  });
  test('with the key outside the environment are refused', () => refuses(s => { s.keyOutside = true; }, /repository secret/));
});

describe('the published package', () => {
  const feeds = {};
  before(() => {
    const pack = (name, id, version, text) => {
      const dir = folder();
      fs.writeFileSync(path.join(dir, 'a.txt'), text);
      fs.writeFileSync(path.join(dir, 'p.csproj'), `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>netstandard2.0</TargetFramework><PackageId>${id}</PackageId><Version>${version}</Version><Authors>t</Authors><IncludeBuildOutput>false</IncludeBuildOutput><NoWarn>NU5128</NoWarn></PropertyGroup><ItemGroup><None Include="a.txt" Pack="true" PackagePath="" /></ItemGroup></Project>`);
      execFileSync('dotnet', ['pack', '-o', 'feed', '-v', 'q'], { cwd: dir, stdio: 'pipe' });
      feeds[name] = { source: path.join(dir, 'feed'), file: path.join(dir, 'feed', `${id}.${version}.nupkg`) };
    };
    pack('checked', 'Folio.AspNetCore', '9.9.9', 'one');
    pack('other', 'Folio.AspNetCore', '9.9.9', 'two');
    pack('id', 'folio.aspnetcore', '9.9.9', 'one');
  });

  test('that is the checked one is accepted', () => compare(feeds.checked.file, '9.9.9', feeds.checked.source));
  test('with the same version and other content is refused', () => assert.rejects(compare(feeds.checked.file, '9.9.9', feeds.other.source), /contentHash: .* instead of/));
  test('with another package id is refused', () => assert.rejects(compare(feeds.id.file, '9.9.9', feeds.id.source), /^Error: The published package is not the checked one:\nid: folio\.aspnetcore instead of Folio\.AspNetCore$/));
  test('of another version is refused', () => assert.rejects(compare(feeds.checked.file, '9.9.8', feeds.checked.source), /could not download/));

  test('is only "missing" when the server says so', async () => {
    let status = 200;
    const server = http.createServer((_, res) => { res.statusCode = status; res.end('{"versions":["1.6.0"]}'); });
    await new Promise(done => server.listen(0, '127.0.0.1', done));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      assert.equal(await isListed('1.6.0', base), true);
      assert.equal(await isListed('1.6.1', base), false);
      status = 404; assert.equal(await isListed('1.6.1', base), false);
      status = 503; await assert.rejects(isListed('1.6.1', base), /503/);
    } finally { server.close(); }
  });
});

// The parts of the rules that live in the workflow file itself
describe('publish.yml', () => {
  const yml = fs.readFileSync(process.env.PUBLISH_YML || new URL('../../.github/workflows/publish.yml', import.meta.url), 'utf8').replace(/\r/g, '');
  const code = yml.replace(/^\s*#.*$/gm, '');
  const job = name => code.match(new RegExp(`^  ${name}:\\n((?:    .*\\n|\\n)+)`, 'm'))?.[1] || '';

  test('does not run the workflow file of a tag', () => {
    assert.match(code, /^on:\n  workflow_dispatch:/m);
    assert.doesNotMatch(code, /^  (push|create|release|workflow_run|pull_request_target):/m);
  });
  test('publishes only after every check and an approval', () => {
    assert.match(job('publish'), /needs: \[gate, verify\]/);
    assert.match(job('publish'), /environment: release/);
    assert.match(job('verify'), /needs: gate/);
    assert.doesNotMatch(code, /continue-on-error|if: (always|failure)/);
  });
  test('uses the key only in the approved job', () => {
    const uses = code.match(/secrets\.NUGET_API_KEY \}\}/g) || [];
    assert.equal(uses.length, 1);
    assert.match(job('publish'), /NUGET_API_KEY: \$\{\{ secrets\.NUGET_API_KEY \}\}/);
    assert.match(job('gate'), /KEY_OUTSIDE: \$\{\{ secrets\.NUGET_API_KEY != '' \}\}/);
  });
  test('never skips an existing version silently', () => {
    assert.doesNotMatch(code, /skip-duplicate/);
    assert.match(job('publish'), /published\.mjs[\s\S]*if: steps\.published\.outputs\.state == 'missing'\n\s+run: dotnet nuget push/);
    assert.match(job('confirm'), /published\.mjs .*--wait/);
  });
});
