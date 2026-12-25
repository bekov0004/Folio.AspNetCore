using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Xunit;

namespace Folio.AspNetCore.Tests;

/// <summary>What README.md and CHANGELOG.md say about security has to be what Folio does.</summary>
public class DocumentationTests
{
    private static string Read(string file) =>
        Regex.Replace(File.ReadAllText(Path.Combine(TestApp.UiFolder(), "..", "..", file)), "\\s+", " ");

    [Fact]
    public async Task The_readme_quotes_the_policy_that_is_sent()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());
        var policy = (await app.GetAsync("/folio/")).Headers.GetValues("Content-Security-Policy").Single();

        Assert.Contains(Regex.Replace(policy, "sha256-[^']+", "sha256-..."), Read("README.md"));
    }

    [Theory]
    [InlineData("README.md")]
    [InlineData("CHANGELOG.md")]
    public void The_policy_is_not_said_to_allow_only_Folios_scripts(string file)
    {
        // 'self' allows every script file on the app's own address
        Assert.DoesNotMatch("only allows Folio's", Read(file));
        Assert.Contains("script files from your app's own address", Read(file));
    }

    [Fact]
    public async Task The_readme_describes_the_login_page_as_it_is()
    {
        Assert.Contains("The login page (`/folio/login`) is sent without a policy of its own", Read("README.md"));

        static void Login(WebApplicationBuilder b) => b.Services.AddFolioAuth(o => o.Users.Add(new FolioUser("a", "b")));
        await using var plain = await TestApp.StartAsync(a => { a.UseFolioAuth(); a.UseFolio(); }, Login);
        var page = await plain.GetAsync("/folio/login");
        Assert.False(page.Headers.Contains("Content-Security-Policy"));
        var html = await page.Content.ReadAsStringAsync();
        Assert.DoesNotContain("<script", html);
        Assert.Contains("<style>", html);

        await using var strict = await TestApp.StartAsync(a =>
        {
            a.Use((context, next) => { context.Response.Headers["Content-Security-Policy"] = "default-src 'self'"; return next(context); });
            a.UseFolioAuth();
            a.UseFolio();
        }, Login);
        Assert.Equal("default-src 'self'", (await strict.GetAsync("/folio/login")).Headers.GetValues("Content-Security-Policy").Single());
    }

    [Fact]
    public void The_readme_names_no_removed_parts_and_no_false_promises()
    {
        var readme = Read("README.md");
        Assert.DoesNotContain("ManifestEmbeddedFileProvider", readme);
        Assert.DoesNotContain("zero external requests", readme);
        Assert.Contains("Images linked in your API's descriptions are loaded from their own addresses", readme);
    }
}
