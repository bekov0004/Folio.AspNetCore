using System.Net;
using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ApiExplorer;
using Microsoft.AspNetCore.Mvc.ApplicationParts;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Folio.AspNetCore.Tests;

/// <summary>
/// What <c>api/roles</c> tells the UI: the roles of the endpoints in the document it shows, and
/// nothing about any other endpoint. It is only a label; access is decided by the app itself.
/// </summary>
public class RoleMapTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ShowRoles_turns_api_roles_on_and_off(bool showRoles)
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseFolio(o => o.ShowRoles = showRoles);
            a.UseFolio(o => o.RoutePrefix = "other"); // keeps its own setting
            a.MapGet("/secured", () => "x").RequireAuthorization(new AuthorizeAttribute { Roles = "Admin" });
        }, b => { b.Services.AddAuthentication(); b.Services.AddAuthorization(); });

        var roles = await app.GetAsync("/folio/api/roles");
        const string expected = "{\"GET /secured\":[\"Admin\"]}";
        Assert.Equal(showRoles ? HttpStatusCode.OK : HttpStatusCode.NotFound, roles.StatusCode);
        Assert.Equal(showRoles ? expected : "", await roles.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await app.GetAsync("/folio/")).StatusCode);
        Assert.Equal(expected, await (await app.GetAsync("/other/api/roles")).Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Handlers_that_OpenAPI_cannot_describe_are_left_out()
    {
        await using var app = await StartAsync(a =>
        {
            a.MapGet("/described", () => 1).RequireAuthorization(Role("Admin"));
            a.MapGet("/raw/lambda", async (HttpContext c) => { await c.Response.WriteAsync("x"); }).RequireAuthorization(Role("Secret"));
            a.MapGet("/raw/delegate", (RequestDelegate)(c => c.Response.WriteAsync("x"))).RequireAuthorization(Role("Secret"));
            a.MapMethods("/raw/many", new[] { "PUT", "DELETE" }, c => c.Response.WriteAsync("x")).RequireAuthorization(Role("Secret"));
        });

        Assert.Equal(new[] { "GET /described" }, await RolesAsync(app));
    }

    [Theory]
    [InlineData("/openapi/v1.json", "v1")]
    [InlineData("/openapi/internal.json", "internal")]
    [InlineData("/openapi/v1.0.yaml", "v1.0")]
    [InlineData("/openapi/v1", "v1")]
    [InlineData("/swagger/internal/swagger.json", "internal")]
    [InlineData("/swagger/v1/swagger.yaml", "v1")]
    [InlineData("https://api.test/base/openapi/internal.json?x=1#y", "internal")]
    [InlineData("openapi/back%20office.json", "back office")]
    [InlineData("/spec?document=internal", "internal")]
    [InlineData("/openapi.json", null)]
    [InlineData("/internal/v1.json", "v1")]
    [InlineData("/swagger/swagger.json", null)]
    public async Task Only_the_group_of_the_shown_document_is_listed(string specUrl, string? shown)
    {
        var groups = new[] { "v1", "v1.0", "internal", "back office", "openapi", "swagger", "spec" };
        await using var app = await StartAsync(a =>
        {
            a.MapGet("/everywhere", () => 1).RequireAuthorization(Role("Admin"));
            foreach (var group in groups)
            {
                a.MapGet("/in/" + group.Replace(' ', '-'), () => 1).WithGroupName(group).RequireAuthorization(Role("Admin"));
            }
        }, o => o.SpecUrl = specUrl);

        var expected = shown is null ? new[] { "GET /everywhere" } : new[] { "GET /everywhere", "GET /in/" + shown.Replace(' ', '-') };
        Assert.Equal(expected, await RolesAsync(app));
    }

    [Fact]
    public async Task Two_pages_each_list_their_own_document()
    {
        await using var app = await TestApp.StartAsync(a =>
        {
            a.UseAuthentication();
            a.UseAuthorization();
            a.UseFolio(o => { o.RoutePrefix = "docs"; o.SpecUrl = "/openapi/v1.json"; });
            a.UseFolio(o => { o.RoutePrefix = "internal-docs"; o.SpecUrl = "/openapi/internal.json"; });
            a.MapGet("/public", () => 1).WithGroupName("v1").RequireAuthorization(Role("User"));
            a.MapGet("/internal", () => 1).WithGroupName("internal").RequireAuthorization(Role("Staff"));
            a.MapControllers();
        }, AddServices);

        Assert.Equal(new[] { "GET /public", "GET /roles/plain/opted-in", "GET /roles/shown" }, await RolesAsync(app, "docs"));
        Assert.Equal(new[] { "GET /internal", "GET /roles/grouped", "GET /roles/plain/opted-in", "GET /roles/shown" }, await RolesAsync(app, "internal-docs"));
    }

    /// <summary>
    /// ASP.NET Core puts a controller into the API description when it has [ApiController] or asks
    /// for it with IgnoreApi = false. The role list follows, so it never names more than the document.
    /// </summary>
    [Fact]
    public async Task Controllers_are_listed_exactly_when_they_are_described()
    {
        await using var app = await StartAsync(a => a.MapControllers());

        Assert.Equal(new[] { "GET /roles/plain/opted-in", "GET /roles/shown" }, await RolesAsync(app));
    }

    [Theory]
    [InlineData("v1")]
    [InlineData("internal")]
    public async Task The_list_equals_what_ASP_NET_Core_describes(string document)
    {
        IApiDescriptionGroupCollectionProvider? described = null;
        await using var app = await StartAsync(a =>
        {
            described = a.Services.GetRequiredService<IApiDescriptionGroupCollectionProvider>();
            a.MapControllers();
            a.MapGet("/a/{id:int}/{*rest}", (int id, string rest) => 1).RequireAuthorization(Role("R"));
            a.MapPost("/a/{id?}", (int? id) => 1).RequireAuthorization(Role("R"));
            a.MapMethods("/many", new[] { "GET", "PUT", "DELETE", "PATCH" }, () => 1).RequireAuthorization(Role("R"));
            a.MapGet("/method-group", Handler).RequireAuthorization(Role("R"));
            a.MapGet("/with-context", (HttpContext c, int page) => page).RequireAuthorization(Role("R"));
            a.MapGet("/task", async () => { await Task.Yield(); }).RequireAuthorization(Role("R"));
            a.MapGet("/one", () => 1).WithGroupName("v1").RequireAuthorization(Role("R"));
            a.MapGet("/two", () => 1).WithGroupName("internal").RequireAuthorization(Role("R"));
            a.MapGet("/hidden", () => 1).ExcludeFromDescription().RequireAuthorization(Role("R"));
            a.MapGet("/raw", c => c.Response.WriteAsync("x")).RequireAuthorization(Role("R"));
            a.Map("/any-method", () => 1).RequireAuthorization(Role("R"));
        }, o => o.SpecUrl = $"/openapi/{document}.json");

        var expected = described!.ApiDescriptionGroups.Items.SelectMany(g => g.Items)
            .Where(d => d.HttpMethod is not null && (d.GroupName is null || d.GroupName == document))
            .Select(d => $"{d.HttpMethod} /{Regex.Replace(d.RelativePath!, @"\{\*{0,2}([^}:=?]+)[^}]*\}", "{$1}")}")
            .OrderBy(k => k, StringComparer.Ordinal).ToArray();

        Assert.True(expected.Length >= 12, "Too few endpoints to prove anything");
        Assert.Equal(expected, await RolesAsync(app));
    }

    [Fact]
    public async Task The_list_is_a_label_and_does_not_change_who_gets_in()
    {
        await using var app = await StartAsync(a =>
        {
            a.MapGet("/listed", () => 1).RequireAuthorization(Role("Admin"));
            a.MapGet("/unlisted", c => c.Response.WriteAsync("x")).RequireAuthorization(Role("Admin"));
            a.MapGet("/other-group", () => 1).WithGroupName("internal").RequireAuthorization(Role("Admin"));
        });

        Assert.Equal(new[] { "GET /listed" }, await RolesAsync(app));
        foreach (var url in new[] { "/listed", "/unlisted", "/other-group" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await app.GetAsync(url)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await app.GetAsync(url, user: "ann:User")).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await app.GetAsync(url, user: "ann:Admin")).StatusCode);
        }
    }

    private static int Handler() => 1;

    private static AuthorizeAttribute Role(string name) => new() { Roles = name };

    private static Task<TestApp> StartAsync(Action<WebApplication> map, Action<FolioOptions>? options = null) =>
        TestApp.StartAsync(a =>
        {
            a.UseAuthentication();
            a.UseAuthorization();
            a.UseFolio(options ?? (_ => { }));
            map(a);
        }, AddServices);

    private static void AddServices(WebApplicationBuilder builder)
    {
        builder.Services.AddAuthentication(HeaderAuthHandler.Scheme_)
            .AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, HeaderAuthHandler>(HeaderAuthHandler.Scheme_, null);
        builder.Services.AddAuthorization();
        builder.Services.AddEndpointsApiExplorer();
        builder.Services.AddControllers().ConfigureApplicationPartManager(m =>
        {
            m.FeatureProviders.Clear();
            m.FeatureProviders.Add(new OnlyRoleControllers());
        });
    }

    private static async Task<string[]> RolesAsync(TestApp app, string prefix = "folio")
    {
        var json = JsonDocument.Parse(await (await app.GetAsync($"/{prefix}/api/roles")).Content.ReadAsStringAsync()).RootElement;
        return json.EnumerateObject().Select(p => p.Name).OrderBy(n => n, StringComparer.Ordinal).ToArray();
    }

    private sealed class OnlyRoleControllers : IApplicationFeatureProvider<ControllerFeature>
    {
        public void PopulateFeature(IEnumerable<ApplicationPart> parts, ControllerFeature feature)
        {
            feature.Controllers.Add(typeof(RoleApiController).GetTypeInfo());
            feature.Controllers.Add(typeof(RolePlainController).GetTypeInfo());
        }
    }

    // Nested, so that other tests, which scan this assembly for controllers, do not pick them up
    [ApiController]
    [Route("roles")]
    [Authorize(Roles = "R")]
    public class RoleApiController : ControllerBase
    {
        [HttpGet("shown")]
        public int Shown() => 1;

        [HttpGet("ignored"), ApiExplorerSettings(IgnoreApi = true)]
        public int Ignored() => 1;

        [HttpGet("grouped"), ApiExplorerSettings(GroupName = "internal")]
        public int Grouped() => 1;
    }

    [Route("roles/plain")]
    [Authorize(Roles = "R")]
    public class RolePlainController : ControllerBase
    {
        [HttpGet("undescribed")]
        public int Undescribed() => 1;

        [HttpGet("opted-in"), ApiExplorerSettings(IgnoreApi = false)]
        public int OptedIn() => 1;
    }
}
