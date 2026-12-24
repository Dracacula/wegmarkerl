using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;

namespace Wegmarkerl.API.Auth;

public static class SessionAuthHelper
{
    public const string CsrfClaimType = "wegmarkerl_csrf";
    public const string SecurityStampClaimType = "wegmarkerl_stamp";
    public const string AuthTimeClaimType = "auth_time";
    public const string CsrfHeaderName = "X-CSRF-Token";
    public const string SessionCookieName = "wegmarkerl_session";
    public static readonly TimeSpan MaxAbsoluteSessionLifetime = TimeSpan.FromDays(30);

    public static async Task<string> SignInAsync(
        HttpContext context,
        User user,
        ITokenGenerator tokenGenerator,
        string? existingCsrfToken = null)
    {
        var csrfToken = string.IsNullOrWhiteSpace(existingCsrfToken)
            ? tokenGenerator.GenerateUrlSafeToken(32)
            : existingCsrfToken;
        var now = DateTimeOffset.UtcNow;

        var principal = CreatePrincipal(user, csrfToken, now, CookieAuthenticationDefaults.AuthenticationScheme);

        await context.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            principal,
            new AuthenticationProperties
            {
                IsPersistent = true,
                IssuedUtc = now,
                ExpiresUtc = now.AddDays(14),
                AllowRefresh = true
            });

        return csrfToken;
    }

    public static ClaimsPrincipal CreatePrincipal(User user, string csrfToken, DateTimeOffset authTime, string scheme)
    {
        Claim[] claims =
        [
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Email, user.Email),
            new(ClaimTypes.Name, user.DisplayName),
            new(ClaimTypes.Role, user.Role.ToString()),
            new(CsrfClaimType, csrfToken),
            new(SecurityStampClaimType, user.SecurityStamp),
            new(AuthTimeClaimType, authTime.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture))
        ];
        return new ClaimsPrincipal(new ClaimsIdentity(claims, scheme));
    }

    public static Guid GetRequiredUserId(ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(raw, out var id))
        {
            throw new UnauthorizedException("Authentication is required.");
        }
        return id;
    }

    public static string GetCsrfToken(ClaimsPrincipal user) =>
        user.FindFirstValue(CsrfClaimType) ?? string.Empty;
}
