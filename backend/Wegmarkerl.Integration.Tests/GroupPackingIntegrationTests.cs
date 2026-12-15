using System.Data.Common;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.API.Json;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class GroupPackingIntegrationTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private sealed record SeededTrip(
        Guid TripId,
        HttpClient OwnerClient,
        HttpClient EditorClient,
        HttpClient ViewerClient,
        HttpClient StrangerClient,
        UserMeDto Owner,
        UserMeDto Editor,
        UserMeDto Viewer,
        UserMeDto Stranger);

    private static async Task<UserMeDto> RegisterAndAttachCsrfAsync(
        HttpClient client,
        string email,
        string name,
        string password = "Password123!")
    {
        var resp = await client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, name, password, SetupToken: TestSetup.Token));
        resp.EnsureSuccessStatusCode();
        var me = await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(me);
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me!.CsrfToken);
        return me;
    }

    private static async Task<SeededTrip> SeedAsync(WegmarkerlWebApplicationFactory factory)
    {
        var ownerClient = factory.CreateCookieClient();
        var editorClient = factory.CreateCookieClient();
        var viewerClient = factory.CreateCookieClient();
        var strangerClient = factory.CreateCookieClient();

        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@group-packing.test", "Owner");
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@group-packing.test", "Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@group-packing.test", "Viewer");
        var stranger = await RegisterAndAttachCsrfAsync(strangerClient, "stranger@group-packing.test", "Stranger");

        var tripResp = await ownerClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Dolomites Camp", null, new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 5), false));
        tripResp.EnsureSuccessStatusCode();
        var trip = (await tripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        return new SeededTrip(
            trip.Id,
            ownerClient,
            editorClient,
            viewerClient,
            strangerClient,
            owner,
            editor,
            viewer,
            stranger);
    }

    private static Task<HttpResponseMessage> SendRawJsonAsync(
        HttpClient client,
        HttpMethod method,
        string url,
        string json)
    {
        var req = new HttpRequestMessage(method, url)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };
        return client.SendAsync(req);
    }

    private static async Task<Guid> GetDefaultBagIdAsync(HttpClient client, Guid tripId)
    {
        var resp = await client.GetAsync($"/api/trips/{tripId}/packing");
        resp.EnsureSuccessStatusCode();
        var list = (await resp.Content.ReadFromJsonAsync<PackingListDto>(JsonOptions))!;
        return list.Bags[0].Id;
    }

    private static async Task<GroupPackingCategoryDto> CreateSharedCategoryAsync(
        HttpClient client,
        Guid tripId,
        string name = "For the group",
        Guid? categoryId = null)
    {
        var id = categoryId ?? Guid.NewGuid();
        var resp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/packing/group/categories/{id}",
            new PutGroupPackingCategoryRequest(name));
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<GroupPackingCategoryDto>(JsonOptions))!;
    }

    private static List<GroupPackingItemDto> AllItems(GroupPackingCardDto card) =>
        card.Categories.SelectMany(c => c.Items).ToList();

    [Fact]
    public async Task Rename_SharedCategoryAndItem_RequiresCreatorBringerOrEditor()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var ownerCat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Kitchen");
        var ownerItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}",
            new PutGroupPackingItemRequest(ownerCat.Id, "Stove"))).EnsureSuccessStatusCode();
        var itemUrl = $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}";
        var catUrl = $"/api/trips/{seed.TripId}/packing/group/categories/{ownerCat.Id}";

        // Viewer neither created nor brings these rows -> renames are refused.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.ViewerClient.PutAsJsonAsync(catUrl, new PutGroupPackingCategoryRequest("Hijacked"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(seed.ViewerClient, HttpMethod.Patch, itemUrl, """{"name":"Hijacked"}""")).StatusCode);
        // Rename piggy-backed on a claim is refused too, and does not claim the item.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(seed.ViewerClient, HttpMethod.Patch, itemUrl, """{"name":"Hijacked","broughtByMe":true}""")).StatusCode);

        // Idempotent PUT with the unchanged name stays allowed (offline replay).
        Assert.Equal(
            HttpStatusCode.OK,
            (await seed.ViewerClient.PutAsJsonAsync(catUrl, new PutGroupPackingCategoryRequest("Kitchen"))).StatusCode);

        var card = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Equal("Kitchen", Assert.Single(card.Categories).Name);
        var unchanged = Assert.Single(AllItems(card));
        Assert.Equal("Stove", unchanged.Name);
        Assert.Null(unchanged.BroughtByUserId);

        // Claiming stays open to every member; once bringing it the Viewer may rename it.
        Assert.Equal(
            HttpStatusCode.OK,
            (await SendRawJsonAsync(seed.ViewerClient, HttpMethod.Patch, itemUrl, """{"broughtByMe":true}""")).StatusCode);
        var viewerRename = await SendRawJsonAsync(seed.ViewerClient, HttpMethod.Patch, itemUrl, """{"name":"Gas stove"}""");
        Assert.Equal(HttpStatusCode.OK, viewerRename.StatusCode);
        Assert.Equal("Gas stove", (await viewerRename.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!.Name);

        // Editor may rename rows created by others.
        Assert.Equal(
            HttpStatusCode.OK,
            (await seed.EditorClient.PutAsJsonAsync(catUrl, new PutGroupPackingCategoryRequest("Cooking"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.OK,
            (await SendRawJsonAsync(seed.EditorClient, HttpMethod.Patch, itemUrl, """{"name":"Camp stove"}""")).StatusCode);

        // A Viewer-created category stays renameable by that Viewer.
        var viewerCat = await CreateSharedCategoryAsync(seed.ViewerClient, seed.TripId, "Snacks");
        Assert.Equal(
            HttpStatusCode.OK,
            (await seed.ViewerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/categories/{viewerCat.Id}",
                new PutGroupPackingCategoryRequest("Treats"))).StatusCode);
    }

    [Fact]
    public async Task Viewer_FullLifecycle_AndDeletePermissions()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var viewerBagId = await GetDefaultBagIdAsync(seed.ViewerClient, seed.TripId);
        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);

        // Initial GET shows empty categories and accurate member count.
        var initResp = await seed.ViewerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group");
        Assert.Equal(HttpStatusCode.OK, initResp.StatusCode);
        var initCard = (await initResp.Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Empty(initCard.Categories);
        Assert.Equal(0, initCard.UnclaimedCount);
        Assert.Equal(3, initCard.MemberCount);

        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Camp Gear");

        // Viewer can add, rename, claim, pack, unpack, hand back, and delete own item.
        var viewerItemId = Guid.NewGuid();
        var putResp = await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            new PutGroupPackingItemRequest(cat.Id, "  Camp   stove  "));
        Assert.Equal(HttpStatusCode.OK, putResp.StatusCode);
        var created = (await putResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Equal(cat.Id, created.CategoryId);
        Assert.Equal("Camp stove", created.Name);
        Assert.Null(created.BroughtByUserId);
        Assert.Null(created.BroughtByDisplayName);
        Assert.False(created.IsBroughtByMe);
        Assert.False(created.IsPacked);
        Assert.Null(created.BagId);
        Assert.True(created.CanDelete);

        var renameResp = await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            """{"name":"Gas stove"}""");
        Assert.Equal(HttpStatusCode.OK, renameResp.StatusCode);
        var renamed = (await renameResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Equal("Gas stove", renamed.Name);

        var claimResp = await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            """{"broughtByMe":true}""");
        Assert.Equal(HttpStatusCode.OK, claimResp.StatusCode);
        var claimed = (await claimResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Equal(seed.Viewer.Id, claimed.BroughtByUserId);
        Assert.Equal("Viewer", claimed.BroughtByDisplayName);
        Assert.True(claimed.IsBroughtByMe);
        Assert.False(claimed.IsPacked);
        Assert.Null(claimed.BagId);

        var packResp = await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            $$"""{"bagId":"{{viewerBagId}}"}""");
        Assert.Equal(HttpStatusCode.OK, packResp.StatusCode);
        var packed = (await packResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.True(packed.IsPacked);
        Assert.Equal(viewerBagId, packed.BagId);

        var unpackResp = await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            """{"bagId":null}""");
        Assert.Equal(HttpStatusCode.OK, unpackResp.StatusCode);
        var unpacked = (await unpackResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.False(unpacked.IsPacked);
        Assert.Null(unpacked.BagId);
        Assert.True(unpacked.IsBroughtByMe);

        // Pack again, then hand back: handing back clears both bringer and bag.
        (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            $$"""{"bagId":"{{viewerBagId}}"}""")).EnsureSuccessStatusCode();

        var handBackResp = await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            """{"broughtByMe":false}""");
        Assert.Equal(HttpStatusCode.OK, handBackResp.StatusCode);
        var handedBack = (await handBackResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Null(handedBack.BroughtByUserId);
        Assert.Null(handedBack.BroughtByDisplayName);
        Assert.False(handedBack.IsBroughtByMe);
        Assert.False(handedBack.IsPacked);
        Assert.Null(handedBack.BagId);

        // Viewer deletes the item they created.
        var delOwnResp = await seed.ViewerClient.DeleteAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}");
        Assert.Equal(HttpStatusCode.NoContent, delOwnResp.StatusCode);

        // Owner creates an item and claims+packs it; Viewer cannot delete, pack, or hand it back.
        var ownerItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}",
            new PutGroupPackingItemRequest(cat.Id, "Tent"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}",
            $$"""{"broughtByMe":true,"bagId":"{{ownerBagId}}"}""")).EnsureSuccessStatusCode();

        var viewerView = (await (await seed.ViewerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var ownerItemForViewer = Assert.Single(AllItems(viewerView));
        Assert.False(ownerItemForViewer.CanDelete);
        Assert.True(ownerItemForViewer.IsPacked);
        Assert.Null(ownerItemForViewer.BagId);

        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.ViewerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}",
                $$"""{"bagId":"{{viewerBagId}}"}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.ViewerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}",
                """{"bagId":null}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.ViewerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{ownerItemId}",
                """{"broughtByMe":false}""")).StatusCode);

        // Viewer CAN delete an item created by Owner once Viewer is bringing it.
        var ownerUnclaimedId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{ownerUnclaimedId}",
            new PutGroupPackingItemRequest(cat.Id, "First aid kit"))).EnsureSuccessStatusCode();
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{ownerUnclaimedId}")).StatusCode);

        // Viewer cannot pack/unpack an unclaimed item either (403), and PATCH on unknown item returns 404.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.ViewerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{ownerUnclaimedId}",
                $$"""{"bagId":"{{viewerBagId}}"}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.ViewerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{ownerUnclaimedId}",
                """{"bagId":null}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(
                seed.ViewerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{Guid.NewGuid()}",
                """{"name":"Missing"}""")).StatusCode);

        var viewerClaimed = (await (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{ownerUnclaimedId}",
            """{"broughtByMe":true}""")).Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.True(viewerClaimed.CanDelete);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{ownerUnclaimedId}")).StatusCode);

        // Editor and Owner can delete items created and brought by a Viewer.
        var viewerForEditorDel = Guid.NewGuid();
        var viewerForOwnerDel = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerForEditorDel}",
            new PutGroupPackingItemRequest(cat.Id, "Rope"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerForEditorDel}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();

        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerForOwnerDel}",
            new PutGroupPackingItemRequest(cat.Id, "Lantern"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerForOwnerDel}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.EditorClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{viewerForEditorDel}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{viewerForOwnerDel}")).StatusCode);
    }

    [Fact]
    public async Task SharedCategories_Crud_Idempotency_RenameConflict_CrossTrip404_Limits_AndDeletePermissions()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var trip2Resp = await seed.OwnerClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Other Alps Trip", null, null, null, false));
        trip2Resp.EnsureSuccessStatusCode();
        var trip2 = (await trip2Resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        // Empty categoryId -> 400; null body -> 400; invalid names -> 400.
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.Empty}",
                new PutGroupPackingCategoryRequest("Kitchen"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Put,
                $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}",
                "null")).StatusCode);
        foreach (var bad in new[] { "", "   \t ", new string('x', 81), "bad\0name" })
        {
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}",
                    new PutGroupPackingCategoryRequest(bad))).StatusCode);
        }

        // Viewer creates a shared category with whitespace -> collapsed, CanDelete true for Viewer.
        var viewerCatId = Guid.NewGuid();
        var putViewerCat = await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/categories/{viewerCatId}",
            new PutGroupPackingCategoryRequest("  Camp   Kitchen  "));
        Assert.Equal(HttpStatusCode.OK, putViewerCat.StatusCode);
        var viewerCat = (await putViewerCat.Content.ReadFromJsonAsync<GroupPackingCategoryDto>(JsonOptions))!;
        Assert.Equal(viewerCatId, viewerCat.Id);
        Assert.Equal("Camp Kitchen", viewerCat.Name);
        Assert.Equal(0, viewerCat.UnclaimedCount);
        Assert.True(viewerCat.CanDelete);
        Assert.Empty(viewerCat.Items);

        // Unknown ID with matching normalized name returns existing category idempotently.
        var dupNameResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}",
            new PutGroupPackingCategoryRequest("camp kitchen"));
        Assert.Equal(HttpStatusCode.OK, dupNameResp.StatusCode);
        var dupCat = (await dupNameResp.Content.ReadFromJsonAsync<GroupPackingCategoryDto>(JsonOptions))!;
        Assert.Equal(viewerCatId, dupCat.Id);
        Assert.Equal("Camp Kitchen", dupCat.Name);

        // Cross-trip PUT with existing categoryId returns 404.
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{trip2.Id}/packing/group/categories/{viewerCatId}",
                new PutGroupPackingCategoryRequest("Hijack"))).StatusCode);

        // Owner creates second category; renaming first to second's normalized name returns 409.
        var ownerCat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "First Aid");
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await seed.ViewerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/categories/{viewerCatId}",
                new PutGroupPackingCategoryRequest("  first   aid "))).StatusCode);

        // Renaming first category to a distinct name succeeds and preserves its items.
        var itemId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(viewerCatId, "Stove"))).EnsureSuccessStatusCode();

        var renameResp = await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/categories/{viewerCatId}",
            new PutGroupPackingCategoryRequest("Cooking Gear"));
        Assert.Equal(HttpStatusCode.OK, renameResp.StatusCode);
        var renamedCat = (await renameResp.Content.ReadFromJsonAsync<GroupPackingCategoryDto>(JsonOptions))!;
        Assert.Equal("Cooking Gear", renamedCat.Name);
        Assert.Equal(1, renamedCat.UnclaimedCount);
        Assert.Single(renamedCat.Items, i => i.Id == itemId);

        // Delete permissions: Viewer cannot delete Owner's category (403); Editor/Owner can delete Viewer's category (cascades items).
        var viewerCard = (await (await seed.ViewerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.True(viewerCard.Categories.Single(c => c.Id == viewerCatId).CanDelete);
        Assert.False(viewerCard.Categories.Single(c => c.Id == ownerCat.Id).CanDelete);

        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/categories/{ownerCat.Id}")).StatusCode);

        // Editor deletes Viewer's category -> 204 and cascades its items; repeating DELETE is idempotent 204.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.EditorClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/categories/{viewerCatId}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.EditorClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/categories/{viewerCatId}")).StatusCode);

        var afterDelCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Single(afterDelCard.Categories, c => c.Id == ownerCat.Id);
        Assert.Empty(AllItems(afterDelCard));

        // Viewer CAN delete their own category.
        var viewerOwnCat = await CreateSharedCategoryAsync(seed.ViewerClient, seed.TripId, "Viewer Snacks");
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/categories/{viewerOwnCat.Id}")).StatusCode);

        // Max 40 shared categories enforced (ownerCat already exists => create 39 more, 41st fails with 400).
        for (var i = 1; i < 40; i++)
        {
            var resp = await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}",
                new PutGroupPackingCategoryRequest($"Category {i + 1}"));
            Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        }

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}",
                new PutGroupPackingCategoryRequest("Category 41"))).StatusCode);
    }

    [Fact]
    public async Task SharePersonalCategory_MovesItems_PreservesPackedClaim_UnpackedUnclaimed_NoDismissals()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);

        // Owner creates personal category "Camp Kitchen" with 2 packed items and 1 unpacked item.
        var personalCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{personalCatId}",
            new PutPackingCategoryRequest("Camp Kitchen"))).EnsureSuccessStatusCode();

        var packed1Id = Guid.NewGuid();
        var packed2Id = Guid.NewGuid();
        var unpackedId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{packed1Id}",
            new PutPackingItemRequest(personalCatId, "Gas Stove", BagId: ownerBagId))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{packed2Id}",
            new PutPackingItemRequest(personalCatId, "Pot Set", BagId: ownerBagId))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{unpackedId}",
            new PutPackingItemRequest(personalCatId, "Lighter"))).EnsureSuccessStatusCode();

        // Share personal category -> atomic move into GroupPackingCategory with zero dismissals written.
        var shareResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{personalCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.OK, shareResp.StatusCode);
        var toggled = (await shareResp.Content.ReadFromJsonAsync<PackingShareToggleResponse>(JsonOptions))!;

        Assert.Empty(toggled.List.Categories);
        Assert.Equal(0, toggled.List.PackedCount);
        Assert.Equal(0, toggled.List.TotalCount);

        var sharedCat = Assert.Single(toggled.Group.Categories);
        Assert.Equal("Camp Kitchen", sharedCat.Name);
        Assert.Equal(1, sharedCat.UnclaimedCount);
        Assert.Equal(1, toggled.Group.UnclaimedCount);
        Assert.Equal(3, sharedCat.Items.Count);

        var sharedPacked1 = Assert.Single(sharedCat.Items, i => i.Name == "Gas Stove");
        Assert.Equal(seed.Owner.Id, sharedPacked1.BroughtByUserId);
        Assert.True(sharedPacked1.IsBroughtByMe);
        Assert.True(sharedPacked1.IsPacked);
        Assert.Equal(ownerBagId, sharedPacked1.BagId);

        var sharedPacked2 = Assert.Single(sharedCat.Items, i => i.Name == "Pot Set");
        Assert.Equal(seed.Owner.Id, sharedPacked2.BroughtByUserId);
        Assert.True(sharedPacked2.IsPacked);
        Assert.Equal(ownerBagId, sharedPacked2.BagId);

        var sharedUnpacked = Assert.Single(sharedCat.Items, i => i.Name == "Lighter");
        Assert.Null(sharedUnpacked.BroughtByUserId);
        Assert.False(sharedUnpacked.IsBroughtByMe);
        Assert.False(sharedUnpacked.IsPacked);
        Assert.Null(sharedUnpacked.BagId);

        // Verify ZERO dismissals were written for Owner's personal list.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var dismissals = await db.PackingDismissals
                .AsNoTracking()
                .Where(d => d.PackingListId == toggled.List.Id)
                .ToListAsync();
            Assert.Empty(dismissals);
        }

        // Privacy: Viewer sees IsPacked=true but BagId=null for Owner's packed items.
        var viewerGroup = (await (await seed.ViewerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var viewerStove = Assert.Single(AllItems(viewerGroup), i => i.Name == "Gas Stove");
        Assert.True(viewerStove.IsPacked);
        Assert.Null(viewerStove.BagId);

        // Sharing a personal category with the same normalized name merges into the existing shared category.
        var viewerPersonalCatId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{viewerPersonalCatId}",
            new PutPackingCategoryRequest("  camp   kitchen "))).EnsureSuccessStatusCode();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(viewerPersonalCatId, "Spices"))).EnsureSuccessStatusCode();

        var mergeResp = await seed.ViewerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{viewerPersonalCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.OK, mergeResp.StatusCode);
        var merged = (await mergeResp.Content.ReadFromJsonAsync<PackingShareToggleResponse>(JsonOptions))!;
        var mergedCat = Assert.Single(merged.Group.Categories);
        Assert.Equal(sharedCat.Id, mergedCat.Id);
        Assert.Equal(4, mergedCat.Items.Count);
        Assert.Equal(2, mergedCat.UnclaimedCount);

        // Sharing unknown personal category returns 404.
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PostAsync($"/api/trips/{seed.TripId}/packing/categories/{Guid.NewGuid()}/share", null)).StatusCode);
    }

    [Fact]
    public async Task UnshareGroupCategory_MovesToPersonal_PreservesBags_ClearsDismissals_Enforces403And409()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var viewerBagId = await GetDefaultBagIdAsync(seed.ViewerClient, seed.TripId);

        // Record a pre-existing dismissal on Viewer's personal list for "Camp Mug" (by creating and deleting it).
        var tempCatId = Guid.NewGuid();
        var tempItemId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{tempCatId}",
            new PutPackingCategoryRequest("Temp"))).EnsureSuccessStatusCode();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{tempItemId}",
            new PutPackingItemRequest(tempCatId, "Camp Mug"))).EnsureSuccessStatusCode();
        (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/categories/{tempCatId}")).EnsureSuccessStatusCode();

        // Owner creates a shared category -> Viewer cannot unshare it (403 Forbidden).
        var ownerSharedCat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Owner Gear");
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.ViewerClient.PostAsync($"/api/trips/{seed.TripId}/packing/group/categories/{ownerSharedCat.Id}/unshare", null)).StatusCode);

        // Viewer creates a shared category with 2 items: packs "Camp Mug", leaves "Filter" unclaimed.
        var viewerSharedCat = await CreateSharedCategoryAsync(seed.ViewerClient, seed.TripId, "Shared Gear");
        var mugId = Guid.NewGuid();
        var filterId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{mugId}",
            new PutGroupPackingItemRequest(viewerSharedCat.Id, "Camp Mug"))).EnsureSuccessStatusCode();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{filterId}",
            new PutGroupPackingItemRequest(viewerSharedCat.Id, "Filter"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{mugId}",
            $$"""{"broughtByMe":true,"bagId":"{{viewerBagId}}"}""")).EnsureSuccessStatusCode();

        // Editor claims "Filter" -> both Viewer and Owner get 409 Conflict when trying to unshare.
        (await SendRawJsonAsync(
            seed.EditorClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{filterId}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();

        Assert.Equal(
            HttpStatusCode.Conflict,
            (await seed.ViewerClient.PostAsync($"/api/trips/{seed.TripId}/packing/group/categories/{viewerSharedCat.Id}/unshare", null)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await seed.OwnerClient.PostAsync($"/api/trips/{seed.TripId}/packing/group/categories/{viewerSharedCat.Id}/unshare", null)).StatusCode);

        // Editor hands back "Filter" -> now Viewer can unshare cleanly.
        (await SendRawJsonAsync(
            seed.EditorClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{filterId}",
            """{"broughtByMe":false}""")).EnsureSuccessStatusCode();

        var unshareResp = await seed.ViewerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/group/categories/{viewerSharedCat.Id}/unshare",
            null);
        Assert.Equal(HttpStatusCode.OK, unshareResp.StatusCode);
        var unshared = (await unshareResp.Content.ReadFromJsonAsync<PackingShareToggleResponse>(JsonOptions))!;

        // Group card no longer contains "Shared Gear" (only "Owner Gear" remains).
        Assert.Single(unshared.Group.Categories, c => c.Id == ownerSharedCat.Id);

        // Viewer's personal list now has "Shared Gear" with preserved BagId on "Camp Mug" and null BagId on "Filter".
        var personalCat = Assert.Single(unshared.List.Categories, c => c.Name == "Shared Gear");
        Assert.Equal(2, personalCat.Items.Count);
        var personalMug = Assert.Single(personalCat.Items, i => i.Name == "Camp Mug");
        Assert.Equal(viewerBagId, personalMug.BagId);
        var personalFilter = Assert.Single(personalCat.Items, i => i.Name == "Filter");
        Assert.Null(personalFilter.BagId);
        Assert.Equal(1, unshared.List.PackedCount);
        Assert.Equal(2, unshared.List.TotalCount);

        // Pre-existing dismissal for "CAMP MUG" was cleared.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var stillDismissed = await db.PackingDismissals
                .AsNoTracking()
                .AnyAsync(d => d.PackingListId == unshared.List.Id && d.NormalizedName == "CAMP MUG");
            Assert.False(stillDismissed);
        }

        // Editor (who has never fetched their personal packing list yet) unshares "Owner Gear" with German Accept-Language ->
        // creates default "Koffer" bag and moves category into Editor's personal list.
        var ownerGearItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{ownerGearItemId}",
            new PutGroupPackingItemRequest(ownerSharedCat.Id, "Map"))).EnsureSuccessStatusCode();

        var deReq = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/trips/{seed.TripId}/packing/group/categories/{ownerSharedCat.Id}/unshare");
        deReq.Headers.TryAddWithoutValidation("Accept-Language", "de-AT,de;q=0.9");
        var editorUnshareResp = await seed.EditorClient.SendAsync(deReq);
        Assert.Equal(HttpStatusCode.OK, editorUnshareResp.StatusCode);
        var editorUnshared = (await editorUnshareResp.Content.ReadFromJsonAsync<PackingShareToggleResponse>(JsonOptions))!;
        Assert.Empty(editorUnshared.Group.Categories);
        Assert.Equal("Koffer", Assert.Single(editorUnshared.List.Bags).Name);
        var editorPersonalCat = Assert.Single(editorUnshared.List.Categories, c => c.Name == "Owner Gear");
        Assert.Single(editorPersonalCat.Items, i => i.Name == "Map");

        // Unsharing missing category returns 404.
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PostAsync($"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}/unshare", null)).StatusCode);
    }

    [Fact]
    public async Task Auth_Csrf_Validation_AndNullBody_Guards()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Shared");
        var itemId = Guid.NewGuid();
        var unknownTripId = Guid.NewGuid();

        // Unauthenticated gets 401.
        using var anonClient = factory.CreateCookieClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonClient.GetAsync($"/api/trips/{seed.TripId}/packing/group")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}", new PutGroupPackingCategoryRequest("Tent"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await anonClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/group/items/{itemId}", new PutGroupPackingItemRequest(cat.Id, "Tent"))).StatusCode);

        // Stranger gets 403.
        Assert.Equal(HttpStatusCode.Forbidden, (await seed.StrangerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.StrangerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}", new PutGroupPackingCategoryRequest("Tent"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.StrangerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/categories/{cat.Id}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.StrangerClient.PostAsync($"/api/trips/{seed.TripId}/packing/group/categories/{cat.Id}/unshare", null)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.StrangerClient.PostAsync($"/api/trips/{seed.TripId}/packing/categories/{cat.Id}/share", null)).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.StrangerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/group/items/{itemId}", new PutGroupPackingItemRequest(cat.Id, "Tent"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(seed.StrangerClient, HttpMethod.Patch, $"/api/trips/{seed.TripId}/packing/group/items/{itemId}", """{"name":"X"}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seed.StrangerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{itemId}")).StatusCode);

        // Unknown trip gets 404.
        Assert.Equal(HttpStatusCode.NotFound, (await seed.OwnerClient.GetAsync($"/api/trips/{unknownTripId}/packing/group")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{unknownTripId}/packing/group/categories/{Guid.NewGuid()}", new PutGroupPackingCategoryRequest("Tent"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{unknownTripId}/packing/group/items/{itemId}", new PutGroupPackingItemRequest(cat.Id, "Tent"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(seed.OwnerClient, HttpMethod.Patch, $"/api/trips/{unknownTripId}/packing/group/items/{itemId}", """{"name":"X"}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{unknownTripId}/packing/group/items/{itemId}")).StatusCode);

        // Missing CSRF gets 403 on mutating routes.
        var savedCsrf = seed.Owner.CsrfToken;
        seed.OwnerClient.DefaultRequestHeaders.Remove("X-CSRF-Token");
        try
        {
            Assert.Equal(
                HttpStatusCode.Forbidden,
                (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}", new PutGroupPackingCategoryRequest("Tent"))).StatusCode);
            Assert.Equal(
                HttpStatusCode.Forbidden,
                (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/group/items/{itemId}", new PutGroupPackingItemRequest(cat.Id, "Tent"))).StatusCode);
            Assert.Equal(
                HttpStatusCode.Forbidden,
                (await SendRawJsonAsync(seed.OwnerClient, HttpMethod.Patch, $"/api/trips/{seed.TripId}/packing/group/items/{itemId}", """{"name":"X"}""")).StatusCode);
            Assert.Equal(
                HttpStatusCode.Forbidden,
                (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{itemId}")).StatusCode);
        }
        finally
        {
            seed.OwnerClient.DefaultRequestHeaders.Add("X-CSRF-Token", savedCsrf);
        }

        // Literal null JSON body returns 400 on PUT and PATCH.
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await SendRawJsonAsync(seed.OwnerClient, HttpMethod.Put, $"/api/trips/{seed.TripId}/packing/group/categories/{Guid.NewGuid()}", "null")).StatusCode);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await SendRawJsonAsync(seed.OwnerClient, HttpMethod.Put, $"/api/trips/{seed.TripId}/packing/group/items/{itemId}", "null")).StatusCode);

        // Empty CategoryId returns 400; unknown CategoryId returns 404.
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/items/{Guid.NewGuid()}",
                new PutGroupPackingItemRequest(Guid.Empty, "Tent"))).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/items/{Guid.NewGuid()}",
                new PutGroupPackingItemRequest(Guid.NewGuid(), "Tent"))).StatusCode);

        // Create a valid item for PATCH validation tests.
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, "Tent"))).EnsureSuccessStatusCode();

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await SendRawJsonAsync(seed.OwnerClient, HttpMethod.Patch, $"/api/trips/{seed.TripId}/packing/group/items/{itemId}", "null")).StatusCode);

        // Empty, whitespace-only, > 80 chars, and embedded NUL return 400 on PUT and PATCH.
        var tooLong = new string('a', 81);
        foreach (var badName in new[] { "", "   \t\n ", tooLong, "hello\0world" })
        {
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/group/items/{Guid.NewGuid()}",
                    new PutGroupPackingItemRequest(cat.Id, badName))).StatusCode);
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (await seed.OwnerClient.PatchAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                    new { name = badName })).StatusCode);
        }
    }

    [Fact]
    public async Task ClaimConflict_HandBack_Privacy_AndBagOwnership()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
        var editorBagId = await GetDefaultBagIdAsync(seed.EditorClient, seed.TripId);

        // Create a second trip owned by Owner to verify cross-trip bag rejection.
        var trip2Resp = await seed.OwnerClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Other Trip", null, null, null, false));
        trip2Resp.EnsureSuccessStatusCode();
        var trip2 = (await trip2Resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var otherTripBagId = await GetDefaultBagIdAsync(seed.OwnerClient, trip2.Id);

        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Shelter");
        var itemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, "Tent"))).EnsureSuccessStatusCode();

        // Owner claims item.
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();

        // Editor trying to take over gets 409 Conflict.
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await SendRawJsonAsync(
                seed.EditorClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                """{"broughtByMe":true}""")).StatusCode);

        // Owner cannot pack into Editor's bag or a bag on another trip (404).
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"bagId":"{{editorBagId}}"}""")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"bagId":"{{otherTripBagId}}"}""")).StatusCode);

        // Owner packs into own bag.
        var ownerPacked = (await (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            $$"""{"bagId":"{{ownerBagId}}"}""")).Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.True(ownerPacked.IsPacked);
        Assert.Equal(ownerBagId, ownerPacked.BagId);

        // Privacy: Editor sees isPacked: true but bagId: null!
        var editorCard = (await (await seed.EditorClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var editorView = Assert.Single(AllItems(editorCard));
        Assert.Equal(seed.Owner.Id, editorView.BroughtByUserId);
        Assert.Equal("Owner", editorView.BroughtByDisplayName);
        Assert.False(editorView.IsBroughtByMe);
        Assert.True(editorView.IsPacked);
        Assert.Null(editorView.BagId);
        Assert.Equal(0, editorCard.UnclaimedCount);

        // Hand back + non-null bagId in same PATCH is rejected with 403.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"broughtByMe":false,"bagId":"{{ownerBagId}}"}""")).StatusCode);

        // Owner hands back, then Editor claims and packs in one call.
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            """{"broughtByMe":false}""")).EnsureSuccessStatusCode();

        var editorClaimed = (await (await SendRawJsonAsync(
            seed.EditorClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            $$"""{"broughtByMe":true,"bagId":"{{editorBagId}}"}""")).Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Equal(seed.Editor.Id, editorClaimed.BroughtByUserId);
        Assert.Equal("Editor", editorClaimed.BroughtByDisplayName);
        Assert.True(editorClaimed.IsBroughtByMe);
        Assert.True(editorClaimed.IsPacked);
        Assert.Equal(editorBagId, editorClaimed.BagId);
    }

    [Fact]
    public async Task DeletingBag_UnpacksGroupItem_WhileKeepingBringer()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        _ = await GetDefaultBagIdAsync(seed.ViewerClient, seed.TripId);
        var secondBagId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/bags/{secondBagId}",
            new PutPackingBagRequest("Backpack"))).EnsureSuccessStatusCode();

        var cat = await CreateSharedCategoryAsync(seed.ViewerClient, seed.TripId, "Hydration");
        var itemId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, "Water filter"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            $$"""{"broughtByMe":true,"bagId":"{{secondBagId}}"}""")).EnsureSuccessStatusCode();

        // Delete the second bag.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.ViewerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/bags/{secondBagId}")).StatusCode);

        var card = (await (await seed.ViewerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var item = Assert.Single(AllItems(card));
        Assert.Equal(seed.Viewer.Id, item.BroughtByUserId);
        Assert.True(item.IsBroughtByMe);
        Assert.False(item.IsPacked);
        Assert.Null(item.BagId);
    }

    [Fact]
    public async Task Idempotency_CrossTripPut404_InsertAtIndex_AndItemLimit()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var trip2Resp = await seed.OwnerClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Trip Two", null, null, null, false));
        trip2Resp.EnsureSuccessStatusCode();
        var trip2 = (await trip2Resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Shared List");
        var trip2Cat = await CreateSharedCategoryAsync(seed.OwnerClient, trip2.Id, "Trip Two Shared");

        var id1 = Guid.NewGuid();
        var id2 = Guid.NewGuid();
        var id3 = Guid.NewGuid();

        var put1 = (await (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{id1}",
            new PutGroupPackingItemRequest(cat.Id, "First"))).Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        // Repeating PUT returns identical item with no duplicate.
        var put1Repeat = (await (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{id1}",
            new PutGroupPackingItemRequest(cat.Id, "First"))).Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Equal(put1.Id, put1Repeat.Id);
        Assert.Equal(put1.SortOrder, put1Repeat.SortOrder);

        // Cross-trip PUT with an existing itemId gets 404.
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{trip2.Id}/packing/group/items/{id1}",
                new PutGroupPackingItemRequest(trip2Cat.Id, "Hijack"))).StatusCode);

        // Using another trip's categoryId gets 404.
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/items/{Guid.NewGuid()}",
                new PutGroupPackingItemRequest(trip2Cat.Id, "CrossTripCat"))).StatusCode);

        // Idempotent PATCH (claim twice, hand back twice) and DELETE twice.
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{id1}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();
        var claimAgain = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{id1}",
            """{"broughtByMe":true}""");
        Assert.Equal(HttpStatusCode.OK, claimAgain.StatusCode);

        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{id1}",
            """{"broughtByMe":false}""")).EnsureSuccessStatusCode();
        var handBackAgain = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{id1}",
            """{"broughtByMe":false}""");
        Assert.Equal(HttpStatusCode.OK, handBackAgain.StatusCode);

        // InsertAtIndex puts restored item back into position 1.
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{id2}",
            new PutGroupPackingItemRequest(cat.Id, "Second"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{id3}",
            new PutGroupPackingItemRequest(cat.Id, "Third"))).EnsureSuccessStatusCode();

        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{id2}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{id2}")).StatusCode);

        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{id2}",
            new PutGroupPackingItemRequest(cat.Id, "Second", InsertAtIndex: 1))).EnsureSuccessStatusCode();

        var orderedCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Equal(new[] { "First", "Second", "Third" }, AllItems(orderedCard).Select(i => i.Name).ToArray());

        // 400-item limit enforced across the trip: seed 397 more items directly, then verify 401st returns 400.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var now = DateTimeOffset.UtcNow;
            for (var i = 3; i < 400; i++)
            {
                db.GroupPackingItems.Add(new GroupPackingItem
                {
                    Id = Guid.NewGuid(),
                    TripId = seed.TripId,
                    GroupPackingCategoryId = cat.Id,
                    Name = $"Item {i + 1}",
                    SortOrder = i,
                    CreatedByUserId = seed.Owner.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                });
            }
            await db.SaveChangesAsync();
        }

        var overLimitResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{Guid.NewGuid()}",
            new PutGroupPackingItemRequest(cat.Id, "Item 401"));
        Assert.Equal(HttpStatusCode.BadRequest, overLimitResp.StatusCode);
    }

    [Fact]
    public async Task MemberRemoval_LeaveTrip_AndAdminDeleteUser_FreeGroupItems()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        // Add a fourth member so we can test all 3 paths independently on the same trip.
        var extraClient = factory.CreateCookieClient();
        var extra = await RegisterAndAttachCsrfAsync(extraClient, "extra@group-packing.test", "Extra Member");
        await TestMembers.AddViaInvitationAsync(seed.OwnerClient, extraClient, seed.TripId, extra.Email, TripRole.Viewer);

        var editorBagId = await GetDefaultBagIdAsync(seed.EditorClient, seed.TripId);
        var viewerBagId = await GetDefaultBagIdAsync(seed.ViewerClient, seed.TripId);
        var extraBagId = await GetDefaultBagIdAsync(extraClient, seed.TripId);

        // Extra creates the shared category so we also verify CreatedByUserId = null on GroupPackingCategories!
        var sharedCat = await CreateSharedCategoryAsync(extraClient, seed.TripId, "Team Kit");

        var editorItemId = Guid.NewGuid();
        var viewerItemId = Guid.NewGuid();
        var extraItemId = Guid.NewGuid();

        // Each member creates, claims, and packs an item.
        (await seed.EditorClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{editorItemId}",
            new PutGroupPackingItemRequest(sharedCat.Id, "Editor Stove"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.EditorClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{editorItemId}",
            $$"""{"broughtByMe":true,"bagId":"{{editorBagId}}"}""")).EnsureSuccessStatusCode();

        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            new PutGroupPackingItemRequest(sharedCat.Id, "Viewer Tent"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{viewerItemId}",
            $$"""{"broughtByMe":true,"bagId":"{{viewerBagId}}"}""")).EnsureSuccessStatusCode();

        (await extraClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{extraItemId}",
            new PutGroupPackingItemRequest(sharedCat.Id, "Extra First Aid"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            extraClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{extraItemId}",
            $$"""{"broughtByMe":true,"bagId":"{{extraBagId}}"}""")).EnsureSuccessStatusCode();

        // (a) Owner removes Editor -> Editor's item is freed & unpacked, stays on trip.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/members/{seed.Editor.Id}")).StatusCode);

        var afterRemove = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var editorItemAfter = Assert.Single(AllItems(afterRemove), i => i.Id == editorItemId);
        Assert.Null(editorItemAfter.BroughtByUserId);
        Assert.Null(editorItemAfter.BroughtByDisplayName);
        Assert.False(editorItemAfter.IsPacked);
        Assert.Null(editorItemAfter.BagId);
        Assert.Equal(3, afterRemove.MemberCount);

        // (b) Viewer leaves trip -> Viewer's item is freed & unpacked, stays on trip.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.ViewerClient.PostAsync($"/api/trips/{seed.TripId}/leave", null)).StatusCode);

        var afterLeave = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var viewerItemAfter = Assert.Single(AllItems(afterLeave), i => i.Id == viewerItemId);
        Assert.Null(viewerItemAfter.BroughtByUserId);
        Assert.Null(viewerItemAfter.BroughtByDisplayName);
        Assert.False(viewerItemAfter.IsPacked);
        Assert.Null(viewerItemAfter.BagId);
        Assert.Equal(2, afterLeave.MemberCount);

        // Extra also owns a solo trip with a shared category and item; deleting Extra must cascade-delete the solo trip cleanly
        // while keeping and freeing Extra's item and nulling CreatedByUserId on the shared trip's category and item.
        var extraSoloTripResp = await extraClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Extra Solo Trip", null, null, null, false));
        extraSoloTripResp.EnsureSuccessStatusCode();
        var extraSoloTrip = (await extraSoloTripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        var extraSoloBagId = await GetDefaultBagIdAsync(extraClient, extraSoloTrip.Id);
        var extraSoloCat = await CreateSharedCategoryAsync(extraClient, extraSoloTrip.Id, "Solo Gear");
        var extraSoloItemId = Guid.NewGuid();
        (await extraClient.PutAsJsonAsync(
            $"/api/trips/{extraSoloTrip.Id}/packing/group/items/{extraSoloItemId}",
            new PutGroupPackingItemRequest(extraSoloCat.Id, "Solo Map"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            extraClient,
            HttpMethod.Patch,
            $"/api/trips/{extraSoloTrip.Id}/packing/group/items/{extraSoloItemId}",
            $$"""{"broughtByMe":true,"bagId":"{{extraSoloBagId}}"}""")).EnsureSuccessStatusCode();

        // (c) Admin (Owner is first registered user => Admin) deletes Extra user.
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/admin/users/{extra.Id}")).StatusCode);

        var afterDeleteUser = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var remainingItems = AllItems(afterDeleteUser);
        Assert.Equal(3, remainingItems.Count);
        Assert.Equal(3, afterDeleteUser.UnclaimedCount);
        Assert.Equal(1, afterDeleteUser.MemberCount);

        var extraItemAfter = Assert.Single(remainingItems, i => i.Id == extraItemId);
        Assert.Null(extraItemAfter.BroughtByUserId);
        Assert.Null(extraItemAfter.BroughtByDisplayName);
        Assert.False(extraItemAfter.IsPacked);
        Assert.Null(extraItemAfter.BagId);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var dbExtraCategory = await db.GroupPackingCategories.AsNoTracking().SingleAsync(c => c.Id == sharedCat.Id);
        Assert.Null(dbExtraCategory.CreatedByUserId);
        var dbExtraItem = await db.GroupPackingItems.AsNoTracking().SingleAsync(g => g.Id == extraItemId);
        Assert.Null(dbExtraItem.CreatedByUserId);
        Assert.Null(dbExtraItem.BroughtByUserId);
        Assert.Null(dbExtraItem.BagId);
        Assert.False(await db.GroupPackingCategories.AsNoTracking().AnyAsync(c => c.Id == extraSoloCat.Id));
        Assert.False(await db.GroupPackingItems.AsNoTracking().AnyAsync(g => g.Id == extraSoloItemId));
    }

    [Fact]
    public async Task GroupPackingItems_ZeroLeakageInTripDetailShareExportAndAdminBackup()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
        const string categorySentinel = "SecretSharedCat-ABC321";
        const string itemSentinel = "SecretGroupTent-XYZ987";

        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, categorySentinel);
        var itemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, itemSentinel))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            $$"""{"broughtByMe":true,"bagId":"{{ownerBagId}}"}""")).EnsureSuccessStatusCode();

        // 1. Trip detail must not contain group packing categories or items.
        var tripJson = await seed.OwnerClient.GetStringAsync($"/api/trips/{seed.TripId}");
        Assert.DoesNotContain(categorySentinel, tripJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(itemSentinel, tripJson, StringComparison.OrdinalIgnoreCase);

        // 2. Public share link must not contain group packing categories or items.
        var shareResp = await seed.OwnerClient.PostAsJsonAsync(
            $"/api/trips/{seed.TripId}/shares",
            new CreateShareLinkRequest("Full", ShareScopeType.FullTrip, [], [], true, true, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        using var anonClient = factory.CreateCookieClient();
        var sharedJson = await anonClient.GetStringAsync($"/api/shares/{share.Token}");
        Assert.DoesNotContain(categorySentinel, sharedJson, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(itemSentinel, sharedJson, StringComparison.OrdinalIgnoreCase);

        // 3. Trip ZIP export must not contain group packing categories or items.
        var exportBytes = await seed.OwnerClient.GetByteArrayAsync($"/api/trips/{seed.TripId}/export");
        AssertZipDoesNotContain(exportBytes, categorySentinel);
        AssertZipDoesNotContain(exportBytes, itemSentinel);

        // 4. Admin backup ZIP must not contain group packing categories or items.
        var backupBytes = await seed.OwnerClient.GetByteArrayAsync("/api/admin/backup");
        AssertZipDoesNotContain(backupBytes, categorySentinel);
        AssertZipDoesNotContain(backupBytes, itemSentinel);
    }

    private static void AssertZipDoesNotContain(byte[] zipBytes, string sentinel)
    {
        using var ms = new MemoryStream(zipBytes);
        using var archive = new ZipArchive(ms, ZipArchiveMode.Read);
        foreach (var entry in archive.Entries)
        {
            Assert.DoesNotContain("group_packing", entry.FullName, StringComparison.OrdinalIgnoreCase);
            using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
            var text = reader.ReadToEnd();
            Assert.DoesNotContain(sentinel, text, StringComparison.OrdinalIgnoreCase);
        }
    }

    private static HttpClient CreateCookieClient(WebApplicationFactory<Program> app) =>
        app.CreateClient(new WebApplicationFactoryClientOptions
        {
            AllowAutoRedirect = false,
            HandleCookies = true
        });

    private static async Task<SeededTrip> SeedAsync(WebApplicationFactory<Program> app)
    {
        var ownerClient = CreateCookieClient(app);
        var editorClient = CreateCookieClient(app);
        var viewerClient = CreateCookieClient(app);
        var strangerClient = CreateCookieClient(app);

        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@group-packing.test", "Owner");
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@group-packing.test", "Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@group-packing.test", "Viewer");
        var stranger = await RegisterAndAttachCsrfAsync(strangerClient, "stranger@group-packing.test", "Stranger");

        var tripResp = await ownerClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Dolomites Camp", null, new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 5), false));
        tripResp.EnsureSuccessStatusCode();
        var trip = (await tripResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, editor.Email, TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, viewer.Email, TripRole.Viewer);

        return new SeededTrip(
            trip.Id,
            ownerClient,
            editorClient,
            viewerClient,
            strangerClient,
            owner,
            editor,
            viewer,
            stranger);
    }

    [Fact]
    public async Task PatchNullBroughtByMe_Returns400_AndPreservesClaimAndBag()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);
        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId);

        var itemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, "Headlamp"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            $$"""{"broughtByMe":true,"bagId":"{{ownerBagId}}"}""")).EnsureSuccessStatusCode();

        // Explicit null for non-nullable bool broughtByMe must return 400 and NOT hand back or unpack.
        var nullResp = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            """{"broughtByMe":null}""");
        Assert.Equal(HttpStatusCode.BadRequest, nullResp.StatusCode);

        var card = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var item = Assert.Single(AllItems(card));
        Assert.Equal(seed.Owner.Id, item.BroughtByUserId);
        Assert.True(item.IsBroughtByMe);
        Assert.True(item.IsPacked);
        Assert.Equal(ownerBagId, item.BagId);
    }

    [Fact]
    public async Task HandBackWithNullBagId_IsIdempotent_AndEnforcesPermissions()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);
        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId);

        var itemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, "Tarp"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            $$"""{"broughtByMe":true,"bagId":"{{ownerBagId}}"}""")).EnsureSuccessStatusCode();

        // Another member cannot hand back with {"broughtByMe":false,"bagId":null}.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.EditorClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                """{"broughtByMe":false,"bagId":null}""")).StatusCode);

        // First call hands back and clears bag -> 200 OK.
        var firstResp = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            """{"broughtByMe":false,"bagId":null}""");
        Assert.Equal(HttpStatusCode.OK, firstResp.StatusCode);
        var firstDto = (await firstResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Null(firstDto.BroughtByUserId);
        Assert.False(firstDto.IsPacked);
        Assert.Null(firstDto.BagId);

        // Repeating the exact same payload on an already-unclaimed item returns 200 OK idempotently.
        var secondResp = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            """{"broughtByMe":false,"bagId":null}""");
        Assert.Equal(HttpStatusCode.OK, secondResp.StatusCode);
        var secondDto = (await secondResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Null(secondDto.BroughtByUserId);
        Assert.False(secondDto.IsPacked);
        Assert.Null(secondDto.BagId);

        // Handing back with a non-null bagId on an unclaimed item is still rejected with 403.
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"broughtByMe":false,"bagId":"{{ownerBagId}}"}""")).StatusCode);
    }

    [Fact]
    public async Task PutEmptyGuidItemId_Returns400_AndCreatesNothing()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);
        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId);

        var resp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{Guid.Empty}",
            new PutGroupPackingItemRequest(cat.Id, "Compass"));
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);

        var card = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Empty(AllItems(card));
    }

    [Fact]
    public async Task InsertAtIndex_Clamping_AndDuplicateSortOrderTieBreaking()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);
        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId);

        var idA = Guid.NewGuid();
        var idB = Guid.NewGuid();
        var idNeg = Guid.NewGuid();
        var idHuge = Guid.NewGuid();

        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{idA}",
            new PutGroupPackingItemRequest(cat.Id, "Alpha"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{idB}",
            new PutGroupPackingItemRequest(cat.Id, "Beta"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{idNeg}",
            new PutGroupPackingItemRequest(cat.Id, "ClampedStart", InsertAtIndex: -5))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{idHuge}",
            new PutGroupPackingItemRequest(cat.Id, "ClampedEnd", InsertAtIndex: 999))).EnsureSuccessStatusCode();

        var clampedCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Equal(
            new[] { "ClampedStart", "Alpha", "Beta", "ClampedEnd" },
            AllItems(clampedCard).Select(i => i.Name).ToArray());

        // Seed 3 items with duplicate SortOrder to verify deterministic tie-breaking by (SortOrder, CreatedAt, Id).
        var t0 = new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero);
        var t1 = t0.AddMinutes(5);
        var lowGuid = new Guid("00000000-0000-0000-0000-000000000001");
        var highGuid = new Guid("00000000-0000-0000-0000-000000000002");
        var earliestGuid = new Guid("ffffffff-ffff-ffff-ffff-ffffffffffff");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.GroupPackingItems.AddRange(
                new GroupPackingItem
                {
                    Id = highGuid,
                    TripId = seed.TripId,
                    GroupPackingCategoryId = cat.Id,
                    Name = "Tie-SameTime-HighId",
                    SortOrder = 50,
                    CreatedByUserId = seed.Owner.Id,
                    CreatedAt = t1,
                    UpdatedAt = t1
                },
                new GroupPackingItem
                {
                    Id = earliestGuid,
                    TripId = seed.TripId,
                    GroupPackingCategoryId = cat.Id,
                    Name = "Tie-EarlierTime",
                    SortOrder = 50,
                    CreatedByUserId = seed.Owner.Id,
                    CreatedAt = t0,
                    UpdatedAt = t0
                },
                new GroupPackingItem
                {
                    Id = lowGuid,
                    TripId = seed.TripId,
                    GroupPackingCategoryId = cat.Id,
                    Name = "Tie-SameTime-LowId",
                    SortOrder = 50,
                    CreatedByUserId = seed.Owner.Id,
                    CreatedAt = t1,
                    UpdatedAt = t1
                });
            await db.SaveChangesAsync();
        }

        var tieCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var tieItems = AllItems(tieCard).Where(i => i.SortOrder == 50).Select(i => i.Name).ToArray();
        Assert.Equal(
            new[] { "Tie-EarlierTime", "Tie-SameTime-LowId", "Tie-SameTime-HighId" },
            tieItems);
    }

    [Fact]
    public async Task PackIntoSavedListBagOrUnknownBag_Returns404_WithoutMutatingItem()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);
        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId);

        var savedListId = Guid.NewGuid();
        var savedListBagId = Guid.NewGuid();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            db.PackingLists.Add(new PackingList
            {
                Id = savedListId,
                UserId = seed.Owner.Id,
                TripId = null,
                Name = "Alpine Template",
                NormalizedName = "alpine template",
                CreatedAt = DateTimeOffset.UtcNow,
                Bags =
                [
                    new PackingBag
                    {
                        Id = savedListBagId,
                        PackingListId = savedListId,
                        Name = "Template Bag",
                        SortOrder = 0
                    }
                ]
            });
            await db.SaveChangesAsync();
        }

        var unknownBagId = Guid.NewGuid();
        var itemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            new PutGroupPackingItemRequest(cat.Id, "Stove fuel"))).EnsureSuccessStatusCode();

        // Atomic claim + saved-list bag fails with 404 and leaves the item unclaimed.
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"broughtByMe":true,"bagId":"{{savedListBagId}}"}""")).StatusCode);

        var afterFailedClaim = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Null(Assert.Single(AllItems(afterFailedClaim)).BroughtByUserId);

        // Claim first, then attempt to pack into saved-list bag and unknown bag -> both 404.
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();

        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"bagId":"{{savedListBagId}}"}""")).StatusCode);

        Assert.Equal(
            HttpStatusCode.NotFound,
            (await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                $$"""{"bagId":"{{unknownBagId}}"}""")).StatusCode);

        var finalCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var finalItem = Assert.Single(AllItems(finalCard));
        Assert.Equal(seed.Owner.Id, finalItem.BroughtByUserId);
        Assert.False(finalItem.IsPacked);
        Assert.Null(finalItem.BagId);
    }

    [Fact]
    public async Task ConcurrentClaim_AndConcurrentDelete_EnforceAtomicityAndNoBagIdLeak()
    {
        var tempDbPath = Path.Combine(Path.GetTempPath(), $"wegmarkerl-group-packing-race-{Guid.NewGuid():N}.db");
        var connStr = $"Data Source={tempDbPath};Default Timeout=5";
        try
        {
            using var baseFactory = new WegmarkerlWebApplicationFactory();
            using var app = baseFactory.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services =>
                {
                    services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
                    services.AddDbContext<WegmarkerlDbContext>(options =>
                        options.UseSqlite(connStr, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)));
                }));

            var seed = await SeedAsync(app);
            var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);

            // Enable WAL mode so parallel connections contend cleanly.
            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
                await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;");
            }

            var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Shared Race");

            // 1. Parallel claim race: Owner claims + packs into ownerBagId while Editor claims without bagId.
            var claimItemId = Guid.NewGuid();
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/items/{claimItemId}",
                new PutGroupPackingItemRequest(cat.Id, "Shared Tent"))).EnsureSuccessStatusCode();

            var ownerClaimTask = SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{claimItemId}",
                $$"""{"broughtByMe":true,"bagId":"{{ownerBagId}}"}""");
            var editorClaimTask = SendRawJsonAsync(
                seed.EditorClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{claimItemId}",
                """{"broughtByMe":true}""");

            var responses = await Task.WhenAll(ownerClaimTask, editorClaimTask);
            var statuses = responses.Select(r => r.StatusCode).OrderBy(s => (int)s).ToArray();
            Assert.Equal(new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }, statuses);

            // Verify zero cross-user BagId leakage regardless of winner.
            var editorCard = (await (await seed.EditorClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
                .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
            var editorItem = Assert.Single(AllItems(editorCard));
            Assert.Null(editorItem.BagId);
            if (responses[0].StatusCode == HttpStatusCode.OK)
            {
                Assert.Equal(seed.Owner.Id, editorItem.BroughtByUserId);
                Assert.True(editorItem.IsPacked);
            }
            else
            {
                Assert.Equal(seed.Editor.Id, editorItem.BroughtByUserId);
                Assert.False(editorItem.IsPacked);
            }

            // 2. Parallel DELETE vs DELETE: both return 204 NoContent, and subsequent PATCH returns 404.
            var deleteItemId = Guid.NewGuid();
            (await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/group/items/{deleteItemId}",
                new PutGroupPackingItemRequest(cat.Id, "Delete Race Item"))).EnsureSuccessStatusCode();

            var deleteResponses = await Task.WhenAll(
                seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{deleteItemId}"),
                seed.EditorClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/group/items/{deleteItemId}"));
            Assert.All(deleteResponses, r => Assert.Equal(HttpStatusCode.NoContent, r.StatusCode));

            var patchDeletedResp = await SendRawJsonAsync(
                seed.OwnerClient,
                HttpMethod.Patch,
                $"/api/trips/{seed.TripId}/packing/group/items/{deleteItemId}",
                """{"broughtByMe":true}""");
            Assert.Equal(HttpStatusCode.NotFound, patchDeletedResp.StatusCode);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            foreach (var suffix in new[] { "", "-wal", "-shm" })
            {
                var path = tempDbPath + suffix;
                if (File.Exists(path))
                {
                    File.Delete(path);
                }
            }
        }
    }

    private sealed class GroupPackingRaceInterceptor : DbCommandInterceptor
    {
        public Func<WegmarkerlDbContext, CancellationToken, Task>? OnBeforeGroupItemUpdate { get; set; }
        public bool Triggered { get; private set; }
        private bool _running;

        public void Arm(Func<WegmarkerlDbContext, CancellationToken, Task> action)
        {
            OnBeforeGroupItemUpdate = action;
            Triggered = false;
            _running = false;
        }

        public void Disarm()
        {
            OnBeforeGroupItemUpdate = null;
            Triggered = false;
            _running = false;
        }

        public override async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
            DbCommand command,
            CommandEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (!_running
                && !Triggered
                && OnBeforeGroupItemUpdate is not null
                && eventData.Context is WegmarkerlDbContext ctx
                && command.CommandText.Contains("UPDATE \"group_packing_items\"", StringComparison.OrdinalIgnoreCase))
            {
                Triggered = true;
                _running = true;
                try
                {
                    await OnBeforeGroupItemUpdate(ctx, cancellationToken);
                }
                finally
                {
                    _running = false;
                }
            }

            return result;
        }
    }

    private sealed class GroupPackingSaveRaceInterceptor : SaveChangesInterceptor
    {
        public Func<WegmarkerlDbContext, CancellationToken, Task>? OnBeforeSave { get; set; }
        public bool Triggered { get; private set; }
        public bool ConcurrencyExceptionObserved { get; private set; }
        private bool _running;

        public void Arm(Func<WegmarkerlDbContext, CancellationToken, Task> action)
        {
            OnBeforeSave = action;
            Triggered = false;
            ConcurrencyExceptionObserved = false;
            _running = false;
        }

        public void Disarm()
        {
            OnBeforeSave = null;
            Triggered = false;
            ConcurrencyExceptionObserved = false;
            _running = false;
        }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (!_running
                && !Triggered
                && OnBeforeSave is not null
                && eventData.Context is WegmarkerlDbContext ctx
                && ctx.ChangeTracker.Entries<GroupPackingItem>().Any(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted))
            {
                Triggered = true;
                _running = true;
                try
                {
                    await OnBeforeSave(ctx, cancellationToken);
                }
                finally
                {
                    _running = false;
                }
            }

            return result;
        }

        public override ValueTask<InterceptionResult> ThrowingConcurrencyExceptionAsync(
            ConcurrencyExceptionEventData eventData,
            InterceptionResult result,
            CancellationToken cancellationToken = default)
        {
            ConcurrencyExceptionObserved = true;
            return ValueTask.FromResult(result);
        }
    }

    [Fact]
    public async Task DeterministicConcurrencyRaces_PatchDeletePutAndMemberRemoval()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        var cmdInterceptor = new GroupPackingRaceInterceptor();
        var saveInterceptor = new GroupPackingSaveRaceInterceptor();

        using var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
                services.AddDbContext<WegmarkerlDbContext>(options =>
                    options.UseSqlite(connection, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery))
                        .AddInterceptors(cmdInterceptor, saveInterceptor));
            }));

        var seed = await SeedAsync(app);
        var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
        var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Race Category");

        // Create a second bag for Owner so we can delete it mid-pack later.
        var ownerSecondBagId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/bags/{ownerSecondBagId}",
            new PutPackingBagRequest("Daypack"))).EnsureSuccessStatusCode();

        // 1. Claim race: Owner claims + packs right before Editor's ExecuteUpdateAsync -> Editor gets 409 and no BagId leak.
        var raceClaimId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{raceClaimId}",
            new PutGroupPackingItemRequest(cat.Id, "Climbing Rope"))).EnsureSuccessStatusCode();

        cmdInterceptor.Arm(async (ctx, ct) =>
        {
            await ctx.GroupPackingItems
                .Where(i => i.Id == raceClaimId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.BroughtByUserId, seed.Owner.Id)
                    .SetProperty(i => i.BagId, ownerBagId), ct);
        });
        var editorRaceResp = await SendRawJsonAsync(
            seed.EditorClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{raceClaimId}",
            """{"broughtByMe":true}""");
        Assert.True(cmdInterceptor.Triggered);
        Assert.Equal(HttpStatusCode.Conflict, editorRaceResp.StatusCode);
        cmdInterceptor.Disarm();

        var editorViewAfterRace = (await (await seed.EditorClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var claimedRow = Assert.Single(AllItems(editorViewAfterRace), i => i.Id == raceClaimId);
        Assert.Equal(seed.Owner.Id, claimedRow.BroughtByUserId);
        Assert.True(claimedRow.IsPacked);
        Assert.Null(claimedRow.BagId);

        // 2. Stale BagId on an unclaimed item is cleared when another member claims without bagId.
        var staleBagItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{staleBagItemId}",
            new PutGroupPackingItemRequest(cat.Id, "Stale Bag Item"))).EnsureSuccessStatusCode();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            await db.GroupPackingItems
                .Where(i => i.Id == staleBagItemId)
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.BagId, ownerBagId));
        }

        var editorClaimStaleResp = await SendRawJsonAsync(
            seed.EditorClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{staleBagItemId}",
            """{"broughtByMe":true}""");
        Assert.Equal(HttpStatusCode.OK, editorClaimStaleResp.StatusCode);
        var editorClaimStaleDto = (await editorClaimStaleResp.Content.ReadFromJsonAsync<GroupPackingItemDto>(JsonOptions))!;
        Assert.Equal(seed.Editor.Id, editorClaimStaleDto.BroughtByUserId);
        Assert.False(editorClaimStaleDto.IsPacked);
        Assert.Null(editorClaimStaleDto.BagId);

        // 3. Delete vs Patch race -> 404 NotFound (not 500).
        var deletePatchId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{deletePatchId}",
            new PutGroupPackingItemRequest(cat.Id, "Vanishing Item"))).EnsureSuccessStatusCode();

        cmdInterceptor.Arm(async (ctx, ct) =>
        {
            await ctx.GroupPackingItems.Where(i => i.Id == deletePatchId).ExecuteDeleteAsync(ct);
        });
        var patchVanishedResp = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{deletePatchId}",
            """{"broughtByMe":true}""");
        Assert.True(cmdInterceptor.Triggered);
        Assert.Equal(HttpStatusCode.NotFound, patchVanishedResp.StatusCode);
        cmdInterceptor.Disarm();

        // 4. Bag deletion vs Pack race -> 404 NotFound (not 500).
        var bagRaceItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{bagRaceItemId}",
            new PutGroupPackingItemRequest(cat.Id, "Bag Race Item"))).EnsureSuccessStatusCode();
        (await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{bagRaceItemId}",
            """{"broughtByMe":true}""")).EnsureSuccessStatusCode();

        cmdInterceptor.Arm(async (ctx, ct) =>
        {
            await ctx.PackingBags.Where(b => b.Id == ownerSecondBagId).ExecuteDeleteAsync(ct);
        });
        var packDeletedBagResp = await SendRawJsonAsync(
            seed.OwnerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{bagRaceItemId}",
            $$"""{"bagId":"{{ownerSecondBagId}}"}""");
        Assert.True(cmdInterceptor.Triggered);
        Assert.Equal(HttpStatusCode.NotFound, packDeletedBagResp.StatusCode);
        cmdInterceptor.Disarm();

        // 5. Concurrent Delete vs Delete -> catches DbUpdateConcurrencyException and returns 204 NoContent.
        var deleteRaceId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{deleteRaceId}",
            new PutGroupPackingItemRequest(cat.Id, "Double Delete Item"))).EnsureSuccessStatusCode();

        saveInterceptor.Arm(async (ctx, ct) =>
        {
            await ctx.GroupPackingItems.Where(i => i.Id == deleteRaceId).ExecuteDeleteAsync(ct);
        });
        var doubleDeleteResp = await seed.OwnerClient.DeleteAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{deleteRaceId}");
        Assert.True(saveInterceptor.Triggered);
        Assert.True(saveInterceptor.ConcurrencyExceptionObserved);
        Assert.Equal(HttpStatusCode.NoContent, doubleDeleteResp.StatusCode);
        saveInterceptor.Disarm();

        // 6. Concurrent Put (InsertAtIndex) vs Sibling Delete -> retries and succeeds with 200 OK.
        var siblingId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{siblingId}",
            new PutGroupPackingItemRequest(cat.Id, "Sibling To Delete"))).EnsureSuccessStatusCode();

        var insertedId = Guid.NewGuid();
        saveInterceptor.Arm(async (ctx, ct) =>
        {
            await ctx.GroupPackingItems.Where(i => i.Id == siblingId).ExecuteDeleteAsync(ct);
        });
        var putRetryResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{insertedId}",
            new PutGroupPackingItemRequest(cat.Id, "Retried Insert", InsertAtIndex: 0));
        Assert.True(saveInterceptor.Triggered);
        Assert.True(saveInterceptor.ConcurrencyExceptionObserved);
        Assert.Equal(HttpStatusCode.OK, putRetryResp.StatusCode);
        saveInterceptor.Disarm();

        // 7. Concurrent Member Removal vs Claim -> 403 Forbidden and item remains unclaimed.
        var memberRaceItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/group/items/{memberRaceItemId}",
            new PutGroupPackingItemRequest(cat.Id, "Member Race Item"))).EnsureSuccessStatusCode();

        cmdInterceptor.Arm(async (ctx, ct) =>
        {
            await ctx.TripMembers
                .Where(m => m.TripId == seed.TripId && m.UserId == seed.Viewer.Id)
                .ExecuteDeleteAsync(ct);
        });
        var removedMemberClaimResp = await SendRawJsonAsync(
            seed.ViewerClient,
            HttpMethod.Patch,
            $"/api/trips/{seed.TripId}/packing/group/items/{memberRaceItemId}",
            """{"broughtByMe":true}""");
        Assert.True(cmdInterceptor.Triggered);
        Assert.Equal(HttpStatusCode.Forbidden, removedMemberClaimResp.StatusCode);
        cmdInterceptor.Disarm();

        var finalCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        var memberRaceItem = Assert.Single(AllItems(finalCard), i => i.Id == memberRaceItemId);
        Assert.Null(memberRaceItem.BroughtByUserId);
    }

    [Fact]
    public async Task SharePersonalCategory_AnotherMembersCategoryId_Returns404()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
        await GetDefaultBagIdAsync(seed.EditorClient, seed.TripId);
        await GetDefaultBagIdAsync(seed.ViewerClient, seed.TripId);

        var ownerPersonalCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{ownerPersonalCatId}",
            new PutPackingCategoryRequest("Owner Private"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(ownerPersonalCatId, "Passport"))).EnsureSuccessStatusCode();

        // Editor and Viewer cannot share Owner's personal categoryId.
        var editorResp = await seed.EditorClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{ownerPersonalCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.NotFound, editorResp.StatusCode);

        var viewerResp = await seed.ViewerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{ownerPersonalCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.NotFound, viewerResp.StatusCode);

        // Owner's personal category remains untouched and nothing leaked into shared group packing.
        var ownerList = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing"))
            .Content.ReadFromJsonAsync<PackingListDto>(JsonOptions))!;
        var intactCat = Assert.Single(ownerList.Categories, c => c.Id == ownerPersonalCatId);
        Assert.Single(intactCat.Items, i => i.Name == "Passport");

        var groupCard = (await (await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing/group"))
            .Content.ReadFromJsonAsync<GroupPackingCardDto>(JsonOptions))!;
        Assert.Empty(groupCard.Categories);
    }

    [Fact]
    public async Task SharePersonalCategory_At40SharedCategoriesLimit_RejectsNewNameWith400_MergesMatchingNameWith200()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);

        for (var i = 1; i <= 40; i++)
        {
            await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, $"Shared {i:D2}");
        }

        // Personal category with a brand-new name should fail with 400 at the 40-category cap.
        var newPersonalCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{newPersonalCatId}",
            new PutPackingCategoryRequest("Brand New Category"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(newPersonalCatId, "Lantern"))).EnsureSuccessStatusCode();

        var overflowResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{newPersonalCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.BadRequest, overflowResp.StatusCode);

        // Personal category with a matching normalized name merges into the existing shared category cleanly (200).
        var mergePersonalCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{mergePersonalCatId}",
            new PutPackingCategoryRequest("  shared   01 "))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(mergePersonalCatId, "Extra Pegs"))).EnsureSuccessStatusCode();

        var mergeResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{mergePersonalCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.OK, mergeResp.StatusCode);
        var merged = (await mergeResp.Content.ReadFromJsonAsync<PackingShareToggleResponse>(JsonOptions))!;

        Assert.Equal(40, merged.Group.Categories.Count);
        var shared01 = Assert.Single(merged.Group.Categories, c => c.Name == "Shared 01");
        Assert.Single(shared01.Items, i => i.Name == "Extra Pegs");

        // Overflow category remained personal; merged category was removed from personal list.
        Assert.Single(merged.List.Categories, c => c.Id == newPersonalCatId);
        Assert.DoesNotContain(merged.List.Categories, c => c.Id == mergePersonalCatId);
    }

    [Fact]
    public async Task ConcurrentShareAndUnshareRaces_NeverReturn500()
    {
        var tempDbPath = Path.Combine(Path.GetTempPath(), $"wegmarkerl-share-race-{Guid.NewGuid():N}.db");
        var connStr = $"Data Source={tempDbPath};Default Timeout=5";
        try
        {
            using var baseFactory = new WegmarkerlWebApplicationFactory();
            using var app = baseFactory.WithWebHostBuilder(builder =>
                builder.ConfigureServices(services =>
                {
                    services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
                    services.AddDbContext<WegmarkerlDbContext>(options =>
                        options.UseSqlite(connStr, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)));
                }));

            var seed = await SeedAsync(app);
            var ownerBagId = await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);
            var editorBagId = await GetDefaultBagIdAsync(seed.EditorClient, seed.TripId);

            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
                await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL;");
            }

            // 1. Concurrent SharePersonalCategoryAsync (two users sharing same-named and distinct categories simultaneously).
            for (var round = 0; round < 3; round++)
            {
                var ownerCatId = Guid.NewGuid();
                var editorCatId = Guid.NewGuid();
                var sharedName = round == 0 ? "Camp Kitchen" : $"Owner Round {round}";
                var editorName = round == 0 ? "  camp   kitchen " : $"Editor Round {round}";

                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/categories/{ownerCatId}",
                    new PutPackingCategoryRequest(sharedName))).EnsureSuccessStatusCode();
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
                    new PutPackingItemRequest(ownerCatId, $"Owner Item {round}", BagId: ownerBagId))).EnsureSuccessStatusCode();

                (await seed.EditorClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/categories/{editorCatId}",
                    new PutPackingCategoryRequest(editorName))).EnsureSuccessStatusCode();
                (await seed.EditorClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
                    new PutPackingItemRequest(editorCatId, $"Editor Item {round}", BagId: editorBagId))).EnsureSuccessStatusCode();

                var responses = await Task.WhenAll(
                    seed.OwnerClient.PostAsync($"/api/trips/{seed.TripId}/packing/categories/{ownerCatId}/share", null),
                    seed.EditorClient.PostAsync($"/api/trips/{seed.TripId}/packing/categories/{editorCatId}/share", null));

                Assert.All(responses, r =>
                    Assert.Contains(r.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict }));
                Assert.Contains(responses, r => r.StatusCode == HttpStatusCode.OK);
            }

            // 2. Concurrent UnshareGroupCategoryAsync vs PatchItemAsync (claim) never returns 500.
            for (var round = 0; round < 5; round++)
            {
                var cat = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, $"Unshare Race {round}");
                var itemId = Guid.NewGuid();
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                    new PutGroupPackingItemRequest(cat.Id, $"Race Item {round}"))).EnsureSuccessStatusCode();

                var unshareTask = seed.OwnerClient.PostAsync(
                    $"/api/trips/{seed.TripId}/packing/group/categories/{cat.Id}/unshare",
                    null);
                var claimTask = SendRawJsonAsync(
                    seed.EditorClient,
                    HttpMethod.Patch,
                    $"/api/trips/{seed.TripId}/packing/group/items/{itemId}",
                    """{"broughtByMe":true}""");

                var results = await Task.WhenAll(unshareTask, claimTask);
                var unshareStatus = results[0].StatusCode;
                var claimStatus = results[1].StatusCode;

                Assert.Contains(unshareStatus, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict, HttpStatusCode.NotFound });
                Assert.Contains(claimStatus, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict, HttpStatusCode.NotFound });
                Assert.False(
                    unshareStatus == HttpStatusCode.OK && claimStatus == HttpStatusCode.OK,
                    "Unshare and another member's claim cannot both succeed.");
            }
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            foreach (var suffix in new[] { "", "-wal", "-shm" })
            {
                var path = tempDbPath + suffix;
                if (File.Exists(path))
                {
                    File.Delete(path);
                }
            }
        }
    }

    private sealed class SimulatedSqlStateException(string sqlState) : DbException($"Simulated SQLSTATE {sqlState}")
    {
        public override string? SqlState => sqlState;
    }

    private sealed class ShareSerializationFaultInterceptor : SaveChangesInterceptor
    {
        private int _remainingFaults;
        private string _sqlState = "40001";
        public int FaultCount { get; private set; }

        public void Arm(int faults, string sqlState = "40001")
        {
            _remainingFaults = faults;
            _sqlState = sqlState;
            FaultCount = 0;
        }

        public void Disarm()
        {
            _remainingFaults = 0;
        }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (_remainingFaults > 0
                && eventData.Context is WegmarkerlDbContext ctx
                && ctx.ChangeTracker.Entries<GroupPackingCategory>().Any(e => e.State is EntityState.Added or EntityState.Deleted))
            {
                _remainingFaults--;
                FaultCount++;
                throw new DbUpdateException("Simulated serializable transaction conflict.", new SimulatedSqlStateException(_sqlState));
            }

            return ValueTask.FromResult(result);
        }
    }

    [Fact]
    public async Task ShareAndUnshare_RetryOnSerializationFailure_AndReturn409WhenExhausted()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        await using var connection = new SqliteConnection("DataSource=:memory:");
        await connection.OpenAsync();
        var faultInterceptor = new ShareSerializationFaultInterceptor();

        using var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<DbContextOptions<WegmarkerlDbContext>>();
                services.AddDbContext<WegmarkerlDbContext>(options =>
                    options.UseSqlite(connection, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery))
                        .AddInterceptors(faultInterceptor));
            }));

        var seed = await SeedAsync(app);
        await GetDefaultBagIdAsync(seed.OwnerClient, seed.TripId);

        // 1. Transient 40001 during Share -> rolls back, clears tracker, retries, and returns 200.
        var shareRetryCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{shareRetryCatId}",
            new PutPackingCategoryRequest("Retry Share"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(shareRetryCatId, "Compass"))).EnsureSuccessStatusCode();

        faultInterceptor.Arm(faults: 2, sqlState: "40001");
        var shareRetryResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{shareRetryCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.OK, shareRetryResp.StatusCode);
        Assert.Equal(2, faultInterceptor.FaultCount);
        faultInterceptor.Disarm();

        // 2. Transient 40001 during Unshare -> rolls back, clears tracker, retries, and returns 200.
        faultInterceptor.Arm(faults: 2, sqlState: "40001");
        var unshareRetryResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/group/categories/{shareRetryCatId}/unshare",
            null);
        Assert.Equal(HttpStatusCode.OK, unshareRetryResp.StatusCode);
        Assert.Equal(2, faultInterceptor.FaultCount);
        faultInterceptor.Disarm();

        // 3. Exhausted retries during Share -> returns 409 Conflict (not 500).
        faultInterceptor.Arm(faults: 10, sqlState: "40001");
        var shareExhaustedResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{shareRetryCatId}/share",
            null);
        Assert.Equal(HttpStatusCode.Conflict, shareExhaustedResp.StatusCode);
        Assert.Equal(5, faultInterceptor.FaultCount);
        faultInterceptor.Disarm();

        // 4. Exhausted retries during Unshare -> returns 409 Conflict (not 500).
        var sharedForExhaust = await CreateSharedCategoryAsync(seed.OwnerClient, seed.TripId, "Exhaust Unshare");
        faultInterceptor.Arm(faults: 10, sqlState: "40P01");
        var unshareExhaustedResp = await seed.OwnerClient.PostAsync(
            $"/api/trips/{seed.TripId}/packing/group/categories/{sharedForExhaust.Id}/unshare",
            null);
        Assert.Equal(HttpStatusCode.Conflict, unshareExhaustedResp.StatusCode);
        Assert.Equal(5, faultInterceptor.FaultCount);
        faultInterceptor.Disarm();
    }
}
