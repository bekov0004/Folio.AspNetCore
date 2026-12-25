# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.6.1] - Unreleased

### Fixed
- Versions 1.5.0 and 1.6.0 stopped the app at startup with `Invalid path: 'wwwroot'`. The names of the embedded UI files depended on the operating system the package was built on; they are now the same everywhere

### Security
- Text from an OpenAPI document (descriptions, field names, types, formats, enum values, HTTP methods, parameter names) could add HTML to the page and run a script. Everything is now escaped, and Markdown is cleaned with DOMPurify instead of Folio's own filter
- The Folio page is sent with a `Content-Security-Policy`. It allows script files from your app's own address and Folio's inline configuration, and blocks other inline scripts and scripts from other sites. A policy already set by the app is kept; see "Content Security Policy" in the README if your app has a strict one
- A response saved in the browser by an earlier version is cleaned before it is shown again
- `api/roles`, which feeds the role badges, only lists endpoints of the document that the page shows. Left out are endpoints that ASP.NET Core does not describe (`ExcludeFromDescription()`, `[ApiExplorerSettings(IgnoreApi = true)]`, plain `RequestDelegate` handlers) and endpoints of another group (`WithGroupName`, `GroupName`). Access to your API does not change
- `ShowRoles = false` now also turns off `api/roles`. Before, it only hid the badges, and the address still returned routes and role names. If you read `api/roles` yourself, keep `ShowRoles` on

### Changed
- Script and style URLs carry a build id, so a browser does not keep using the previous version's files after an update
- Role badges follow what ASP.NET Core describes: a controller without `[ApiController]` needs `[ApiExplorerSettings(IgnoreApi = false)]` to be described and to have a badge. Endpoints in a group have one when `SpecUrl` names that group, as in `/openapi/v1.json` or `/swagger/v1/swagger.json`
- Raw HTML in field descriptions is shown as text, for example `List<string>`
- The package no longer depends on `Microsoft.Extensions.FileProviders.Embedded`
- Every pull request and release now installs the real package into a clean app and runs it on every supported .NET version

---

## [1.6.0] - 2026-12-22

### Fixed
- Nested `multipart/form-data` bodies: a file inside an object or inside a list of objects (`IFormFile` in a nested model) was sent under its bare property name, so ASP.NET Core bound it as `null`. Fields are now sent with model-binding keys such as `cover.file` and `slides[0].file`
- Text, number and boolean fields of `multipart/form-data` and `application/x-www-form-urlencoded` bodies were left out of the request unless they had a default value
- Filled-in counters on object and list cards did not update in form (multipart / urlencoded) bodies

### Changed
- Nested objects in form bodies are sent as individual fields (`address.city=London`) instead of one JSON string (`address={"city":"London"}`), which is what ASP.NET Core `[FromForm]` binding expects
- The sample app has an endpoint with files in a nested object and in a list (`POST /api/products/{id}/gallery`)

---

## [1.5.0] - 2026-12-22

### Added
- .NET 10 and .NET 11 targets: the package now ships builds for net6.0, net7.0, net8.0, net9.0, net10.0 and net11.0
- OpenAPI 3.1 and 3.2 documents, as written by ASP.NET Core 10 and 11, are shown the same way as 3.0 ones
- A GitHub Actions workflow publishes the package to nuget.org when a `v*` tag is pushed (it does not run on ordinary pushes)

### Fixed
- Nullable objects written as `oneOf: [{ "type": "null" }, { "$ref": ... }]` (OpenAPI 3.1+) were shown as a plain `null` text field; they are edited as the referenced object again
- Keywords next to a `$ref` (allowed since OpenAPI 3.1), such as `default` and `example`, were ignored: a parameter like `sort` lost its default value

### Changed
- The sample app targets .NET 9, 10 and 11

---

## [1.4.2] - 2026-12-21

### Added
- The home page renders the whole API description (`info.description`) as Markdown: headings, emphasis, code, tables, lists, links and quotes. Long descriptions collapse behind a "Show more" toggle

### Fixed
- Headings inside endpoint descriptions were shown uppercase and underlined, like page headings
- Markdown from the spec is sanitized before it is shown: scripts, frames, event-handler attributes and `javascript:` links are removed
- Request body JSON ↔ Fields: a field cleared in Fields mode vanished from the JSON; it now stays (`""` for text, `null` for numbers, dates and the like). Untouched fields round-trip as they were: `""` and `null` are kept, missing keys are not added (booleans and enums no longer add `false` / their first value)
- Request body Fields: values containing quotes, `<`, `>` or `&` were cut off or garbled when switching to Fields
- The generated code (cURL, C#, …) did not update while editing in Fields mode or after Reset there
- "+ Add item" in an array of objects now starts from the schema's example, so the new item's JSON matches its fields

### Changed
- One README again: the nuget.org copy (`README.nuget.md`) is gone. `dotnet pack` builds the package README from `README.md`, swapping the HTML header and screenshot table (which nuget.org would show as text) for plain-Markdown versions

---

## [1.4.1] - 2026-12-21

### Changed
- The nuget.org README opens with a centered banner (logo and name); nuget.org has no way to center content otherwise

### Added
- MIT license (`LICENSE` file and package license metadata)

---

## [1.4.0] - 2026-12-21

### Added
- New design across the whole UI: app shell (header, sidebar, home page with a getting-started guide and API groups), request panel, form controls, JSON editor, schemas and models browser, examples, dialogs, environments, authorization and global headers
- Light and dark themes for every screen, with a neutral graphite/white accent; colour is kept for meaning (HTTP methods, status codes, roles)
- New leaf logo, favicons and NuGet package icon
- The sample API now covers every feature Folio renders

### Changed
- Login page (`AddFolioAuth`/`UseFolioAuth`) redesigned with the new logo; the logo and title sit above the sign-in card
- README rewritten with new screenshots (light and dark side by side) and a new demo GIF; the package ships a plain-Markdown copy so it renders on nuget.org

### Fixed
- API calls without a valid sign-in now get `401`/`403` instead of a redirect to the login page
- Role badges now match routes with constrained or catch-all parameters

### Removed
- The unused Syne font

---

## [1.3.0] - 2026-11-06

### Added
- Syntax highlighting for the generated code snippets (cURL/JS/Python/C#/Go/PowerShell) — comments, strings, numbers, keywords, object keys, function/method calls, and type names, via a small dependency-free tokenizer (`highlightCode()`) that reuses the existing JSON-highlighter color palette

### Fixed
- Horizontal page scroll had crept back in — `html`/`body` lost their `overflow-x: hidden` at some point (likely during the modular CSS split), letting header icon-button tooltips push a couple of stray pixels past the viewport edge. Restored on both `html` and `body`

---

## [1.2.0] - 2026-09-30

### Added
- Per-endpoint role display — shows which roles are required to access each endpoint, read directly from the host app's own `[Authorize(Roles=...)]`/`.RequireAuthorization(...)` metadata via `EndpointDataSource` (no OpenAPI spec changes or host-side configuration needed; nothing is invented, it's a live mirror of the real code). Shown as a badge in the sidebar (collapsing to "Role +N" on narrow panels, expanding to the full role list once there's room) and as a hover/focus popover on the endpoint detail page
- `FolioOptions.ShowTryItOut` / `ShowRoles` / `ShowCodeGenerator` / `ShowSchema` / `ShowHome` / `ShowEnvironmentSwitcher` / `ShowGlobalHeaders` / `ShowAuthorize` / `ShowExamples` / `ShowShare` — toggle individual UI elements on or off (all `true` by default, so existing configs are unaffected). Set them directly in code, or opt into binding them from `appsettings.json` (or any `IConfiguration` source) via the new `options.ReadFrom.Configuration(...)` — modeled after Serilog's `ReadFrom.Configuration(...)`, this only runs when called explicitly; Folio never reads configuration on its own
- `app.UseFolio((context, options) => {...})` overload — gives the configuration callback access to the app's `IConfiguration`/`IWebHostEnvironment` (needed for the `ReadFrom.Configuration(...)` call above). The existing single-argument `UseFolio(options => {...})` overload is unchanged

---

## [1.1.0] - 2026-09-13

### Added
- Multi-language code generation for the "Send request" panel — the previous cURL-only block is now a "Code" block with a language picker (the site's own custom select, styled to match the rest of the UI) covering cURL, JavaScript (fetch), Python (requests), C# (HttpClient), Go (net/http), and PowerShell (Invoke-RestMethod)
- The code snippet now shows before the request is ever sent, reflecting the current form state (params, headers, body) as you fill it in, not just after hitting Execute
- `FolioOptions.AuthorizationPolicy` — gate the Folio UI behind an ASP.NET Core authorization policy, integrating with whatever auth your app already has (cookie, JWT bearer, an external provider, ...) via the standard `IAuthorizationService`/challenge/forbid pipeline. Only protects the UI itself, not the underlying OpenAPI document or your API endpoints — see the XML docs for why and how to protect those separately
- `FolioOptions.LogoutUrl` — shows a "Log out" button in the header, pointing wherever you set it; hidden entirely when unset
- `AddFolioAuth()` / `UseFolioAuth()` — a self-contained, batteries-included alternative to the above for apps with no existing auth: give it a list of users (e.g. from configuration), and it handles cookie issuance, a branded login page matching Folio's own dark theme, and login/logout routes, then wires itself into `UseFolio(...)` automatically (no need to set `AuthorizationPolicy`/`LogoutUrl` by hand)

### Changed
- Response headers moved out of the colored response body box into their own neutral, collapsed-by-default section, so they no longer compete with the response body for attention
- Removed the redundant response-code badge next to the "Response" section title (the spec's documented code) — it sat right above the actual executed status once you hit Execute, showing what looked like two different "200"s at once
- Response block is now colored by status code family instead of a binary success/error split — 2xx green, 3xx blue, 4xx amber, 5xx (and network errors) red

### Fixed
- Response block had a large unexplained gap between the status line and the body — the container had `white-space: pre` intended for its `<pre>` content, but applied at the wrong level it also preserved the whitespace/newlines between the status row and the body in the template markup as visible blank space
- Response headers rendered as bare key/value pairs with no separator between them (e.g. `content-type` directly followed by `application/json...` with no colon), making long values hard to tell apart from the header name
- The endpoint panel's "Headers" section always rendered, even with zero headers configured — showing a bare "No headers" label with no way to act on it. It's now hidden entirely until there's something to show

---

## [1.0.4] - 2026-09-13

### Fixed
- Screenshots section on nuget.org rendering as literal HTML tag text instead of an image gallery — nuget.org's README renderer escapes raw HTML (unlike GitHub's), so the hand-written `<table>` markup never rendered; switched to plain Markdown pipe-tables with `![]()` images, which render identically on both platforms. This was meant to ship in 1.0.3 but that publish still had the pre-fix README baked in, so 1.0.3 was unlisted and this fix went out as 1.0.4 instead.

---

## [1.0.3] - 2026-09-13

### Changed
- UI assets (`index.html`, `css/`, `js/`, `fonts/`) are now vendored into this repo under `assets/ui/` instead of being embedded directly from the private prototype repo at build time — everything compiled into the package is now visible in this public repo

### Fixed
- Horizontal page scroll — `body` was missing `overflow-x: hidden`, so the sidebar resizer's `-8px` offset extended the document's scrollable width; also fixed the mobile environment dropdown using a `100vw`-based width anchored to a non-viewport parent, which could push it past the screen edge
- "Send request" button stuck in the mobile "More" overflow menu instead of taking over the Schema button's slot in the main panel row while an endpoint is open — a prior UI commit had accidentally moved the Schema button's bar anchor into the overflow container along with it

> **Note:** unlisted on nuget.org — the published package still had the pre-fix README with the broken screenshots table (see 1.0.4).

---

## [1.0.2] - 2026-08-10

### Fixed
- README screenshots not rendering on nuget.org — switched to absolute `raw.githubusercontent.com` URLs (nuget.org's readme renderer doesn't resolve relative paths)

---

## [1.0.1] - 2026-08-08

### Fixed
- Package description on nuget.org still referenced "an alternative to Swagger UI and Scalar" from the 1.0.0 publish

---

## [1.0.0] - 2026-08-08

### Added
- Initial release as `Folio.AspNetCore`
- `app.UseFolio(options => {...})` middleware embedding a fully offline OpenAPI documentation and testing UI
- Multi-target support: net6.0, net7.0, net8.0, net9.0
- `FolioOptions`: `RoutePrefix`, `SpecUrl`, `Title`
- Self-hosted fonts and vendored JS/CSS — zero CDN dependencies
