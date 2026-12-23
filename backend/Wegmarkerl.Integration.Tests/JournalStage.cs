using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using static Wegmarkerl.Integration.Tests.JournalTestApi;
using static Wegmarkerl.Integration.Tests.TestApi;

namespace Wegmarkerl.Integration.Tests;

/// A past trip owned by Lena with Sami as editor; each has an own chapter with a note.
internal sealed class JournalStage : IDisposable
{
    private readonly List<HttpClient> clients = [];
    private readonly WegmarkerlWebApplicationFactory baseFactory = new();

    private JournalStage(IInterceptor? interceptor) =>
        Factory = interceptor is null
            ? baseFactory
            : baseFactory.WithWebHostBuilder(b => b.ConfigureServices(services =>
                services.ConfigureDbContext<WegmarkerlDbContext>(o => o.AddInterceptors(interceptor))));

    public WebApplicationFactory<Program> Factory { get; }
    public HttpClient Lena { get; private set; } = null!;
    public HttpClient Sami { get; private set; } = null!;
    public Guid SamiId { get; private set; }
    public Guid TripId { get; private set; }

    public static async Task<JournalStage> CreateAsync(bool sharing = false, bool samiJoined = false, IInterceptor? interceptor = null)
    {
        var stage = new JournalStage(interceptor);
        stage.Lena = stage.NewClient();
        await RegisterAsync(stage.Lena, "lena@stage.test", "Lena", TestSetup.Token);
        stage.TripId = (await CreatePastTripAsync(stage.Lena, "Stage")).Id;
        (stage.Sami, stage.SamiId) = await stage.AddPersonAsync("Sami", TripRole.Editor);
        await stage.WriteAsync(stage.Lena, "LENA_NOTE");
        await stage.WriteAsync(stage.Sami, "SAMI_OWN");
        if (sharing || samiJoined)
        {
            await SetSharedAsync(stage.Lena, stage.TripId, true);
        }

        if (samiJoined)
        {
            await AnswerAsync(stage.Sami, stage.TripId, JournalMembershipAnswer.Accept);
        }

        return stage;
    }

    public HttpClient NewClient()
    {
        var client = CreateCookieClient(Factory);
        clients.Add(client);
        return client;
    }

    public async Task<(HttpClient Client, Guid Id)> AddPersonAsync(string name, TripRole role)
    {
        var client = NewClient();
        var me = await RegisterAsync(client, $"{name.ToLowerInvariant()}@stage.test", name);
        var joinAs = role == TripRole.Owner ? TripRole.Editor : role;
        await TestMembers.AddViaInvitationAsync(Lena, client, TripId, me.Email, joinAs);
        if (role == TripRole.Owner)
        {
            await SetRoleAsync(Lena, TripId, me.Id, TripRole.Owner);
        }

        return (client, me.Id);
    }

    public async Task<JournalChapterDto> WriteAsync(HttpClient client, string text) =>
        await WriteNoteAsync(client, TripId, await ActiveChapterAsync(client, TripId), text);

    public Task<JournalTripDto> TripAsync(HttpClient client) => JournalTripAsync(client, TripId);

    public void Dispose()
    {
        clients.ForEach(c => c.Dispose());
        Factory.Dispose();
        baseFactory.Dispose();
    }
}
