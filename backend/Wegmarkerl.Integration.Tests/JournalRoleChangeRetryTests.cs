using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Xunit;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

public sealed class JournalRoleChangeRetryTests
{
    /// Fails one save the way PostgreSQL does when someone wrote the same rows meanwhile.
    private sealed class FailOnce : SaveChangesInterceptor
    {
        private Func<EntityEntry, bool>? when;

        public int Failures { get; private set; }

        public void Arm(Func<EntityEntry, bool> matches) => when = matches;

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (when is not null && eventData.Context!.ChangeTracker.Entries().Any(when))
            {
                when = null;
                Failures++;
                throw new DbUpdateConcurrencyException("Simulated concurrent save.");
            }

            return base.SavingChangesAsync(eventData, result, cancellationToken);
        }
    }

    private static bool ChangedMember(EntityEntry e) => e.Entity is TripMember && e.State == EntityState.Modified;

    [Fact]
    public async Task Demotion_ThatCollidesWithASave_RunsAgainAndCopiesTheSharedChapterOnce()
    {
        var race = new FailOnce();
        using var stage = await JournalStage.CreateAsync(samiJoined: true, interceptor: race);
        race.Arm(e => e.Entity is JournalChapter && e.State == EntityState.Added);

        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Viewer);

        Assert.Equal(1, race.Failures);
        using var scope = stage.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(TripRole.Viewer, (await db.TripMembers.SingleAsync(m => m.TripId == stage.TripId && m.UserId == stage.SamiId)).Role);
        Assert.Single(await db.JournalChapters
            .Where(c => c.OwnerUserId == stage.SamiId && c.State == JournalChapterState.Waiting)
            .ToListAsync());
    }

    [Fact]
    public async Task InviteThatRaisesTheRole_AndCollidesWithASave_RunsAgain()
    {
        var race = new FailOnce();
        using var stage = await JournalStage.CreateAsync(sharing: true, interceptor: race);
        await SetRoleAsync(stage.Lena, stage.TripId, stage.SamiId, TripRole.Viewer);
        var created = await stage.Lena.PostAsJsonAsync($"/api/trips/{stage.TripId}/invites", new CreateInviteRequest(TripRole.Editor, null), JsonOptions);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var invite = (await created.Content.ReadFromJsonAsync<InviteResponseDto>(JsonOptions))!;
        race.Arm(ChangedMember);

        var accepted = await stage.Sami.PostAsync($"/api/invites/{invite.Token}/accept", null);

        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        Assert.Equal(1, race.Failures);
        using var scope = stage.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(TripRole.Editor, (await db.TripMembers.SingleAsync(m => m.TripId == stage.TripId && m.UserId == stage.SamiId)).Role);
        Assert.NotNull((await db.TripInvites.SingleAsync(i => i.Id == invite.Id)).UsedAt);
    }

    [Fact]
    public async Task AccountDeletion_ThatCollidesWithASaveWhileHandingOverATrip_RunsAgain()
    {
        var race = new FailOnce();
        using var stage = await JournalStage.CreateAsync(interceptor: race);
        var samisTrip = await CreatePastTripAsync(stage.Sami, "Sami's own");
        var (vera, veraId) = await stage.AddPersonAsync("Vera", TripRole.Viewer);
        await TestMembers.AddViaInvitationAsync(stage.Sami, vera, samisTrip.Id, "vera@stage.test", TripRole.Editor);
        race.Arm(ChangedMember);

        var deleted = await stage.Lena.DeleteAsync($"/api/admin/users/{stage.SamiId}");

        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        Assert.Equal(1, race.Failures);
        using var scope = stage.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
        Assert.Equal(TripRole.Owner, (await db.TripMembers.SingleAsync(m => m.TripId == samisTrip.Id && m.UserId == veraId)).Role);
        Assert.False(await db.Users.AnyAsync(u => u.Id == stage.SamiId));
    }
}
