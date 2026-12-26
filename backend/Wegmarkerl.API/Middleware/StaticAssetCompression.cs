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

    // Compressing an answer that holds the CSRF token would leak it (BREACH), so API answers have to be marked one by one.
    public static IApplicationBuilder UseStaticAssetCompression(this IApplicationBuilder app) =>
        app.UseWhen(
            context => !context.Request.Path.StartsWithSegments(ApiPrefix, StringComparison.OrdinalIgnoreCase),
            branch => branch.UseResponseCompression());

    /// <summary>Has to run after routing, which finds the endpoint and with it the mark.</summary>
    public static IApplicationBuilder UseMarkedAnswerCompression(this IApplicationBuilder app) =>
        app.UseWhen(
            context => context.GetEndpoint()?.Metadata.GetMetadata<CompressedAnswerAttribute>() is not null,
            branch => branch.UseResponseCompression());
}
