using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using Wegmarkerl.Businesslogic.Auth;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Helpers;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class OidcTests
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    [Fact]
    public async Task RuntimeOidcClient_FallsBackToUserInfo_WhenClaimsMissingFromIdToken()
    {
        using var rsa = RSA.Create(2048);
        var jwk = JsonWebKeyConverter.ConvertFromRSASecurityKey(new RsaSecurityKey(rsa) { KeyId = "test-kid" });
        const string issuer = "http://localhost:9000/application/o/wegmarkerl";
        const string clientId = "wegmarkerl-client";
        const string nonce = "expected-nonce-123";

        var idToken = CreateSignedJwt(rsa, "test-kid", issuer, clientId,
        [
            new Claim("sub", "authentik-sub-1"),
            new Claim("nonce", nonce)
        ]);

        var userInfoCalls = 0;
        var handler = new StubHttpMessageHandler(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.EndsWith("/.well-known/openid-configuration", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    issuer,
                    authorization_endpoint = $"{issuer}/authorize/",
                    token_endpoint = $"{issuer}/token/",
                    userinfo_endpoint = $"{issuer}/userinfo/",
                    jwks_uri = $"{issuer}/jwks/"
                });
            }

            if (url.EndsWith("/jwks/", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    keys = new[]
                    {
                        new { kty = jwk.Kty, kid = jwk.Kid, use = "sig", alg = "RS256", n = jwk.N, e = jwk.E }
                    }
                });
            }

            if (url.EndsWith("/token/", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    id_token = idToken,
                    access_token = "access-token-xyz",
                    token_type = "Bearer"
                });
            }

            if (url.EndsWith("/userinfo/", StringComparison.Ordinal))
            {
                userInfoCalls++;
                Assert.Equal("Bearer", req.Headers.Authorization?.Scheme);
                Assert.Equal("access-token-xyz", req.Headers.Authorization?.Parameter);
                return JsonResponse(new
                {
                    sub = "authentik-sub-1",
                    email = "alex@example.com",
                    email_verified = true,
                    name = "Alex",
                    groups = new[] { "users", "wegmarkerl-admins" }
                });
            }

            return new HttpResponseMessage(HttpStatusCode.NotFound);
        });

        var settings = new RuntimeSettings
        {
            OidcEnabled = true,
            OidcIssuerUrl = issuer,
            OidcClientId = clientId,
            OidcAdminGroupClaim = "groups",
            OidcAdminGroupValue = "wegmarkerl-admins"
        };

        var client = new RuntimeOidcClient(new StaticSettingsStore(settings), new StubTokenGenerator(), new HttpClient(handler));
        var info = await client.ExchangeCodeAsync("code-1", "verifier-1", nonce, "http://localhost:5000/api/auth/oidc/callback");

        Assert.Equal(1, userInfoCalls);
        Assert.Equal("authentik-sub-1", info.Subject);
        Assert.Equal("alex@example.com", info.Email);
        Assert.True(info.EmailVerified);
        Assert.Equal("Alex", info.DisplayName);
        Assert.True(info.IsAdminFromGroup);
    }

    [Fact]
    public async Task RuntimeOidcClient_RejectsUserInfo_WhenSubjectMismatches()
    {
        using var rsa = RSA.Create(2048);
        var jwk = JsonWebKeyConverter.ConvertFromRSASecurityKey(new RsaSecurityKey(rsa) { KeyId = "test-kid" });
        const string issuer = "http://localhost:9001/application/o/wegmarkerl";
        const string clientId = "wegmarkerl-client";
        const string nonce = "expected-nonce-456";

        var idToken = CreateSignedJwt(rsa, "test-kid", issuer, clientId,
        [
            new Claim("sub", "sub-from-id-token"),
            new Claim("nonce", nonce)
        ]);

        var handler = new StubHttpMessageHandler(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.EndsWith("/.well-known/openid-configuration", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    issuer,
                    authorization_endpoint = $"{issuer}/authorize/",
                    token_endpoint = $"{issuer}/token/",
                    userinfo_endpoint = $"{issuer}/userinfo/",
                    jwks_uri = $"{issuer}/jwks/"
                });
            }
            if (url.EndsWith("/jwks/", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    keys = new[]
                    {
                        new { kty = jwk.Kty, kid = jwk.Kid, use = "sig", alg = "RS256", n = jwk.N, e = jwk.E }
                    }
                });
            }
            if (url.EndsWith("/token/", StringComparison.Ordinal))
            {
                return JsonResponse(new { id_token = idToken, access_token = "tok" });
            }
            if (url.EndsWith("/userinfo/", StringComparison.Ordinal))
            {
                return JsonResponse(new { sub = "different-sub", email = "victim@example.com", email_verified = true });
            }
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        });

        var settings = new RuntimeSettings
        {
            OidcEnabled = true,
            OidcIssuerUrl = issuer,
            OidcClientId = clientId
        };

        var client = new RuntimeOidcClient(new StaticSettingsStore(settings), new StubTokenGenerator(), new HttpClient(handler));

        await Assert.ThrowsAsync<UnauthorizedException>(() =>
            client.ExchangeCodeAsync("code-1", "verifier-1", nonce, "http://localhost:5000/api/auth/oidc/callback"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task RuntimeOidcClient_RejectsIdToken_WithoutNonEmptySubject(string? subject)
    {
        var claims = new List<Claim>
        {
            new("nonce", "nonce-sub"),
            new("email", "nosub@example.com"),
            new("email_verified", "true"),
            new("name", "No Sub")
        };
        if (subject is not null)
        {
            claims.Add(new Claim("sub", subject));
        }

        var (client, userInfoCalls) = CreateOidcClient(claims, userInfo: new { sub = "idp-sub", email = "nosub@example.com" });

        await Assert.ThrowsAsync<UnauthorizedException>(() =>
            client.ExchangeCodeAsync("code-1", "verifier-1", "nonce-sub", "http://localhost:5000/api/auth/oidc/callback"));
        Assert.Equal(0, userInfoCalls());
    }

    [Fact]
    public async Task RuntimeOidcClient_RejectsUserInfo_WithoutSubject()
    {
        // id_token lacks email, so the client must consult userinfo; a userinfo document without
        // sub cannot be bound to the authenticated subject (OIDC Core 5.3.2) and must not be used.
        var (client, userInfoCalls) = CreateOidcClient(
            [new Claim("sub", "idp-sub"), new Claim("nonce", "nonce-ui")],
            userInfo: new { email = "victim@example.com", email_verified = true, name = "Victim" });

        await Assert.ThrowsAsync<UnauthorizedException>(() =>
            client.ExchangeCodeAsync("code-1", "verifier-1", "nonce-ui", "http://localhost:5000/api/auth/oidc/callback"));
        Assert.Equal(1, userInfoCalls());
    }

    private static (RuntimeOidcClient Client, Func<int> UserInfoCalls) CreateOidcClient(IEnumerable<Claim> idTokenClaims, object userInfo)
    {
        var rsa = RSA.Create(2048);
        var jwk = JsonWebKeyConverter.ConvertFromRSASecurityKey(new RsaSecurityKey(rsa) { KeyId = "test-kid" });
        var issuer = $"http://localhost:9100/{Guid.NewGuid():N}";
        const string clientId = "wegmarkerl-client";
        var idToken = CreateSignedJwt(rsa, "test-kid", issuer, clientId, idTokenClaims);

        var userInfoCalls = 0;
        var handler = new StubHttpMessageHandler(req =>
        {
            var url = req.RequestUri!.ToString();
            if (url.EndsWith("/.well-known/openid-configuration", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    issuer,
                    authorization_endpoint = $"{issuer}/authorize/",
                    token_endpoint = $"{issuer}/token/",
                    userinfo_endpoint = $"{issuer}/userinfo/",
                    jwks_uri = $"{issuer}/jwks/"
                });
            }
            if (url.EndsWith("/jwks/", StringComparison.Ordinal))
            {
                return JsonResponse(new
                {
                    keys = new[] { new { kty = jwk.Kty, kid = jwk.Kid, use = "sig", alg = "RS256", n = jwk.N, e = jwk.E } }
                });
            }
            if (url.EndsWith("/token/", StringComparison.Ordinal))
            {
                return JsonResponse(new { id_token = idToken, access_token = "tok" });
            }
            if (url.EndsWith("/userinfo/", StringComparison.Ordinal))
            {
                userInfoCalls++;
                return JsonResponse(userInfo);
            }
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        });

        var settings = new RuntimeSettings { OidcEnabled = true, OidcIssuerUrl = issuer, OidcClientId = clientId };
        var client = new RuntimeOidcClient(new StaticSettingsStore(settings), new StubTokenGenerator(), new HttpClient(handler));
        return (client, () => userInfoCalls);
    }

    [Fact]
    public async Task AuthService_OidcRequireVerifiedEmail_ControlsUnverifiedLinkAndProvision()
    {
        await using var factory = new WegmarkerlWebApplicationFactory();
        var adminClient = factory.CreateCookieClient();

        var regResp = await adminClient.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("owner@example.com", "Owner", "StrongPass!123", SetupToken: TestSetup.Token));
        regResp.EnsureSuccessStatusCode();
        var me = await regResp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        adminClient.DefaultRequestHeaders.Remove("X-CSRF-Token");
        adminClient.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);

        var initialSettings = await adminClient.GetFromJsonAsync<AdminSettingsDto>("/api/admin/settings", JsonOptions);
        Assert.NotNull(initialSettings);
        Assert.True(initialSettings!.OidcRequireVerifiedEmail);

        // Default OidcRequireVerifiedEmail = true: unverified link gives Conflict, unverified provision gives Forbidden.
        using (var scope = factory.Services.CreateScope())
        {
            var authService = scope.ServiceProvider.GetRequiredService<AuthService>();

            await Assert.ThrowsAsync<ConflictException>(() =>
                authService.ResolveOrProvisionOidcUserAsync(
                    new OidcUserInfo("authentik-owner", "owner@example.com", EmailVerified: false, "Owner", false)));

            await Assert.ThrowsAsync<ForbiddenException>(() =>
                authService.ResolveOrProvisionOidcUserAsync(
                    new OidcUserInfo("authentik-new", "newuser@example.com", EmailVerified: false, "New User", false)));
        }

        var updateReq = new UpdateAdminSettingsRequest(
            AllowLocalRegistration: initialSettings.AllowLocalRegistration,
            AllowOidcAutoProvision: true,
            OidcEnabled: true,
            OidcDisplayName: "Authentik",
            OidcIssuerUrl: "https://auth.example.com/application/o/wegmarkerl/",
            OidcClientId: "wegmarkerl",
            OidcClientSecret: null,
            OidcScopes: initialSettings.OidcScopes,
            OidcAdminGroupClaim: initialSettings.OidcAdminGroupClaim,
            OidcAdminGroupValue: initialSettings.OidcAdminGroupValue,
            OsmTileUrl: initialSettings.OsmTileUrl,
            OsmTileAttribution: initialSettings.OsmTileAttribution,
            RoutingProvider: initialSettings.RoutingProvider,
            RoutingBaseUrl: initialSettings.RoutingBaseUrl,
            RoutingApiKey: null,
            GeocodingProvider: initialSettings.GeocodingProvider,
            GeocodingBaseUrl: initialSettings.GeocodingBaseUrl,
            MaxUploadMb: initialSettings.MaxUploadMb,
            DefaultUnits: initialSettings.DefaultUnits,
            WeatherProvider: initialSettings.WeatherProvider,
            WeatherBaseUrl: initialSettings.WeatherBaseUrl,
            WeatherApiKey: null,
            DefaultTemperatureUnit: initialSettings.DefaultTemperatureUnit,
            OidcRequireVerifiedEmail: false);

        var putResp = await adminClient.PutAsJsonAsync("/api/admin/settings", updateReq);
        putResp.EnsureSuccessStatusCode();
        var updatedSettings = await putResp.Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions);
        Assert.NotNull(updatedSettings);
        Assert.False(updatedSettings!.OidcRequireVerifiedEmail);

        // Even with OidcRequireVerifiedEmail = false, unverified auto-link to an existing account is always
        // rejected with Conflict; verified auto-link and unverified new-user provision succeed.
        using (var scope = factory.Services.CreateScope())
        {
            var authService = scope.ServiceProvider.GetRequiredService<AuthService>();

            await Assert.ThrowsAsync<ConflictException>(() =>
                authService.ResolveOrProvisionOidcUserAsync(
                    new OidcUserInfo("authentik-owner", "owner@example.com", EmailVerified: false, "Owner", false)));

            var linked = await authService.ResolveOrProvisionOidcUserAsync(
                new OidcUserInfo("authentik-owner", "owner@example.com", EmailVerified: true, "Owner", false));
            Assert.Equal("owner@example.com", linked.Email);

            var provisioned = await authService.ResolveOrProvisionOidcUserAsync(
                new OidcUserInfo("authentik-new", "newuser@example.com", EmailVerified: false, "New User", false));
            Assert.Equal("newuser@example.com", provisioned.Email);
        }
    }

    private static string CreateSignedJwt(RSA rsa, string kid, string issuer, string audience, IEnumerable<Claim> claims)
    {
        var key = new RsaSecurityKey(rsa) { KeyId = kid };
        var creds = new SigningCredentials(key, SecurityAlgorithms.RsaSha256);
        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: DateTime.UtcNow.AddMinutes(10),
            signingCredentials: creds);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static HttpResponseMessage JsonResponse(object payload) =>
        new(HttpStatusCode.OK)
        {
            Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json")
        };

    private sealed class StubHttpMessageHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(responder(request));
    }

    private sealed class StaticSettingsStore(RuntimeSettings settings) : ISettingsStore
    {
        public long Version => 1;
        public Task<RuntimeSettings> GetAsync(CancellationToken cancellationToken = default) => Task.FromResult(settings);
        public Task<RuntimeSettings> UpdateAsync(UpdateAdminSettingsRequest request, Guid updatedByUserId, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
        public Task EnsureDefaultsAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class StubTokenGenerator : ITokenGenerator
    {
        public string GenerateUrlSafeToken(int byteLength = 32) => "stub-token";
        public string HashToken(string rawToken) => rawToken;
    }
}
