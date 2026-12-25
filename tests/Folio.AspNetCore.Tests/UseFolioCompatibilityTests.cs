using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Folio.AspNetCore.Tests;

/// <summary>
/// The behaviour existing apps rely on. These tests were written against 1.6.0 and must keep
/// passing unchanged when the internals change or MapFolio() is added.
/// </summary>
public class UseFolioCompatibilityTests
{
    private static async Task<JsonElement> ConfigOf(HttpResponseMessage response)
    {
        var html = await response.Content.ReadAsStringAsync();
        const string start = "window.__SPECTRA_CONFIG__ = ";
        var from = html.IndexOf(start, StringComparison.Ordinal) + start.Length;
        return JsonDocument.Parse(html[from..html.IndexOf(";</script>", from, StringComparison.Ordinal)]).RootElement;
    }

    [Fact]
    public async Task UseFolio_without_arguments_serves_the_ui_under_folio()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());

        var response = await app.GetAsync("/folio/");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html; charset=utf-8", response.Content.Headers.ContentType!.ToString());
        Assert.Contains("no-store", response.Headers.GetValues("Cache-Control").Single());
        var config = await ConfigOf(response);
        Assert.Equal("/openapi/v1.json", config.GetProperty("specUrl").GetString());
        Assert.True(config.GetProperty("showTryItOut").GetBoolean());
    }

    [Theory]
    [InlineData("/folio", "/folio/")]
    [InlineData("/folio?x=1", "/folio/?x=1")]
    public async Task The_prefix_without_a_slash_redirects(string url, string expected)
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());

        var response = await app.GetAsync(url);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal(expected, response.Headers.Location!.ToString());
    }

    [Theory]
    [InlineData("docs")]
    [InlineData("/docs/")]
    [InlineData("internal/docs")]
    public async Task RoutePrefix_moves_the_ui(string prefix)
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio(o => o.RoutePrefix = prefix));

        Assert.Equal(HttpStatusCode.OK, (await app.GetAsync($"/{prefix.Trim('/')}/")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.GetAsync($"/{prefix.Trim('/')}/js/app.js")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await app.GetAsync("/folio/")).StatusCode);
    }

    [Fact]
    public async Task Every_ui_file_is_served_unchanged()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());
        var types = new Dictionary<string, string>
        {
            [".js"] = "javascript", [".css"] = "text/css", [".woff2"] = "font/woff2", [".png"] = "image/png", [".html"] = "text/html",
        };
        var root = TestApp.UiFolder();
        var files = Directory.GetFiles(root, "*", SearchOption.AllDirectories);
        Assert.True(files.Length > 40, $"Only {files.Length} UI files found in {root}");

        foreach (var file in files)
        {
            var url = "/folio/" + Path.GetRelativePath(root, file).Replace('\\', '/');
            var response = await app.GetAsync(url);

            Assert.True(response.StatusCode == HttpStatusCode.OK, $"{url} returned {(int)response.StatusCode}");
            Assert.Contains(types[Path.GetExtension(file)], response.Content.Headers.ContentType!.ToString());
            if (Path.GetFileName(file) != "index.html")
            {
                var served = await response.Content.ReadAsByteArrayAsync();
                Assert.True(File.ReadAllBytes(file).SequenceEqual(served), $"{url} differs from the source file");
            }
        }
    }

    [Fact]
    public async Task Assets_support_conditional_requests_and_ignore_case()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());
        var first = await app.GetAsync("/folio/js/app.js");
        Assert.NotNull(first.Headers.ETag);

        var request = new HttpRequestMessage(HttpMethod.Get, "/folio/js/app.js");
        request.Headers.IfNoneMatch.Add(first.Headers.ETag!);
        Assert.Equal(HttpStatusCode.NotModified, (await app.Client.SendAsync(request)).StatusCode);

        var head = await app.Client.SendAsync(new HttpRequestMessage(HttpMethod.Head, "/folio/js/app.js"));
        Assert.Equal(HttpStatusCode.OK, head.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.GetAsync("/folio/JS/App.js")).StatusCode);
    }

    [Theory]
    [InlineData("/folio/js/missing.js")]
    [InlineData("/folio/js")]
    [InlineData("/folio/../secret")]
    [InlineData("/folios/")]
    [InlineData("/")]
    public async Task Everything_else_is_left_to_the_app(string url)
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio());
        Assert.Equal(HttpStatusCode.NotFound, (await app.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task Options_reach_the_page()
    {
        await using var app = await TestApp.StartAsync(a => a.UseFolio(o =>
        {
            o.SpecUrl = "/swagger/v1/swagger.json";
            o.Title = "</script><b>Shop";
            o.LogoutUrl = "/bye";
            o.ShowTryItOut = o.ShowRoles = o.ShowCodeGenerator = o.ShowSchema = o.ShowHome = false;
            o.ShowEnvironmentSwitcher = o.ShowGlobalHeaders = o.ShowAuthorize = o.ShowExamples = o.ShowShare = false;
        }));

        var config = await ConfigOf(await app.GetAsync("/folio/index.html"));

        Assert.Equal("/swagger/v1/swagger.json", config.GetProperty("specUrl").GetString());
        Assert.Equal("</script><b>Shop", config.GetProperty("title").GetString());
        Assert.Equal("/bye", config.GetProperty("logoutUrl").GetString());
        var flags = config.EnumerateObject().Where(p => p.Name.StartsWith("show", StringComparison.Ordinal)).ToList();
        Assert.Equal(10, flags.Count);
        Assert.All(flags, flag => Assert.False(flag.Value.GetBoolean()));
    }

    [Fact]
    public async Task Options_can_be_read_from_configuration()
    {
        await using var app = await TestApp.StartAsync(
            a => a.UseFolio((context, o) =>
            {
                Assert.NotNull(context.Environment);
                o.ReadFrom.Configuration(context.Configuration);
            }),
            b => b.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Folio:RoutePrefix"] = "api-docs", ["Folio:Title"] = "From settings", ["Folio:ShowShare"] = "false",
            }!));

        var config = await ConfigOf(await app.GetAsync("/api-docs/"));

        Assert.Equal("From settings", config.GetProperty("title").GetString());
        Assert.False(config.GetProperty("showShare").GetBoolean());
    }

    [Fact]
    public async Task An_empty_SpecUrl_is_rejected() =>
        await Assert.ThrowsAsync<ArgumentException>(() => TestApp.StartAsync(a => a.UseFolio(o => o.SpecUrl = " ")));

    [Fact]
    public async Task The_middleware_can_still_be_added_directly()
    {
        await using var app = await TestApp.StartAsync(a => a.UseMiddleware<FolioMiddleware>(new FolioOptions { RoutePrefix = "direct" }));
        Assert.Equal(HttpStatusCode.OK, (await app.GetAsync("/direct/")).StatusCode);
    }

    [Fact]
    public async Task Two_mounts_and_a_fallback_live_in_one_app()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseFolio(o => { o.RoutePrefix = "public"; o.Title = "Public"; });
            a.UseFolio(o => { o.RoutePrefix = "admin"; o.Title = "Admin"; });
            a.MapGet("/hello", () => "hi");
            a.MapFallback(() => "SPA");
        });

        Assert.Equal("Public", (await ConfigOf(await app.GetAsync("/public/"))).GetProperty("title").GetString());
        Assert.Equal("Admin", (await ConfigOf(await app.GetAsync("/admin/"))).GetProperty("title").GetString());
        Assert.Contains("SPECTRA_CONFIG", await (await app.GetAsync("/admin/js/app.js")).Content.ReadAsStringAsync());
        Assert.Equal("hi", await (await app.GetAsync("/hello")).Content.ReadAsStringAsync());
        Assert.Equal("SPA", await (await app.GetAsync("/anything")).Content.ReadAsStringAsync());
    }

    private static void AddHostAuth(WebApplicationBuilder b)
    {
        b.Services.AddAuthentication(HeaderAuthHandler.Scheme_)
            .AddScheme<AuthenticationSchemeOptions, HeaderAuthHandler>(HeaderAuthHandler.Scheme_, null);
        b.Services.AddAuthorization(o => o.AddPolicy("Docs", p => p.RequireRole("Admin")));
    }

    [Fact]
    public async Task AuthorizationPolicy_uses_the_apps_own_authentication()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseAuthentication();
            a.UseAuthorization();
            a.UseFolio(o => o.AuthorizationPolicy = "Docs");
        }, AddHostAuth);

        foreach (var url in new[] { "/folio/", "/folio/js/app.js", "/folio/api/roles" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await app.GetAsync(url)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await app.GetAsync(url, user: "bob:Guest")).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await app.GetAsync(url, user: "ann:Admin")).StatusCode);
        }
    }

    private static FormUrlEncodedContent Login(string pass, string? returnUrl = null)
    {
        var fields = new Dictionary<string, string> { ["user"] = "admin", ["pass"] = pass };
        if (returnUrl is not null) fields["ReturnUrl"] = returnUrl;
        return new FormUrlEncodedContent(fields);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Folio_login_works_in_either_order(bool authFirst)
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            if (authFirst) { a.UseFolioAuth(); a.UseFolio(); }
            else { a.UseFolio(); a.UseFolioAuth(); }
        }, b => b.Services.AddFolioAuth(o => o.Users.Add(new FolioUser("admin", "s3cret"))));

        var page = await app.GetAsync("/folio/", accept: "text/html");
        Assert.Equal(HttpStatusCode.Redirect, page.StatusCode);
        Assert.Contains("/folio/login?ReturnUrl=%2Ffolio%2F", page.Headers.Location!.ToString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.GetAsync("/folio/js/app.js")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.GetAsync("/folio/login")).StatusCode);

        var wrong = await app.Client.PostAsync("/folio/login", Login("nope"));
        Assert.Equal(HttpStatusCode.OK, wrong.StatusCode);
        Assert.False(wrong.Headers.Contains("Set-Cookie"));

        var evil = await app.Client.PostAsync("/folio/login", Login("s3cret", "//evil.example/x"));
        Assert.Equal("/", evil.Headers.Location!.ToString());

        var ok = await app.Client.PostAsync("/folio/login", Login("s3cret", "/folio/"));
        Assert.Equal("/folio/", ok.Headers.Location!.ToString());
        var cookie = ok.Headers.GetValues("Set-Cookie").Single().Split(';')[0];

        var signedIn = await app.GetAsync("/folio/", cookie: cookie);
        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        Assert.Equal("/folio/logout", (await ConfigOf(signedIn)).GetProperty("logoutUrl").GetString());

        var logout = await app.GetAsync("/folio/logout", cookie: cookie);
        Assert.Equal("/folio/login", logout.Headers.Location!.ToString());
    }

    [Fact]
    public async Task Folio_login_does_not_take_over_the_apps_authentication()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseFolioAuth();
            a.UseFolio();
            a.MapGet("/me", (HttpContext c) => c.User.Identity!.Name).RequireAuthorization();
        }, b =>
        {
            AddHostAuth(b);
            b.Services.AddFolioAuth(o => o.Users.Add(new FolioUser("admin", "s3cret")));
        });

        Assert.Equal("ann", await (await app.GetAsync("/me", user: "ann")).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.GetAsync("/me", accept: "text/html")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.GetAsync("/folio/", user: "ann")).StatusCode);
    }

    [Fact]
    public async Task Roles_of_documented_endpoints_are_listed()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseAuthentication();
            a.UseAuthorization();
            a.UseFolio();
            a.MapGet("/orders/{id:int}", (int id) => id).RequireAuthorization(new AuthorizeAttribute { Roles = "Admin, Manager" });
            a.MapGet("/open", () => "ok");
        }, AddHostAuth);

        var json = JsonDocument.Parse(await (await app.GetAsync("/folio/api/roles")).Content.ReadAsStringAsync()).RootElement;

        Assert.Equal(new[] { "Admin", "Manager" }, json.GetProperty("GET /orders/{id}").EnumerateArray().Select(r => r.GetString()));
        Assert.Single(json.EnumerateObject());
    }
}
