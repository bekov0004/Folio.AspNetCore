# Tests

| Folder | What it checks | Run |
|---|---|---|
| `Folio.AspNetCore.Tests` | The middleware on every supported .NET version | `dotnet test tests/Folio.AspNetCore.Tests` |
| `package-smoke` | Installs the built `.nupkg` into a clean app per .NET version and runs it | `node tests/package-smoke/run.mjs --package <file.nupkg>` |
| `release` | The rules for publishing: tag, GitHub settings, published package | `cd tests/release && node --test` |
| `ui` | The UI from the package, in Chrome | see `ui/browser.mjs` |

`ui/hostile.mjs` contains script-injection strings on purpose: the security tests prove that they do nothing.

## Known defects

`ui/planned.test.mjs` holds tests that fail today. They run every time and CI lists them, but being marked
`todo` they do not fail the run. CI does fail when one starts to pass, so that its `todo` is removed.
All of them give the same result on 1.6.0: none is a regression in 1.6.1, and none is a limitation of the test.

| Test | Cause | Effect |
|---|---|---|
| C#: `DELETE` with a JSON body | With a body, the generator only knows `PUT` and `PATCH`; the rest become `PostAsync` | The copied code sends a `POST` |
| C#: `HEAD` | Without a body, everything except `DELETE` becomes `GetAsync` | The copied code sends a `GET` |
| Python: request without headers | The code passes `headers=headers` without defining it | The copied code stops with a `NameError` |
| 22 models that refer to each other | Each model is expanded again on every path that leads to it | The page freezes |
| Parameters declared on the path | Only the operation's own parameters are read | The parameter is missing |
| Parameter given as `$ref` | The reference is not resolved, and reading its missing name throws | The endpoint does not open |
| Request body given as `$ref` | The reference is not resolved | The body editor is missing |
| Saving a form as an example | The button looks for form fields by ids that the form no longer has | "No data to save" |
