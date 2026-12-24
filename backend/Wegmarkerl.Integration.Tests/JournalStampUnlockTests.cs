using System.Net;
using System.Net.Http.Json;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestClock;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalStampUnlockTests
{
    [Fact]
    public async Task CountryVisitedElsewhere_StaysPlannedUntilThisTripReachesIt()
    {
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        var (app, _) = CreateApp(baseFactory, new DateTimeOffset(2026, 7, 1, 10, 0, 0, TimeSpan.Zero));
        using var _app = app;
        var client = CreateCookieClient(app);
        await RegisterAsync(client, "stamps@unlock.test", "Stamps");

        var past = await CreateTripAsync(client, "Rome before", new DateOnly(2026, 5, 1), new DateOnly(2026, 5, 2));
        await CreateStopAsync(client, past.Id, past.Days[0].Id, "Rome", 41.9028, 12.4964);
        var running = await CreateTripAsync(client, "Alps to Venice", new DateOnly(2026, 7, 1), new DateOnly(2026, 7, 4));
        await CreateStopAsync(client, running.Id, running.Days[0].Id, "Vienna", 48.2082, 16.3738);
        await CreateStopAsync(client, running.Id, running.Days[3].Id, "Venice", 45.4408, 12.3155);
        var upcoming = await CreateTripAsync(client, "Rome again", new DateOnly(2026, 9, 1), new DateOnly(2026, 9, 2));
        await CreateStopAsync(client, upcoming.Id, upcoming.Days[0].Id, "Rome", 41.9029, 12.4965);

        var journal = await GetJournalAsync(client);
        JournalTripDto Trip(Guid id) => journal.Trips.Single(t => t.TripId == id);

        Assert.NotEqual(AtlasCountryState.Planned, State(Trip(past.Id), "IT"));
        Assert.NotEqual(AtlasCountryState.Planned, State(Trip(running.Id), "AT"));
        Assert.Equal(AtlasCountryState.Planned, State(Trip(running.Id), "IT"));
        Assert.Equal(AtlasCountryState.Planned, State(Trip(upcoming.Id), "IT"));
        Assert.Equal(["IT"], StampsOf(Trip(past.Id)));
        Assert.Equal(["AT"], StampsOf(Trip(running.Id)));
        Assert.Empty(StampsOf(Trip(upcoming.Id)));

        foreach (var trip in journal.Trips)
        {
            foreach (var country in trip.Countries)
            {
                var status = await SaveWithOnlyStampAsync(client, trip.TripId, country.Code);
                Assert.Equal(
                    country.State == AtlasCountryState.Planned ? HttpStatusCode.BadRequest : HttpStatusCode.OK,
                    status);
            }
        }
    }

    private static AtlasCountryState State(JournalTripDto trip, string code) =>
        trip.Countries.Single(c => c.Code == code).State;

    private static List<string?> StampsOf(JournalTripDto trip) =>
        JournalDocumentJson.TryDeserialize(trip.ActiveChapter!.DocumentJson)!.Pages
            .SelectMany(p => p.Elements)
            .Where(e => e.Type == JournalElementTypes.Stamp)
            .Select(e => e.CountryCode)
            .ToList();

    private static async Task<HttpStatusCode> SaveWithOnlyStampAsync(HttpClient client, Guid tripId, string code)
    {
        var chapter = await ActiveChapterAsync(client, tripId);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        foreach (var page in doc.Pages)
        {
            page.Elements.RemoveAll(e => e.Type == JournalElementTypes.Stamp);
        }

        doc.Pages[0].Elements.Add(new JournalElementDoc
        {
            Id = $"stamp-{code}",
            Type = JournalElementTypes.Stamp,
            CountryCode = code,
            X = 10,
            Y = 10,
            W = 20,
            H = 20,
            ZIndex = 50
        });
        var response = await client.PutAsJsonAsync(
            $"/api/trips/{tripId}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));
        return response.StatusCode;
    }
}
