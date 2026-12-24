using System.Net;
using System.Runtime.CompilerServices;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Folio.AspNetCore.Tests;

/// <summary>A small in-memory app; the client neither follows redirects nor keeps cookies.</summary>
internal sealed class TestApp : IAsyncDisposable
{
    private readonly WebApplication _app;

    private TestApp(WebApplication app) => _app = app;

    public HttpClient Client { get; private set; } = null!;

    public static async Task<TestApp> StartAsync(Action<WebApplication> configure, Action<WebApplicationBuilder>? services = null)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        services?.Invoke(builder);

        var app = builder.Build();
        configure(app);
        await app.StartAsync();
        return new TestApp(app) { Client = app.GetTestClient() };
    }

    public Task<HttpResponseMessage> GetAsync(string url, string? accept = null, string? cookie = null, string? user = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (accept is not null) request.Headers.TryAddWithoutValidation("Accept", accept);
        if (cookie is not null) request.Headers.TryAddWithoutValidation("Cookie", cookie);
        if (user is not null) request.Headers.TryAddWithoutValidation("X-Test-User", user);
        return Client.SendAsync(request);
    }

    public ValueTask DisposeAsync() => _app.DisposeAsync();

    /// <summary>assets/ui in the repository.</summary>
    public static string UiFolder([CallerFilePath] string thisFile = "") =>
        Path.GetFullPath(Path.Combine(Path.GetDirectoryName(thisFile)!, "..", "..", "assets", "ui"));
}

/// <summary>Stands in for the host app's own authentication: the user name and roles come from a header ("ann:Admin").</summary>
internal sealed class HeaderAuthHandler : AuthenticationHandler<AuthenticationSchemeOptions>
{
    public const string Scheme_ = "HostScheme";

#pragma warning disable CS0618 // ISystemClock: the only constructor available on .NET 6 and 7
    public HeaderAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, ISystemClock clock)
        : base(options, logger, encoder, clock)
    {
    }
#pragma warning restore CS0618

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers["X-Test-User"].ToString();
        if (header.Length == 0)
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        var parts = header.Split(':');
        var claims = new List<Claim> { new(ClaimTypes.Name, parts[0]) };
        claims.AddRange(parts.Skip(1).Select(role => new Claim(ClaimTypes.Role, role)));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, Scheme_));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme_)));
    }
}
