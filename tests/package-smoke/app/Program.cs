// A clean app that installs Folio from the .nupkg, the way a user does. The mode picks the setup.
using Folio.AspNetCore;

var mode = args.FirstOrDefault(a => !a.StartsWith("--")) ?? "default";
var builder = WebApplication.CreateBuilder(args);
if (mode == "login")
{
    builder.Services.AddFolioAuth(o => o.Users.Add(new FolioUser("tester", "test-only")));
}

var app = builder.Build();

// OpenAPI documents for the browser tests: /specs/petstore.json
app.MapGet("/specs/{name}", (string name) =>
{
    var file = Path.Combine(AppContext.BaseDirectory, "specs", Path.GetFileName(name));
    return File.Exists(file) ? Results.File(file, "application/json") : Results.NotFound();
});
app.MapPost("/echo", async (HttpRequest request) => Results.Text(await new StreamReader(request.Body).ReadToEndAsync(), "application/json"));

if (mode == "login")
{
    app.UseFolioAuth();
}

app.UseFolio(o =>
{
    o.Title = "Package check";
    o.SpecUrl = app.Configuration["spec"] ?? "/specs/petstore.json";
});

app.Run();
