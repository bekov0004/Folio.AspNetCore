// Compares a package on nuget.org with the file that was checked:
//   node tests/release/published.mjs --package <file.nupkg> --version 1.6.1 [--wait <minutes>]
// Prints state=missing or state=same for $GITHUB_OUTPUT. Anything else is an error, including a
// published package that differs and a server that does not answer.
//
// nuget.org adds its signature to every package, so the SHA-256 of the file always changes.
// NuGet's contentHash is the SHA-512 of the package without that signature: the file as pushed.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';

const ID = 'Folio.AspNetCore';

/** Downloads one exact version with NuGet into an empty cache; returns what NuGet says about it. */
export async function download(version, source) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-published-'));
  try {
    fs.writeFileSync(path.join(root, 'nuget.config'), `<configuration>
  <packageSources><clear /><add key="published" value="${source}" /></packageSources>
</configuration>`);
    fs.writeFileSync(path.join(root, 'get.csproj'), `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup><TargetFramework>netstandard2.0</TargetFramework><DisableImplicitFrameworkReferences>true</DisableImplicitFrameworkReferences>
    <AutoReferenceNetStandardLibrary>false</AutoReferenceNetStandardLibrary><RestorePackagesPath>packages</RestorePackagesPath></PropertyGroup>
  <ItemGroup><PackageDownload Include="${ID}" Version="[${version}]" /></ItemGroup>
</Project>`);
    await promisify(execFile)('dotnet', ['restore', '--no-cache', '-v', 'q'], { cwd: root })
      .catch(e => { throw new Error(`NuGet could not download ${ID} ${version}\n${e.stdout}${e.stderr}`); });
    const dir = path.join(root, 'packages', ID.toLowerCase(), version.toLowerCase());
    const nuspec = fs.readFileSync(path.join(dir, `${ID.toLowerCase()}.nuspec`), 'utf8');
    return {
      id: nuspec.match(/<id>(.*?)<\/id>/)?.[1],
      version: nuspec.match(/<version>(.*?)<\/version>/)?.[1],
      contentHash: JSON.parse(fs.readFileSync(path.join(dir, '.nupkg.metadata'), 'utf8')).contentHash,
    };
  } finally { fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}

export async function compare(file, version, source = 'https://api.nuget.org/v3/index.json') {
  const published = await download(version, source);
  const expected = { id: ID, version, contentHash: createHash('sha512').update(fs.readFileSync(file)).digest('base64') };
  const wrong = Object.keys(expected).filter(k => published[k] !== expected[k]);
  if (wrong.length) throw new Error(`The published package is not the checked one:\n${wrong.map(k => `${k}: ${published[k]} instead of ${expected[k]}`).join('\n')}`);
}

/** Whether nuget.org lists the version. "Not found" is an answer; any other failure is an error. */
export async function isListed(version, base = 'https://api.nuget.org/v3-flatcontainer') {
  const res = await fetch(`${base}/${ID.toLowerCase()}/index.json`, { headers: { 'cache-control': 'no-cache' } });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`nuget.org returned ${res.status}`);
  return (await res.json()).versions.includes(version.toLowerCase());
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values: opt } = parseArgs({ options: { package: { type: 'string' }, version: { type: 'string' }, wait: { type: 'string' } } });
    let listed = await isListed(opt.version);
    for (const end = Date.now() + Number(opt.wait || 0) * 60000; !listed && Date.now() < end;) {
      await new Promise(r => setTimeout(r, 30000));
      listed = await isListed(opt.version);
    }
    if (!listed && opt.wait) throw new Error(`${opt.version} did not appear on nuget.org in ${opt.wait} minutes`);
    if (listed) await compare(opt.package, opt.version);
    console.log(`state=${listed ? 'same' : 'missing'}`);
  } catch (e) {
    for (const line of e.message.split('\n')) console.error(`::error::${line}`);
    process.exit(1);
  }
}
