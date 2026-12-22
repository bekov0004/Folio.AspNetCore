using System.ComponentModel;
using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Folio.Sample;

/* ════════════════════════════════════════
   Models for the "test everything" sample endpoints.
   They deliberately cover every shape the UI has to render:
   enums, nullable values, defaults, validation limits, nested
   objects, arrays of objects, dictionaries, recursion,
   polymorphism (oneOf + discriminator), dates/times, files.
   ════════════════════════════════════════ */

public enum ProductCategory { Electronics, Books, Clothing, Home, Toys }
public enum ProductSort { Newest, PriceAsc, PriceDesc, Rating }
public enum OrderStatus { Pending, Paid, Shipped, Delivered, Cancelled }
public enum PaymentMethod { Card, PayPal, BankTransfer, CashOnDelivery }
public enum Region { EuWest, UsEast, ApSouth }
public enum ExportFormat { Csv, Json, Txt }

[Description("An amount of money in a given ISO 4217 currency.")]
public sealed class Money
{
    [Description("Amount in major units, e.g. 19.99")]
    public decimal Amount { get; set; }

    [StringLength(3, MinimumLength = 3)]
    [DefaultValue("USD")]
    [Description("ISO 4217 currency code")]
    public string Currency { get; set; } = "USD";
}

public sealed class Dimensions
{
    [Range(0.1, 500)] public double WidthCm { get; set; }
    [Range(0.1, 500)] public double HeightCm { get; set; }
    [Range(0.1, 500)] public double DepthCm { get; set; }
    [Description("Shipping weight; null when unknown")]
    public double? WeightKg { get; set; }
}

public sealed class ProductImage
{
    public Uri Url { get; set; } = new("https://example.com/img.png");
    public string? Alt { get; set; }
    public bool IsPrimary { get; set; }
}

[Description("Body for creating or replacing a product.")]
public sealed class ProductCreateRequest
{
    [Required, StringLength(120, MinimumLength = 2)]
    [Description("Display name shown in the catalog")]
    public string Name { get; set; } = "";

    [StringLength(2000)]
    public string? Description { get; set; }

    [Required]
    public ProductCategory Category { get; set; }

    [Range(0.01, 100000)]
    [Description("Price in the given currency")]
    public decimal Price { get; set; }

    [StringLength(3, MinimumLength = 3)]
    [DefaultValue("USD")]
    public string Currency { get; set; } = "USD";

    [Range(0, 100000)]
    public int Stock { get; set; }

    [Description("Free-form search tags")]
    public List<string> Tags { get; set; } = [];

    public Dimensions? Dimensions { get; set; }

    [Description("Arbitrary key/value attributes, e.g. color → black")]
    public Dictionary<string, string>? Attributes { get; set; }

    [DefaultValue(true)]
    public bool IsActive { get; set; } = true;

    [Description("First day the product can be ordered")]
    public DateOnly? AvailableFrom { get; set; }
}

public sealed class Product
{
    public Guid Id { get; set; }
    public string Name { get; set; } = "";
    public string? Description { get; set; }
    public ProductCategory Category { get; set; }
    public Money Price { get; set; } = new();
    public int Stock { get; set; }
    [Range(0, 5)] public double? Rating { get; set; }
    public List<string> Tags { get; set; } = [];
    public Dimensions? Dimensions { get; set; }
    public List<ProductImage> Images { get; set; } = [];
    public Dictionary<string, string>? Attributes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
}

public sealed class PriceUpdateRequest
{
    [Range(0.01, 100000)] public decimal Price { get; set; }
    [Description("Optional reason, stored in the audit log")]
    public string? Reason { get; set; }
}

public sealed class PagedResult<T>
{
    public List<T> Items { get; set; } = [];
    [Range(1, int.MaxValue)] public int Page { get; set; }
    [Range(1, 100)] public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
}

public sealed class Address
{
    [Required, StringLength(200)] public string Line1 { get; set; } = "";
    public string? Line2 { get; set; }
    [Required] public string City { get; set; } = "";
    [Required, StringLength(16)] public string PostalCode { get; set; } = "";
    [Required, StringLength(2, MinimumLength = 2)]
    [Description("ISO 3166-1 alpha-2 country code")]
    public string Country { get; set; } = "";
}

public sealed class Contact
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Phone] public string? Phone { get; set; }
}

public sealed class OrderLineRequest
{
    [Required] public Guid ProductId { get; set; }
    [Range(1, 99)] [DefaultValue(1)] public int Quantity { get; set; } = 1;
    [StringLength(200)] public string? Note { get; set; }
}

[Description("Places an order from a list of lines.")]
public sealed class OrderCreateRequest
{
    [Required] public Guid CustomerId { get; set; }
    [Required, MinLength(1), MaxLength(50)] public List<OrderLineRequest> Lines { get; set; } = [];
    [Required] public Address ShippingAddress { get; set; } = new();
    [Description("Defaults to the shipping address when omitted")]
    public Address? BillingAddress { get; set; }
    [Required] public Contact Contact { get; set; } = new();
    public PaymentMethod PaymentMethod { get; set; }
    public DateOnly? DeliveryDate { get; set; }
    public TimeOnly? DeliveryWindowStart { get; set; }
    [RegularExpression("^[A-Z0-9]{4,12}$")]
    [Description("Upper-case letters and digits, 4–12 chars")]
    public string? CouponCode { get; set; }
    public bool Gift { get; set; }
}

public sealed class OrderLine
{
    public Guid ProductId { get; set; }
    public string ProductName { get; set; } = "";
    public int Quantity { get; set; }
    public Money UnitPrice { get; set; } = new();
    public Money LineTotal { get; set; } = new();
}

public sealed class OrderTotals
{
    public Money Subtotal { get; set; } = new();
    public Money Shipping { get; set; } = new();
    public Money Tax { get; set; } = new();
    public Money Total { get; set; } = new();
}

public sealed class OrderStatusChange
{
    public OrderStatus Status { get; set; }
    public DateTimeOffset At { get; set; }
    public string? Note { get; set; }
}

public sealed class Order
{
    public int Id { get; set; }
    public OrderStatus Status { get; set; }
    public List<OrderLine> Lines { get; set; } = [];
    public OrderTotals Totals { get; set; } = new();
    public Address ShippingAddress { get; set; } = new();
    public List<OrderStatusChange> StatusHistory { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class OrderStatusUpdateRequest
{
    [Required] public OrderStatus Status { get; set; }
    public string? Note { get; set; }
    [DefaultValue(true)] public bool NotifyCustomer { get; set; } = true;
}

[Description("A category with its sub-categories (recursive).")]
public sealed class CategoryNode
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public List<CategoryNode> Children { get; set; } = [];
}

public sealed class RegisterRequest
{
    [Required, EmailAddress] public string Email { get; set; } = "";
    [Required, StringLength(64, MinimumLength = 8)]
    [Description("At least 8 characters")]
    public string Password { get; set; } = "";
    [StringLength(80)] public string? DisplayName { get; set; }
    public Region PreferredRegion { get; set; } = Region.EuWest;
    [Description("Must be true to register")]
    public bool AcceptTerms { get; set; }
}

public sealed class UserProfile
{
    public Guid Id { get; set; }
    public string Email { get; set; } = "";
    public string? DisplayName { get; set; }
    public List<string> Roles { get; set; } = [];
    public Region PreferredRegion { get; set; }
    public DateTimeOffset MemberSince { get; set; }
}

public sealed class TokenRequest
{
    [Required] public string Username { get; set; } = "";
    [Required] public string Password { get; set; } = "";
}

public sealed class TokenResponse
{
    public string AccessToken { get; set; } = "";
    public string TokenType { get; set; } = "Bearer";
    public int ExpiresIn { get; set; }
}

/* Polymorphic body — rendered by OpenAPI as oneOf + discriminator */
[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(CardPayment), "card")]
[JsonDerivedType(typeof(PayPalPayment), "paypal")]
[JsonDerivedType(typeof(BankTransferPayment), "bank_transfer")]
public abstract class PaymentRequest
{
    [Required] public int OrderId { get; set; }
    public Money Amount { get; set; } = new();
}

public sealed class CardPayment : PaymentRequest
{
    [Required, StringLength(19, MinimumLength = 12)] public string CardNumber { get; set; } = "";
    [Range(1, 12)] public int ExpMonth { get; set; }
    [Range(2024, 2100)] public int ExpYear { get; set; }
    [StringLength(4, MinimumLength = 3)] public string Cvc { get; set; } = "";
}

public sealed class PayPalPayment : PaymentRequest
{
    [Required, EmailAddress] public string PayerEmail { get; set; } = "";
}

public sealed class BankTransferPayment : PaymentRequest
{
    [Required] public string Iban { get; set; } = "";
    public string? Reference { get; set; }
}

public sealed class PaymentResult
{
    public string PaymentId { get; set; } = "";
    public string Status { get; set; } = "authorized";
    public string Kind { get; set; } = "";
}

[Description("Every scalar/collection type the UI should be able to edit in Fields mode.")]
public sealed class AllTypes
{
    public int Int32 { get; set; }
    public long Int64 { get; set; }
    public float Float { get; set; }
    public double Double { get; set; }
    public decimal Decimal { get; set; }
    public bool Bool { get; set; }
    [Required] public string Text { get; set; } = "";
    public string? NullableText { get; set; }
    [DefaultValue("hello")] public string WithDefault { get; set; } = "hello";
    public Guid Guid { get; set; }
    public DateTime DateTime { get; set; }
    public DateTimeOffset DateTimeOffset { get; set; }
    public DateOnly DateOnly { get; set; }
    public TimeOnly TimeOnly { get; set; }
    public TimeSpan Duration { get; set; }
    public Uri? Website { get; set; }
    [EmailAddress] public string? Email { get; set; }
    public ProductCategory Enum { get; set; }
    public OrderStatus? NullableEnum { get; set; }
    public int? NullableInt { get; set; }
    public int[] Ints { get; set; } = [];
    public List<string> Strings { get; set; } = [];
    public List<ProductCategory> Enums { get; set; } = [];
    public Dictionary<string, int> Map { get; set; } = [];
    public Dimensions Nested { get; set; } = new();
    public List<Address> NestedList { get; set; } = [];
    public int[][] Matrix { get; set; } = [];
    public byte[]? Bytes { get; set; }
}

/* Marks an endpoint as protected by the given security schemes (read by the OpenAPI operation transformer) */
public sealed record RequiresSchemes(params string[] Schemes);

/* Marks an endpoint as deprecated in the spec */
public sealed record DeprecatedEndpoint;

/* Nested multipart/form-data: files inside an object and inside a list of objects */
public sealed class ProductGalleryRequest
{
    [Required] public string Title { get; set; } = "";
    public GallerySlide Cover { get; set; } = new();
    public List<GallerySlide> Slides { get; set; } = [];
}

public sealed class GallerySlide
{
    public string? Caption { get; set; }
    public Microsoft.AspNetCore.Http.IFormFile? File { get; set; }
}
