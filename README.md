<!--
  One README for GitHub and nuget.org. nuget.org escapes raw HTML, so `dotnet pack` builds the package README from this file:
  it drops the github:start..github:end blocks and unwraps the nuget:start..nuget:end comments (see Folio.AspNetCore.csproj).
-->
<!-- github:start -->
<p align="center">
  <img alt="Folio logo" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/logo.png" width="128">
</p>

<h1 align="center">Folio.AspNetCore</h1>

<p align="center">
  An embeddable OpenAPI documentation and testing UI for ASP.NET Core, packaged as middleware:
  no separate infrastructure, no static hosting — just a NuGet package.
</p>

<p align="center">
  <a href="https://www.nuget.org/packages/Folio.AspNetCore"><img alt="NuGet version" src="https://img.shields.io/nuget/v/Folio.AspNetCore?color=e4641c"></a>
  <a href="https://www.nuget.org/packages/Folio.AspNetCore"><img alt="NuGet downloads" src="https://img.shields.io/nuget/dt/Folio.AspNetCore?color=e4641c"></a>
  <img alt=".NET 6 to 11" src="https://img.shields.io/badge/.NET-6%20%E2%80%93%2011-512bd4">
  <img alt="Works offline" src="https://img.shields.io/badge/works-offline-informational">
</p>

<p align="center">
  <img alt="Folio in action: opening an endpoint, filling the request body, sending it and switching the code language and theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/demo.gif">
</p>
<!-- github:end -->
<!-- nuget:start
![Folio.AspNetCore](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/banner.png)

An embeddable OpenAPI documentation and testing UI for ASP.NET Core, packaged as middleware:
no separate infrastructure, no static hosting — just a NuGet package.

[![NuGet version](https://img.shields.io/nuget/v/Folio.AspNetCore?color=e4641c)](https://www.nuget.org/packages/Folio.AspNetCore)
[![NuGet downloads](https://img.shields.io/nuget/dt/Folio.AspNetCore?color=e4641c)](https://www.nuget.org/packages/Folio.AspNetCore)
![.NET 6 to 11](https://img.shields.io/badge/.NET-6%20%E2%80%93%2011-512bd4)
![Works offline](https://img.shields.io/badge/works-offline-informational)

![Folio in action](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/demo.gif)
nuget:end -->

## What is it?

Folio turns your app's OpenAPI document into a clean documentation page that you can also
**use**: open an endpoint, fill in the fields, press Send and see the real response.

- **One line to add.** `app.UseFolio(...)` serves the whole UI from inside the package; nothing to host or build.
- **Any spec source.** Built-in `Microsoft.AspNetCore.OpenApi`, Swashbuckle, NSwag or a static file.
- **Try it out.** A type-aware request builder, real requests, generated code in cURL, C#, Go, JavaScript, Python and PowerShell.
- **Fits your app.** Environments, global headers, OpenAPI security schemes, role badges from your own `[Authorize(Roles = "...")]`.
- **Private by default.** Fully offline, no external requests; optional login gate or your own authorization policy.
- **Light and dark.** Both themes, on desktop and mobile.

## Screenshots

*Rendered from a sample e-commerce API spec — see [`docs/demo-openapi.json`](https://github.com/bekov0004/Folio.AspNetCore/blob/main/docs/demo-openapi.json). Each page is shown in the light theme on the left and the dark theme on the right; click a screenshot for the full size.*

<!-- github:start -->
<table>
  <tr>
    <th width="50%">Light</th>
    <th width="50%">Dark</th>
  </tr>
  <tr>
    <td><img alt="Home page with the getting-started guide and API groups, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/01-home.png"></td>
    <td><img alt="Home page with the getting-started guide and API groups, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/01-home-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Home</b>: getting-started guide and API groups</td>
  </tr>
  <tr>
    <td><img alt="A GET endpoint with its query parameters and headers, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/02-endpoint-get.png"></td>
    <td><img alt="A GET endpoint with its query parameters and headers, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/02-endpoint-get-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Endpoint</b>: parameters, headers and descriptions</td>
  </tr>
  <tr>
    <td><img alt="The JSON request body editor with validation, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/03-endpoint-post-body.png"></td>
    <td><img alt="The JSON request body editor with validation, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/03-endpoint-post-body-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Request body</b>: JSON editor with live validation, or a form</td>
  </tr>
  <tr>
    <td><img alt="A sent request with the generated cURL and the actual response, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/04-execute-response.png"></td>
    <td><img alt="A sent request with the generated cURL and the actual response, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/04-execute-response-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Send</b>: the real response and generated code</td>
  </tr>
  <tr>
    <td><img alt="The models browser showing the Product schema, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/05-schema-models.png"></td>
    <td><img alt="The models browser showing the Product schema, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/05-schema-models-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Models</b>: every schema, searchable</td>
  </tr>
  <tr>
    <td><img alt="The authorization dialog with Bearer and API key schemes, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/06-authorize.png"></td>
    <td><img alt="The authorization dialog with Bearer and API key schemes, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/06-authorize-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Authorization</b>: the spec's security schemes</td>
  </tr>
  <tr>
    <td><img alt="Searching endpoints for cart, light theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/07-search.png"></td>
    <td><img alt="Searching endpoints for cart, dark theme" src="https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/07-search-dark.png"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Search</b>: find any endpoint instantly</td>
  </tr>
</table>
<!-- github:end -->
<!-- nuget:start
| Light | Dark |
|:---:|:---:|
| ![Home, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/01-home.png) | ![Home, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/01-home-dark.png) |
| **Home**: getting-started guide and API groups | |
| ![Endpoint, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/02-endpoint-get.png) | ![Endpoint, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/02-endpoint-get-dark.png) |
| **Endpoint**: parameters, headers and descriptions | |
| ![Request body, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/03-endpoint-post-body.png) | ![Request body, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/03-endpoint-post-body-dark.png) |
| **Request body**: JSON editor with live validation, or a form | |
| ![Send, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/04-execute-response.png) | ![Send, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/04-execute-response-dark.png) |
| **Send**: the real response and generated code | |
| ![Models, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/05-schema-models.png) | ![Models, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/05-schema-models-dark.png) |
| **Models**: every schema, searchable | |
| ![Authorization, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/06-authorize.png) | ![Authorization, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/06-authorize-dark.png) |
| **Authorization**: the spec's security schemes | |
| ![Search, light theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/07-search.png) | ![Search, dark theme](https://raw.githubusercontent.com/bekov0004/Folio.AspNetCore/main/docs/screenshots/07-search-dark.png) |
| **Search**: find any endpoint instantly | |
nuget:end -->

## Installation

```bash
dotnet add package Folio.AspNetCore
```

See [CHANGELOG.md](https://github.com/bekov0004/Folio.AspNetCore/blob/main/CHANGELOG.md) for release history, and the
[Wiki](https://github.com/bekov0004/Folio.AspNetCore/wiki) for full docs
(getting started, authorization, FAQ).

## Usage

The package doesn't care how you generate your OpenAPI document — it just
renders whatever you point it at via `SpecUrl`. Any source works: the
built-in `Microsoft.AspNetCore.OpenApi`, Swashbuckle, NSwag, or a static
file.

### With built-in Microsoft.AspNetCore.OpenApi (.NET 9+)

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();

var app = builder.Build();

app.MapOpenApi(); // publishes /openapi/v1.json

app.UseFolio(options =>
{
    options.RoutePrefix = "docs";           // UI will be at /docs
    options.SpecUrl     = "/openapi/v1.json";
    options.Title       = "My API";          // optional
});

app.Run();
```

### With Swashbuckle

```csharp
builder.Services.AddSwaggerGen();
// ...
app.UseSwagger(); // publishes /swagger/v1/swagger.json

app.UseFolio(options =>
{
    options.SpecUrl = "/swagger/v1/swagger.json";
});
```

Open `/docs` (or your configured `RoutePrefix`) — you'll see the endpoint
list, model schemas, a type-aware request builder, in-browser request
execution with generated cURL, environment support, and authorization
against the spec's security schemes (`apiKey`, HTTP Bearer/Basic).

## Options (`FolioOptions`)

| Property             | Default               | Description                                                            |
|----------------------|------------------------|--------------------------------------------------------------------------|
| `RoutePrefix`        | `"folio"`             | Path the UI is served under (no leading/trailing slashes).              |
| `SpecUrl`            | `"/openapi/v1.json"`  | URL of the OpenAPI document — required for a real project.              |
| `Title`              | `null`                | Page/header title. Falls back to the spec's `info.title` if not set.    |
| `AuthorizationPolicy`| `null`                | Name of an ASP.NET Core authorization policy the UI is gated behind. See [Authorization](#authorization). |
| `LogoutUrl`          | `null`                | Shows a "Log out" button in the header, pointing here. Hidden if unset. |
| `ShowTryItOut`       | `true`                | Shows the "Send request" button that executes real requests against your API. |
| `ShowRoles`          | `true`                | Shows the role badges/popover read from your endpoints' own `[Authorize(Roles = "...")]`. Only a label: your app decides who gets in. When `false`, the `api/roles` address under the Folio path is turned off too. |
| `ShowCodeGenerator`  | `true`                | Shows the multi-language code generator (cURL/JS/Python/C#/Go/PowerShell) in the request panel. |
| `ShowSchema`         | `true`                | Shows the Schema button for viewing a model's JSON schema. |
| `ShowHome`           | `true`                | Shows the "Home" button (returns to the welcome screen). |
| `ShowEnvironmentSwitcher` | `true`            | Shows the environment/base-URL switcher (add/edit environments, import servers from the spec). |
| `ShowGlobalHeaders`  | `true`                | Shows the "Global headers" button (headers sent with every request). |
| `ShowAuthorize`      | `true`                | Shows the OpenAPI security scheme "Authorization" button, when the spec declares one. |
| `ShowExamples`       | `true`                | Shows "Save example" / "My examples". |
| `ShowShare`          | `true`                | Shows the "Copy endpoint link" button. |

Set any of these directly in code:

```csharp
app.UseFolio(options =>
{
    options.SpecUrl = "/openapi/v1.json";
    options.ShowTryItOut = false;
});
```

Or bind them from `appsettings.json` (or any other `IConfiguration` source) — Folio never reads configuration on its own, so this only happens if you call it explicitly, the same way Serilog's `ReadFrom.Configuration(...)` works:

```json
{
  "Folio": {
    "ShowTryItOut": false,
    "ShowCodeGenerator": false
  }
}
```

```csharp
app.UseFolio((context, options) =>
{
    options.SpecUrl = "/openapi/v1.json";
    options.ReadFrom.Configuration(context.Configuration, "Folio");
});
```

## Authorization

By default the UI is open to anyone who can reach the route. Two ways to gate it:

**You already have auth in your app** (cookie, JWT bearer, ASP.NET Core
Identity, an external provider, ...) — point `AuthorizationPolicy` at a
policy name and Folio integrates with it the same way a normal
`[Authorize]` endpoint would:

```csharp
builder.Services.AddAuthorization(options =>
    options.AddPolicy("FolioAccess", policy => policy.RequireAuthenticatedUser()));

app.UseAuthentication();
app.UseAuthorization();

app.UseFolio(options =>
{
    options.SpecUrl = "/openapi/v1.json";
    options.AuthorizationPolicy = "FolioAccess";
    options.LogoutUrl = "/account/logout"; // wherever your app signs out
});
```

> **Note:** this only gates the Folio UI itself — it doesn't protect the
> underlying OpenAPI document or your actual API endpoints. Protect those
> the same way you'd protect any other endpoint.

**You have no auth system yet** and just want to put a login in front of
the docs — `AddFolioAuth`/`UseFolioAuth` is a self-contained alternative:
give it a list of users and it handles cookie issuance, a login page
(styled to match Folio's own design), and the login/logout routes,
wiring itself into `UseFolio(...)` automatically:

```csharp
builder.Services.AddFolioAuth(options =>
{
    options.Users = builder.Configuration.GetSection("Users").Get<List<FolioUser>>() ?? [];
});

var app = builder.Build();

app.UseFolioAuth();
app.UseFolio(options => options.SpecUrl = "/openapi/v1.json");
```

```json
// appsettings.json
{
  "Users": [
    { "Username": "admin", "Password": "correct-horse-battery-staple" }
  ]
}
```

## Content Security Policy

Folio escapes the text it takes from an OpenAPI document. As a second barrier, its page is sent with this policy:

```
script-src 'self' 'sha256-...'; object-src 'none'; base-uri 'self'
```

It allows script files from your app's own address and one inline script, Folio's configuration (the hash). Other inline scripts, event handler attributes and scripts from other sites are blocked. Styles, images and the servers that "Try it out" can call are not limited. The policy covers the Folio page only, not the rest of your app.

If your app does not set a policy, there is nothing to do. If it does, a policy already present on the response is kept and Folio does not add its own. A strict one such as `script-src 'self'` stops Folio from starting, because it blocks the inline configuration script; one that limits styles, such as `default-src 'self'`, also breaks the layout. Leave Folio's path out of your policy, and Folio's own applies there:

```csharp
app.UseWhen(
    context => !context.Request.Path.StartsWithSegments("/folio"),
    branch => branch.Use((context, next) =>
    {
        context.Response.Headers["Content-Security-Policy"] = "default-src 'self'";
        return next(context);
    }));

app.UseFolio();
```

- The login page (`/folio/login`) is sent without a policy of its own. It contains no scripts, but it has an inline style and inline images: under `default-src 'self'` it works, unstyled. With the setup above, which leaves out everything under `/folio`, it has no policy at all.
- Do not add `'unsafe-inline'` to `script-src` for Folio: it removes this protection.
- A policy added by a reverse proxy (nginx, a CDN) applies on top of Folio's, so exclude the path there too.
- Scripts that your app or a proxy inserts into the Folio page are blocked if they are inline or come from another site.

## How it works

The UI (HTML/CSS/JS) is embedded into the package assembly as embedded
resources, under names that do not depend on the system the package was
built on, and served through the standard `StaticFileMiddleware` — with proper `ETag`/`Last-Modified`/
conditional requests, not hand-rolled file serving. `index.html` is served
by a small dedicated handler that injects configuration (`SpecUrl`, `Title`)
into a `<script>` tag on the fly before the rest of the scripts load — the
UI itself hardcodes nothing and works with whatever OpenAPI document you
point it at.

The package's static assets live in this repo under [`assets/ui/`](https://github.com/bekov0004/Folio.AspNetCore/tree/main/assets/ui)
so everything embedded in the published package is visible right here —
nothing is pulled in from an external source at build time.

## Requirements

- ASP.NET Core on .NET 6, 7, 8, 9, 10 or 11.
- OpenAPI 3.0, 3.1 and 3.2 documents (ASP.NET Core 10 writes 3.1, ASP.NET Core 11 writes 3.2).
- No internet connection required at all: fonts, Tailwind CSS, marked.js,
  DOMPurify, and flatpickr are all bundled locally and embedded into the package
  assembly along with the rest of the UI. Folio itself requests nothing from
  other sites, at build time or in the user's browser. Images linked in your
  API's descriptions are loaded from their own addresses, and "Try it out"
  calls the server you choose.
