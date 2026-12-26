using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;

namespace Wegmarkerl.API.Auth;

/// <summary>
/// Runs the server for one person without accounts, as the Android app does on the phone. Any program on the same
/// device can reach a loopback port, so every request needs the access key the app hands to its own web view.
/// </summary>
public static class SingleUserMode
{
    public const string AccessCookieName = "wegmarkerl_app";
    public const int MinAccessKeyLength = 32;
    private const string SchemeName = "SingleUser";
    private const string Section = "Wegmarkerl:SingleUser";

    internal static bool IsEnabled(IConfiguration configuration) => configuration.GetValue<bool>($"{Section}:Enabled");

    public static void AddSingleUserMode(this WebApplicationBuilder builder)
    {
        if (!IsEnabled(builder.Configuration)) return;

        var accessKey = builder.Configuration[$"{Section}:AccessKey"] ?? string.Empty;
        if (accessKey.Length < MinAccessKeyLength)
        {
            throw new InvalidOperationException(
                $"{Section}:AccessKey must have at least {MinAccessKeyLength} characters. Without it anyone who reaches the port would own every trip.");
        }

        builder.Services.AddSingleton(new SingleUserAccessKey(accessKey));
        builder.Services.AddSingleton<SingleUserSession>();
        builder.Services.AddScoped<SingleUserOwner>();
        builder.Services.AddSingleton(new SingleUserOptions(
            builder.Configuration[$"{Section}:DisplayName"],
            builder.Configuration[$"{Section}:Locale"]));
        builder.Services
            .AddAuthentication(SchemeName)
            .AddScheme<AuthenticationSchemeOptions, SingleUserAuthenticationHandler>(SchemeName, null);
    }

    public static async Task InitializeSingleUserAsync(this WebApplication app, IServiceProvider services)
    {
        if (!IsEnabled(app.Configuration)) return;

        var owner = await services.GetRequiredService<SingleUserOwner>().EnsureAsync();
        var csrfToken = services.GetRequiredService<ITokenGenerator>().GenerateUrlSafeToken(32);
        app.Services.GetRequiredService<SingleUserSession>().Principal =
            SessionAuthHelper.CreatePrincipal(owner, csrfToken, DateTimeOffset.UtcNow, SchemeName);
    }

    /// <summary>Must come before everything that answers a request, static files included.</summary>
    public static void UseSingleUserAccessKey(this WebApplication app)
    {
        if (IsEnabled(app.Configuration)) app.UseMiddleware<SingleUserAccessMiddleware>();
    }

    private sealed record SingleUserAccessKey(string Value);

    private sealed class SingleUserSession
    {
        public ClaimsPrincipal? Principal { get; set; }
    }

    private sealed class SingleUserAccessMiddleware(RequestDelegate next, SingleUserAccessKey accessKey)
    {
        private readonly byte[] _expected = Encoding.UTF8.GetBytes(accessKey.Value);

        public Task InvokeAsync(HttpContext context)
        {
            var provided = Encoding.UTF8.GetBytes(context.Request.Cookies[AccessCookieName] ?? string.Empty);
            if (CryptographicOperations.FixedTimeEquals(provided, _expected)) return next(context);

            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        }
    }

    private sealed class SingleUserAuthenticationHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger,
        UrlEncoder encoder,
        SingleUserSession session) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync() =>
            Task.FromResult(session.Principal is { } principal
                ? AuthenticateResult.Success(new AuthenticationTicket(principal, SchemeName))
                : AuthenticateResult.NoResult());
    }
}
