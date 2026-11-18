using System.ComponentModel;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi.Any;
using Microsoft.OpenApi.Models;

namespace Folio.Sample;

/* ════════════════════════════════════════
   "Test everything" endpoints for the Folio UI.

   Every group exercises a different part of the UI:
     Products    — query params of every kind, path guid, CRUD, file upload, file download, deprecated
     Orders      — deep nested bodies, arrays of objects, required headers, several path params
     Payments    — polymorphic body (oneOf + discriminator)
     Catalog     — recursive schema
     Auth        — form-urlencoded body, Bearer / API key / Basic / OAuth2 security
     Playground  — all scalar types, echo, delays, any status code, text/html/image responses,
                   large payloads, long paths, endpoints without summary/description

   Security is checked by hand in the handlers (not via ASP.NET auth) so that the
   Authorize modal can be tested end-to-end: no header → 401, header set → 200.
   ════════════════════════════════════════ */
internal static class SampleEndpoints
{
    private static readonly Guid DemoProductId = Guid.Parse("3f2b8c1e-6d4a-4f7e-9b1a-2c5d8e7f9a01");
    private static readonly Guid DemoCustomerId = Guid.Parse("a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d");

    public static void AddSampleOpenApi(this IServiceCollection services)
    {
        services.AddOpenApi(options =>
        {
            options.AddDocumentTransformer((document, _, _) =>
            {
                document.Info.Title = "Folio.Sample";
                document.Info.Version = "1.3.0";
                document.Info.Description =
                    "Sample API for exercising every Folio feature: parameters of all kinds, nested and polymorphic bodies, " +
                    "file upload/download, security schemes, any status code and non-JSON responses.";

                document.Components ??= new OpenApiComponents();
                document.Components.SecuritySchemes = new Dictionary<string, OpenApiSecurityScheme>
                {
                    ["Bearer"] = new() { Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT", Description = "Any non-empty token is accepted by this sample." },
                    ["ApiKey"] = new() { Type = SecuritySchemeType.ApiKey, In = ParameterLocation.Header, Name = "X-Api-Key", Description = "Use the key `demo-key`." },
                    ["Basic"] = new() { Type = SecuritySchemeType.Http, Scheme = "basic", Description = "Use admin / admin." },
                    ["OAuth2"] = new()
                    {
                        Type = SecuritySchemeType.OAuth2,
                        Description = "Shown as “not supported yet” in Folio.",
                        Flows = new OpenApiOAuthFlows
                        {
                            AuthorizationCode = new OpenApiOAuthFlow
                            {
                                AuthorizationUrl = new Uri("https://auth.example.com/authorize"),
                                TokenUrl = new Uri("https://auth.example.com/token"),
                                Scopes = new Dictionary<string, string> { ["orders:read"] = "Read orders", ["orders:write"] = "Create orders" },
                            },
                        },
                    },
                };

                document.Tags = new List<OpenApiTag>
                {
                    new() { Name = "Products", Description = "Catalog items: filtering, CRUD, images and export." },
                    new() { Name = "Orders", Description = "Checkout with nested addresses, line items and status history." },
                    new() { Name = "Payments", Description = "Polymorphic payment bodies (card, PayPal, bank transfer)." },
                    new() { Name = "Catalog", Description = "Recursive category tree." },
                    new() { Name = "Auth", Description = "Registration, form-encoded token endpoint and every security scheme." },
                    new() { Name = "Playground", Description = "Edge cases: all types, echo, delays, any status, non-JSON responses." },
                    new() { Name = "Folio.Sample", Description = "The original minimal sample endpoints." },
                };
                return Task.CompletedTask;
            });

            options.AddOperationTransformer((operation, context, _) =>
            {
                var metadata = context.Description.ActionDescriptor.EndpointMetadata;

                var schemes = metadata.OfType<RequiresSchemes>().SelectMany(r => r.Schemes).ToArray();
                if (schemes.Length > 0)
                {
                    operation.Security = schemes.Select(s => new OpenApiSecurityRequirement
                    {
                        [new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = s } }] = [],
                    }).ToList();
                    operation.Responses.TryAdd("401", new OpenApiResponse { Description = "Missing or invalid credentials." });
                }

                if (metadata.OfType<DeprecatedEndpoint>().Any())
                {
                    operation.Deprecated = true;
                }

                return Task.CompletedTask;
            });
        });
    }

    public static void MapSampleEndpoints(this WebApplication app)
    {
        MapProducts(app.MapGroup("/api/products").WithTags("Products"));
        MapOrders(app.MapGroup("/api/orders").WithTags("Orders"));
        MapPayments(app.MapGroup("/api/payments").WithTags("Payments"));
        MapCatalog(app.MapGroup("/api/categories").WithTags("Catalog"));
        MapAuth(app.MapGroup("/api").WithTags("Auth"));
        MapPlayground(app.MapGroup("/api/playground").WithTags("Playground"));
    }

    /* ── Products ── */
    private static void MapProducts(RouteGroupBuilder g)
    {
        g.MapGet("/", (
                [Description("1-based page number")] int page = 1,
                [Description("Items per page (1–100)")] int pageSize = 20,
                [Description("Filter by category")] ProductCategory? category = null,
                [Description("Sort order")] ProductSort sort = ProductSort.Newest,
                [Description("Full-text search in name and description")] string? search = null,
                [Description("Lowest price, inclusive")] decimal? minPrice = null,
                [Description("Highest price, inclusive")] decimal? maxPrice = null,
                [Description("Only products with stock > 0")] bool? inStock = null,
                [Description("Match any of these tags")] string[]? tags = null,
                [FromHeader(Name = "X-Correlation-Id"), Description("Echoed back in the response header")] string? correlationId = null,
                HttpContext http = null!) =>
            {
                if (correlationId is not null) http.Response.Headers["X-Correlation-Id"] = correlationId;
                pageSize = Math.Clamp(pageSize, 1, 100);
                var all = Enumerable.Range(1, 57).Select(i => DemoProduct(i)).ToList();
                var filtered = all.Where(p =>
                        (category is null || p.Category == category) &&
                        (search is null || p.Name.Contains(search, StringComparison.OrdinalIgnoreCase)) &&
                        (minPrice is null || p.Price.Amount >= minPrice) &&
                        (maxPrice is null || p.Price.Amount <= maxPrice) &&
                        (inStock is not true || p.Stock > 0) &&
                        (tags is null || tags.Length == 0 || p.Tags.Intersect(tags).Any()))
                    .ToList();
                filtered = sort switch
                {
                    ProductSort.PriceAsc => filtered.OrderBy(p => p.Price.Amount).ToList(),
                    ProductSort.PriceDesc => filtered.OrderByDescending(p => p.Price.Amount).ToList(),
                    ProductSort.Rating => filtered.OrderByDescending(p => p.Rating).ToList(),
                    _ => filtered.OrderByDescending(p => p.CreatedAt).ToList(),
                };
                return TypedResults.Ok(new PagedResult<Product>
                {
                    Items = filtered.Skip((Math.Max(page, 1) - 1) * pageSize).Take(pageSize).ToList(),
                    Page = page,
                    PageSize = pageSize,
                    TotalCount = filtered.Count,
                    TotalPages = (int)Math.Ceiling(filtered.Count / (double)pageSize),
                });
            })
            .WithName("ListProducts")
            .WithSummary("List products")
            .WithDescription("Returns a paginated, filterable list of products. Covers int/decimal/bool/enum/array query parameters and an optional header.");

        g.MapGet("/{id:guid}", Results<Ok<Product>, NotFound<ProblemDetails>> (Guid id) =>
                id == Guid.Empty
                    ? TypedResults.NotFound(new ProblemDetails { Title = "Product not found", Status = 404, Detail = $"No product with id {id}." })
                    : TypedResults.Ok(DemoProduct(1, id)))
            .WithName("GetProduct")
            .WithSummary("Get product")
            .WithDescription("Returns one product. Use `00000000-0000-0000-0000-000000000000` to get a 404 problem response.");

        g.MapPost("/", Results<Created<Product>, ValidationProblem, UnauthorizedHttpResult> (ProductCreateRequest body, HttpContext http) =>
            {
                if (!HasBearer(http)) return TypedResults.Unauthorized();
                var errors = new Dictionary<string, string[]>();
                if (string.IsNullOrWhiteSpace(body.Name) || body.Name.Length < 2) errors["name"] = ["Name must be at least 2 characters."];
                if (body.Price <= 0) errors["price"] = ["Price must be greater than 0."];
                if (errors.Count > 0) return TypedResults.ValidationProblem(errors);
                var p = DemoProduct(1, Guid.NewGuid());
                p.Name = body.Name; p.Description = body.Description; p.Category = body.Category;
                p.Price = new Money { Amount = body.Price, Currency = body.Currency }; p.Stock = body.Stock;
                p.Tags = body.Tags; p.Dimensions = body.Dimensions; p.Attributes = body.Attributes;
                return TypedResults.Created($"/api/products/{p.Id}", p);
            })
            .WithName("CreateProduct")
            .WithSummary("Create product")
            .WithDescription("Creates a product. Requires a Bearer token. Send an empty name or a zero price to get a 400 validation problem.")
            .WithMetadata(new RequiresSchemes("Bearer"));

        g.MapPut("/{id:guid}", Results<Ok<Product>, UnauthorizedHttpResult> (Guid id, ProductCreateRequest body, HttpContext http) =>
            {
                if (!HasBearer(http)) return TypedResults.Unauthorized();
                var p = DemoProduct(1, id);
                p.Name = body.Name; p.Category = body.Category; p.Price = new Money { Amount = body.Price, Currency = body.Currency };
                p.UpdatedAt = DateTimeOffset.UtcNow;
                return TypedResults.Ok(p);
            })
            .WithName("ReplaceProduct")
            .WithSummary("Replace product")
            .WithMetadata(new RequiresSchemes("Bearer"));

        g.MapPatch("/{id:guid}/price", (Guid id, PriceUpdateRequest body) =>
            {
                var p = DemoProduct(1, id);
                p.Price = new Money { Amount = body.Price, Currency = "USD" };
                p.UpdatedAt = DateTimeOffset.UtcNow;
                return TypedResults.Ok(p);
            })
            .WithName("UpdateProductPrice")
            .WithSummary("Change price")
            .WithDescription("Partial update of a single field.");

        g.MapDelete("/{id:guid}", (Guid id) => TypedResults.NoContent())
            .WithName("DeleteProduct")
            .WithSummary("Delete product")
            .WithDescription("Requires the Admin role (shown as a role badge in the sidebar).")
            .RequireAuthorization(new AuthorizeAttribute { Roles = "Admin" });

        g.MapPost("/{id:guid}/images", async (Guid id, IFormFile file, [FromForm] string? alt, [FromForm] bool isPrimary) =>
            {
                await using var s = file.OpenReadStream();
                var buffer = new byte[Math.Min(file.Length, 16)];
                _ = await s.ReadAsync(buffer);
                return TypedResults.Ok(new
                {
                    productId = id,
                    fileName = file.FileName,
                    contentType = file.ContentType,
                    size = file.Length,
                    firstBytesHex = Convert.ToHexString(buffer),
                    alt,
                    isPrimary,
                });
            })
            .WithName("UploadProductImage")
            .WithSummary("Upload image")
            .WithDescription("multipart/form-data upload: a file plus text and boolean form fields.")
            .DisableAntiforgery();

        g.MapGet("/export", (ExportFormat format = ExportFormat.Csv, int count = 10) =>
            {
                var items = Enumerable.Range(1, Math.Clamp(count, 1, 1000)).Select(i => DemoProduct(i)).ToList();
                return format switch
                {
                    ExportFormat.Json => Results.File(JsonSerializer.SerializeToUtf8Bytes(items), "application/json", "products.json"),
                    ExportFormat.Txt => Results.File(Encoding.UTF8.GetBytes(string.Join('\n', items.Select(p => p.Name))), "text/plain", "products.txt"),
                    _ => Results.File(Encoding.UTF8.GetBytes("id,name,price\n" + string.Join('\n', items.Select(p => $"{p.Id},{p.Name},{p.Price.Amount}"))), "text/csv", "products.csv"),
                };
            })
            .WithName("ExportProducts")
            .WithSummary("Export products")
            .WithDescription("Downloads a file (Content-Disposition: attachment) in the chosen format.")
            .Produces(200, contentType: "text/csv")
            .Produces(200, contentType: "application/json")
            .Produces(200, contentType: "text/plain");

        g.MapGet("/search-legacy", (string q) => TypedResults.Ok(new[] { DemoProduct(1) }))
            .WithName("SearchProductsLegacy")
            .WithSummary("Search (legacy)")
            .WithDescription("Deprecated — use GET /api/products?search= instead.")
            .WithMetadata(new DeprecatedEndpoint());
    }

    /* ── Orders ── */
    private static void MapOrders(RouteGroupBuilder g)
    {
        g.MapGet("/", (
                OrderStatus? status,
                [Description("Created on or after (yyyy-MM-dd)")] DateOnly? from,
                [Description("Created on or before (yyyy-MM-dd)")] DateOnly? to,
                Guid? customerId,
                HttpContext http) =>
            {
                if (!HasBearer(http)) return Results.Unauthorized();
                var orders = Enumerable.Range(1, 5).Select(i => DemoOrder(1000 + i, (OrderStatus)(i % 5)))
                    .Where(o => status is null || o.Status == status).ToList();
                return Results.Ok(orders);
            })
            .WithName("ListOrders")
            .WithSummary("List orders")
            .WithDescription("Filter by enum status, date range and customer guid. Requires a Bearer token.")
            .Produces<List<Order>>()
            .WithMetadata(new RequiresSchemes("Bearer"));

        g.MapGet("/{id:int}", Results<Ok<Order>, NotFound<ProblemDetails>> (int id) =>
                id <= 0
                    ? TypedResults.NotFound(new ProblemDetails { Title = "Order not found", Status = 404 })
                    : TypedResults.Ok(DemoOrder(id, OrderStatus.Shipped)))
            .WithName("GetOrder")
            .WithSummary("Get order");

        g.MapPost("/", Results<Created<Order>, UnprocessableEntity<ProblemDetails>> (
                OrderCreateRequest body,
                [FromHeader(Name = "Idempotency-Key"), Description("Unique key so retries do not create duplicates")] string idempotencyKey) =>
            {
                if (body.Lines.Count == 0)
                    return TypedResults.UnprocessableEntity(new ProblemDetails { Title = "Order has no lines", Status = 422, Detail = "Add at least one line." });
                var order = DemoOrder(2001, OrderStatus.Pending);
                order.ShippingAddress = body.ShippingAddress;
                order.Lines = body.Lines.Select((l, i) => new OrderLine
                {
                    ProductId = l.ProductId, ProductName = $"Product {i + 1}", Quantity = l.Quantity,
                    UnitPrice = new Money { Amount = 19.99m }, LineTotal = new Money { Amount = 19.99m * l.Quantity },
                }).ToList();
                return TypedResults.Created($"/api/orders/{order.Id}", order);
            })
            .WithName("CreateOrder")
            .WithSummary("Place order")
            .WithDescription("Deeply nested body (addresses, contact, array of lines) with a required Idempotency-Key header. Send an empty `lines` array to get a 422.");

        g.MapPatch("/{id:int}/status", (int id, OrderStatusUpdateRequest body) =>
            {
                var o = DemoOrder(id, body.Status);
                return TypedResults.Ok(o);
            })
            .WithName("UpdateOrderStatus")
            .WithSummary("Change status");

        g.MapPost("/{id:int}/cancel", (int id, [Description("Shown to the customer")] string? reason) =>
                TypedResults.Ok(new { id, status = OrderStatus.Cancelled, reason }))
            .WithName("CancelOrder")
            .WithSummary("Cancel order")
            .WithDescription("No body — only path and query parameters.")
            .WithMetadata(new RequiresSchemes("OAuth2"));

        g.MapGet("/{orderId:int}/lines/{lineNo:int}", (int orderId, int lineNo) =>
                TypedResults.Ok(new OrderLine { ProductId = DemoProductId, ProductName = $"Line {lineNo} of order {orderId}", Quantity = 1, UnitPrice = new Money { Amount = 5 }, LineTotal = new Money { Amount = 5 } }))
            .WithName("GetOrderLine")
            .WithSummary("Get order line")
            .WithDescription("Two path parameters.");
    }

    /* ── Payments ── */
    private static void MapPayments(RouteGroupBuilder g)
    {
        g.MapPost("/", (PaymentRequest body) =>
                TypedResults.Ok(new PaymentResult
                {
                    PaymentId = "pay_" + Guid.NewGuid().ToString("N")[..10],
                    Kind = body switch { CardPayment => "card", PayPalPayment => "paypal", BankTransferPayment => "bank_transfer", _ => "unknown" },
                }))
            .WithName("CreatePayment")
            .WithSummary("Pay for an order")
            .WithDescription("Polymorphic body: set `kind` to card, paypal or bank_transfer.");
    }

    /* ── Catalog ── */
    private static void MapCatalog(RouteGroupBuilder g)
    {
        g.MapGet("/tree", () => TypedResults.Ok(new List<CategoryNode>
            {
                new() { Id = 1, Name = "Electronics", Slug = "electronics", Children =
                [
                    new() { Id = 2, Name = "Audio", Slug = "audio", Children = [new() { Id = 3, Name = "Headphones", Slug = "headphones" }] },
                    new() { Id = 4, Name = "Laptops", Slug = "laptops" },
                ] },
                new() { Id = 5, Name = "Books", Slug = "books" },
            }))
            .WithName("GetCategoryTree")
            .WithSummary("Category tree")
            .WithDescription("Recursive schema — CategoryNode.children is a list of CategoryNode.");

        g.MapGet("/{slug}", (string slug) => TypedResults.Ok(new CategoryNode { Id = 2, Name = slug, Slug = slug }))
            .WithName("GetCategory")
            .WithSummary("Get category by slug");
    }

    /* ── Auth ── */
    private static void MapAuth(RouteGroupBuilder g)
    {
        g.MapPost("/auth/register", Results<Created<UserProfile>, Conflict<ProblemDetails>> (RegisterRequest body) =>
                body.Email.StartsWith("taken@", StringComparison.OrdinalIgnoreCase)
                    ? TypedResults.Conflict(new ProblemDetails { Title = "Email already registered", Status = 409 })
                    : TypedResults.Created("/api/me", DemoUser(body.Email)))
            .WithName("Register")
            .WithSummary("Register")
            .WithDescription("Use an email starting with `taken@` to get a 409.");

        g.MapPost("/auth/token", Results<Ok<TokenResponse>, UnauthorizedHttpResult> ([FromForm] TokenRequest body) =>
                body.Password.Length == 0
                    ? TypedResults.Unauthorized()
                    : TypedResults.Ok(new TokenResponse { AccessToken = "demo." + Convert.ToBase64String(Encoding.UTF8.GetBytes(body.Username)), ExpiresIn = 3600 }))
            .WithName("IssueToken")
            .WithSummary("Get access token")
            .WithDescription("application/x-www-form-urlencoded body. Copy the token into Authorize → Bearer.")
            .DisableAntiforgery();

        g.MapGet("/me", Results<Ok<UserProfile>, UnauthorizedHttpResult> (HttpContext http) =>
                HasBearer(http) ? TypedResults.Ok(DemoUser("you@example.com")) : TypedResults.Unauthorized())
            .WithName("GetMe")
            .WithSummary("Current user (Bearer)")
            .WithMetadata(new RequiresSchemes("Bearer"));

        g.MapGet("/integrations/ping", (HttpContext http) =>
                http.Request.Headers["X-Api-Key"] == "demo-key"
                    ? Results.Ok(new { ok = true, scheme = "ApiKey" })
                    : Results.Unauthorized())
            .WithName("PingWithApiKey")
            .WithSummary("Ping (API key)")
            .WithDescription("Send `X-Api-Key: demo-key`.")
            .WithMetadata(new RequiresSchemes("ApiKey"));

        g.MapGet("/admin/stats", (HttpContext http) =>
                http.Request.Headers.Authorization.ToString() == "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("admin:admin"))
                    ? Results.Ok(new { users = 1204, orders = 98231, revenue = new Money { Amount = 1234567.89m } })
                    : Results.Unauthorized())
            .WithName("AdminStats")
            .WithSummary("Admin stats (Basic)")
            .WithDescription("HTTP Basic: admin / admin.")
            .WithMetadata(new RequiresSchemes("Basic"));

        g.MapGet("/admin/audit", (HttpContext http) =>
                HasBearer(http) || http.Request.Headers["X-Api-Key"] == "demo-key"
                    ? Results.Ok(new[] { new { at = DateTimeOffset.UtcNow, action = "product.delete", by = "admin" } })
                    : Results.Unauthorized())
            .WithName("AdminAudit")
            .WithSummary("Audit log (Bearer or API key)")
            .WithDescription("Either scheme is accepted. Also requires the Auditor role.")
            .WithMetadata(new RequiresSchemes("Bearer", "ApiKey"))
            .RequireAuthorization(new AuthorizeAttribute { Roles = "Admin,Auditor" });
    }

    /* ── Playground ── */
    private static void MapPlayground(RouteGroupBuilder g)
    {
        g.MapPost("/all-types", (AllTypes body) => TypedResults.Ok(body))
            .WithName("EchoAllTypes")
            .WithSummary("All types (echo)")
            .WithDescription("Every scalar, nullable, enum, array, map, nested and matrix type. The body is returned unchanged.");

        // Bodyless methods and body methods are split: browsers refuse a body on GET.
        g.MapMethods("/echo", ["GET", "DELETE"], (Func<HttpContext, Task<IResult>>)EchoAsync)
            .WithName("Echo")
            .WithSummary("Echo request")
            .WithDescription("Returns the method, query and headers (cookies hidden) it received — use it to check global, environment and auth headers.");

        g.MapMethods("/echo", ["POST", "PUT", "PATCH"], (Func<HttpContext, Task<IResult>>)EchoAsync)
            .WithName("EchoWithBody")
            .WithSummary("Echo request with body")
            .WithDescription("Same as GET /echo, plus the raw body as received.")
            .Accepts<JsonElement>("application/json")
            .DisableAntiforgery();

        g.MapGet("/delay", async (
                [Description("Milliseconds to wait (0–10000)")] int ms = 2000) =>
            {
                await Task.Delay(Math.Clamp(ms, 0, 10000));
                return TypedResults.Ok(new { waitedMs = ms });
            })
            .WithName("Delay")
            .WithSummary("Slow response")
            .WithDescription("For checking the loading state and cancelling a request.");

        g.MapGet("/status/{code:int}", (int code) =>
                code is 204 or 304
                    ? Results.StatusCode(code)
                    : Results.Json(new { status = code, message = $"You asked for {code}." }, statusCode: code))
            .WithName("AnyStatus")
            .WithSummary("Any status code")
            .WithDescription("Responds with the status from the path, e.g. 201, 301, 418, 429, 503.")
            .Produces(200).Produces(201).Produces(204).Produces(400).Produces(401).Produces(403)
            .Produces(404).Produces(409).Produces(418).Produces(422).Produces(429).Produces(500).Produces(503);

        g.MapGet("/large", ([Description("Number of items (1–5000)")] int count = 300) =>
                TypedResults.Ok(Enumerable.Range(1, Math.Clamp(count, 1, 5000)).Select(i => DemoProduct(i)).ToList()))
            .WithName("LargeResponse")
            .WithSummary("Large response")
            .WithDescription("Hundreds of nested objects — for the collapsed “Show full response” view and performance.");

        g.MapGet("/text", () => Results.Text("Plain text response.\nSecond line.\n\tIndented third line.", "text/plain"))
            .WithName("TextResponse")
            .WithSummary("text/plain response")
            .Produces<string>(200, "text/plain");

        g.MapGet("/html", () => Results.Content("<!DOCTYPE html><html><body><h1>Hello</h1><p>HTML response</p></body></html>", "text/html"))
            .WithName("HtmlResponse")
            .WithSummary("text/html response")
            .Produces<string>(200, "text/html");

        g.MapGet("/xml", () => Results.Content("<?xml version=\"1.0\"?><order id=\"42\"><status>paid</status></order>", "application/xml"))
            .WithName("XmlResponse")
            .WithSummary("application/xml response")
            .Produces<string>(200, "application/xml");

        g.MapGet("/image", () => Results.File(Convert.FromBase64String(
                    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAASElEQVR4nGMQuLkAjqLr/8MRtcQZRi0gaAEtDEUWH7WAsAVDPxUNfQuGfioa+hYM/VQ09C0Y+qlo6Fsw9FPR0Ldg6KeiIW8BAEtcxFvUTSAbAAAAAElFTkSuQmCC"),
                "image/png"))
            .WithName("ImageResponse")
            .WithSummary("image/png response")
            .Produces(200, contentType: "image/png");

        g.MapPost("/text-body", async (HttpRequest request) =>
            {
                using var reader = new StreamReader(request.Body);
                var text = await reader.ReadToEndAsync();
                return TypedResults.Ok(new { length = text.Length, lines = text.Split('\n').Length, text });
            })
            .WithName("TextBody")
            .WithSummary("text/plain body")
            .WithDescription("The request body is plain text, not JSON.")
            .Accepts<string>("text/plain");

        g.MapGet("/params", (
                [Description("Repeat it: ?ids=1&ids=2")] int[] ids,
                DateOnly date,
                DateTime at,
                TimeOnly time,
                Guid guid,
                [Description("Header with an enum type")][FromHeader(Name = "X-Region")] Region region,
                [FromHeader(Name = "X-Trace")] bool? trace) =>
                TypedResults.Ok(new { ids, date, at, time, guid, region, trace }))
            .WithName("AllParamKinds")
            .WithSummary("All parameter kinds")
            .WithDescription("Array, date, date-time, time and guid query parameters plus enum and boolean headers.");

        g.MapGet("/tenants/{tenantId}/workspaces/{workspaceId:guid}/projects/{projectId:int}/environments/{environmentName}/deployments",
                (string tenantId, Guid workspaceId, int projectId, string environmentName) =>
                TypedResults.Ok(new { tenantId, workspaceId, projectId, environmentName, deployments = Array.Empty<object>() }))
            .WithName("VeryLongPath")
            .WithSummary("Very long path with many parameters")
            .WithDescription("Checks how long paths are truncated in the sidebar, the endpoint header and the code samples.");

        g.MapGet("/bare", () => TypedResults.Ok(new { ok = true }));

        g.MapGet("/unicode", () => TypedResults.Ok(new
            {
                russian = "Привет, мир",
                tajik = "Салом, ҷаҳон",
                emoji = "🚀✨",
                rtl = "مرحبا",
                escaped = "quotes \" and backslash \\ and <tag>",
            }))
            .WithName("Unicode")
            .WithSummary("Unicode and escaping")
            .WithDescription("Non-Latin text, emoji, right-to-left text and characters that need escaping.");
    }

    private static async Task<IResult> EchoAsync(HttpContext http)
    {
        string? body = null;
        if (http.Request.ContentLength is > 0 || http.Request.Headers.TransferEncoding.Count > 0)
        {
            using var reader = new StreamReader(http.Request.Body);
            body = await reader.ReadToEndAsync();
        }
        return Results.Ok(new
        {
            method = http.Request.Method,
            path = http.Request.Path.Value,
            query = http.Request.Query.ToDictionary(q => q.Key, q => q.Value.ToString()),
            headers = http.Request.Headers
                .Where(h => !h.Key.StartsWith("Sec-", StringComparison.OrdinalIgnoreCase) && h.Key != "Cookie")
                .ToDictionary(h => h.Key, h => h.Value.ToString()),
            contentType = http.Request.ContentType,
            body,
        });
    }

    /* ── Demo data ── */
    private static bool HasBearer(HttpContext http)
    {
        var header = http.Request.Headers.Authorization.ToString();
        return header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) && header.Length > 7;
    }

    private static Product DemoProduct(int i, Guid? id = null)
    {
        var names = new[] { "Aurora Wireless Headset", "Nimbus Keyboard", "Atlas Backpack", "Orbit Desk Lamp", "Pixel Notebook", "Quill Pen Set", "Drift Sneakers" };
        var cats = Enum.GetValues<ProductCategory>();
        return new Product
        {
            Id = id ?? new Guid(i, 0, 0, [0, 0, 0, 0, 0, 0, 0, (byte)i]),
            Name = $"{names[i % names.Length]} {i}",
            Description = i % 3 == 0 ? null : "Demo product generated by the sample.",
            Category = cats[i % cats.Length],
            Price = new Money { Amount = Math.Round(9.99m + i * 3.5m, 2), Currency = "USD" },
            Stock = i % 4 == 0 ? 0 : i * 3,
            Rating = i % 5 == 0 ? null : Math.Round(3 + i % 20 / 10.0, 1),
            Tags = i % 2 == 0 ? ["new", "sale"] : ["popular"],
            Dimensions = new Dimensions { WidthCm = 20, HeightCm = 10, DepthCm = 5, WeightKg = i % 2 == 0 ? 0.4 : null },
            Images = [new ProductImage { Url = new Uri($"https://picsum.photos/seed/{i}/400"), Alt = "Front", IsPrimary = true }],
            Attributes = new Dictionary<string, string> { ["color"] = "black", ["warranty"] = "2 years" },
            CreatedAt = new DateTimeOffset(2026, 1, 1, 9, 0, 0, TimeSpan.Zero).AddDays(i),
        };
    }

    private static Order DemoOrder(int id, OrderStatus status) => new()
    {
        Id = id,
        Status = status,
        Lines =
        [
            new OrderLine { ProductId = DemoProductId, ProductName = "Aurora Wireless Headset", Quantity = 1, UnitPrice = new Money { Amount = 129m }, LineTotal = new Money { Amount = 129m } },
            new OrderLine { ProductId = Guid.NewGuid(), ProductName = "Quill Pen Set", Quantity = 3, UnitPrice = new Money { Amount = 12.5m }, LineTotal = new Money { Amount = 37.5m } },
        ],
        Totals = new OrderTotals
        {
            Subtotal = new Money { Amount = 166.5m }, Shipping = new Money { Amount = 5m },
            Tax = new Money { Amount = 34.3m }, Total = new Money { Amount = 205.8m },
        },
        ShippingAddress = new Address { Line1 = "221B Baker Street", City = "London", PostalCode = "NW1 6XE", Country = "GB" },
        StatusHistory =
        [
            new OrderStatusChange { Status = OrderStatus.Pending, At = DateTimeOffset.UtcNow.AddDays(-3) },
            new OrderStatusChange { Status = status, At = DateTimeOffset.UtcNow, Note = "Updated by sample" },
        ],
        CreatedAt = DateTimeOffset.UtcNow.AddDays(-3),
    };

    private static UserProfile DemoUser(string email) => new()
    {
        Id = DemoCustomerId,
        Email = email,
        DisplayName = "Demo User",
        Roles = ["Customer"],
        PreferredRegion = Region.EuWest,
        MemberSince = new DateTimeOffset(2024, 5, 1, 0, 0, 0, TimeSpan.Zero),
    };
}
