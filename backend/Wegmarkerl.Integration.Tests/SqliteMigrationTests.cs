using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Wegmarkerl.DataAccess;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.Entities;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

/// <summary>A phone keeps its trips in a SQLite file, so every schema change needs a migration there too.</summary>
public sealed class SqliteMigrationTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), $"wegmarkerl-sqlite-{Guid.NewGuid():N}");
    private string ConnectionString => $"Data Source={Path.Combine(_root, "phone.db")}";

    public SqliteMigrationTests() => Directory.CreateDirectory(_root);

    private ServiceProvider CreateServices()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:Provider"] = "Sqlite",
            ["ConnectionStrings:Default"] = ConnectionString,
            ["Storage:DataProtectionKeysPath"] = Path.Combine(_root, "keys")
        }).Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddMemoryCache();
        services.AddWegmarkerlDataAccess(configuration);
        return services.BuildServiceProvider();
    }

    private async Task InitializeAsync()
    {
        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>()
            .InitializeAsync(new CancellationTokenSource(TimeSpan.FromSeconds(20)).Token);
    }

    [Fact]
    public async Task SqliteMigrations_MatchTheEntities()
    {
        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();

        Assert.NotEmpty(db.Database.GetMigrations());
        Assert.False(
            db.Database.HasPendingModelChanges(),
            "The entities changed. Add a migration to Wegmarkerl.DataAccess.Sqlite as well (see AGENTS.md).");
    }

    [Fact]
    public async Task NewFile_GetsEveryMigration_AndStartingAgainKeepsTheData()
    {
        await InitializeAsync();
        await using (var services = CreateServices())
        await using (var scope = services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>();
            Assert.Empty(await db.Database.GetPendingMigrationsAsync());
            db.AppSettings.Add(new AppSetting { Key = "test.kept", Value = "yes" });
            await db.SaveChangesAsync();
        }

        await InitializeAsync();

        await using var again = CreateServices();
        await using var scope2 = again.CreateAsyncScope();
        var setting = await scope2.ServiceProvider.GetRequiredService<WegmarkerlDbContext>()
            .AppSettings.SingleAsync(s => s.Key == "test.kept");
        Assert.Equal("yes", setting.Value);
    }

    [Fact]
    public async Task AnUpgradeTheSystemKilledHalfway_DoesNotBlockTheNextStart()
    {
        await using (var connection = new SqliteConnection(ConnectionString))
        {
            await connection.OpenAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = """
                CREATE TABLE "__EFMigrationsLock" ("Id" INTEGER NOT NULL PRIMARY KEY, "Timestamp" TEXT NOT NULL);
                INSERT INTO "__EFMigrationsLock" VALUES (1, '2026-12-24 00:00:00+00:00');
                """;
            await command.ExecuteNonQueryAsync();
        }

        await InitializeAsync();

        await using var services = CreateServices();
        await using var scope = services.CreateAsyncScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<WegmarkerlDbContext>().Database.GetPendingMigrationsAsync());
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        Directory.Delete(_root, recursive: true);
    }
}
