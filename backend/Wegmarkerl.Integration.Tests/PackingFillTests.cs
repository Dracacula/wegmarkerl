using System.Net;
using System.Net.Http.Json;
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

public sealed class PackingFillTests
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

    private static async Task<Guid> CreateTripAsync(
        HttpClient client,
        string title,
        DateOnly? startDate = null,
        DateOnly? endDate = null)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, startDate, endDate, false));
        resp.EnsureSuccessStatusCode();
        var dto = (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        return dto.Id;
    }

    private static async Task<(Guid CategoryId, Guid ItemId)> AddItemAsync(
        HttpClient client,
        Guid tripId,
        string categoryName,
        string itemName,
        Guid? bagId = null)
    {
        var catId = Guid.NewGuid();
        var catResp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/packing/categories/{catId}",
            new PutPackingCategoryRequest(categoryName));
        catResp.EnsureSuccessStatusCode();
        var cat = (await catResp.Content.ReadFromJsonAsync<PackingCategoryDto>(JsonOptions))!;

        var itemId = Guid.NewGuid();
        var itemResp = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/packing/items/{itemId}",
            new PutPackingItemRequest(cat.Id, itemName, BagId: bagId));
        itemResp.EnsureSuccessStatusCode();

        return (cat.Id, itemId);
    }

    [Fact]
    public async Task Sources_ListSavedListsAndOtherTrips_NewestFirst_ExcludeEmptyCurrentAndLeftTrips()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var aliceClient = factory.CreateCookieClient();
        using var bobClient = factory.CreateCookieClient();

        var alice = await RegisterAndAttachCsrfAsync(aliceClient, "alice@fill.test", "Alice");
        var bob = await RegisterAndAttachCsrfAsync(bobClient, "bob@fill.test", "Bob");

        var currentTrip = await CreateTripAsync(aliceClient, "Current Trip", new DateOnly(2026, 9, 1));
        await AddItemAsync(aliceClient, currentTrip, "Clothing", "Socks");

        var olderTrip = await CreateTripAsync(aliceClient, "Older Trip", new DateOnly(2025, 4, 1));
        await AddItemAsync(aliceClient, olderTrip, "Clothing", "Boots");

        var newerTrip = await CreateTripAsync(aliceClient, "Newer Trip", new DateOnly(2026, 5, 1));
        await AddItemAsync(aliceClient, newerTrip, "Tech", "Camera");
        await AddItemAsync(aliceClient, newerTrip, "Tech", "Charger");

        var undatedOld = await CreateTripAsync(aliceClient, "Undated Old");
        await AddItemAsync(aliceClient, undatedOld, "Misc", "Map");
        await Task.Delay(20);
        var undatedNew = await CreateTripAsync(aliceClient, "Undated New");
        await AddItemAsync(aliceClient, undatedNew, "Misc", "Compass");

        var emptyTrip = await CreateTripAsync(aliceClient, "Empty Trip", new DateOnly(2027, 1, 1));
        (await aliceClient.GetAsync($"/api/trips/{emptyTrip}/packing")).EnsureSuccessStatusCode();

        var bobTrip = await CreateTripAsync(bobClient, "Left Trip", new DateOnly(2026, 8, 1));
        await TestMembers.AddViaInvitationAsync(bobClient, aliceClient, bobTrip, alice.Email, TripRole.Editor);
        await AddItemAsync(aliceClient, bobTrip, "Gear", "Poles");
        (await aliceClient.PostAsync($"/api/trips/{bobTrip}/leave", null)).EnsureSuccessStatusCode();

        (await aliceClient.PostAsJsonAsync(
            $"/api/trips/{newerTrip}/packing/save-as",
            new SaveAsRequest("Zebra Pack"))).EnsureSuccessStatusCode();
        (await aliceClient.PostAsJsonAsync(
            $"/api/trips/{olderTrip}/packing/save-as",
            new SaveAsRequest("Alpine Basics"))).EnsureSuccessStatusCode();

        var sources = (await aliceClient.GetFromJsonAsync<PackingSourcesDto>(
            $"/api/trips/{currentTrip}/packing/sources", JsonOptions))!;

        Assert.Equal(["Alpine Basics", "Zebra Pack"], sources.SavedLists.Select(s => s.Title).ToArray());
        Assert.Equal([1, 2], sources.SavedLists.Select(s => s.ItemCount).ToArray());

        Assert.Equal(
            [newerTrip, olderTrip, undatedNew, undatedOld],
            sources.Trips.Select(t => t.Id).ToArray());
        Assert.Equal([2, 1, 1, 1], sources.Trips.Select(t => t.ItemCount).ToArray());
    }

    [Fact]
    public async Task Preview_MergesTwoTrips_WithStatesAndCounts()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "preview@fill.test", "Preview User");

        var tripA = await CreateTripAsync(client, "Trip A 2026", new DateOnly(2026, 6, 1));
        await AddItemAsync(client, tripA, "Electronics", "Phone charger");
        await AddItemAsync(client, tripA, "Electronics", "Camera");

        var tripB = await CreateTripAsync(client, "Trip B 2025", new DateOnly(2025, 6, 1));
        await AddItemAsync(client, tripB, "Tech", "phone charger");
        await AddItemAsync(client, tripB, "Toiletries", "Sunscreen");

        var current = await CreateTripAsync(client, "Current", new DateOnly(2026, 7, 1));
        await AddItemAsync(client, current, "Gear", "Camera");
        var (_, sunscreenId) = await AddItemAsync(client, current, "Toiletries", "Sunscreen");
        (await client.DeleteAsync($"/api/trips/{current}/packing/items/{sunscreenId}")).EnsureSuccessStatusCode();

        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{current}/packing/fill/preview",
            new FillPreviewRequest([], [tripB, tripA]));
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        var categories = (await resp.Content.ReadFromJsonAsync<List<FillCategoryDto>>(JsonOptions))!;
        Assert.Equal(["Toiletries", "Electronics"], categories.Select(c => c.Name).ToArray());

        var toiletries = categories[0];
        var sunscreen = Assert.Single(toiletries.Items);
        Assert.Equal("Sunscreen", sunscreen.Name);
        Assert.Equal(PackingCandidateState.Dismissed, sunscreen.State);
        Assert.Equal(1, sunscreen.SourceCount);

        var electronics = categories[1];
        Assert.Equal(2, electronics.Items.Count);
        Assert.Equal("Phone charger", electronics.Items[0].Name);
        Assert.Equal(PackingCandidateState.New, electronics.Items[0].State);
        Assert.Equal(2, electronics.Items[0].SourceCount);

        Assert.Equal("Camera", electronics.Items[1].Name);
        Assert.Equal(PackingCandidateState.OnList, electronics.Items[1].State);
        Assert.Equal(1, electronics.Items[1].SourceCount);
    }

    [Fact]
    public async Task Preview_ForeignTripOrForeignSavedList_Is404()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var aliceClient = factory.CreateCookieClient();
        using var bobClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(aliceClient, "alice-sec@fill.test", "Alice");
        await RegisterAndAttachCsrfAsync(bobClient, "bob-sec@fill.test", "Bob");

        var aliceTrip = await CreateTripAsync(aliceClient, "Alice Trip");
        var bobTrip = await CreateTripAsync(bobClient, "Secret Bob Expedition");
        await AddItemAsync(bobClient, bobTrip, "Secret", "Bob Secret Item");

        var bobSavedResp = await bobClient.PostAsJsonAsync(
            $"/api/trips/{bobTrip}/packing/save-as",
            new SaveAsRequest("Bob Secret Saved List"));
        bobSavedResp.EnsureSuccessStatusCode();
        var bobSaved = (await bobSavedResp.Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;

        var foreignTripResp = await aliceClient.PostAsJsonAsync(
            $"/api/trips/{aliceTrip}/packing/fill/preview",
            new FillPreviewRequest([], [bobTrip]));
        Assert.Equal(HttpStatusCode.NotFound, foreignTripResp.StatusCode);
        var foreignTripBody = await foreignTripResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Secret Bob Expedition", foreignTripBody);
        Assert.DoesNotContain("Bob Secret Item", foreignTripBody);

        var foreignSavedResp = await aliceClient.PostAsJsonAsync(
            $"/api/trips/{aliceTrip}/packing/fill/preview",
            new FillPreviewRequest([bobSaved.Id], []));
        Assert.Equal(HttpStatusCode.NotFound, foreignSavedResp.StatusCode);
        var foreignSavedBody = await foreignSavedResp.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Bob Secret Saved List", foreignSavedBody);
    }

    [Fact]
    public async Task Preview_ZeroOrElevenSources_Is400()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "bounds@fill.test", "Bounds");

        var trip = await CreateTripAsync(client, "Current");

        var zeroResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/fill/preview",
            new FillPreviewRequest([], []));
        Assert.Equal(HttpStatusCode.BadRequest, zeroResp.StatusCode);

        var elevenResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/fill/preview",
            new FillPreviewRequest(
                Enumerable.Range(0, 6).Select(_ => Guid.NewGuid()).ToList(),
                Enumerable.Range(0, 5).Select(_ => Guid.NewGuid()).ToList()));
        Assert.Equal(HttpStatusCode.BadRequest, elevenResp.StatusCode);
    }

    [Fact]
    public async Task Import_CreatesCategories_SkipsExisting_ClearsDismissal()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "import@fill.test", "Importer");

        var sourceTrip = await CreateTripAsync(client, "Source", new DateOnly(2025, 1, 1));
        await AddItemAsync(client, sourceTrip, "Toiletries", "Sunscreen");

        var trip = await CreateTripAsync(client, "Current", new DateOnly(2026, 1, 1));
        var (existingCatId, _) = await AddItemAsync(client, trip, "Clothing", "Socks");
        var (_, dismissedId) = await AddItemAsync(client, trip, "Toiletries", "Sunscreen");
        (await client.DeleteAsync($"/api/trips/{trip}/packing/items/{dismissedId}")).EnsureSuccessStatusCode();

        var newJacketId = Guid.NewGuid();
        var newSunscreenId = Guid.NewGuid();
        var newTechCatId = Guid.NewGuid();
        var newChargerId = Guid.NewGuid();

        var importResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import",
            new ImportPackingRequest(
            [
                new ImportCategory(Guid.NewGuid(), "clothing", [
                    new ImportItem(Guid.NewGuid(), "SOCKS"),
                    new ImportItem(newJacketId, "Jacket")
                ]),
                new ImportCategory(Guid.NewGuid(), "Toiletries", [
                    new ImportItem(newSunscreenId, "Sunscreen")
                ]),
                new ImportCategory(newTechCatId, "Tech", [
                    new ImportItem(newChargerId, "Charger")
                ])
            ]));
        Assert.Equal(HttpStatusCode.OK, importResp.StatusCode);

        var imported = (await importResp.Content.ReadFromJsonAsync<ImportPackingResponse>(JsonOptions))!;
        Assert.Equal([newTechCatId], imported.CreatedCategoryIds.ToArray());
        Assert.Equal([newJacketId, newSunscreenId, newChargerId], imported.AddedItemIds.ToArray());
        Assert.Equal(4, imported.List.TotalCount);
        Assert.Contains(imported.List.Categories, c => c.Id == existingCatId && c.Items.Count == 2);

        // Dismissal for Sunscreen was cleared, and Sunscreen is now OnList in preview.
        var preview = (await (await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/fill/preview",
            new FillPreviewRequest([], [sourceTrip]))).Content.ReadFromJsonAsync<List<FillCategoryDto>>(JsonOptions))!;
        var candidate = Assert.Single(Assert.Single(preview).Items);
        Assert.Equal(PackingCandidateState.OnList, candidate.State);
    }

    [Fact]
    public async Task Import_Twice_AddsNothingTheSecondTime()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "import-twice@fill.test", "Importer Twice");

        var trip = await CreateTripAsync(client, "Current");
        var req = new ImportPackingRequest(
        [
            new ImportCategory(Guid.NewGuid(), "Gear", [new ImportItem(Guid.NewGuid(), "Headlamp")])
        ]);

        var first = (await (await client.PostAsJsonAsync($"/api/trips/{trip}/packing/import", req))
            .Content.ReadFromJsonAsync<ImportPackingResponse>(JsonOptions))!;
        Assert.Single(first.CreatedCategoryIds);
        Assert.Single(first.AddedItemIds);

        var second = (await (await client.PostAsJsonAsync($"/api/trips/{trip}/packing/import", req))
            .Content.ReadFromJsonAsync<ImportPackingResponse>(JsonOptions))!;
        Assert.Empty(second.CreatedCategoryIds);
        Assert.Empty(second.AddedItemIds);
        Assert.Equal(1, second.List.TotalCount);
    }

    [Fact]
    public async Task Import_OverLimit_IsRejectedWhole()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "overlimit@fill.test", "Limiter");

        var trip = await CreateTripAsync(client, "Current");
        var initial = (await client.GetFromJsonAsync<PackingListDto>($"/api/trips/{trip}/packing", JsonOptions))!;

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            var now = DateTimeOffset.UtcNow;
            var cats = Enumerable.Range(1, 39).Select(i => new PackingCategory
            {
                Id = Guid.NewGuid(),
                PackingListId = initial.Id,
                Name = $"Cat {i}",
                NormalizedName = $"CAT {i}",
                SortOrder = i,
                CreatedAt = now
            }).ToList();
            db.PackingCategories.AddRange(cats);
            db.PackingItems.AddRange(Enumerable.Range(1, 399).Select(i => new PackingItem
            {
                Id = Guid.NewGuid(),
                PackingCategoryId = cats[0].Id,
                Name = $"Item {i}",
                SortOrder = i,
                CreatedAt = now,
                UpdatedAt = now
            }));
            await db.SaveChangesAsync();
        }

        // Adding 2 categories pushes 39 -> 41 (rejected whole).
        var overCatsResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import",
            new ImportPackingRequest(
            [
                new ImportCategory(Guid.NewGuid(), "Cat 40", []),
                new ImportCategory(Guid.NewGuid(), "Cat 41", [])
            ]));
        Assert.Equal(HttpStatusCode.BadRequest, overCatsResp.StatusCode);

        // Adding 2 items pushes 399 -> 401 (rejected whole).
        var overItemsResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import",
            new ImportPackingRequest(
            [
                new ImportCategory(Guid.NewGuid(), "Cat 1", [
                    new ImportItem(Guid.NewGuid(), "Item 400"),
                    new ImportItem(Guid.NewGuid(), "Item 401")
                ])
            ]));
        Assert.Equal(HttpStatusCode.BadRequest, overItemsResp.StatusCode);

        var after = (await client.GetFromJsonAsync<PackingListDto>($"/api/trips/{trip}/packing", JsonOptions))!;
        Assert.Equal(39, after.Categories.Count);
        Assert.Equal(399, after.TotalCount);
    }

    [Fact]
    public async Task UndoImport_RemovesOnlyWhatWasAdded_AndLeavesNoDismissals()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "undo@fill.test", "Undo User");

        var sourceTrip = await CreateTripAsync(client, "Source", new DateOnly(2025, 1, 1));
        await AddItemAsync(client, sourceTrip, "Clothing", "Jacket");
        await AddItemAsync(client, sourceTrip, "Tech", "Charger");

        var trip = await CreateTripAsync(client, "Current", new DateOnly(2026, 1, 1));
        var (clothingId, socksId) = await AddItemAsync(client, trip, "Clothing", "Socks");

        var imported = (await (await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import",
            new ImportPackingRequest(
            [
                new ImportCategory(Guid.NewGuid(), "Clothing", [new ImportItem(Guid.NewGuid(), "Jacket")]),
                new ImportCategory(Guid.NewGuid(), "Tech", [new ImportItem(Guid.NewGuid(), "Charger")])
            ]))).Content.ReadFromJsonAsync<ImportPackingResponse>(JsonOptions))!;

        var undoResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import/undo",
            new UndoImportRequest(
                [.. imported.AddedItemIds, Guid.NewGuid()],
                [.. imported.CreatedCategoryIds, clothingId, Guid.NewGuid()]));
        Assert.Equal(HttpStatusCode.OK, undoResp.StatusCode);

        var afterUndo = (await undoResp.Content.ReadFromJsonAsync<PackingListDto>(JsonOptions))!;
        var remainingCat = Assert.Single(afterUndo.Categories);
        Assert.Equal(clothingId, remainingCat.Id);
        var remainingItem = Assert.Single(remainingCat.Items);
        Assert.Equal(socksId, remainingItem.Id);

        // No dismissals written: Jacket and Charger remain New (not Dismissed) in preview.
        var preview = (await (await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/fill/preview",
            new FillPreviewRequest([], [sourceTrip]))).Content.ReadFromJsonAsync<List<FillCategoryDto>>(JsonOptions))!;
        Assert.All(preview.SelectMany(c => c.Items), i => Assert.Equal(PackingCandidateState.New, i.State));
    }

    [Fact]
    public async Task Import_WithInsertAtIndexAndBag_RestoresADeletedCategory()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "restore@fill.test", "Restorer");

        var trip = await CreateTripAsync(client, "Trip");
        var initial = (await client.GetFromJsonAsync<PackingListDto>($"/api/trips/{trip}/packing", JsonOptions))!;
        var bagId = initial.Bags[0].Id;

        await AddItemAsync(client, trip, "First", "A");
        var (middleCatId, middleItemId) = await AddItemAsync(client, trip, "Middle", "B", bagId);
        await AddItemAsync(client, trip, "Last", "C");

        (await client.DeleteAsync($"/api/trips/{trip}/packing/categories/{middleCatId}")).EnsureSuccessStatusCode();

        // Foreign bagId in import must return 404.
        var badBagResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import",
            new ImportPackingRequest(
            [
                new ImportCategory(middleCatId, "Middle", [new ImportItem(middleItemId, "B", Guid.NewGuid())], InsertAtIndex: 1)
            ]));
        Assert.Equal(HttpStatusCode.NotFound, badBagResp.StatusCode);

        var restoreResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/import",
            new ImportPackingRequest(
            [
                new ImportCategory(middleCatId, "Middle", [new ImportItem(middleItemId, "B", bagId)], InsertAtIndex: 1)
            ]));
        Assert.Equal(HttpStatusCode.OK, restoreResp.StatusCode);
        var restored = (await restoreResp.Content.ReadFromJsonAsync<ImportPackingResponse>(JsonOptions))!;

        Assert.Equal(["First", "Middle", "Last"], restored.List.Categories.Select(c => c.Name).ToArray());
        Assert.Equal(middleCatId, restored.List.Categories[1].Id);
        Assert.Equal(bagId, restored.List.Categories[1].Items[0].BagId);
        Assert.Equal(1, restored.List.PackedCount);
    }

    [Fact]
    public async Task SaveAs_DropsTicksAndBags()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "saveas@fill.test", "Saver");

        var trip = await CreateTripAsync(client, "Trip");
        var initial = (await client.GetFromJsonAsync<PackingListDto>($"/api/trips/{trip}/packing", JsonOptions))!;
        var bagId = initial.Bags[0].Id;

        // Empty category should be skipped in saved list.
        (await client.PutAsJsonAsync(
            $"/api/trips/{trip}/packing/categories/{Guid.NewGuid()}",
            new PutPackingCategoryRequest("Empty"))).EnsureSuccessStatusCode();

        await AddItemAsync(client, trip, "Gear", "Headlamp", bagId);
        await AddItemAsync(client, trip, "Gear", "First aid kit", bagId);

        var saveResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("  Hut tour basics  "));
        Assert.Equal(HttpStatusCode.OK, saveResp.StatusCode);
        var saved = (await saveResp.Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;
        Assert.Equal("Hut tour basics", saved.Name);
        Assert.Equal(1, saved.CategoryCount);
        Assert.Equal(2, saved.ItemCount);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        var savedEntity = await db.PackingLists
            .Include(l => l.Bags)
            .Include(l => l.Categories)
                .ThenInclude(c => c.Items)
            .SingleAsync(l => l.Id == saved.Id);

        Assert.Null(savedEntity.TripId);
        Assert.Empty(savedEntity.Bags);
        Assert.All(savedEntity.Categories.SelectMany(c => c.Items), i => Assert.Null(i.BagId));
    }

    [Fact]
    public async Task SaveAs_SameName_Is409_UnlessReplacing()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "replace@fill.test", "Replacer");

        var trip = await CreateTripAsync(client, "Trip");
        await AddItemAsync(client, trip, "Gear", "Rope");

        var first = (await (await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("Alps Basics"))).Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;
        Assert.Equal(1, first.ItemCount);

        var conflict = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest(" alps  BASICS "));
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);

        await AddItemAsync(client, trip, "Gear", "Crampons");

        var replacedResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("Alps Basics", ReplaceSavedListId: first.Id));
        Assert.Equal(HttpStatusCode.OK, replacedResp.StatusCode);
        var replaced = (await replacedResp.Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;
        Assert.Equal(first.Id, replaced.Id);
        Assert.Equal(2, replaced.ItemCount);

        // Enforce 30 saved lists limit.
        for (var i = 2; i <= 30; i++)
        {
            var r = await client.PostAsJsonAsync(
                $"/api/trips/{trip}/packing/save-as",
                new SaveAsRequest($"List {i}"));
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        }

        var list31 = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("List 31"));
        Assert.Equal(HttpStatusCode.BadRequest, list31.StatusCode);
    }

    [Fact]
    public async Task SaveAs_EmptyList_Is400()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "empty-save@fill.test", "Empty");

        var trip = await CreateTripAsync(client, "Trip");
        (await client.PutAsJsonAsync(
            $"/api/trips/{trip}/packing/categories/{Guid.NewGuid()}",
            new PutPackingCategoryRequest("Empty Cat"))).EnsureSuccessStatusCode();

        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("Should Fail"));
        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task SavedLists_RenameDelete_AndOtherUsersGet404()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var aliceClient = factory.CreateCookieClient();
        using var bobClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(aliceClient, "alice-saved@fill.test", "Alice");
        await RegisterAndAttachCsrfAsync(bobClient, "bob-saved@fill.test", "Bob");

        var trip = await CreateTripAsync(aliceClient, "Trip");
        await AddItemAsync(aliceClient, trip, "Clothing", "Boots");

        var saved1 = (await (await aliceClient.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("Weekend"))).Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;
        var saved2 = (await (await aliceClient.PostAsJsonAsync(
            $"/api/trips/{trip}/packing/save-as",
            new SaveAsRequest("Winter"))).Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;

        var all = (await aliceClient.GetFromJsonAsync<List<SavedListDto>>("/api/packing/lists", JsonOptions))!;
        Assert.Equal(["Weekend", "Winter"], all.Select(s => s.Name).ToArray());

        var bobLists = (await bobClient.GetFromJsonAsync<List<SavedListDto>>("/api/packing/lists", JsonOptions))!;
        Assert.Empty(bobLists);

        Assert.Equal(HttpStatusCode.NotFound,
            (await bobClient.PatchAsJsonAsync($"/api/packing/lists/{saved1.Id}", new RenameSavedListRequest("Stolen"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await bobClient.DeleteAsync($"/api/packing/lists/{saved1.Id}")).StatusCode);

        var conflictRename = await aliceClient.PatchAsJsonAsync(
            $"/api/packing/lists/{saved1.Id}",
            new RenameSavedListRequest("winter"));
        Assert.Equal(HttpStatusCode.Conflict, conflictRename.StatusCode);

        var renameResp = await aliceClient.PatchAsJsonAsync(
            $"/api/packing/lists/{saved1.Id}",
            new RenameSavedListRequest("  Short  break "));
        Assert.Equal(HttpStatusCode.OK, renameResp.StatusCode);
        var renamed = (await renameResp.Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;
        Assert.Equal("Short break", renamed.Name);

        Assert.Equal(HttpStatusCode.NoContent, (await aliceClient.DeleteAsync($"/api/packing/lists/{saved1.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await aliceClient.DeleteAsync($"/api/packing/lists/{saved1.Id}")).StatusCode);

        var remaining = (await aliceClient.GetFromJsonAsync<List<SavedListDto>>("/api/packing/lists", JsonOptions))!;
        Assert.Single(remaining);
        Assert.Equal(saved2.Id, remaining[0].Id);
    }

    [Fact]
    public async Task SavedList_IsOfferedAsSource_AndSurvivesLeavingTheTrip()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var memberClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "owner-survive@fill.test", "Owner");
        var member = await RegisterAndAttachCsrfAsync(memberClient, "member-survive@fill.test", "Member");

        var sharedTrip = await CreateTripAsync(ownerClient, "Shared Alps", new DateOnly(2026, 6, 1));
        await TestMembers.AddViaInvitationAsync(ownerClient, memberClient, sharedTrip, member.Email, TripRole.Viewer);

        await AddItemAsync(memberClient, sharedTrip, "Hut", "Sleeping liner");
        var savedResp = await memberClient.PostAsJsonAsync(
            $"/api/trips/{sharedTrip}/packing/save-as",
            new SaveAsRequest("Hut Basics"));
        savedResp.EnsureSuccessStatusCode();
        var saved = (await savedResp.Content.ReadFromJsonAsync<SavedListDto>(JsonOptions))!;

        (await memberClient.PostAsync($"/api/trips/{sharedTrip}/leave", null)).EnsureSuccessStatusCode();

        var memberOwnTrip = await CreateTripAsync(memberClient, "Solo Trip", new DateOnly(2026, 8, 1));
        var sources = (await memberClient.GetFromJsonAsync<PackingSourcesDto>(
            $"/api/trips/{memberOwnTrip}/packing/sources", JsonOptions))!;
        Assert.Empty(sources.Trips);
        var savedSource = Assert.Single(sources.SavedLists);
        Assert.Equal(saved.Id, savedSource.Id);
        Assert.Equal("Hut Basics", savedSource.Title);

        var preview = (await (await memberClient.PostAsJsonAsync(
            $"/api/trips/{memberOwnTrip}/packing/fill/preview",
            new FillPreviewRequest([saved.Id], []))).Content.ReadFromJsonAsync<List<FillCategoryDto>>(JsonOptions))!;
        var cat = Assert.Single(preview);
        Assert.Equal("Hut", cat.Name);
        Assert.Equal("Sleeping liner", Assert.Single(cat.Items).Name);
    }
}
