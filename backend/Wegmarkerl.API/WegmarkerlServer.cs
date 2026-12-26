using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Wegmarkerl.API.Auth;
using Wegmarkerl.API.Json;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Routing;
using Wegmarkerl.Businesslogic.Security;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.API;

/// <summary>The one composition of the server, shared by the web host (Program) and the Android app.</summary>
public static class WegmarkerlServer
{
    public static WebApplicationBuilder AddWegmarkerlServer(this WebApplicationBuilder builder)
    {
        builder.Services.ConfigureHttpJsonOptions(options =>
        {
            options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
            options.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
            options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
            options.SerializerOptions.Converters.Add(new TimeOnlyJsonConverter());
        });

        builder.Services.AddControllers(options =>
                options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true)
            .AddJsonOptions(options =>
            {
                options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
                options.JsonSerializerOptions.NumberHandling = JsonNumberHandling.Strict;
                options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
                options.JsonSerializerOptions.Converters.Add(new TimeOnlyJsonConverter());
            })
            .ConfigureApiBehaviorOptions(options => options.SuppressMapClientErrors = true);

        builder.Services.AddProblemDetails();
        builder.Services.AddStaticAssetCompression();
        builder.Services.AddMemoryCache(options => options.SizeLimit = 10_000);

        builder.Services.AddSingleton(new OutboundUrlOptions
        {
            AllowPrivateProviderUrls = builder.Configuration.GetValue<bool>("Wegmarkerl:AllowPrivateProviderUrls"),
            TrustedProviderHosts = OutboundUrlOptions.ParseTrustedHosts(builder.Configuration["Wegmarkerl:TrustedProviderHosts"])
        });

        builder.Services.Configure<ForwardedHeadersOptions>(options =>
        {
            var trustForwardedHeaders = builder.Configuration.GetValue<bool>("Wegmarkerl:TrustForwardedHeaders");
            if (!trustForwardedHeaders)
            {
                options.ForwardedHeaders = ForwardedHeaders.None;
                return;
            }

            options.ForwardedHeaders =
                ForwardedHeaders.XForwardedFor |
                ForwardedHeaders.XForwardedProto |
                ForwardedHeaders.XForwardedHost;

            if (builder.Configuration.GetValue<bool>("Wegmarkerl:TrustAllForwardedHeaders"))
            {
                options.KnownIPNetworks.Clear();
                options.KnownProxies.Clear();
                return;
            }

            var rawProxies = builder.Configuration["Wegmarkerl:KnownProxies"];
            if (!string.IsNullOrWhiteSpace(rawProxies))
            {
                foreach (var entry in rawProxies.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    if (IPAddress.TryParse(entry, out var ip))
                    {
                        options.KnownProxies.Add(ip);
                    }
                }
            }

            var rawNetworks = builder.Configuration["Wegmarkerl:KnownNetworks"];
            if (!string.IsNullOrWhiteSpace(rawNetworks))
            {
                foreach (var entry in rawNetworks.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    if (System.Net.IPNetwork.TryParse(entry, out var network))
                    {
                        options.KnownIPNetworks.Add(network);
                    }
                }
            }
        });

        var isTesting = builder.Environment.IsEnvironment("Testing");
        var authPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:AuthPermitLimit") ?? (isTesting ? 10_000 : 20));
        var tilePermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:TilePermitLimit") ?? (isTesting ? 10_000 : 1200));
        var publicPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:PublicPermitLimit") ?? (isTesting ? 10_000 : 90));
        var sharePhotoPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:SharePhotoPermitLimit") ?? (isTesting ? 10_000 : 600));
        var routingPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:RoutingPermitLimit") ?? (isTesting ? 10_000 : 30));
        var weatherPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:WeatherPermitLimit") ?? (isTesting ? 10_000 : 60));

        var stopRoutingPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:StopRoutingPermitLimit") ?? (isTesting ? 10_000 : 60));
        var routingGlobalPermitLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:RoutingGlobalPermitLimit") ?? (isTesting ? 10_000 : 60));
        var loginFailureLimit = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:LoginFailureLimit") ?? 10);
        var loginFailureWindowMinutes = Math.Max(1, builder.Configuration.GetValue<int?>("RateLimiting:LoginFailureWindowMinutes") ?? 15);

        builder.Services.AddSingleton(new RoutingCallBudgetOptions
        {
            PermitLimit = stopRoutingPermitLimit,
            GlobalPermitLimit = routingGlobalPermitLimit,
            Window = TimeSpan.FromMinutes(1)
        });
        builder.Services.AddSingleton(new LoginThrottleOptions
        {
            MaxFailures = loginFailureLimit,
            MaxAccountFailures = Math.Max(loginFailureLimit, builder.Configuration.GetValue<int?>("RateLimiting:LoginAccountFailureLimit") ?? 100),
            Window = TimeSpan.FromMinutes(loginFailureWindowMinutes)
        });
        builder.Services.AddSingleton<ShareTileRateLimiter>();
        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

            options.AddPolicy("auth", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ClientIpPartition.KeyFor(httpContext),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = authPermitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));

            // Map tiles: one map view loads dozens of tiles, so this is far above "public".
            options.AddPolicy("tiles", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ClientIpPartition.KeyFor(httpContext),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = tilePermitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));

            options.AddPolicy("public", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ClientIpPartition.KeyFor(httpContext),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = publicPermitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));

            // A shared photo book asks for every photo again when a page comes back into view.
            options.AddPolicy("sharePhotos", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ClientIpPartition.KeyFor(httpContext),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = sharePhotoPermitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));

            options.AddPolicy("routing", httpContext =>
            {
                var userId = httpContext.User.FindFirstValue(ClaimTypes.NameIdentifier);
                var key = !string.IsNullOrEmpty(userId)
                    ? $"user:{userId}"
                    : $"ip:{ClientIpPartition.KeyFor(httpContext)}";
                return RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: key,
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = routingPermitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    });
            });

            options.AddPolicy("weather", httpContext =>
                RateLimitPartition.GetFixedWindowLimiter(
                    partitionKey: ClientIpPartition.KeyFor(httpContext),
                    factory: _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = weatherPermitLimit,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0
                    }));
        });

        builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(options =>
            {
                options.Cookie.Name = SessionAuthHelper.SessionCookieName;
                options.Cookie.HttpOnly = true;
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.Cookie.SecurePolicy = PublicUrlPolicy.IsHttps(builder.Configuration)
                    ? CookieSecurePolicy.Always
                    : CookieSecurePolicy.SameAsRequest;
                options.Cookie.IsEssential = true;
                options.SlidingExpiration = true;
                options.ExpireTimeSpan = TimeSpan.FromDays(14);
                options.Events = new CookieAuthenticationEvents
                {
                    OnValidatePrincipal = async ctx =>
                    {
                        var rawUserId = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                        if (!Guid.TryParse(rawUserId, out var userId))
                        {
                            ctx.RejectPrincipal();
                            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                            return;
                        }

                        var now = DateTimeOffset.UtcNow;
                        var rawAuthTime = ctx.Principal?.FindFirstValue(SessionAuthHelper.AuthTimeClaimType);
                        var hasValidAuthTime = long.TryParse(rawAuthTime, NumberStyles.Integer, CultureInfo.InvariantCulture, out var authTimeSeconds);
                        if (!hasValidAuthTime ||
                            DateTimeOffset.FromUnixTimeSeconds(authTimeSeconds) + SessionAuthHelper.MaxAbsoluteSessionLifetime <= now ||
                            (ctx.Properties.IssuedUtc is { } issuedUtc && issuedUtc + SessionAuthHelper.MaxAbsoluteSessionLifetime <= now))
                        {
                            ctx.RejectPrincipal();
                            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                            return;
                        }

                        var cookieStamp = ctx.Principal?.FindFirstValue(SessionAuthHelper.SecurityStampClaimType);
                        if (string.IsNullOrEmpty(cookieStamp))
                        {
                            ctx.RejectPrincipal();
                            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                            return;
                        }

                        var db = ctx.HttpContext.RequestServices.GetRequiredService<IWegmarkerlDbContext>();
                        var user = await db.Users
                            .AsNoTracking()
                            .Where(u => u.Id == userId)
                            .Select(u => new { u.Id, u.IsActive, u.Role, u.SecurityStamp })
                            .FirstOrDefaultAsync(ctx.HttpContext.RequestAborted);

                        if (user is null ||
                            !user.IsActive ||
                            string.IsNullOrEmpty(user.SecurityStamp) ||
                            !FixedTimeStampEquals(cookieStamp, user.SecurityStamp))
                        {
                            ctx.RejectPrincipal();
                            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                            return;
                        }

                        var expectedRole = user.Role.ToString();
                        var currentRole = ctx.Principal?.FindFirstValue(ClaimTypes.Role);
                        if (!string.Equals(currentRole, expectedRole, StringComparison.Ordinal) &&
                            ctx.Principal?.Identity is ClaimsIdentity existingIdentity)
                        {
                            var updatedIdentity = existingIdentity.Clone();
                            foreach (var roleClaim in updatedIdentity.FindAll(ClaimTypes.Role).ToList())
                            {
                                updatedIdentity.RemoveClaim(roleClaim);
                            }
                            updatedIdentity.AddClaim(new Claim(ClaimTypes.Role, expectedRole));
                            ctx.ReplacePrincipal(new ClaimsPrincipal(updatedIdentity));
                            ctx.ShouldRenew = true;
                        }
                    },
                    OnRedirectToLogin = ctx =>
                    {
                        ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
                        return Task.CompletedTask;
                    },
                    OnRedirectToAccessDenied = ctx =>
                    {
                        ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
                        return Task.CompletedTask;
                    }
                };
            });

        builder.Services.AddAuthorizationBuilder()
            .AddPolicy("AdminOnly", policy => policy.RequireRole(UserRole.Admin.ToString()));

        builder.AddSingleUserMode();

        builder.Services.AddWegmarkerlDataAccess(builder.Configuration);
        builder.Services.AddWegmarkerlBusinesslogic(builder.Configuration);

        return builder;
    }

    public static async Task InitializeWegmarkerlAsync(this WebApplication app)
    {
        using (var scope = app.Services.CreateScope())
        {
            var initializer = scope.ServiceProvider.GetRequiredService<DatabaseInitializer>();
            await initializer.InitializeAsync();
            await app.InitializeSingleUserAsync(scope.ServiceProvider);
            var countryBackfill = scope.ServiceProvider.GetRequiredService<CountryCodeBackfillService>();
            await countryBackfill.RunAsync();

            var db = scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>();
            if (!await db.Users.AnyAsync())
            {
                var setupTokens = app.Services.GetRequiredService<SetupTokenProvider>();
                var startupLogger = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Wegmarkerl.Setup");
                if (setupTokens.IsConfigured)
                {
                    startupLogger.LogWarning(
                        "No accounts exist yet. Register the first admin with the setup token from WEGMARKERL_SETUP_TOKEN.");
                }
                else
                {
                    startupLogger.LogWarning(
                        "No accounts exist yet. Register the first admin with this one-time setup token: {SetupToken} (it changes on every restart until an account exists).",
                        setupTokens.Token);
                }
            }
        }
    }

    public static WebApplication UseWegmarkerlServer(this WebApplication app)
    {
        app.UseSingleUserAccessKey();
        app.UseForwardedHeaders();
        app.UseMiddleware<SecurityHeadersMiddleware>();
        app.UseMiddleware<ExceptionHandlingMiddleware>();
        app.UseStaticAssetCompression();
        app.UseStaticFiles(new StaticFileOptions
        {
            OnPrepareResponse = ctx =>
            {
                var path = ctx.Context.Request.Path.Value ?? string.Empty;
                if (path.Equals("/sw.js", StringComparison.OrdinalIgnoreCase) ||
                    path.Equals("/index.html", StringComparison.OrdinalIgnoreCase) ||
                    path.Equals("/manifest.webmanifest", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.Context.Response.Headers.CacheControl = "no-cache";
                }
                else if (path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
                }
            }
        });
        app.UseRouting();
        // On the phone the answers never leave the device, so compressing them only costs time.
        if (!SingleUserMode.IsEnabled(app.Configuration)) app.UseMarkedAnswerCompression();
        app.UseAuthentication();
        app.UseRateLimiter();
        app.UseMiddleware<CsrfValidationMiddleware>();
        app.UseAuthorization();
        app.UseMiddleware<SpaFallbackMiddleware>();

        app.MapControllers();

        return app;
    }

    private static bool FixedTimeStampEquals(string a, string b)
    {
        var aBytes = Encoding.UTF8.GetBytes(a);
        var bBytes = Encoding.UTF8.GetBytes(b);
        return aBytes.Length == bBytes.Length && CryptographicOperations.FixedTimeEquals(aBytes, bBytes);
    }
}
