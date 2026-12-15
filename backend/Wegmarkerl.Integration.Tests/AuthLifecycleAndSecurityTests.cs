using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class AuthLifecycleAndSecurityTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string name,
        string password = "Password123!",
        string? inviteToken = null)
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, name, password, inviteToken, SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static async Task<UserMeDto> LoginAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static string ExtractResetToken(ResetLinkDto dto)
    {
        var marker = "/reset-password/";
        var idx = dto.ResetUrl.IndexOf(marker, StringComparison.Ordinal);
        Assert.True(idx >= 0, $"Unexpected ResetUrl format: {dto.ResetUrl}");
        return Uri.UnescapeDataString(dto.ResetUrl[(idx + marker.Length)..]);
    }

    private static UpdateAdminSettingsRequest BuildSettingsRequest(AdminSettingsDto current, bool? allowLocalRegistration = null) =>
        new(
            AllowLocalRegistration: allowLocalRegistration ?? current.AllowLocalRegistration,
            AllowOidcAutoProvision: current.AllowOidcAutoProvision,
            OidcEnabled: current.OidcEnabled,
            OidcDisplayName: current.OidcDisplayName,
            OidcIssuerUrl: current.OidcIssuerUrl,
            OidcClientId: current.OidcClientId,
            OidcClientSecret: null,
            OidcScopes: current.OidcScopes,
            OidcAdminGroupClaim: current.OidcAdminGroupClaim,
            OidcAdminGroupValue: current.OidcAdminGroupValue,
            OsmTileUrl: current.OsmTileUrl,
            OsmTileAttribution: current.OsmTileAttribution,
            RoutingProvider: current.RoutingProvider,
            RoutingBaseUrl: current.RoutingBaseUrl,
            RoutingApiKey: null,
            GeocodingProvider: current.GeocodingProvider,
            GeocodingBaseUrl: current.GeocodingBaseUrl,
            MaxUploadMb: current.MaxUploadMb,
            DefaultUnits: current.DefaultUnits,
            WeatherProvider: current.WeatherProvider,
            WeatherBaseUrl: current.WeatherBaseUrl,
            WeatherApiKey: null,
            DefaultTemperatureUnit: current.DefaultTemperatureUnit,
            OidcRequireVerifiedEmail: current.OidcRequireVerifiedEmail,
            MapProvider: current.MapProvider,
            GoogleMapType: current.GoogleMapType,
            GoogleApiKey: null,
            TileMaxZoom: current.TileMaxZoom);

    [Fact]
    public async Task DemotedAdmin_ExistingCookieImmediatelyLosesAdminAccessAndCannotRePromoteSelf()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin1Client = factory.CreateCookieClient();
        using var admin2Client = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(admin1Client, "admin1@sec01.test", "Admin One");
        var user2 = await RegisterAndAttachCsrfAsync(admin2Client, "admin2@sec01.test", "Admin Two");

        var promoteResp = await admin1Client.PatchAsJsonAsync(
            $"/api/admin/users/{user2.Id}",
            new UpdateAdminUserRequest(Role: UserRole.Admin), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, promoteResp.StatusCode);

        await LoginAndAttachCsrfAsync(admin2Client, "admin2@sec01.test");
        Assert.Equal(HttpStatusCode.OK, (await admin2Client.GetAsync("/api/admin/users")).StatusCode);

        var demoteResp = await admin1Client.PatchAsJsonAsync(
            $"/api/admin/users/{user2.Id}",
            new UpdateAdminUserRequest(Role: UserRole.User), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, demoteResp.StatusCode);

        var listResp = await admin2Client.GetAsync("/api/admin/users");
        Assert.True(
            listResp.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized,
            $"Expected 403 or 401 for demoted admin, got {listResp.StatusCode}");

        var selfPromoteResp = await admin2Client.PatchAsJsonAsync(
            $"/api/admin/users/{user2.Id}",
            new UpdateAdminUserRequest(Role: UserRole.Admin), JsonOptions);
        Assert.True(
            selfPromoteResp.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized,
            $"Expected 403 or 401 on self re-promotion, got {selfPromoteResp.StatusCode}");
    }

    [Fact]
    public async Task SessionInvalidation_PasswordChangeResetAdminSetAndLogout_InvalidateOtherSessions()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var sessionA = factory.CreateCookieClient();
        using var sessionB = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(adminClient, "admin@sec02.test", "Admin");
        var user = await RegisterAndAttachCsrfAsync(sessionA, "user@sec02.test", "User", "Password123!");
        await LoginAndAttachCsrfAsync(sessionB, "user@sec02.test", "Password123!");

        Assert.Equal(HttpStatusCode.OK, (await sessionB.GetAsync("/api/auth/me")).StatusCode);

        var changeResp = await sessionA.PostAsJsonAsync(
            "/api/auth/change-password",
            new ChangePasswordRequest("Password123!", "NewPass456!"));
        Assert.Equal(HttpStatusCode.NoContent, changeResp.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await sessionA.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sessionB.GetAsync("/api/auth/me")).StatusCode);

        await LoginAndAttachCsrfAsync(sessionB, "user@sec02.test", "NewPass456!");
        var resetLink = (await (await adminClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null))
            .Content.ReadFromJsonAsync<ResetLinkDto>(JsonOptions))!;
        var token = ExtractResetToken(resetLink);

        using var anonClient = factory.CreateCookieClient();
        var resetResp = await anonClient.PostAsJsonAsync("/api/auth/reset-password",
            new ResetPasswordRequest(token, "ResetPass789!"));
        Assert.Equal(HttpStatusCode.NoContent, resetResp.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sessionA.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sessionB.GetAsync("/api/auth/me")).StatusCode);

        await LoginAndAttachCsrfAsync(sessionA, "user@sec02.test", "ResetPass789!");
        var adminSetResp = await adminClient.PatchAsJsonAsync(
            $"/api/admin/users/{user.Id}",
            new UpdateAdminUserRequest(NewPassword: "AdminSet999!"), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, adminSetResp.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sessionA.GetAsync("/api/auth/me")).StatusCode);

        await LoginAndAttachCsrfAsync(sessionA, "user@sec02.test", "AdminSet999!");
        await LoginAndAttachCsrfAsync(sessionB, "user@sec02.test", "AdminSet999!");
        var logoutResp = await sessionA.PostAsync("/api/auth/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, logoutResp.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await sessionB.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Logout_WithInvalidOrStaleCookie_SucceedsWithout401()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });

        using var req = new HttpRequestMessage(HttpMethod.Post, "/api/auth/logout");
        req.Headers.Add("Cookie", "wegmarkerl_session=invalid-corrupted-cookie-value");
        var resp = await client.SendAsync(req);

        Assert.True(
            resp.StatusCode is HttpStatusCode.OK or HttpStatusCode.NoContent,
            $"Expected 200 or 204 on logout with invalid cookie, got {resp.StatusCode}");
    }

    [Fact]
    public async Task PasswordResetToken_LifecycleAndSecurityRules()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var userClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(adminClient, "admin@sec35.test", "Admin");
        var user = await RegisterAndAttachCsrfAsync(userClient, "user@sec35.test", "User", "InitialPass1!");

        var link1 = (await (await adminClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null))
            .Content.ReadFromJsonAsync<ResetLinkDto>(JsonOptions))!;
        var token1 = ExtractResetToken(link1);

        var link2 = (await (await adminClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null))
            .Content.ReadFromJsonAsync<ResetLinkDto>(JsonOptions))!;
        var token2 = ExtractResetToken(link2);

        var useOldToken = await anonClient.PostAsJsonAsync("/api/auth/reset-password",
            new ResetPasswordRequest(token1, "ShouldFail1!"));
        Assert.Equal(HttpStatusCode.BadRequest, useOldToken.StatusCode);

        var useToken2First = await anonClient.PostAsJsonAsync("/api/auth/reset-password",
            new ResetPasswordRequest(token2, "SecondPass2!"));
        Assert.Equal(HttpStatusCode.NoContent, useToken2First.StatusCode);

        var useToken2Second = await anonClient.PostAsJsonAsync("/api/auth/reset-password",
            new ResetPasswordRequest(token2, "ThirdPass3!"));
        Assert.Equal(HttpStatusCode.BadRequest, useToken2Second.StatusCode);

        await LoginAndAttachCsrfAsync(userClient, "user@sec35.test", "SecondPass2!");
        var link3 = (await (await adminClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null))
            .Content.ReadFromJsonAsync<ResetLinkDto>(JsonOptions))!;
        var token3 = ExtractResetToken(link3);

        var changeResp = await userClient.PostAsJsonAsync("/api/auth/change-password",
            new ChangePasswordRequest("SecondPass2!", "ChangedPass3!"));
        Assert.Equal(HttpStatusCode.NoContent, changeResp.StatusCode);

        var useAfterChange = await anonClient.PostAsJsonAsync("/api/auth/reset-password",
            new ResetPasswordRequest(token3, "ShouldFail2!"));
        Assert.Equal(HttpStatusCode.BadRequest, useAfterChange.StatusCode);

        var link4 = (await (await adminClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null))
            .Content.ReadFromJsonAsync<ResetLinkDto>(JsonOptions))!;
        var token4 = ExtractResetToken(link4);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var tokens = await db.PasswordResetTokens.Where(t => t.UserId == user.Id && t.UsedAt == null).ToListAsync();
            foreach (var t in tokens)
            {
                t.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-5);
            }
            await db.SaveChangesAsync();
        }

        var useExpired = await anonClient.PostAsJsonAsync("/api/auth/reset-password",
            new ResetPasswordRequest(token4, "ShouldFail3!"));
        Assert.Equal(HttpStatusCode.BadRequest, useExpired.StatusCode);

        var deactivateResp = await adminClient.PatchAsJsonAsync(
            $"/api/admin/users/{user.Id}",
            new UpdateAdminUserRequest(IsActive: false), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, deactivateResp.StatusCode);

        var disabledResetResp = await adminClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null);
        Assert.Equal(HttpStatusCode.BadRequest, disabledResetResp.StatusCode);
    }

    [Fact]
    public async Task LastActiveAdmin_CannotBeDemotedOrDeactivated()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var admin1Client = factory.CreateCookieClient();
        using var admin2Client = factory.CreateCookieClient();

        var admin1 = await RegisterAndAttachCsrfAsync(admin1Client, "admin1@sec34.test", "Admin One");

        var selfDemote = await admin1Client.PatchAsJsonAsync(
            $"/api/admin/users/{admin1.Id}",
            new UpdateAdminUserRequest(Role: UserRole.User), JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, selfDemote.StatusCode);

        var selfDeactivate = await admin1Client.PatchAsJsonAsync(
            $"/api/admin/users/{admin1.Id}",
            new UpdateAdminUserRequest(IsActive: false), JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, selfDeactivate.StatusCode);

        var user2 = await RegisterAndAttachCsrfAsync(admin2Client, "admin2@sec34.test", "Admin Two");
        (await admin1Client.PatchAsJsonAsync(
            $"/api/admin/users/{user2.Id}",
            new UpdateAdminUserRequest(Role: UserRole.Admin), JsonOptions)).EnsureSuccessStatusCode();

        await LoginAndAttachCsrfAsync(admin2Client, "admin2@sec34.test");

        Assert.Equal(HttpStatusCode.OK, (await admin2Client.PatchAsJsonAsync(
            $"/api/admin/users/{admin1.Id}",
            new UpdateAdminUserRequest(IsActive: false), JsonOptions)).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await admin2Client.PatchAsJsonAsync(
            $"/api/admin/users/{user2.Id}",
            new UpdateAdminUserRequest(Role: UserRole.User), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin2Client.PatchAsJsonAsync(
            $"/api/admin/users/{user2.Id}",
            new UpdateAdminUserRequest(IsActive: false), JsonOptions)).StatusCode);
    }

    [Fact]
    public async Task AdminEndpoints_Return403ForOrdinaryUser_And401ForAnonymous()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var userClient = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();

        var admin = await RegisterAndAttachCsrfAsync(adminClient, "admin@test04.test", "Admin");
        var user = await RegisterAndAttachCsrfAsync(userClient, "user@test04.test", "User");

        var settings = (await (await adminClient.GetAsync("/api/admin/settings"))
            .Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        var settingsUpdate = BuildSettingsRequest(settings);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/admin/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.PutAsJsonAsync("/api/admin/settings", settingsUpdate, JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.PostAsJsonAsync("/api/admin/users",
            new CreateAdminUserRequest("new@test04.test", "New", "Password123!"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.PatchAsJsonAsync($"/api/admin/users/{admin.Id}",
            new UpdateAdminUserRequest(DisplayName: "Nope"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.DeleteAsync($"/api/admin/users/{user.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.PostAsync($"/api/admin/users/{user.Id}/reset-link", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync("/api/admin/backup")).StatusCode);

        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/admin/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.PutAsJsonAsync("/api/admin/settings", settingsUpdate, JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.PostAsJsonAsync("/api/admin/users",
            new CreateAdminUserRequest("new@test04.test", "New", "Password123!"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.PatchAsJsonAsync($"/api/admin/users/{admin.Id}",
            new UpdateAdminUserRequest(DisplayName: "Nope"), JsonOptions)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.DeleteAsync($"/api/admin/users/{admin.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.PostAsync($"/api/admin/users/{admin.Id}/reset-link", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/admin/backup")).StatusCode);
    }

    [Fact]
    public async Task ClosedRegistration_OnlyAllowsSingleUseOfAdminCreatedTripInvite()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var regularClient = factory.CreateCookieClient();
        using var newcomer1Client = factory.CreateCookieClient();
        using var newcomer2Client = factory.CreateCookieClient();
        using var blockedClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(adminClient, "admin@sec03.test", "Admin");
        await RegisterAndAttachCsrfAsync(regularClient, "regular@sec03.test", "Regular User");

        var regularTrip = (await (await regularClient.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("Regular Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var regularInvite = (await (await regularClient.PostAsJsonAsync($"/api/trips/{regularTrip.Id}/invites",
            new CreateInviteRequest(TripRole.Viewer, 48)))
            .Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions))!;

        var adminTrip = (await (await adminClient.PostAsJsonAsync("/api/trips",
            new CreateTripRequest("Admin Trip", null, null, null)))
            .Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var adminInvite = (await (await adminClient.PostAsJsonAsync($"/api/trips/{adminTrip.Id}/invites",
            new CreateInviteRequest(TripRole.Editor, 48)))
            .Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions))!;

        var settings = (await (await adminClient.GetAsync("/api/admin/settings"))
            .Content.ReadFromJsonAsync<AdminSettingsDto>(JsonOptions))!;
        var disableRegResp = await adminClient.PutAsJsonAsync("/api/admin/settings",
            BuildSettingsRequest(settings, allowLocalRegistration: false), JsonOptions);
        Assert.Equal(HttpStatusCode.OK, disableRegResp.StatusCode);

        var nonAdminInviteReg = await blockedClient.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("blocked@sec03.test", "Blocked", "Password123!", regularInvite.Token, SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Forbidden, nonAdminInviteReg.StatusCode);

        var firstAdminInviteReg = await newcomer1Client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("invited1@sec03.test", "Invited One", "Password123!", adminInvite.Token, SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, firstAdminInviteReg.StatusCode);

        var secondAdminInviteReg = await newcomer2Client.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("invited2@sec03.test", "Invited Two", "Password123!", adminInvite.Token, SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Forbidden, secondAdminInviteReg.StatusCode);
    }

    [Fact]
    public async Task UpdateMe_UpdatesProfile_AndOidcLoginSanitizesMaliciousReturnUrls()
    {
        var capturedReturnUrls = new List<string>();
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IOidcClient>();
                services.AddSingleton<IOidcClient>(new CapturingOidcClient(capturedReturnUrls));
            });
        });

        using var client = factory.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });
        await RegisterAndAttachCsrfAsync(client, "me@fe07.test", "Original Name");

        var patchResp = await client.PatchAsJsonAsync("/api/auth/me", new UpdateMeRequest("Updated Name", "de"));
        Assert.Equal(HttpStatusCode.OK, patchResp.StatusCode);
        var updated = await patchResp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.Equal("Updated Name", updated!.DisplayName);
        Assert.Equal("de", updated.Locale);

        var tabResp = await client.GetAsync("/api/auth/oidc/login?returnUrl=%2F%09%2Fevil.com");
        Assert.Equal(HttpStatusCode.Redirect, tabResp.StatusCode);

        var backslashResp = await client.GetAsync("/api/auth/oidc/login?returnUrl=%2F%5Cevil.com");
        Assert.Equal(HttpStatusCode.Redirect, backslashResp.StatusCode);

        var validResp = await client.GetAsync("/api/auth/oidc/login?returnUrl=%2Ftrips%2F123");
        Assert.Equal(HttpStatusCode.Redirect, validResp.StatusCode);

        Assert.Equal(["/", "/", "/trips/123"], capturedReturnUrls);
    }

    private sealed class CapturingOidcClient(List<string> capturedReturnUrls) : IOidcClient
    {
        public Task<OidcLoginChallenge> BuildLoginChallengeAsync(string redirectUri, string returnUrl, CancellationToken cancellationToken = default)
        {
            capturedReturnUrls.Add(returnUrl);
            return Task.FromResult(new OidcLoginChallenge("https://idp.example.com/authorize?state=abc", "abc", "verifier", "nonce", returnUrl));
        }

        public Task<OidcUserInfo> ExchangeCodeAsync(string code, string codeVerifier, string expectedNonce, string redirectUri, CancellationToken cancellationToken = default)
            => throw new NotSupportedException();
    }
}
