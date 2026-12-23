using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalArchiveTests
{
    private static string Url(JournalStage stage, Guid chapterId) =>
        $"/api/trips/{stage.TripId}/journal/archive/{chapterId}";

    [Fact]
    public async Task ArchivedChapter_IsReadableOnlyByItsPerson_AndWritableByNobody()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        var archived = Assert.Single(await ArchiveAsync(stage.Sami, stage.TripId));
        Assert.Equal(("Stage", false), (archived.TripTitle, archived.IsUntakenCopy));
        Assert.True(archived.PageCount > 0);
        Assert.Equal(archived, Assert.Single((await stage.Sami.GetFromJsonAsync<List<JournalArchivedChapterDto>>("/api/atlas/journal/archive", JsonOptions))!));

        var chapter = (await stage.Sami.GetFromJsonAsync<JournalChapterDto>(Url(stage, archived.ChapterId), JsonOptions))!;
        Assert.False(chapter.CanEdit);
        Assert.Contains("SAMI_OWN", chapter.DocumentJson);
        var save = await stage.Sami.PutAsJsonAsync(
            $"/api/trips/{stage.TripId}/journal/chapter",
            new SaveJournalChapterRequest(chapter.Id, chapter.Revision, chapter.DocumentJson));
        Assert.Equal(HttpStatusCode.Forbidden, save.StatusCode);

        Assert.Empty(await ArchiveAsync(stage.Lena, stage.TripId));
        Assert.Equal(HttpStatusCode.NotFound, (await stage.Lena.GetAsync(Url(stage, archived.ChapterId))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stage.Lena.DeleteAsync(Url(stage, archived.ChapterId))).StatusCode);
    }

    [Fact]
    public async Task ActiveAndSharedChapters_CannotBeDeletedThroughTheArchive()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        var shared = await ActiveChapterAsync(stage.Sami, stage.TripId);
        Assert.Equal(HttpStatusCode.NotFound, (await stage.Sami.DeleteAsync(Url(stage, shared.Id))).StatusCode);

        var own = (await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.LeaveWithCopy)).ActiveChapter!;
        Assert.Equal(HttpStatusCode.NotFound, (await stage.Sami.DeleteAsync(Url(stage, own.Id))).StatusCode);
    }

    [Fact]
    public async Task LosingTheTrip_HidesTheArchive()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        Assert.Equal(HttpStatusCode.NoContent, (await stage.Lena.DeleteAsync($"/api/trips/{stage.TripId}/members/{stage.SamiId}")).StatusCode);

        Assert.Empty((await stage.Sami.GetFromJsonAsync<List<JournalArchivedChapterDto>>("/api/atlas/journal/archive", JsonOptions))!);
    }

    [Fact]
    public async Task Link_GoesOnShowingAnArchivedChapter_UntilThatChapterIsDeleted()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        var anon = stage.NewClient();
        var link = await CreateJournalShareAsync(stage.Sami, stage.TripId);
        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);
        await stage.WriteAsync(stage.Sami, "TOGETHER");

        var shown = await anon.GetStringAsync($"/api/shares/{link.Token}");
        Assert.Contains("SAMI_OWN", shown);
        Assert.DoesNotContain("TOGETHER", shown);
        var archived = Assert.Single(await ArchiveAsync(stage.Sami, stage.TripId));
        Assert.Equal(1, archived.ShareLinkCount);

        Assert.Equal(HttpStatusCode.NoContent, (await stage.Sami.DeleteAsync(Url(stage, archived.ChapterId))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await anon.GetAsync($"/api/shares/{link.Token}")).StatusCode);
        Assert.Empty(await ArchiveAsync(stage.Sami, stage.TripId));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task EditorWithoutAnActiveOwnChapter_CannotCreateLinks(bool leftWithoutCopy)
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        if (leftWithoutCopy)
        {
            await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.LeaveWithoutCopy);
        }

        var resp = await stage.Sami.PostAsJsonAsync($"/api/trips/{stage.TripId}/journal/shares", new CreateJournalShareRequest("No"));

        Assert.Equal(HttpStatusCode.Forbidden, resp.StatusCode);
    }

    [Fact]
    public async Task FormerEditorsLink_StaysListed_AndFollowsTheChapterThatOwnerShares()
    {
        using var stage = await JournalStage.CreateAsync();
        var anon = stage.NewClient();
        var link = await CreateJournalShareAsync(stage.Sami, stage.TripId);
        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Owner);
        Assert.Equal(link.Id, Assert.Single(await LinksAsync(stage.Sami)).Id);
        Assert.Empty(await LinksAsync(stage.Lena));

        await SetSharedAsync(stage.Sami, stage.TripId, true);
        await stage.WriteAsync(stage.Lena, "FROM_LENA");
        Assert.Contains("FROM_LENA", await anon.GetStringAsync($"/api/shares/{link.Token}"));

        await SetSharedAsync(stage.Lena, stage.TripId, false);
        Assert.Contains("FROM_LENA", await anon.GetStringAsync($"/api/shares/{link.Token}"));

        async Task<List<ShareLinkDto>> LinksAsync(HttpClient client) =>
            (await client.GetFromJsonAsync<List<ShareLinkDto>>($"/api/trips/{stage.TripId}/journal/shares", JsonOptions))!;
    }

    [Fact]
    public async Task FormerEditorsLink_StaysWithItsArchivedChapter_WhenAnotherOwnerShares()
    {
        using var stage = await JournalStage.CreateAsync();
        var anon = stage.NewClient();
        var link = await CreateJournalShareAsync(stage.Sami, stage.TripId);
        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Owner);

        await SetSharedAsync(stage.Lena, stage.TripId, true);

        var shown = await anon.GetStringAsync($"/api/shares/{link.Token}");
        Assert.Contains("SAMI_OWN", shown);
        Assert.DoesNotContain("LENA_NOTE", shown);
    }

    [Fact]
    public async Task ShareLinks_NeverNameThePeopleOfTheSharedChapter()
    {
        using var stage = await JournalStage.CreateAsync(samiJoined: true);
        var anon = stage.NewClient();
        var link = await CreateJournalShareAsync(stage.Lena, stage.TripId);

        Assert.DoesNotContain("Sami", await anon.GetStringAsync($"/api/shares/{link.Token}"));
    }

    [Fact]
    public async Task ArchivedChapter_GetsNoNewDayPages_AlsoNotOnItsLink()
    {
        using var stage = await JournalStage.CreateAsync(sharing: true);
        var anon = stage.NewClient();
        var link = await CreateJournalShareAsync(stage.Sami, stage.TripId);
        await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);
        var archived = Assert.Single(await ArchiveAsync(stage.Sami, stage.TripId));
        var pagesOnLink = ReadDocument(await GetSharedJournalAsync(anon, link.Token)).Pages.Count;

        var added = await stage.Lena.PostAsJsonAsync($"/api/trips/{stage.TripId}/days", new { kind = "Day", title = "Extra" });
        Assert.True(added.IsSuccessStatusCode);

        Assert.Equal(archived.PageCount, Assert.Single(await ArchiveAsync(stage.Sami, stage.TripId)).PageCount);
        Assert.Equal(pagesOnLink, ReadDocument(await GetSharedJournalAsync(anon, link.Token)).Pages.Count);
    }
}
