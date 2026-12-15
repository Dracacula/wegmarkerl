using Wegmarkerl.API.Auth;

namespace Wegmarkerl.API.Middleware;

public sealed class SecurityHeadersMiddleware(RequestDelegate next, IConfiguration configuration)
{
    private readonly bool _publicUrlIsHttps = PublicUrlPolicy.IsHttps(configuration);

    private const string DefaultCsp =
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "font-src 'self' data:; img-src 'self' data: blob: https:; " +
        "connect-src 'self' https:; worker-src 'self' blob:; frame-src 'self' blob:; " +
        "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

    private const string AttachmentSandboxCsp = "default-src 'none'; frame-ancestors 'self'; sandbox";
    private const string AttachmentPdfCsp = "default-src 'none'; frame-ancestors 'self'";

    public Task InvokeAsync(HttpContext context)
    {
        context.Response.OnStarting(() =>
        {
            var headers = context.Response.Headers;

            headers["X-Content-Type-Options"] = "nosniff";
            headers["X-Frame-Options"] = "SAMEORIGIN";
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            headers["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=(), payment=(), usb=()";

            if (context.Request.IsHttps || _publicUrlIsHttps)
            {
                headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
            }

            if (IsAttachmentPath(context.Request.Path))
            {
                var isPdf = context.Response.ContentType?.StartsWith("application/pdf", StringComparison.OrdinalIgnoreCase) == true;
                headers["Content-Security-Policy"] = isPdf ? AttachmentPdfCsp : AttachmentSandboxCsp;
                headers["Cache-Control"] = "private, no-store";
            }
            else
            {
                headers["Content-Security-Policy"] = DefaultCsp;
                if (IsNoStoreApiPath(context.Request.Path))
                {
                    headers["Cache-Control"] = "no-store";
                }
            }

            return Task.CompletedTask;
        });

        return next(context);
    }

    private static bool IsAttachmentPath(PathString path)
    {
        var value = path.Value;
        if (string.IsNullOrEmpty(value))
        {
            return false;
        }

        if (value.StartsWith("/api/attachments/", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return value.StartsWith("/api/shares/", StringComparison.OrdinalIgnoreCase) &&
               value.Contains("/attachments/", StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsNoStoreApiPath(PathString path)
    {
        var value = path.Value;
        if (string.IsNullOrEmpty(value))
        {
            return false;
        }

        return value.StartsWith("/api/auth/", StringComparison.OrdinalIgnoreCase) ||
               value.Equals("/api/auth", StringComparison.OrdinalIgnoreCase) ||
               value.StartsWith("/api/admin/", StringComparison.OrdinalIgnoreCase) ||
               value.Equals("/api/admin", StringComparison.OrdinalIgnoreCase);
    }
}
