using System.Reflection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace Folio.AspNetCore;

/// <summary>
/// The UI files embedded in this assembly, looked up by the resource names the project file
/// gives them: <c>folio/index.html</c>, <c>folio/js/app.js</c>. The names always use '/', so a
/// package built on Linux and one built on Windows are the same. (Up to 1.6.0 a generated file
/// manifest was used instead; built on Linux, it broke the package.)
/// </summary>
internal sealed class FolioUiFiles : IFileProvider
{
    private const string ResourcePrefix = "folio/";

    private readonly Dictionary<string, IFileInfo> _files = new(StringComparer.OrdinalIgnoreCase);

    public FolioUiFiles()
    {
        var assembly = typeof(FolioUiFiles).Assembly;
        var lastModified = LastModifiedOf(assembly);

        foreach (var resource in assembly.GetManifestResourceNames())
        {
            if (resource.StartsWith(ResourcePrefix, StringComparison.Ordinal))
            {
                _files[resource[ResourcePrefix.Length..]] = new EmbeddedFile(assembly, resource, lastModified);
            }
        }
    }

    public IFileInfo GetFileInfo(string subpath) =>
        _files.TryGetValue(subpath.TrimStart('/'), out var file) ? file : new NotFoundFileInfo(subpath);

    public IDirectoryContents GetDirectoryContents(string subpath) => NotFoundDirectoryContents.Singleton;

    public IChangeToken Watch(string filter) => NullChangeToken.Singleton;

    private static DateTimeOffset LastModifiedOf(Assembly assembly)
    {
        try
        {
            // Empty in a single-file app
            if (assembly.Location is { Length: > 0 } location)
            {
                return File.GetLastWriteTimeUtc(location);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
        }

        return DateTimeOffset.UtcNow;
    }

    private sealed class EmbeddedFile : IFileInfo
    {
        private readonly Assembly _assembly;
        private readonly string _resource;

        public EmbeddedFile(Assembly assembly, string resource, DateTimeOffset lastModified)
        {
            _assembly = assembly;
            _resource = resource;
            LastModified = lastModified;
            Name = resource[(resource.LastIndexOf('/') + 1)..];
            using var stream = CreateReadStream();
            Length = stream.Length;
        }

        public bool Exists => true;

        public bool IsDirectory => false;

        public DateTimeOffset LastModified { get; }

        public long Length { get; }

        public string Name { get; }

        public string? PhysicalPath => null;

        public Stream CreateReadStream() => _assembly.GetManifestResourceStream(_resource)!;
    }
}
