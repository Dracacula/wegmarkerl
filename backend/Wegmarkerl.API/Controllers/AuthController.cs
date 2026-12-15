using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wegmarkerl.API.Auth;
using Wegmarkerl.API.Middleware;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    AuthService authService,
    ITokenGenerator tokenGenerator,
    AtlasService atlasService) : ControllerBase
{
    private const string OidcCookieName = "wegmarkerl_oidc_tx";
    private const string OidcProtectorPurpose = "Wegmarkerl.OidcTx.v1";

    private sealed record OidcTxState(string State, string CodeVerifier, string Nonce, string ReturnUrl);

    [HttpGet("status")]
    public async Task<IActionResult> Status(CancellationToken ct) =>
        Ok(await authService.GetStatusAsync(ct));

    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        if (User.Identity?.IsAuthenticated != true)
        {
            return Unauthorized();
        }

        var user = await authService.GetUserByIdAsync(SessionAuthHelper.GetRequiredUserId(User), ct);
        var atlasWaiting = await atlasService.GetWaitingCountAsync(user.Id, ct);
        return Ok(ToMeDto(user, SessionAuthHelper.GetCsrfToken(User), atlasWaiting));
    }

    [HttpGet("csrf")]
    public IActionResult Csrf()
    {
        if (User.Identity?.IsAuthenticated != true)
        {
            return Unauthorized();
        }

        return Ok(new { csrfToken = SessionAuthHelper.GetCsrfToken(User) });
    }

    [EnableRateLimiting("auth")]
    [HttpPost("register")]
    public async Task<IActionResult> Register(RegisterRequest request, CancellationToken ct)
    {
        var user = await authService.RegisterAsync(request, ct);
        var csrf = await SessionAuthHelper.SignInAsync(HttpContext, user, tokenGenerator);
        var atlasWaiting = await atlasService.GetWaitingCountAsync(user.Id, ct);
        return Created("/api/auth/me", ToMeDto(user, csrf, atlasWaiting));
    }

    [EnableRateLimiting("auth")]
    [HttpPost("login")]
    public async Task<IActionResult> Login(LoginRequest request, CancellationToken ct)
    {
        var user = await authService.LoginAsync(request, ct, ClientIpPartition.KeyFor(HttpContext));
        var csrf = await SessionAuthHelper.SignInAsync(HttpContext, user, tokenGenerator);
        var atlasWaiting = await atlasService.GetWaitingCountAsync(user.Id, ct);
        return Ok(ToMeDto(user, csrf, atlasWaiting));
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        if (User.Identity?.IsAuthenticated == true &&
            Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            await authService.InvalidateSessionsAsync(userId, ct);
        }

        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return NoContent();
    }

    [Authorize]
    [HttpPatch("me")]
    public async Task<IActionResult> UpdateMe(UpdateMeRequest request, CancellationToken ct)
    {
        var user = await authService.UpdateMeAsync(SessionAuthHelper.GetRequiredUserId(User), request, ct);
        var atlasWaiting = await atlasService.GetWaitingCountAsync(user.Id, ct);
        return Ok(ToMeDto(user, SessionAuthHelper.GetCsrfToken(User), atlasWaiting));
    }

    [EnableRateLimiting("auth")]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken ct)
    {
        await authService.ResetPasswordAsync(request, ct);
        return NoContent();
    }

    [Authorize]
    [EnableRateLimiting("auth")]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        var userId = SessionAuthHelper.GetRequiredUserId(User);
        var existingCsrf = SessionAuthHelper.GetCsrfToken(User);
        var updatedUser = await authService.ChangePasswordAsync(userId, request, ct);
        await SessionAuthHelper.SignInAsync(HttpContext, updatedUser, tokenGenerator, existingCsrf);
        return NoContent();
    }

    [EnableRateLimiting("auth")]
    [HttpGet("oidc/login")]
    public async Task<IActionResult> OidcLogin(
        string? returnUrl,
        [FromServices] IConfiguration configuration,
        [FromServices] IOidcClient oidcClient,
        [FromServices] IDataProtectionProvider dp,
        CancellationToken ct)
    {
        var redirectUri = $"{ResolvePublicOrigin(configuration)}/api/auth/oidc/callback";
        var challenge = await oidcClient.BuildLoginChallengeAsync(redirectUri, SanitizeReturnUrl(returnUrl), ct);

        var protector = dp.CreateProtector(OidcProtectorPurpose);
        var payload = protector.Protect(JsonSerializer.Serialize(new OidcTxState(
            challenge.State, challenge.CodeVerifier, challenge.Nonce, challenge.ReturnUrl)));

        Response.Cookies.Append(OidcCookieName, payload, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Secure = Request.IsHttps || PublicUrlPolicy.IsHttps(configuration),
            MaxAge = TimeSpan.FromMinutes(10),
            IsEssential = true
        });

        return Redirect(challenge.AuthorizationUrl);
    }

    [EnableRateLimiting("auth")]
    [HttpGet("oidc/callback")]
    public async Task<IActionResult> OidcCallback(
        string? code,
        string? state,
        [FromServices] IConfiguration configuration,
        [FromServices] IOidcClient oidcClient,
        [FromServices] IDataProtectionProvider dp,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(state))
        {
            throw new UnauthorizedException("Missing OIDC callback parameters.");
        }

        if (!Request.Cookies.TryGetValue(OidcCookieName, out var rawTx) || string.IsNullOrWhiteSpace(rawTx))
        {
            throw new UnauthorizedException("Missing OIDC login state cookie.");
        }

        Response.Cookies.Delete(OidcCookieName);

        OidcTxState? tx;
        try
        {
            var protector = dp.CreateProtector(OidcProtectorPurpose);
            tx = JsonSerializer.Deserialize<OidcTxState>(protector.Unprotect(rawTx));
        }
        catch
        {
            throw new UnauthorizedException("Invalid OIDC state cookie.");
        }

        if (tx is null || !string.Equals(tx.State, state, StringComparison.Ordinal))
        {
            throw new UnauthorizedException("OIDC state mismatch.");
        }

        var redirectUri = $"{ResolvePublicOrigin(configuration)}/api/auth/oidc/callback";
        var userInfo = await oidcClient.ExchangeCodeAsync(code, tx.CodeVerifier, tx.Nonce, redirectUri, ct);
        var user = await authService.ResolveOrProvisionOidcUserAsync(userInfo, ct);
        await SessionAuthHelper.SignInAsync(HttpContext, user, tokenGenerator);

        return Redirect(SanitizeReturnUrl(tx.ReturnUrl));
    }

    private static UserMeDto ToMeDto(Entities.User user, string csrf, int atlasWaiting) =>
        new(user.Id, user.Email, user.DisplayName, user.Role, user.Locale, csrf, atlasWaiting);

    private string ResolvePublicOrigin(IConfiguration configuration)
    {
        var configured = configuration["Wegmarkerl:PublicBaseUrl"]?.Trim();
        return !string.IsNullOrEmpty(configured)
            ? configured.TrimEnd('/')
            : $"{Request.Scheme}://{Request.Host}";
    }

    private static string SanitizeReturnUrl(string? returnUrl)
    {
        if (string.IsNullOrWhiteSpace(returnUrl) ||
            returnUrl.Any(c => char.IsControl(c) || c == '\\') ||
            !returnUrl.StartsWith('/') ||
            returnUrl.StartsWith("//", StringComparison.Ordinal))
        {
            return "/";
        }

        return returnUrl;
    }
}
