using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.DataAccess.Persistence;

public sealed class DatabaseInitializer(WegmarkerlDbContext db, ISettingsStore settingsStore)
{
    public async Task InitializeAsync(CancellationToken cancellationToken = default)
    {
        if (db.Database.IsSqlite())
        {
            await PrepareSqliteAsync(cancellationToken);
        }
        else
        {
            await db.Database.MigrateAsync(cancellationToken);
        }

        await SeedDefaultCategoriesAsync(cancellationToken);
        await settingsStore.EnsureDefaultsAsync(cancellationToken);
    }

    private async Task PrepareSqliteAsync(CancellationToken cancellationToken)
    {
        // A connection set up without the SQLite migrations (tests in memory) only needs the current schema.
        if (db.GetService<IMigrationsAssembly>().Assembly == typeof(WegmarkerlDbContext).Assembly)
        {
            await db.Database.EnsureCreatedAsync(cancellationToken);
            return;
        }

        // EF waits for this table forever when the process died during an upgrade. The file has only one user, this process.
        await db.Database.ExecuteSqlRawAsync("DROP TABLE IF EXISTS \"__EFMigrationsLock\";", cancellationToken);
        await db.Database.MigrateAsync(cancellationToken);
    }

    private async Task SeedDefaultCategoriesAsync(CancellationToken cancellationToken)
    {
        var existingIds = (await db.Categories
            .AsNoTracking()
            .Where(c => c.TripId == null)
            .Select(c => c.Id)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var added = false;
        foreach (var def in DefaultCategories.GlobalDefaults)
        {
            if (!existingIds.Contains(def.Id))
            {
                db.Categories.Add(new Category
                {
                    Id = def.Id,
                    TripId = null,
                    TranslationKey = def.TranslationKey,
                    Name = def.Name,
                    Icon = def.Icon,
                    ColorHex = def.ColorHex,
                    SortOrder = def.SortOrder
                });
                added = true;
            }
        }

        if (added)
        {
            await db.SaveChangesAsync(cancellationToken);
        }
    }
}
