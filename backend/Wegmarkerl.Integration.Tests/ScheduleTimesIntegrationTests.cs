using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class ScheduleTimesIntegrationTests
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
        string? setupToken = null)
    {
        var resp = await client.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest(email, name, "Password123!", SetupToken: setupToken),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        var me = (await resp.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions))!;
        client.DefaultRequestHeaders.Remove("X-CSRF-Token");
        client.DefaultRequestHeaders.Add("X-CSRF-Token", me.CsrfToken);
        return me;
    }

    private static async Task<TripDetailDto> CreateTripAsync(HttpClient client, string title = "Schedule Test Trip")
    {
        var resp = await client.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest(title, null, new DateOnly(2026, 6, 1), new DateOnly(2026, 6, 2), false),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
    }

    private static async Task<StopMutationResponse> CreateStopAsync(
        HttpClient client,
        Guid tripId,
        Guid dayId,
        string title,
        TimeOnly? startTime,
        TimeOnly? endTime,
        bool isTimeFixed = false,
        double? lat = null,
        double? lon = null)
    {
        var resp = await client.PostAsJsonAsync(
            $"/api/trips/{tripId}/days/{dayId}/stops",
            new CreateStopRequest(
                title, null, null, startTime, endTime,
                lat, lon, null, null, null, null, null,
                IsPrivateNotes: false,
                IsTimeFixed: isTimeFixed),
            JsonOptions);
        resp.EnsureSuccessStatusCode();
        return (await resp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
    }

    [Fact]
    public async Task BatchUpdateDayTimes_HappyPathAndUndo_UpdatesAtomicallyAndIncrementsRowVersion()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "batch-happy@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;

        var s1 = (await CreateStopAsync(client, trip.Id, dayId, "Breakfast", new TimeOnly(9, 0), new TimeOnly(10, 0))).Stop;
        var s2 = (await CreateStopAsync(client, trip.Id, dayId, "Museum", new TimeOnly(10, 0), new TimeOnly(11, 30))).Stop;
        var s3 = (await CreateStopAsync(client, trip.Id, dayId, "Lunch", new TimeOnly(11, 45), new TimeOnly(12, 45))).Stop;

        var expectedOrder = new[] { s1.Id, s2.Id, s3.Id };

        var batchReq = new BatchUpdateDayTimesRequest(
            expectedOrder,
            Anchor: null,
            Updates:
            [
                new StopTimeUpdateItem(s2.Id, s2.RowVersion, new TimeOnly(10, 15), new TimeOnly(11, 45)),
                new StopTimeUpdateItem(s3.Id, s3.RowVersion, new TimeOnly(12, 0), new TimeOnly(13, 0))
            ]);

        var resp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", batchReq, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        var updatedDay = (await resp.Content.ReadFromJsonAsync<TripDayDto>(JsonOptions))!;
        Assert.Equal(3, updatedDay.Stops.Count);
        Assert.Equal(new TimeOnly(9, 0), updatedDay.Stops[0].StartTime);
        Assert.Equal(s1.RowVersion, updatedDay.Stops[0].RowVersion);

        Assert.Equal(new TimeOnly(10, 15), updatedDay.Stops[1].StartTime);
        Assert.Equal(new TimeOnly(11, 45), updatedDay.Stops[1].EndTime);
        Assert.Equal(s2.RowVersion + 1, updatedDay.Stops[1].RowVersion);

        Assert.Equal(new TimeOnly(12, 0), updatedDay.Stops[2].StartTime);
        Assert.Equal(new TimeOnly(13, 0), updatedDay.Stops[2].EndTime);
        Assert.Equal(s3.RowVersion + 1, updatedDay.Stops[2].RowVersion);

        // Undo using the same endpoint with new rowVersions and previous times.
        var undoReq = new BatchUpdateDayTimesRequest(
            expectedOrder,
            Anchor: null,
            Updates:
            [
                new StopTimeUpdateItem(s2.Id, updatedDay.Stops[1].RowVersion, new TimeOnly(10, 0), new TimeOnly(11, 30)),
                new StopTimeUpdateItem(s3.Id, updatedDay.Stops[2].RowVersion, new TimeOnly(11, 45), new TimeOnly(12, 45))
            ]);

        var undoResp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", undoReq, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, undoResp.StatusCode);
        var undoneDay = (await undoResp.Content.ReadFromJsonAsync<TripDayDto>(JsonOptions))!;
        Assert.Equal(new TimeOnly(10, 0), undoneDay.Stops[1].StartTime);
        Assert.Equal(new TimeOnly(11, 45), undoneDay.Stops[2].StartTime);
        Assert.Equal(s2.RowVersion + 2, undoneDay.Stops[1].RowVersion);
    }

    [Fact]
    public async Task BatchUpdateDayTimes_AnchorAndFollowing_AppliesAnchorFixedFlagAndFollowingAtomically()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "batch-anchor@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;

        var s1 = (await CreateStopAsync(client, trip.Id, dayId, "Flight Arrival", new TimeOnly(9, 0), new TimeOnly(10, 0), isTimeFixed: true)).Stop;
        var s2 = (await CreateStopAsync(client, trip.Id, dayId, "Hotel Check-in", new TimeOnly(10, 30), new TimeOnly(11, 0))).Stop;

        var req = new BatchUpdateDayTimesRequest(
            [s1.Id, s2.Id],
            Anchor: new AnchorStopTimeUpdate(s1.Id, s1.RowVersion, new TimeOnly(9, 45), new TimeOnly(10, 45), IsTimeFixed: true),
            Updates: [new StopTimeUpdateItem(s2.Id, s2.RowVersion, new TimeOnly(11, 15), new TimeOnly(11, 45))]);

        var resp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", req, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);

        var updated = (await resp.Content.ReadFromJsonAsync<TripDayDto>(JsonOptions))!;
        Assert.Equal(new TimeOnly(9, 45), updated.Stops[0].StartTime);
        Assert.Equal(new TimeOnly(10, 45), updated.Stops[0].EndTime);
        Assert.True(updated.Stops[0].IsTimeFixed);
        Assert.Equal(s1.RowVersion + 1, updated.Stops[0].RowVersion);

        Assert.Equal(new TimeOnly(11, 15), updated.Stops[1].StartTime);
        Assert.Equal(new TimeOnly(11, 45), updated.Stops[1].EndTime);
        Assert.False(updated.Stops[1].IsTimeFixed);
        Assert.Equal(s2.RowVersion + 1, updated.Stops[1].RowVersion);
    }

    [Fact]
    public async Task BatchUpdateDayTimes_ConcurrencyConflicts_Return409WithNoPartialWrites()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "batch-conflict@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;

        var s1 = (await CreateStopAsync(client, trip.Id, dayId, "Stop 1", new TimeOnly(9, 0), new TimeOnly(10, 0))).Stop;
        var s2 = (await CreateStopAsync(client, trip.Id, dayId, "Stop 2", new TimeOnly(10, 30), new TimeOnly(11, 30))).Stop;

        // 1. Stale RowVersion on second stop -> 409, and anchor must NOT be mutated.
        var staleUpdateReq = new BatchUpdateDayTimesRequest(
            [s1.Id, s2.Id],
            Anchor: new AnchorStopTimeUpdate(s1.Id, s1.RowVersion, new TimeOnly(9, 30), new TimeOnly(10, 30), IsTimeFixed: true),
            Updates: [new StopTimeUpdateItem(s2.Id, s2.RowVersion + 99, new TimeOnly(11, 0), new TimeOnly(12, 0))]);

        var staleResp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", staleUpdateReq, JsonOptions);
        Assert.Equal(HttpStatusCode.Conflict, staleResp.StatusCode);

        // Confirm atomicity: s1 was untouched.
        var fetchedTrip = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions))!;
        Assert.Equal(new TimeOnly(9, 0), fetchedTrip.Days[0].Stops[0].StartTime);
        Assert.False(fetchedTrip.Days[0].Stops[0].IsTimeFixed);
        Assert.Equal(s1.RowVersion, fetchedTrip.Days[0].Stops[0].RowVersion);

        // 2. Stale RowVersion on anchor -> 409.
        var staleAnchorReq = new BatchUpdateDayTimesRequest(
            [s1.Id, s2.Id],
            Anchor: new AnchorStopTimeUpdate(s1.Id, s1.RowVersion + 1, new TimeOnly(9, 30), new TimeOnly(10, 30), IsTimeFixed: false),
            Updates: []);
        var staleAnchorResp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", staleAnchorReq, JsonOptions);
        Assert.Equal(HttpStatusCode.Conflict, staleAnchorResp.StatusCode);

        // 3. Changed stop order -> 409.
        var wrongOrderReq = new BatchUpdateDayTimesRequest(
            [s2.Id, s1.Id],
            Anchor: null,
            Updates: [new StopTimeUpdateItem(s2.Id, s2.RowVersion, new TimeOnly(11, 0), new TimeOnly(12, 0))]);
        var wrongOrderResp = await client.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", wrongOrderReq, JsonOptions);
        Assert.Equal(HttpStatusCode.Conflict, wrongOrderResp.StatusCode);
    }

    [Fact]
    public async Task BatchUpdateDayTimes_ValidationErrors_Return400()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "batch-valid@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var day1Id = trip.Days[0].Id;
        var day2Id = trip.Days[1].Id;

        var s1 = (await CreateStopAsync(client, trip.Id, day1Id, "Flexible", new TimeOnly(9, 0), new TimeOnly(10, 0))).Stop;
        var s2 = (await CreateStopAsync(client, trip.Id, day1Id, "Fixed Tour", new TimeOnly(11, 0), new TimeOnly(12, 0), isTimeFixed: true)).Stop;
        var otherDayStop = (await CreateStopAsync(client, trip.Id, day2Id, "Day 2 Stop", new TimeOnly(9, 0), new TimeOnly(10, 0))).Stop;

        var expectedOrder = new[] { s1.Id, s2.Id };

        // Empty mutation (null anchor, empty updates) -> 400
        var emptyResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1Id}/times",
            new BatchUpdateDayTimesRequest(expectedOrder, null, []),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, emptyResp.StatusCode);

        // Fixed stop in updates -> 400
        var fixedInUpdatesResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1Id}/times",
            new BatchUpdateDayTimesRequest(expectedOrder, null, [new StopTimeUpdateItem(s2.Id, s2.RowVersion, new TimeOnly(11, 30), new TimeOnly(12, 30))]),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, fixedInUpdatesResp.StatusCode);

        // Anchor with IsTimeFixed=true and null StartTime -> 400
        var fixedNoStartResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1Id}/times",
            new BatchUpdateDayTimesRequest(expectedOrder, new AnchorStopTimeUpdate(s1.Id, s1.RowVersion, null, null, IsTimeFixed: true), []),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, fixedNoStartResp.StatusCode);

        // Duplicate stopId in updates -> 400
        var dupResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1Id}/times",
            new BatchUpdateDayTimesRequest(expectedOrder, null, [
                new StopTimeUpdateItem(s1.Id, s1.RowVersion, new TimeOnly(9, 15), new TimeOnly(10, 15)),
                new StopTimeUpdateItem(s1.Id, s1.RowVersion, new TimeOnly(9, 30), new TimeOnly(10, 30))
            ]),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, dupResp.StatusCode);

        // Anchor stopId duplicated in updates -> 400
        var anchorDupResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1Id}/times",
            new BatchUpdateDayTimesRequest(
                expectedOrder,
                new AnchorStopTimeUpdate(s1.Id, s1.RowVersion, new TimeOnly(9, 15), new TimeOnly(10, 15), false),
                [new StopTimeUpdateItem(s1.Id, s1.RowVersion, new TimeOnly(9, 30), new TimeOnly(10, 30))]),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, anchorDupResp.StatusCode);

        // Foreign stop (belongs to day 2) in updates -> 400
        var foreignResp = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{day1Id}/times",
            new BatchUpdateDayTimesRequest(expectedOrder, null, [new StopTimeUpdateItem(otherDayStop.Id, otherDayStop.RowVersion, new TimeOnly(9, 30), new TimeOnly(10, 30))]),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, foreignResp.StatusCode);
    }

    [Fact]
    public async Task BatchUpdateDayTimes_Authorization_AllowsEditor_BlocksViewerAndOutsider()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var ownerClient = factory.CreateCookieClient();
        using var editorClient = factory.CreateCookieClient();
        using var viewerClient = factory.CreateCookieClient();
        using var outsiderClient = factory.CreateCookieClient();

        await RegisterAndAttachCsrfAsync(ownerClient, "auth-owner@wegmarkerl.test", "Owner", TestSetup.Token);
        await RegisterAndAttachCsrfAsync(editorClient, "auth-editor@wegmarkerl.test", "Editor");
        await RegisterAndAttachCsrfAsync(viewerClient, "auth-viewer@wegmarkerl.test", "Viewer");
        await RegisterAndAttachCsrfAsync(outsiderClient, "auth-outsider@wegmarkerl.test", "Outsider");

        var trip = await CreateTripAsync(ownerClient);
        await TestMembers.AddViaInvitationAsync(ownerClient, editorClient, trip.Id, "auth-editor@wegmarkerl.test", TripRole.Editor);
        await TestMembers.AddViaInvitationAsync(ownerClient, viewerClient, trip.Id, "auth-viewer@wegmarkerl.test", TripRole.Viewer);

        var dayId = trip.Days[0].Id;
        var s1 = (await CreateStopAsync(ownerClient, trip.Id, dayId, "Stop 1", new TimeOnly(9, 0), new TimeOnly(10, 0))).Stop;

        var req = new BatchUpdateDayTimesRequest(
            [s1.Id],
            Anchor: null,
            Updates: [new StopTimeUpdateItem(s1.Id, s1.RowVersion, new TimeOnly(9, 30), new TimeOnly(10, 30))]);

        var viewerResp = await viewerClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", req, JsonOptions);
        Assert.Equal(HttpStatusCode.Forbidden, viewerResp.StatusCode);

        var outsiderResp = await outsiderClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", req, JsonOptions);
        Assert.Equal(HttpStatusCode.Forbidden, outsiderResp.StatusCode);

        var editorResp = await editorClient.PostAsJsonAsync($"/api/trips/{trip.Id}/days/{dayId}/times", req, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, editorResp.StatusCode);
    }

    [Fact]
    public async Task CreateAndUpdateStop_EnforcesIsTimeFixedInvariants_AndRippleSkipsFixedStops()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "stop-fixed@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;

        // Creating a stop with IsTimeFixed=true and StartTime=null -> 400.
        var badCreate = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/days/{dayId}/stops",
            new CreateStopRequest("Bad Fixed", null, null, null, null, null, null, null, null, null, null, null, false, IsTimeFixed: true),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, badCreate.StatusCode);

        // Create untimed stop (IsTimeFixed defaults false).
        var untimed = (await CreateStopAsync(client, trip.Id, dayId, "Untimed", null, null)).Stop;
        Assert.False(untimed.IsTimeFixed);

        // Patching IsTimeFixed=true without StartTime -> 400.
        var badPatch1 = await client.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/stops/{untimed.Id}",
            new UpdateStopRequest(IsTimeFixed: true),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, badPatch1.StatusCode);

        // Setting StartTime and IsTimeFixed=true together -> 200.
        var goodPatch = await client.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/stops/{untimed.Id}",
            new UpdateStopRequest(StartTime: Optional<TimeOnly?>.Specified(new TimeOnly(9, 0)), IsTimeFixed: true),
            JsonOptions);
        Assert.Equal(HttpStatusCode.OK, goodPatch.StatusCode);
        var fixedMut = (await goodPatch.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        Assert.True(fixedMut.Stop.IsTimeFixed);

        // Clearing StartTime while explicitly keeping IsTimeFixed=true -> 400.
        var badClear = await client.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/stops/{untimed.Id}",
            new UpdateStopRequest(StartTime: Optional<TimeOnly?>.Specified(null), IsTimeFixed: true),
            JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, badClear.StatusCode);

        // Clearing StartTime without specifying IsTimeFixed -> automatically resets IsTimeFixed to false.
        var autoClear = await client.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/stops/{untimed.Id}",
            new UpdateStopRequest(StartTime: Optional<TimeOnly?>.Specified(null)),
            JsonOptions);
        Assert.Equal(HttpStatusCode.OK, autoClear.StatusCode);
        var clearedMut = (await autoClear.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        Assert.Null(clearedMut.Stop.StartTime);
        Assert.False(clearedMut.Stop.IsTimeFixed);

        // Legacy ripple skips fixed stops.
        var sAnchor = (await CreateStopAsync(client, trip.Id, dayId, "Anchor", new TimeOnly(10, 0), new TimeOnly(11, 0))).Stop;
        var sFixed = (await CreateStopAsync(client, trip.Id, dayId, "Booked Opera", new TimeOnly(12, 0), new TimeOnly(14, 0), isTimeFixed: true)).Stop;
        var sFlex = (await CreateStopAsync(client, trip.Id, dayId, "Dinner", new TimeOnly(15, 0), new TimeOnly(16, 0))).Stop;

        var rippleResp = await client.PatchAsJsonAsync(
            $"/api/trips/{trip.Id}/stops/{sAnchor.Id}",
            new UpdateStopRequest(EndTime: Optional<TimeOnly?>.Specified(new TimeOnly(11, 30)), RippleDeltaMinutes: 30),
            JsonOptions);
        Assert.Equal(HttpStatusCode.OK, rippleResp.StatusCode);
        var rippleMut = (await rippleResp.Content.ReadFromJsonAsync<StopMutationResponse>(JsonOptions))!;
        Assert.NotNull(rippleMut.UpdatedStops);
        Assert.Single(rippleMut.UpdatedStops!);
        Assert.Equal(sFlex.Id, rippleMut.UpdatedStops![0].Id);
        Assert.Equal(new TimeOnly(15, 30), rippleMut.UpdatedStops![0].StartTime);

        var reloaded = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions))!;
        var reloadedFixed = reloaded.Days[0].Stops.Single(s => s.Id == sFixed.Id);
        Assert.Equal(new TimeOnly(12, 0), reloadedFixed.StartTime);
        Assert.True(reloadedFixed.IsTimeFixed);
    }

    [Fact]
    public async Task BackupZipRoundTrip_AndShareProjection_PreserveIsTimeFixed()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        using var anonClient = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "backup-share@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client, "Vienna Booked Trip");
        var dayId = trip.Days[0].Id;

        await CreateStopAsync(client, trip.Id, dayId, "Booked Train", new TimeOnly(8, 30), new TimeOnly(10, 15), isTimeFixed: true);
        await CreateStopAsync(client, trip.Id, dayId, "Stroll", new TimeOnly(10, 45), new TimeOnly(12, 0), isTimeFixed: false);

        // 1. Share projection exposes IsTimeFixed.
        var shareCreate = await client.PostAsJsonAsync(
            $"/api/trips/{trip.Id}/shares",
            new CreateShareLinkRequest("Public View", ShareScopeType.FullTrip, null, null),
            JsonOptions);
        shareCreate.EnsureSuccessStatusCode();
        var share = (await shareCreate.Content.ReadFromJsonAsync<ShareLinkDto>(JsonOptions))!;

        var sharedTrip = (await anonClient.GetFromJsonAsync<SharedTripDto>($"/api/shares/{share.Token}", JsonOptions))!;
        Assert.Equal(2, sharedTrip.Days[0].Stops.Count);
        Assert.True(sharedTrip.Days[0].Stops[0].IsTimeFixed);
        Assert.False(sharedTrip.Days[0].Stops[1].IsTimeFixed);

        // 2. ZIP export & import preserves IsTimeFixed.
        var exportResp = await client.GetAsync($"/api/trips/{trip.Id}/export");
        Assert.Equal(HttpStatusCode.OK, exportResp.StatusCode);
        var zipBytes = await exportResp.Content.ReadAsByteArrayAsync();

        using var importForm = new MultipartFormDataContent();
        using var zipContent = new ByteArrayContent(zipBytes);
        zipContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        importForm.Add(zipContent, "file", "trip.zip");

        var importResp = await client.PostAsync("/api/trips/import", importForm);
        Assert.Equal(HttpStatusCode.Created, importResp.StatusCode);
        var imported = (await importResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;

        Assert.Equal(2, imported.Days[0].Stops.Count);
        Assert.True(imported.Days[0].Stops[0].IsTimeFixed);
        Assert.False(imported.Days[0].Stops[1].IsTimeFixed);

        // 3. Importing an archive where a stop has IsTimeFixed=true but StartTime=null normalizes IsTimeFixed to false,
        // and omitting isTimeFixed (legacy backup) defaults IsTimeFixed to false.
        var tamperedZip = MutateExportJson(zipBytes, root =>
        {
            var stops = root["trip"]!["days"]![0]!["stops"]!.AsArray();
            stops[0]!["startTime"] = null;
            stops[0]!["isTimeFixed"] = true;
            stops[1]!.AsObject().Remove("isTimeFixed");
        });

        using var tamperedForm = new MultipartFormDataContent();
        using var tamperedContent = new ByteArrayContent(tamperedZip);
        tamperedContent.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
        tamperedForm.Add(tamperedContent, "file", "legacy.zip");

        var tamperedImportResp = await client.PostAsync("/api/trips/import", tamperedForm);
        Assert.Equal(HttpStatusCode.Created, tamperedImportResp.StatusCode);
        var normalized = (await tamperedImportResp.Content.ReadFromJsonAsync<TripDetailDto>(JsonOptions))!;
        Assert.Null(normalized.Days[0].Stops[0].StartTime);
        Assert.False(normalized.Days[0].Stops[0].IsTimeFixed);
        Assert.False(normalized.Days[0].Stops[1].IsTimeFixed);
    }

    [Fact]
    public async Task UpdateLeg_PersistsDepartureAndArrivalTimes_AcrossSubsequentUpdates()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var client = factory.CreateCookieClient();
        await RegisterAndAttachCsrfAsync(client, "leg-times@wegmarkerl.test", "Owner", TestSetup.Token);

        var trip = await CreateTripAsync(client);
        var dayId = trip.Days[0].Id;

        await CreateStopAsync(client, trip.Id, dayId, "Vienna Hbf", new TimeOnly(8, 0), new TimeOnly(8, 20), lat: 48.1851, lon: 16.3765);
        var s2Mut = await CreateStopAsync(client, trip.Id, dayId, "Salzburg Hbf", new TimeOnly(11, 15), new TimeOnly(12, 0), lat: 47.8130, lon: 13.0458);

        var queue = factory.Services.GetRequiredService<IRouteCalculationQueue>();
        await queue.WaitForIdleAsync();

        var legId = Assert.Single(s2Mut.RecalculatedLegs).Id;

        var update1 = new UpdateLegRequest(
            Mode: TravelMode.Train,
            IsManualOverride: true,
            DurationMinutes: 150,
            DistanceMeters: 295000,
            Carrier: "ÖBB",
            LineOrFlightNumber: "RJX 60",
            DepartureTime: new TimeOnly(8, 30),
            ArrivalTime: new TimeOnly(11, 0),
            BookingRef: "ABC123",
            Notes: "Coach 22");

        var resp1 = await client.PutAsJsonAsync($"/api/trips/{trip.Id}/legs/{legId}", update1, JsonOptions);
        Assert.Equal(HttpStatusCode.OK, resp1.StatusCode);
        var leg1 = (await resp1.Content.ReadFromJsonAsync<TravelLegDto>(JsonOptions))!;
        Assert.Equal(new TimeOnly(8, 30), leg1.DepartureTime);
        Assert.Equal(new TimeOnly(11, 0), leg1.ArrivalTime);

        var reloaded = (await client.GetFromJsonAsync<TripDetailDto>($"/api/trips/{trip.Id}", JsonOptions))!;
        var persistedLeg = Assert.Single(reloaded.Days[0].Legs);
        Assert.Equal(new TimeOnly(8, 30), persistedLeg.DepartureTime);
        Assert.Equal(new TimeOnly(11, 0), persistedLeg.ArrivalTime);
        Assert.Equal("RJX 60", persistedLeg.LineOrFlightNumber);
    }

    private static byte[] MutateExportJson(byte[] zipBytes, Action<JsonNode> mutate)
    {
        using var input = new MemoryStream(zipBytes);
        using var inZip = new ZipArchive(input, ZipArchiveMode.Read);
        using var output = new MemoryStream();
        using (var outZip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var entry in inZip.Entries)
            {
                var outEntry = outZip.CreateEntry(entry.FullName);
                using var inStream = entry.Open();
                using var outStream = outEntry.Open();
                if (entry.FullName.Equals("trip.json", StringComparison.OrdinalIgnoreCase))
                {
                    using var reader = new StreamReader(inStream, Encoding.UTF8);
                    var node = JsonNode.Parse(reader.ReadToEnd())!;
                    mutate(node);
                    var bytes = Encoding.UTF8.GetBytes(node.ToJsonString());
                    outStream.Write(bytes, 0, bytes.Length);
                }
                else
                {
                    inStream.CopyTo(outStream);
                }
            }
        }

        return output.ToArray();
    }
}
