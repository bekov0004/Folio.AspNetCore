using System.Reflection;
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
/// The result is a label for the UI. It grants and denies nothing: access is
/// decided by the app's own authorization, for listed and unlisted endpoints alike.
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
    /// actually restrict access by role today. Endpoints that are not in the
    /// document at <paramref name="specUrl"/> are omitted too: the
    /// documentation must not reveal that they exist.
    /// </summary>
    public static Dictionary<string, string[]> BuildRoleMap(IEnumerable<EndpointDataSource> dataSources, string specUrl)
    {
        var document = DocumentName(specUrl);
        var map = new Dictionary<string, string[]>(StringComparer.Ordinal);

        foreach (var dataSource in dataSources)
        {
            foreach (var endpoint in dataSource.Endpoints)
            {
                if (endpoint is not RouteEndpoint routeEndpoint || !IsDescribed(endpoint.Metadata, document))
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
    /// The rules ASP.NET Core and the OpenAPI generators follow by default. A controller action is
    /// described when ApiExplorer attached its data to it; a minimal API when its handler's method
    /// is known (not the case for a plain <see cref="RequestDelegate"/>) and it is not excluded.
    /// An endpoint in a group belongs only to the document of that name.
    /// </summary>
    private static bool IsDescribed(EndpointMetadataCollection metadata, string? document)
    {
        if (metadata.GetMetadata<IExcludeFromDescriptionMetadata>()?.ExcludeFromDescription == true)
        {
            return false;
        }

        string? group;
        if (metadata.GetMetadata<ActionDescriptor>() is { } action)
        {
            if (!action.Properties.TryGetValue(typeof(ApiDescriptionActionData), out var data))
            {
                return false;
            }

            group = (data as ApiDescriptionActionData)?.GroupName;
        }
        else
        {
            if (metadata.GetMetadata<MethodInfo>() is null)
            {
                return false;
            }

            group = metadata.GetMetadata<IEndpointGroupNameMetadata>()?.EndpointGroupName;
        }

        return string.IsNullOrEmpty(group) || string.Equals(group, document, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// The document name in a spec URL: "v1" for <c>/openapi/v1.json</c>,
    /// <c>/swagger/v1/swagger.json</c> and <c>/spec?document=v1</c>. Null when the URL names none
    /// (<c>/openapi.json</c>); endpoints in groups are then left out rather than guessed at.
    /// </summary>
    private static string? DocumentName(string specUrl)
    {
        var url = specUrl.Split('#')[0];
        var queryStart = url.IndexOf('?');
        var path = queryStart < 0 ? url : url[..queryStart];

        foreach (var parameter in queryStart < 0 ? Array.Empty<string>() : url[(queryStart + 1)..].Split('&'))
        {
            var pair = parameter.Split('=', 2);
            if (pair.Length == 2 && pair[0].ToLowerInvariant() is "document" or "documentname" or "doc")
            {
                return Uri.UnescapeDataString(pair[1]);
            }
        }

        var schemeEnd = path.IndexOf("://", StringComparison.Ordinal);
        if (schemeEnd >= 0)
        {
            var pathStart = path.IndexOf('/', schemeEnd + 3);
            path = pathStart < 0 ? string.Empty : path[pathStart..];
        }

        // From the end: the file name, or the folder when the file is just "swagger.json"
        foreach (var segment in Enumerable.Reverse(path.Split('/', StringSplitOptions.RemoveEmptyEntries)).Take(2))
        {
            var name = Uri.UnescapeDataString(segment);
            foreach (var extension in new[] { ".json", ".yaml", ".yml" })
            {
                if (name.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
                {
                    name = name[..^extension.Length];
                    break;
                }
            }

            if (name.ToLowerInvariant() is not ("swagger" or "openapi"))
            {
                return name;
            }
        }

        return null;
    }
}
