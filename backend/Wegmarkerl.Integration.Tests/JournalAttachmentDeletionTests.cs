using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;
using static Wegmarkerl.Integration.Tests.TestFiles;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalAttachmentDeletionTests
{
    private sealed class ChapterRaceInterceptor : SaveChangesInterceptor
    {
        public int Bumps;
        public int Remaining;

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            var context = eventData.Context;
            if (context is not null && Remaining > 0)
            {
                var ids = context.ChangeTracker.Entries<JournalChapter>()
                    .Where(e => e.State == EntityState.Modified)
                    .Select(e => e.Entity.Id)
                    .ToList();
                if (ids.Count > 0)
                {
                    Remaining--;
                    Bumps++;
                    await context.Set<JournalChapter>()
                        .Where(c => ids.Contains(c.Id))
                        .ExecuteUpdateAsync(u => u.SetProperty(c => c.Revision, c => c.Revision + 1), cancellationToken);
                }
            }

            return await base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }

    [Fact]
    public async Task DeletingAPlacedImage_RemovesItsElements_AndTheChapterStillSaves()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "delete@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Delete Photo");
        var stopId = await CreateAlfamaStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        var kept = await UploadImageAsync(owner, trip.Id, stopId, "kept");
        var placed = await PlaceAsync(
            owner, trip.Id, await ActiveChapterAsync(owner, trip.Id),
            Photo("photo-doomed", doomed.Id), Photo("photo-kept", kept.Id),
            Strip("strip-mixed", doomed.Id, kept.Id), Strip("strip-doomed", doomed.Id));

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}")).StatusCode);

        var after = await ActiveChapterAsync(owner, trip.Id);
        Assert.True(after.Revision > placed.Revision);
        var elements = JournalDocumentJson.TryDeserialize(after.DocumentJson)!.Pages.SelectMany(p => p.Elements).ToList();
        Assert.DoesNotContain(elements, e => e.Id is "photo-doomed" or "strip-doomed");
        Assert.Contains(elements, e => e.Id == "photo-kept");
        Assert.Equal([kept.Id.ToString()], elements.Single(e => e.Id == "strip-mixed").AttachmentIds);

        await WriteNoteAsync(owner, trip.Id, after, "STILL_SAVES");
    }

    [Fact]
    public async Task OverwriteAfterTheAttachmentWasDeleted_DropsTheStaleElement_InsteadOfFailing()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "overwrite@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Overwrite Photo");
        var stopId = await CreateAlfamaStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        var placed = await PlaceAsync(
            owner, trip.Id, await ActiveChapterAsync(owner, trip.Id),
            Photo("photo-doomed", doomed.Id), Strip("strip-doomed", doomed.Id));
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}")).StatusCode);

        var stale = await owner.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(placed.Id, placed.Revision, placed.DocumentJson));
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);

        var latest = await ActiveChapterAsync(owner, trip.Id);
        var overwrite = await owner.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(placed.Id, latest.Revision, placed.DocumentJson));

        Assert.Equal(HttpStatusCode.OK, overwrite.StatusCode);
        var saved = (await overwrite.Content.ReadFromJsonAsync<JournalChapterDto>(JsonOptions))!;
        var elements = JournalDocumentJson.TryDeserialize(saved.DocumentJson)!.Pages.SelectMany(p => p.Elements).ToList();
        Assert.DoesNotContain(elements, e => e.Id is "photo-doomed" or "strip-doomed");
    }

    [Fact]
    public async Task SavingAReferenceToAnotherTripsImage_StaysRejected()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "foreign@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Mine");
        var other = await CreatePastTripAsync(owner, "Other");
        var foreign = await UploadImageAsync(owner, other.Id, await CreateAlfamaStopAsync(owner, other), "foreign");
        var chapter = await ActiveChapterAsync(owner, trip.Id);
        var doc = JournalDocumentJson.TryDeserialize(chapter.DocumentJson)!;
        doc.Pages[0].ArrangedBy = JournalArrangedBy.User;
        doc.Pages[0].Elements.Add(Photo("photo-foreign", foreign.Id));

        var resp = await owner.PutAsJsonAsync(
            $"/api/trips/{trip.Id}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, JournalDocumentJson.Serialize(doc)));

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task DeletingAPlacedImage_WritesTheCurrentSchemaVersion_ToTheCleanedChapter()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var owner = factory.CreateCookieClient();
        await RegisterAsync(owner, "schema@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Schema");
        var stopId = await CreateAlfamaStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        var placed = await PlaceAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), Photo("photo-doomed", doomed.Id));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            await db.JournalChapters.Where(c => c.Id == placed.Id)
                .ExecuteUpdateAsync(u => u.SetProperty(c => c.SchemaVersion, 1));
        }

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}")).StatusCode);

        using var check = factory.Services.CreateScope();
        var stored = await check.ServiceProvider.GetRequiredService<WegmarkerlDbContext>().JournalChapters.AsNoTracking().SingleAsync(c => c.Id == placed.Id);
        Assert.Equal(JournalDocumentValidator.CurrentSchemaVersion, stored.SchemaVersion);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task DeletingAnImage_WhileAChapterSaveRacesIt_RetriesInsteadOfFailing(int racesBeforeItGoesThrough)
    {
        var race = new ChapterRaceInterceptor();
        using var baseFactory = new WegmarkerlWebApplicationFactory();
        using var factory = baseFactory.WithWebHostBuilder(b =>
            b.ConfigureServices(services => services.ConfigureDbContext<WegmarkerlDbContext>(o => o.AddInterceptors(race))));
        using var owner = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        await RegisterAsync(owner, "race@finalfix.test", "Owner");
        var trip = await CreatePastTripAsync(owner, "Race");
        var stopId = await CreateAlfamaStopAsync(owner, trip);
        var doomed = await UploadImageAsync(owner, trip.Id, stopId, "doomed");
        await PlaceAsync(owner, trip.Id, await ActiveChapterAsync(owner, trip.Id), Photo("photo-doomed", doomed.Id));

        race.Remaining = racesBeforeItGoesThrough;
        var response = await owner.DeleteAsync($"/api/trips/{trip.Id}/attachments/{doomed.Id}");
        race.Remaining = 0;

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(racesBeforeItGoesThrough, race.Bumps);
        var after = JournalDocumentJson.TryDeserialize((await ActiveChapterAsync(owner, trip.Id)).DocumentJson)!;
        Assert.DoesNotContain(after.Pages.SelectMany(p => p.Elements), e => e.Id == "photo-doomed");
    }
}
