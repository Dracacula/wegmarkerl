using System.IdentityModel.Tokens.Jwt;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Auth;

public sealed class RuntimeOidcClient(
    ISettingsStore settingsStore,
    ITokenGenerator tokenGenerator,
    HttpClient httpClient,
    OutboundUrlOptions? urlOptions = null) : IOidcClient
{
    private readonly object _cacheLock = new();
    private long _cachedVersion = -1;
    private ConfigurationManager<OpenIdConnectConfiguration>? _configManager;

    public async Task<OidcLoginChallenge> BuildLoginChallengeAsync(
        string redirectUri,
        string returnUrl,
        CancellationToken cancellationToken = default)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);
        EnsureOidcConfigured(settings);

        var discovery = await GetDiscoveryAsync(settings, cancellationToken);
        await ValidateOidcEndpointAsync(discovery.AuthorizationEndpoint, "OIDC authorization_endpoint", cancellationToken);
        var state = tokenGenerator.GenerateUrlSafeToken(24);
        var nonce = tokenGenerator.GenerateUrlSafeToken(24);
        var codeVerifier = tokenGenerator.GenerateUrlSafeToken(48);
        var codeChallenge = ComputeS256Challenge(codeVerifier);

        var query = new Dictionary<string, string>
        {
            ["client_id"] = settings.OidcClientId,
            ["redirect_uri"] = redirectUri,
            ["response_type"] = "code",
            ["scope"] = string.IsNullOrWhiteSpace(settings.OidcScopes) ? "openid profile email" : settings.OidcScopes,
            ["state"] = state,
            ["nonce"] = nonce,
            ["code_challenge"] = codeChallenge,
            ["code_challenge_method"] = "S256"
        };

        var qs = string.Join("&", query.Select(kv => $"{Uri.EscapeDataString(kv.Key)}={Uri.EscapeDataString(kv.Value)}"));
        var separator = discovery.AuthorizationEndpoint.Contains('?') ? "&" : "?";
        var authorizationUrl = $"{discovery.AuthorizationEndpoint}{separator}{qs}";

        return new OidcLoginChallenge(authorizationUrl, state, codeVerifier, nonce, returnUrl);
    }

    public async Task<OidcUserInfo> ExchangeCodeAsync(
        string code,
        string codeVerifier,
        string expectedNonce,
        string redirectUri,
        CancellationToken cancellationToken = default)
    {
        var settings = await settingsStore.GetAsync(cancellationToken);
        EnsureOidcConfigured(settings);

        var discovery = await GetDiscoveryAsync(settings, cancellationToken);
        await ValidateOidcEndpointAsync(discovery.TokenEndpoint, "OIDC token_endpoint", cancellationToken);
        if (!string.IsNullOrWhiteSpace(discovery.UserInfoEndpoint))
        {
            await ValidateOidcEndpointAsync(discovery.UserInfoEndpoint, "OIDC userinfo_endpoint", cancellationToken);
        }

        var form = new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["code"] = code,
            ["redirect_uri"] = redirectUri,
            ["client_id"] = settings.OidcClientId,
            ["code_verifier"] = codeVerifier
        };
        if (!string.IsNullOrEmpty(settings.OidcClientSecret))
        {
            form["client_secret"] = settings.OidcClientSecret;
        }

        using var response = await httpClient.PostAsync(discovery.TokenEndpoint, new FormUrlEncodedContent(form), cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new UnauthorizedException("OIDC token exchange failed.");
        }

        using var doc = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
        var idToken = doc.RootElement.TryGetProperty("id_token", out var idEl) ? idEl.GetString() : null;
        var accessToken = doc.RootElement.TryGetProperty("access_token", out var atEl) ? atEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(idToken))
        {
            throw new UnauthorizedException("OIDC provider did not return an id_token.");
        }

        var handler = new JwtSecurityTokenHandler { MapInboundClaims = false };
        var validationParams = new TokenValidationParameters
        {
            ValidIssuer = discovery.Issuer,
            ValidAudience = settings.OidcClientId,
            IssuerSigningKeys = discovery.SigningKeys,
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidAlgorithms =
            [
                SecurityAlgorithms.RsaSha256,
                SecurityAlgorithms.RsaSha384,
                SecurityAlgorithms.RsaSha512,
                SecurityAlgorithms.EcdsaSha256,
                SecurityAlgorithms.EcdsaSha384,
                SecurityAlgorithms.EcdsaSha512,
                SecurityAlgorithms.RsaSsaPssSha256
            ]
        };

        ClaimsPrincipal principal;
        try
        {
            principal = handler.ValidateToken(idToken, validationParams, out _);
        }
        catch (SecurityTokenException)
        {
            throw new UnauthorizedException("OIDC token validation failed.");
        }

        var tokenNonce = principal.FindFirst("nonce")?.Value;
        if (!string.Equals(tokenNonce, expectedNonce, StringComparison.Ordinal))
        {
            throw new UnauthorizedException("OIDC nonce validation failed.");
        }

        var sub = principal.FindFirst("sub")?.Value;
        if (string.IsNullOrWhiteSpace(sub))
        {
            throw new UnauthorizedException("OIDC token missing 'sub' claim.");
        }

        var email = principal.FindFirst("email")?.Value ?? string.Empty;
        var emailVerifiedRaw = principal.FindFirst("email_verified")?.Value;
        var emailVerified = string.Equals(emailVerifiedRaw, "true", StringComparison.OrdinalIgnoreCase);

        var displayName = principal.FindFirst("name")?.Value
            ?? principal.FindFirst("preferred_username")?.Value;

        var hasAdminGroupConfig =
            !string.IsNullOrWhiteSpace(settings.OidcAdminGroupClaim) &&
            !string.IsNullOrWhiteSpace(settings.OidcAdminGroupValue);

        var isAdminFromGroup = false;
        if (hasAdminGroupConfig)
        {
            isAdminFromGroup = principal.FindAll(settings.OidcAdminGroupClaim!)
                .Any(c => string.Equals(c.Value, settings.OidcAdminGroupValue, StringComparison.OrdinalIgnoreCase));
        }

        var needsUserInfo =
            string.IsNullOrWhiteSpace(email) ||
            emailVerifiedRaw is null ||
            string.IsNullOrWhiteSpace(displayName) ||
            (hasAdminGroupConfig && !isAdminFromGroup);

        if (needsUserInfo &&
            !string.IsNullOrWhiteSpace(accessToken) &&
            !string.IsNullOrWhiteSpace(discovery.UserInfoEndpoint))
        {
            using var userInfoDoc = await TryFetchUserInfoAsync(discovery.UserInfoEndpoint, accessToken, cancellationToken);
            if (userInfoDoc is not null && userInfoDoc.RootElement.ValueKind == JsonValueKind.Object)
            {
                var root = userInfoDoc.RootElement;
                // OIDC Core 5.3.2: userinfo must carry a sub equal to the id_token sub,
                // otherwise its claims must not be used.
                if (!TryGetJsonString(root, "sub", out var userInfoSub) ||
                    !string.Equals(userInfoSub, sub, StringComparison.Ordinal))
                {
                    throw new UnauthorizedException("OIDC userinfo subject mismatch.");
                }

                if (string.IsNullOrWhiteSpace(email) && TryGetJsonString(root, "email", out var uiEmail))
                {
                    email = uiEmail;
                }

                if (emailVerifiedRaw is null && TryGetJsonBool(root, "email_verified", out var uiVerified))
                {
                    emailVerified = uiVerified;
                }

                if (string.IsNullOrWhiteSpace(displayName))
                {
                    if (TryGetJsonString(root, "name", out var uiName))
                    {
                        displayName = uiName;
                    }
                    else if (TryGetJsonString(root, "preferred_username", out var uiPreferred))
                    {
                        displayName = uiPreferred;
                    }
                }

                if (hasAdminGroupConfig && !isAdminFromGroup)
                {
                    isAdminFromGroup = HasJsonClaimValue(root, settings.OidcAdminGroupClaim!, settings.OidcAdminGroupValue!);
                }
            }
        }

        var issuer = principal.FindFirst("iss")?.Value ?? discovery.Issuer ?? string.Empty;

        return new OidcUserInfo(
            sub,
            email,
            emailVerified,
            string.IsNullOrWhiteSpace(displayName) ? email : displayName,
            isAdminFromGroup,
            issuer);
    }

    private async Task<JsonDocument?> TryFetchUserInfoAsync(
        string userInfoEndpoint,
        string accessToken,
        CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, userInfoEndpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

        try
        {
            using var response = await httpClient.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            return await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or TaskCanceledException)
        {
            if (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            return null;
        }
    }

    private static bool TryGetJsonString(JsonElement obj, string propertyName, out string value)
    {
        if (obj.TryGetProperty(propertyName, out var el) && el.ValueKind == JsonValueKind.String)
        {
            var str = el.GetString();
            if (!string.IsNullOrWhiteSpace(str))
            {
                value = str;
                return true;
            }
        }
        value = string.Empty;
        return false;
    }

    private static bool TryGetJsonBool(JsonElement obj, string propertyName, out bool value)
    {
        if (obj.TryGetProperty(propertyName, out var el))
        {
            if (el.ValueKind == JsonValueKind.True)
            {
                value = true;
                return true;
            }
            if (el.ValueKind == JsonValueKind.False)
            {
                value = false;
                return true;
            }
            if (el.ValueKind == JsonValueKind.String && bool.TryParse(el.GetString(), out var parsed))
            {
                value = parsed;
                return true;
            }
        }
        value = false;
        return false;
    }

    private static bool HasJsonClaimValue(JsonElement obj, string claimName, string expectedValue)
    {
        if (!obj.TryGetProperty(claimName, out var el))
        {
            return false;
        }

        if (el.ValueKind == JsonValueKind.String)
        {
            return string.Equals(el.GetString(), expectedValue, StringComparison.OrdinalIgnoreCase);
        }

        if (el.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in el.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.String &&
                    string.Equals(item.GetString(), expectedValue, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
        }

        return false;
    }

    private async Task<OpenIdConnectConfiguration> GetDiscoveryAsync(RuntimeSettings settings, CancellationToken cancellationToken)
    {
        await ValidateOidcEndpointAsync(settings.OidcIssuerUrl, "OidcIssuerUrl", cancellationToken);

        var currentVersion = settingsStore.Version;
        ConfigurationManager<OpenIdConnectConfiguration> manager;

        lock (_cacheLock)
        {
            if (_configManager is null || _cachedVersion != currentVersion)
            {
                var metadataAddress = $"{settings.OidcIssuerUrl.TrimEnd('/')}/.well-known/openid-configuration";
                var allowHttp = urlOptions?.AllowPrivateProviderUrls ?? IsLocalLoopbackHttp(metadataAddress);
                var retriever = new HttpDocumentRetriever(httpClient)
                {
                    RequireHttps = !allowHttp
                };
                _configManager = new ConfigurationManager<OpenIdConnectConfiguration>(
                    metadataAddress,
                    new OpenIdConnectConfigurationRetriever(),
                    retriever);
                _cachedVersion = currentVersion;
            }
            manager = _configManager;
        }

        return await manager.GetConfigurationAsync(cancellationToken);
    }

    private Task ValidateOidcEndpointAsync(string? url, string fieldName, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(url))
        {
            throw new ValidationException($"{fieldName} is not configured.");
        }

        var allowPrivate = urlOptions?.AllowPrivateProviderUrls ?? IsLocalLoopbackHttp(url);
        return OutboundUrlValidator.ValidateAsync(url, fieldName, allowPrivate, cancellationToken);
    }

    private static bool IsLocalLoopbackHttp(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) &&
        uri.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) &&
        uri.Host is "localhost" or "127.0.0.1";

    private static void EnsureOidcConfigured(RuntimeSettings settings)
    {
        if (!settings.OidcEnabled ||
            string.IsNullOrWhiteSpace(settings.OidcIssuerUrl) ||
            string.IsNullOrWhiteSpace(settings.OidcClientId))
        {
            throw new ValidationException("OIDC login is not configured.");
        }
    }

    private static string ComputeS256Challenge(string verifier)
    {
        var hash = SHA256.HashData(Encoding.ASCII.GetBytes(verifier));
        return Convert.ToBase64String(hash)
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
    }
}
