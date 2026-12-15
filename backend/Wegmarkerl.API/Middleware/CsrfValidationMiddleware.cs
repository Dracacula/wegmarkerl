using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Wegmarkerl.API.Auth;

namespace Wegmarkerl.API.Middleware;

public sealed class CsrfValidationMiddleware(RequestDelegate next)
{
    private static readonly HashSet<string> MutatingMethods = new(StringComparer.OrdinalIgnoreCase)
    {
        HttpMethods.Post,
        HttpMethods.Put,
        HttpMethods.Patch,
        HttpMethods.Delete
    };

    private static readonly string[] ExemptPaths =
    [
        "/api/auth/login",
        "/api/auth/register",
        "/api/auth/reset-password"
    ];

    public async Task InvokeAsync(HttpContext context)
    {
        if (context.Request.Path.StartsWithSegments("/api") &&
            MutatingMethods.Contains(context.Request.Method) &&
            context.User.Identity?.IsAuthenticated == true &&
            !ExemptPaths.Any(p => context.Request.Path.Equals(p, StringComparison.OrdinalIgnoreCase)))
        {
            var expected = SessionAuthHelper.GetCsrfToken(context.User);
            var provided = context.Request.Headers[SessionAuthHelper.CsrfHeaderName].FirstOrDefault();

            if (string.IsNullOrEmpty(expected) ||
                string.IsNullOrEmpty(provided) ||
                !FixedTimeEquals(expected, provided))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                context.Response.ContentType = "application/problem+json";
                await context.Response.WriteAsJsonAsync(new ProblemDetails
                {
                    Status = StatusCodes.Status403Forbidden,
                    Title = "Invalid CSRF Token",
                    Detail = $"Missing or invalid {SessionAuthHelper.CsrfHeaderName} header.",
                    Instance = context.Request.Path
                }, options: null, contentType: "application/problem+json");
                return;
            }
        }

        await next(context);
    }

    private static bool FixedTimeEquals(string a, string b)
    {
        var aBytes = Encoding.UTF8.GetBytes(a);
        var bBytes = Encoding.UTF8.GetBytes(b);
        return aBytes.Length == bBytes.Length && CryptographicOperations.FixedTimeEquals(aBytes, bBytes);
    }
}
