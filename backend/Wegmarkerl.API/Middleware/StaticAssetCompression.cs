using System.IO.Compression;
using Microsoft.AspNetCore.ResponseCompression;

namespace Wegmarkerl.API.Middleware;

public static class StaticAssetCompression
{
    private const string ApiPrefix = "/api";
    private static readonly string[] ExtraMimeTypes = ["image/svg+xml"];

    public static IServiceCollection AddStaticAssetCompression(this IServiceCollection services) => services
        .Configure<BrotliCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal)
        .Configure<GzipCompressionProviderOptions>(options => options.Level = CompressionLevel.Optimal)
        .AddResponseCompression(options =>
        {
            options.EnableForHttps = true;
            options.MimeTypes = ResponseCompressionDefaults.MimeTypes.Concat(ExtraMimeTypes);
        });

    // Compressing API responses would leak the CSRF token they hold (BREACH).
    public static IApplicationBuilder UseStaticAssetCompression(this IApplicationBuilder app) =>
        app.UseWhen(
            context => !context.Request.Path.StartsWithSegments(ApiPrefix, StringComparison.OrdinalIgnoreCase),
            branch => branch.UseResponseCompression());
}
