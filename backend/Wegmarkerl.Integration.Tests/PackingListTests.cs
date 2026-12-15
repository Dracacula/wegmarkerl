using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class PackingListTests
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

        var owner = await RegisterAndAttachCsrfAsync(ownerClient, "owner@packing.test", "Owner");
        var editor = await RegisterAndAttachCsrfAsync(editorClient, "editor@packing.test", "Editor");
        var viewer = await RegisterAndAttachCsrfAsync(viewerClient, "viewer@packing.test", "Viewer");
        var stranger = await RegisterAndAttachCsrfAsync(strangerClient, "stranger@packing.test", "Stranger");

        var tripResp = await ownerClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Alps Trip", null, new DateOnly(2026, 7, 10), new DateOnly(2026, 7, 14), false));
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

    private static Task<HttpResponseMessage> PatchRawJsonAsync(HttpClient client, string url, string json)
    {
        var req = new HttpRequestMessage(HttpMethod.Patch, url)
        {
            Content = new StringContent(json, Encoding.UTF8, "application/json")
        };
        return client.SendAsync(req);
    }

    [Fact]
    public async Task Get_CreatesListWithOneBag()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var resp1 = await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing");
        Assert.Equal(HttpStatusCode.OK, resp1.StatusCode);
        var list1 = (await resp1.Content.ReadFromJsonAsync<PackingListDto>(JsonOptions))!;
        Assert.Single(list1.Bags);
        Assert.Equal("Suitcase", list1.Bags[0].Name);
        Assert.Empty(list1.Categories);
        Assert.Equal(0, list1.PackedCount);
        Assert.Equal(0, list1.TotalCount);

        var resp2 = await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/packing");
        Assert.Equal(HttpStatusCode.OK, resp2.StatusCode);
        var list2 = (await resp2.Content.ReadFromJsonAsync<PackingListDto>(JsonOptions))!;
        Assert.Equal(list1.Id, list2.Id);

        using var deReq = new HttpRequestMessage(HttpMethod.Get, $"/api/trips/{seed.TripId}/packing");
        deReq.Headers.TryAddWithoutValidation("Accept-Language", "de-AT,de;q=0.9,en;q=0.8");
        var deResp = await seed.ViewerClient.SendAsync(deReq);
        Assert.Equal(HttpStatusCode.OK, deResp.StatusCode);
        var deList = (await deResp.Content.ReadFromJsonAsync<PackingListDto>(JsonOptions))!;
        Assert.Single(deList.Bags);
        Assert.Equal("Koffer", deList.Bags[0].Name);
    }

    [Fact]
    public async Task Viewer_CanWriteOwnList()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var catId = Guid.NewGuid();
        var catResp = await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Clothing"));
        Assert.Equal(HttpStatusCode.OK, catResp.StatusCode);

        var itemId = Guid.NewGuid();
        var itemResp = await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{itemId}",
            new PutPackingItemRequest(catId, "Wool socks"));
        Assert.Equal(HttpStatusCode.OK, itemResp.StatusCode);
    }

    [Fact]
    public async Task Stranger_Gets403_UnknownTrip404()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var strangerResp = await seed.StrangerClient.GetAsync($"/api/trips/{seed.TripId}/packing");
        Assert.Equal(HttpStatusCode.Forbidden, strangerResp.StatusCode);

        var unknownResp = await seed.OwnerClient.GetAsync($"/api/trips/{Guid.NewGuid()}/packing");
        Assert.Equal(HttpStatusCode.NotFound, unknownResp.StatusCode);
    }

    [Fact]
    public async Task Lists_ArePrivate()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var ownerList = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var ownerBagId = ownerList.Bags[0].Id;

        var ownerCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{ownerCatId}",
            new PutPackingCategoryRequest("Documents"))).EnsureSuccessStatusCode();

        var ownerItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{ownerItemId}",
            new PutPackingItemRequest(ownerCatId, "Passport"))).EnsureSuccessStatusCode();

        var editorList = (await seed.EditorClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        Assert.Empty(editorList.Categories);

        var editorCatId = Guid.NewGuid();
        (await seed.EditorClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{editorCatId}",
            new PutPackingCategoryRequest("Gear"))).EnsureSuccessStatusCode();

        var editorItemId = Guid.NewGuid();
        (await seed.EditorClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{editorItemId}",
            new PutPackingItemRequest(editorCatId, "Headlamp"))).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NotFound,
            (await PatchRawJsonAsync(seed.EditorClient, $"/api/trips/{seed.TripId}/packing/items/{ownerItemId}", """{"name":"Hacked"}""")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await seed.EditorClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/categories/{ownerCatId}",
                new PutPackingCategoryRequest("Hijack"))).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await seed.EditorClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/items/{ownerItemId}",
                new PutPackingItemRequest(editorCatId, "Hijack"))).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await seed.EditorClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/bags/{ownerBagId}",
                new PutPackingBagRequest("Hijack"))).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent,
            (await seed.EditorClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/categories/{ownerCatId}")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await seed.EditorClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
                new PutPackingItemRequest(editorCatId, "Sneak", BagId: ownerBagId))).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await PatchRawJsonAsync(
                seed.EditorClient,
                $"/api/trips/{seed.TripId}/packing/items/{editorItemId}",
                $$"""{"bagId":"{{ownerBagId}}"}""")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound,
            (await seed.EditorClient.PostAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/categories/{editorCatId}/pack",
                new PackCategoryRequest(ownerBagId))).StatusCode);

        var ownerAfter = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var cat = Assert.Single(ownerAfter.Categories);
        Assert.Equal("Documents", cat.Name);
        var item = Assert.Single(cat.Items);
        Assert.Equal("Passport", item.Name);
        Assert.Null(item.BagId);
    }

    [Fact]
    public async Task Category_CreateRenameDelete_AndDuplicateName()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var cat1Id = Guid.NewGuid();
        var createResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{cat1Id}",
            new PutPackingCategoryRequest("Clothes"));
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);
        var cat1 = (await createResp.Content.ReadFromJsonAsync<PackingCategoryDto>(JsonOptions))!;
        Assert.Equal(cat1Id, cat1.Id);

        var dupResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{Guid.NewGuid()}",
            new PutPackingCategoryRequest(" clothes "));
        Assert.Equal(HttpStatusCode.OK, dupResp.StatusCode);
        var dupCat = (await dupResp.Content.ReadFromJsonAsync<PackingCategoryDto>(JsonOptions))!;
        Assert.Equal(cat1Id, dupCat.Id);
        Assert.Equal("Clothes", dupCat.Name);

        var renameResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{cat1Id}",
            new PutPackingCategoryRequest("Clothing"));
        Assert.Equal(HttpStatusCode.OK, renameResp.StatusCode);
        var renamed = (await renameResp.Content.ReadFromJsonAsync<PackingCategoryDto>(JsonOptions))!;
        Assert.Equal("Clothing", renamed.Name);

        var cat2Id = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{cat2Id}",
            new PutPackingCategoryRequest("Tech"))).EnsureSuccessStatusCode();

        var conflictResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{cat2Id}",
            new PutPackingCategoryRequest("CLOTHING"));
        Assert.Equal(HttpStatusCode.Conflict, conflictResp.StatusCode);

        var delResp = await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/categories/{cat2Id}");
        Assert.Equal(HttpStatusCode.NoContent, delResp.StatusCode);

        var list = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        Assert.Single(list.Categories);
        Assert.Equal(cat1Id, list.Categories[0].Id);
    }

    [Fact]
    public async Task Item_CreatePackRenameDelete()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var initial = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var bagId = initial.Bags[0].Id;

        var catId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Outerwear"))).EnsureSuccessStatusCode();

        var item1Id = Guid.NewGuid();
        var item2Id = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{item1Id}",
            new PutPackingItemRequest(catId, "Shell"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{item2Id}",
            new PutPackingItemRequest(catId, "Fleece"))).EnsureSuccessStatusCode();

        var packResp = await PatchRawJsonAsync(
            seed.OwnerClient,
            $"/api/trips/{seed.TripId}/packing/items/{item1Id}",
            $$"""{"bagId":"{{bagId}}"}""");
        Assert.Equal(HttpStatusCode.OK, packResp.StatusCode);
        var packedItem = (await packResp.Content.ReadFromJsonAsync<PackingItemDto>(JsonOptions))!;
        Assert.Equal(bagId, packedItem.BagId);

        var listAfterPack = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        Assert.Equal(1, listAfterPack.PackedCount);
        Assert.Equal(2, listAfterPack.TotalCount);

        var unpackResp = await PatchRawJsonAsync(
            seed.OwnerClient,
            $"/api/trips/{seed.TripId}/packing/items/{item1Id}",
            """{"bagId":null}""");
        Assert.Equal(HttpStatusCode.OK, unpackResp.StatusCode);
        var unpackedItem = (await unpackResp.Content.ReadFromJsonAsync<PackingItemDto>(JsonOptions))!;
        Assert.Null(unpackedItem.BagId);

        var renameResp = await PatchRawJsonAsync(
            seed.OwnerClient,
            $"/api/trips/{seed.TripId}/packing/items/{item1Id}",
            """{"name":"  Rain  jacket "}""");
        Assert.Equal(HttpStatusCode.OK, renameResp.StatusCode);
        var renamed = (await renameResp.Content.ReadFromJsonAsync<PackingItemDto>(JsonOptions))!;
        Assert.Equal("Rain jacket", renamed.Name);

        Assert.Equal(HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/items/{item1Id}")).StatusCode);

        var finalList = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var remaining = Assert.Single(Assert.Single(finalList.Categories).Items);
        Assert.Equal(item2Id, remaining.Id);
    }

    [Fact]
    public async Task Item_InsertAtIndex_PutsItBack()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var catId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Essentials"))).EnsureSuccessStatusCode();

        var idA = Guid.NewGuid();
        var idB = Guid.NewGuid();
        var idC = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/items/{idA}", new PutPackingItemRequest(catId, "A"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/items/{idB}", new PutPackingItemRequest(catId, "B"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync($"/api/trips/{seed.TripId}/packing/items/{idC}", new PutPackingItemRequest(catId, "C"))).EnsureSuccessStatusCode();

        (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/items/{idB}")).EnsureSuccessStatusCode();

        var restoreResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{idB}",
            new PutPackingItemRequest(catId, "B", InsertAtIndex: 1));
        Assert.Equal(HttpStatusCode.OK, restoreResp.StatusCode);

        var list = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        Assert.Equal(["A", "B", "C"], list.Categories[0].Items.Select(i => i.Name).ToArray());
    }

    [Fact]
    public async Task Writes_AreRepeatable()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var initial = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var bagId = initial.Bags[0].Id;

        var catId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Tech"))).EnsureSuccessStatusCode();

        var itemId = Guid.NewGuid();
        var put1 = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{itemId}",
            new PutPackingItemRequest(catId, "Charger"));
        var put2 = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{itemId}",
            new PutPackingItemRequest(catId, "Charger"));
        Assert.Equal(HttpStatusCode.OK, put1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, put2.StatusCode);

        var list = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        Assert.Single(list.Categories[0].Items);

        var patchBody = $$"""{"name":"USB-C Charger","bagId":"{{bagId}}"}""";
        var patch1 = await PatchRawJsonAsync(seed.OwnerClient, $"/api/trips/{seed.TripId}/packing/items/{itemId}", patchBody);
        var patch2 = await PatchRawJsonAsync(seed.OwnerClient, $"/api/trips/{seed.TripId}/packing/items/{itemId}", patchBody);
        Assert.Equal(HttpStatusCode.OK, patch1.StatusCode);
        Assert.Equal(HttpStatusCode.OK, patch2.StatusCode);
        var dto1 = (await patch1.Content.ReadFromJsonAsync<PackingItemDto>(JsonOptions))!;
        var dto2 = (await patch2.Content.ReadFromJsonAsync<PackingItemDto>(JsonOptions))!;
        Assert.Equal(dto1, dto2);

        Assert.Equal(HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/items/{itemId}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/items/{itemId}")).StatusCode);
    }

    [Fact]
    public async Task PackCategory_PacksOnlyUnpacked_AndUnpacksAll()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var initial = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var bag1Id = initial.Bags[0].Id;

        var bag2Id = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/bags/{bag2Id}",
            new PutPackingBagRequest("Daypack"))).EnsureSuccessStatusCode();

        var catId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Clothing"))).EnsureSuccessStatusCode();

        var item1Id = Guid.NewGuid();
        var item2Id = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{item1Id}",
            new PutPackingItemRequest(catId, "Jacket", BagId: bag2Id))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{item2Id}",
            new PutPackingItemRequest(catId, "Socks"))).EnsureSuccessStatusCode();

        var packResp = await seed.OwnerClient.PostAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}/pack",
            new PackCategoryRequest(bag1Id));
        Assert.Equal(HttpStatusCode.OK, packResp.StatusCode);
        var packedCat = (await packResp.Content.ReadFromJsonAsync<PackingCategoryDto>(JsonOptions))!;
        Assert.Equal(bag2Id, packedCat.Items.Single(i => i.Id == item1Id).BagId);
        Assert.Equal(bag1Id, packedCat.Items.Single(i => i.Id == item2Id).BagId);

        var unpackResp = await seed.OwnerClient.PostAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}/pack",
            new PackCategoryRequest(null));
        Assert.Equal(HttpStatusCode.OK, unpackResp.StatusCode);
        var unpackedCat = (await unpackResp.Content.ReadFromJsonAsync<PackingCategoryDto>(JsonOptions))!;
        Assert.All(unpackedCat.Items, i => Assert.Null(i.BagId));
    }

    [Fact]
    public async Task Bags_AddRenameRemove()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var initial = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        var bag1Id = initial.Bags[0].Id;

        var bag2Id = Guid.NewGuid();
        var createResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/bags/{bag2Id}",
            new PutPackingBagRequest("Daypack"));
        Assert.Equal(HttpStatusCode.OK, createResp.StatusCode);

        var renameResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/bags/{bag2Id}",
            new PutPackingBagRequest("Cabin bag"));
        Assert.Equal(HttpStatusCode.OK, renameResp.StatusCode);
        var renamedBag = (await renameResp.Content.ReadFromJsonAsync<PackingBagDto>(JsonOptions))!;
        Assert.Equal("Cabin bag", renamedBag.Name);

        var catId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Tech"))).EnsureSuccessStatusCode();
        var itemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{itemId}",
            new PutPackingItemRequest(catId, "Camera", BagId: bag2Id))).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NoContent,
            (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/bags/{bag2Id}")).StatusCode);

        var afterDelete = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;
        Assert.Single(afterDelete.Bags);
        Assert.Null(afterDelete.Categories[0].Items[0].BagId);

        var deleteLastResp = await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/packing/bags/{bag1Id}");
        Assert.Equal(HttpStatusCode.BadRequest, deleteLastResp.StatusCode);

        for (var i = 2; i <= 8; i++)
        {
            var r = await seed.OwnerClient.PutAsJsonAsync(
                $"/api/trips/{seed.TripId}/packing/bags/{Guid.NewGuid()}",
                new PutPackingBagRequest($"Bag {i}"));
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        }

        var ninthResp = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/bags/{Guid.NewGuid()}",
            new PutPackingBagRequest("Bag 9"));
        Assert.Equal(HttpStatusCode.BadRequest, ninthResp.StatusCode);
    }

    [Fact]
    public async Task Names_AreValidated()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var validCatId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{validCatId}",
            new PutPackingCategoryRequest("Valid"))).EnsureSuccessStatusCode();

        var validItemId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{validItemId}",
            new PutPackingItemRequest(validCatId, "Valid item"))).EnsureSuccessStatusCode();

        foreach (var bad in new[] { "", "   ", new string('x', 81) })
        {
            Assert.Equal(HttpStatusCode.BadRequest,
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/categories/{Guid.NewGuid()}",
                    new PutPackingCategoryRequest(bad))).StatusCode);

            Assert.Equal(HttpStatusCode.BadRequest,
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
                    new PutPackingItemRequest(validCatId, bad))).StatusCode);

            Assert.Equal(HttpStatusCode.BadRequest,
                (await PatchRawJsonAsync(
                    seed.OwnerClient,
                    $"/api/trips/{seed.TripId}/packing/items/{validItemId}",
                    JsonSerializer.Serialize(new { name = bad }))).StatusCode);

            Assert.Equal(HttpStatusCode.BadRequest,
                (await seed.OwnerClient.PutAsJsonAsync(
                    $"/api/trips/{seed.TripId}/packing/bags/{Guid.NewGuid()}",
                    new PutPackingBagRequest(bad))).StatusCode);
        }
    }

    [Fact]
    public async Task Limits_AreEnforced()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var initial = (await seed.OwnerClient.GetFromJsonAsync<PackingListDto>(
            $"/api/trips/{seed.TripId}/packing", JsonOptions))!;

        Guid firstCategoryId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var now = DateTimeOffset.UtcNow;
            var categories = Enumerable.Range(1, 40).Select(i => new PackingCategory
            {
                Id = Guid.NewGuid(),
                PackingListId = initial.Id,
                Name = $"Cat {i}",
                NormalizedName = $"CAT {i}",
                SortOrder = i,
                CreatedAt = now
            }).ToList();
            firstCategoryId = categories[0].Id;

            db.PackingCategories.AddRange(categories);
            db.PackingItems.AddRange(Enumerable.Range(1, 400).Select(i => new PackingItem
            {
                Id = Guid.NewGuid(),
                PackingCategoryId = firstCategoryId,
                Name = $"Item {i}",
                SortOrder = i,
                CreatedAt = now,
                UpdatedAt = now
            }));
            await db.SaveChangesAsync();
        }

        var cat41 = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{Guid.NewGuid()}",
            new PutPackingCategoryRequest("Cat 41"));
        Assert.Equal(HttpStatusCode.BadRequest, cat41.StatusCode);

        var item401 = await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(firstCategoryId, "Item 401"));
        Assert.Equal(HttpStatusCode.BadRequest, item401.StatusCode);
    }

    [Fact]
    public async Task LeavingOrRemoval_DeletesTheList()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        var editorCatId = Guid.NewGuid();
        (await seed.EditorClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{editorCatId}",
            new PutPackingCategoryRequest("Clothing"))).EnsureSuccessStatusCode();
        (await seed.EditorClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(editorCatId, "Hat"))).EnsureSuccessStatusCode();

        var viewerCatId = Guid.NewGuid();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{viewerCatId}",
            new PutPackingCategoryRequest("Gear"))).EnsureSuccessStatusCode();
        (await seed.ViewerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(viewerCatId, "Poles"))).EnsureSuccessStatusCode();

        (await seed.EditorClient.PostAsync($"/api/trips/{seed.TripId}/leave", null)).EnsureSuccessStatusCode();
        (await seed.OwnerClient.DeleteAsync($"/api/trips/{seed.TripId}/members/{seed.Viewer.Id}")).EnsureSuccessStatusCode();

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(0, await db.PackingLists.CountAsync(l => l.UserId == seed.Editor.Id));
        Assert.Equal(0, await db.PackingLists.CountAsync(l => l.UserId == seed.Viewer.Id));
    }

    [Fact]
    public async Task Packing_IsAbsentFromShareAndExport()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        var seed = await SeedAsync(factory);

        const string marker = "Zzyzx marker";
        var catId = Guid.NewGuid();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest("Secret"))).EnsureSuccessStatusCode();
        (await seed.OwnerClient.PutAsJsonAsync(
            $"/api/trips/{seed.TripId}/packing/items/{Guid.NewGuid()}",
            new PutPackingItemRequest(catId, marker))).EnsureSuccessStatusCode();

        var tripJson = await seed.OwnerClient.GetStringAsync($"/api/trips/{seed.TripId}");
        Assert.DoesNotContain(marker, tripJson, StringComparison.OrdinalIgnoreCase);

        var shareResp = await seed.OwnerClient.PostAsJsonAsync(
            $"/api/trips/{seed.TripId}/shares",
            new CreateShareLinkRequest("Public share", ShareScopeType.FullTrip, null, null));
        shareResp.EnsureSuccessStatusCode();
        var share = (await shareResp.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        using var anon = factory.CreateCookieClient();
        var shareJson = await anon.GetStringAsync($"/api/shares/{share.Token}");
        Assert.DoesNotContain(marker, shareJson, StringComparison.OrdinalIgnoreCase);

        var exportResp = await seed.OwnerClient.GetAsync($"/api/trips/{seed.TripId}/export");
        exportResp.EnsureSuccessStatusCode();
        await using var zipStream = await exportResp.Content.ReadAsStreamAsync();
        using var archive = new ZipArchive(zipStream, ZipArchiveMode.Read);
        foreach (var entry in archive.Entries)
        {
            await using var entryStream = entry.Open();
            using var reader = new StreamReader(entryStream, Encoding.UTF8);
            var text = await reader.ReadToEndAsync();
            Assert.DoesNotContain(marker, text, StringComparison.OrdinalIgnoreCase);
        }
    }
}
