namespace Wegmarkerl.API.Middleware;

/// <summary>
/// Serves the SPA entry point ONLY when no endpoint matched (context.GetEndpoint() is null)
/// and the request is not an API call. Never uses MapFallback.
/// </summary>
public sealed class SpaFallbackMiddleware(RequestDelegate next, IWebHostEnvironment env)
{
    public async Task InvokeAsync(HttpContext context)
    {
        if (context.GetEndpoint() is null &&
            (HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)) &&
            !context.Request.Path.StartsWithSegments("/api") &&
            !Path.HasExtension(context.Request.Path.Value))
        {
            var index = env.WebRootFileProvider.GetFileInfo("index.html");
            if (index.Exists)
            {
                context.Response.Headers.CacheControl = "no-cache";
                context.Response.ContentType = "text/html; charset=utf-8";
                await context.Response.SendFileAsync(index);
                return;
            }
        }

        await next(context);
    }
}
