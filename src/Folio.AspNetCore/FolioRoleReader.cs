using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;

namespace Folio.AspNetCore;

/// <summary>
/// Reads which roles are already required to reach each endpoint, straight
/// from the app's own routing metadata — <c>[Authorize(Roles = "...")]</c>
/// or an equivalent <see cref="IAuthorizeData"/> already on the endpoint.
/// This is the single source of truth for "what roles does this endpoint
/// require": nothing is invented or duplicated, and nothing needs to change
/// in the host app's OpenAPI generation for it to show up here — Folio
/// reads the live route table directly, not the generated spec.
/// </summary>
internal static class FolioRoleReader
{
    private static readonly System.Text.RegularExpressions.Regex RouteParameterDecoration =
        new(@"\{\*{0,2}([^}:=?]+)[^}]*\}", System.Text.RegularExpressions.RegexOptions.Compiled);

    /// <summary>
    /// Builds a map of <c>"METHOD /route/pattern"</c> (matching the key
    /// format already used client-side for the open endpoint, e.g.
    /// <c>"GET /products/{productId}"</c>) to the distinct role names
    /// required for that endpoint. Endpoints with no role requirement are
    /// omitted entirely — the map only ever contains endpoints that
    /// actually restrict access by role today. Endpoints hidden from the
    /// API description are omitted too: the documentation must not reveal
    /// that they exist.
    /// </summary>
    public static Dictionary<string, string[]> BuildRoleMap(IEnumerable<EndpointDataSource> dataSources)
    {
        var map = new Dictionary<string, string[]>(StringComparer.Ordinal);

        foreach (var dataSource in dataSources)
        {
            foreach (var endpoint in dataSource.Endpoints)
            {
                if (endpoint is not RouteEndpoint routeEndpoint || !IsDescribed(endpoint.Metadata))
                {
                    continue;
                }

                var methods = endpoint.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods;
                if (methods is null || methods.Count == 0)
                {
                    continue;
                }

                var roles = endpoint.Metadata
                    .OfType<IAuthorizeData>()
                    .SelectMany(a => (a.Roles ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                    .Distinct(StringComparer.Ordinal)
                    .ToArray();

                if (roles.Length == 0)
                {
                    continue;
                }

                // ApiExplorer/OpenAPI writes "{id:int}", "{id?}" and "{*rest}" as plain
                // "{id}" / "{rest}" — normalise the same way so the keys match the spec.
                var path = "/" + RouteParameterDecoration.Replace(
                    (routeEndpoint.RoutePattern.RawText ?? string.Empty).TrimStart('/'), "{$1}");
                foreach (var method in methods)
                {
                    map[$"{method.ToUpperInvariant()} {path}"] = roles;
                }
            }
        }

        return map;
    }

    /// <summary>
    /// The rules OpenAPI generators follow: <c>ExcludeFromDescription()</c> for minimal APIs; for
    /// controllers, the data ApiExplorer attaches to every action that is visible to it.
    /// </summary>
    private static bool IsDescribed(EndpointMetadataCollection metadata)
    {
        if (metadata.GetMetadata<IExcludeFromDescriptionMetadata>()?.ExcludeFromDescription == true)
        {
            return false;
        }

        var action = metadata.GetMetadata<ActionDescriptor>();
        return action is null || action.Properties.ContainsKey(typeof(ApiDescriptionActionData));
    }
}
