using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Folio.AspNetCore.Tests;

/// <summary>Added in 1.6.1.</summary>
public class SecurityTests
{
    [Fact]
    public void Embedded_file_names_do_not_depend_on_the_build_machine()
    {
        var root = TestApp.UiFolder();
        var expected = Directory.GetFiles(root, "*", SearchOption.AllDirectories)
            .Select(f => "folio/" + Path.GetRelativePath(root, f).Replace('\\', '/'));

        Assert.Equal(
            expected.OrderBy(n => n, StringComparer.Ordinal),
            typeof(FolioOptions).Assembly.GetManifestResourceNames().OrderBy(n => n, StringComparer.Ordinal));
    }

    [Fact]
    public async Task The_page_only_runs_its_own_scripts()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio(o => o.Title = "Shop"));

        var response = await app.GetAsync("/folio/");
        var html = await response.Content.ReadAsStringAsync();
        var inline = Assert.Single(Regex.Matches(html, "<script>([\\s\\S]*?)</script>").Cast<Match>()).Groups[1].Value;
        var hash = Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(inline)));

        var policy = response.Headers.GetValues("Content-Security-Policy").Single();
        Assert.Contains($"script-src 'self' 'sha256-{hash}'", policy);
        Assert.DoesNotContain("unsafe", policy);
        Assert.DoesNotMatch("\\son[a-z]+=", html);
    }

    [Fact]
    public async Task A_policy_set_by_the_app_is_kept()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.Use((context, next) => { context.Response.Headers["Content-Security-Policy"] = "default-src 'self' 'unsafe-inline'"; return next(context); });
            a.UseFolio();
        });

        var policy = (await app.GetAsync("/folio/")).Headers.GetValues("Content-Security-Policy").Single();
        Assert.Equal("default-src 'self' 'unsafe-inline'", policy);
    }

    /// <summary>The setup that README.md recommends to apps with a strict policy of their own.</summary>
    [Fact]
    public async Task An_app_can_leave_Folio_out_of_its_policy()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseWhen(
                context => !context.Request.Path.StartsWithSegments("/folio"),
                branch => branch.Use((context, next) => { context.Response.Headers["Content-Security-Policy"] = "default-src 'self'"; return next(context); }));
            a.UseFolio();
        });

        Assert.StartsWith("script-src 'self' 'sha256-", (await app.GetAsync("/folio/")).Headers.GetValues("Content-Security-Policy").Single());
        Assert.Equal("default-src 'self'", (await app.GetAsync("/other")).Headers.GetValues("Content-Security-Policy").Single());
    }

    [Fact]
    public async Task Scripts_and_styles_carry_the_build_so_an_update_replaces_cached_ones()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());
        var html = await (await app.GetAsync("/folio/")).Content.ReadAsStringAsync();
        var urls = Regex.Matches(html, "(?:src|href)=\"((?:js|css)/[^\"]+)\"").Select(m => m.Groups[1].Value).ToList();

        Assert.True(urls.Count > 20);
        Assert.Single(urls.Select(u => u.Split("?v=").ElementAtOrDefault(1)).Distinct());
        foreach (var url in urls)
        {
            Assert.Contains("?v=", url);
            Assert.True((await app.GetAsync("/folio/" + url)).IsSuccessStatusCode, url);
        }
    }

    [Fact]
    public async Task Roles_of_undocumented_endpoints_stay_private()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseAuthorization();
            a.UseFolio();
            a.MapGet("/visible", () => 1).RequireAuthorization(new AuthorizeAttribute { Roles = "Admin" });
            a.MapGet("/hidden/job", () => 1).RequireAuthorization(new AuthorizeAttribute { Roles = "SuperAdmin" }).ExcludeFromDescription();
            a.MapControllers();
        }, b =>
        {
            b.Services.AddAuthorization();
            b.Services.AddEndpointsApiExplorer();
            b.Services.AddControllers().AddApplicationPart(typeof(ShownController).Assembly);
        });

        var json = JsonDocument.Parse(await (await app.GetAsync("/folio/api/roles")).Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(
            new[] { "GET /controller/shown", "GET /visible" },
            json.EnumerateObject().Select(p => p.Name).OrderBy(n => n, StringComparer.Ordinal));
    }
}

[ApiController]
[Route("controller")]
public class ShownController : ControllerBase
{
    [HttpGet("shown"), Authorize(Roles = "Admin")]
    public int Shown() => 1;

    [HttpGet("hidden"), Authorize(Roles = "SuperAdmin"), ApiExplorerSettings(IgnoreApi = true)]
    public int Hidden() => 1;
}

[ApiController]
[Route("hidden-controller")]
[ApiExplorerSettings(IgnoreApi = true)]
public class HiddenController : ControllerBase
{
    [HttpGet, Authorize(Roles = "SuperAdmin")]
    public int Get() => 1;
}
