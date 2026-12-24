// Installs a Folio .nupkg into a clean ASP.NET Core app outside the repository, publishes it and runs it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    let out = '';
    const p = spawn(cmd, args, { cwd, env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' } });
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { out += d; });
    p.on('error', reject);
    p.on('close', code => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}\n${out}`))));
  });
}

export function packageVersion(nupkg) {
  const m = path.basename(nupkg).match(/^Folio\.AspNetCore\.(\d.*)\.nupkg$/i);
  if (!m) throw new Error(`Not a Folio package: ${nupkg}`);
  return m[1];
}

/** source: { nupkg } for a local file, or { version } for nuget.org. Returns the folder with one published app per target. */
export async function publishApps(source, tfms, { workDir, pinSdk = true } = {}) {
  const root = workDir ? path.resolve(workDir) : fs.mkdtempSync(path.join(os.tmpdir(), 'folio-smoke-'));
  fs.mkdirSync(root, { recursive: true });
  const version = source.nupkg ? packageVersion(source.nupkg) : source.version;

  if (source.nupkg) {
    fs.mkdirSync(path.join(root, 'feed'), { recursive: true });
    fs.copyFileSync(source.nupkg, path.join(root, 'feed', path.basename(source.nupkg)));
  }
  // Folio may only come from the source under test, never from another feed with the same version
  fs.writeFileSync(path.join(root, 'nuget.config'), `<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <clear />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />
    ${source.nupkg ? '<add key="under-test" value="./feed" />' : ''}
  </packageSources>
  <packageSourceMapping>
    <packageSource key="nuget.org"><package pattern="*" />${source.nupkg ? '' : '<package pattern="Folio.*" />'}</packageSource>
    ${source.nupkg ? '<packageSource key="under-test"><package pattern="Folio.*" /></packageSource>' : ''}
  </packageSourceMapping>
</configuration>
`);

  const publishOne = async tfm => {
    const dir = path.join(root, tfm);
    fs.cpSync(path.join(here, 'app'), dir, { recursive: true });
    fs.cpSync(path.join(here, '..', 'specs'), path.join(dir, 'specs'), { recursive: true });
    if (pinSdk) {
      const major = tfm.match(/net(\d+)/)[1];
      fs.writeFileSync(path.join(dir, 'global.json'), JSON.stringify({ sdk: { version: `${major}.0.100`, rollForward: 'latestFeature' } }));
    }
    // RestorePackagesPath: an empty package cache, so a stale copy of the same version cannot be picked up
    fs.writeFileSync(path.join(dir, 'App.csproj'), `<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup>
    <TargetFramework>${tfm}</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <UseAppHost>false</UseAppHost>
    <CheckEolTargetFramework>false</CheckEolTargetFramework>
    <RestorePackagesPath>../packages</RestorePackagesPath>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Folio.AspNetCore" Version="[${version}]" />
    <Content Update="specs/*.json" CopyToPublishDirectory="PreserveNewest" CopyToOutputDirectory="PreserveNewest" />
  </ItemGroup>
</Project>
`);
    await run('dotnet', ['publish', '-c', 'Release', '-o', 'out', '-v', 'q'], dir);
    const used = fs.readdirSync(path.join(root, 'packages', 'folio.aspnetcore'));
    if (used.join() !== version) throw new Error(`Restored Folio ${used} instead of ${version}`);
    return path.join(dir, 'out', 'App.dll');
  };

  const dlls = {};
  const queue = [...tfms];
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
    for (let tfm; (tfm = queue.shift());) dlls[tfm] = await publishOne(tfm).catch(e => e);
  }));
  return { root, dlls };
}

/** Starts a published app on a free port. Fails with the app's own output when it does not come up. */
export function startApp(dll, args = [], { timeout = 30000, port = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('dotnet', [dll, ...args, '--urls', `http://127.0.0.1:${port}`], {
      cwd: path.dirname(dll), env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Production' },
    });
    let out = '';
    const timer = setTimeout(() => { p.kill(); reject(new Error(`The app did not start in ${timeout / 1000} s\n${out}`)); }, timeout);
    const onData = d => {
      out += d;
      const m = out.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ url: m[1], stop: () => new Promise(r => { if (p.exitCode !== null) return r(); p.once('close', r); p.kill(); }) });
      }
    };
    p.stdout.on('data', onData);
    p.stderr.on('data', onData);
    p.on('close', code => { clearTimeout(timer); reject(new Error(`The app stopped with code ${code}\n${out.slice(0, 1500)}`)); });
  });
}
