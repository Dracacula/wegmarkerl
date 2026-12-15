using Microsoft.EntityFrameworkCore;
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
            await db.Database.EnsureCreatedAsync(cancellationToken);
        }
        else
        {
            await db.Database.MigrateAsync(cancellationToken);
        }

        await SeedDefaultCategoriesAsync(cancellationToken);
        await settingsStore.EnsureDefaultsAsync(cancellationToken);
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
