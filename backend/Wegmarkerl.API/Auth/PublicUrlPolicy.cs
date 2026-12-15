namespace Wegmarkerl.API.Auth;

/// <summary>
/// When the configured public URL is https, the instance sits behind TLS even if the
/// reverse proxy's forwarded headers are not trusted, so cookies must be Secure and HSTS sent.
/// </summary>
public static class PublicUrlPolicy
{
    public static bool IsHttps(IConfiguration configuration) =>
        Uri.TryCreate(configuration["Wegmarkerl:PublicBaseUrl"]?.Trim(), UriKind.Absolute, out var uri)
        && uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase);
}
