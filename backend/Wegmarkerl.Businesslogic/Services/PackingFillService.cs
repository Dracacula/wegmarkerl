using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class PackingFillService(
    IWegmarkerlDbContext db,
    ITripAuthorizationService auth,
    PackingListService lists)
{
    public const int MaxFillSources = 10;
    public const int MaxSavedListsPerUser = 30;

    public async Task<PackingSourcesDto> GetSourcesAsync(
        Guid tripId,
        Guid userId,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);

        var savedLists = await db.PackingLists
            .AsNoTracking()
            .Where(l => l.UserId == userId && l.TripId == null)
            .Select(l => new
            {
                l.Id,
                Name = l.Name ?? string.Empty,
                ItemCount = l.Categories.SelectMany(c => c.Items).Count()
            })
            .ToListAsync(ct);

        var orderedSaved = savedLists
            .Where(l => l.ItemCount > 0)
            .OrderBy(l => l.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(l => l.Id)
            .Select(l => new PackingSourceDto(l.Id, l.Name, null, null, l.ItemCount))
            .ToList();

        var tripSources = await (
            from l in db.PackingLists.AsNoTracking()
            join m in db.TripMembers.AsNoTracking()
                on new { TripId = l.TripId!.Value, l.UserId } equals new { m.TripId, m.UserId }
            join t in db.Trips.AsNoTracking()
                on l.TripId!.Value equals t.Id
            where l.UserId == userId && l.TripId != null && l.TripId != tripId
            select new
            {
                TripId = t.Id,
                t.Title,
                t.StartDate,
                t.EndDate,
                t.CreatedAt,
                ItemCount = l.Categories.SelectMany(c => c.Items).Count()
            })
            .ToListAsync(ct);

        var orderedTrips = tripSources
            .Where(t => t.ItemCount > 0)
            .OrderByDescending(t => t.StartDate.HasValue)
            .ThenByDescending(t => t.StartDate)
            .ThenByDescending(t => t.CreatedAt)
            .ThenBy(t => t.TripId)
            .Select(t => new PackingSourceDto(t.TripId, t.Title, t.StartDate, t.EndDate, t.ItemCount))
            .ToList();

        return new PackingSourcesDto(orderedSaved, orderedTrips);
    }

    public async Task<IReadOnlyList<FillCategoryDto>> PreviewAsync(
        Guid tripId,
        Guid userId,
        FillPreviewRequest request,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);

        var rawSavedIds = request.SavedListIds ?? [];
        var rawTripIds = request.SourceTripIds ?? [];
        var rawTotal = rawSavedIds.Count + rawTripIds.Count;
        if (rawTotal < 1 || rawTotal > MaxFillSources)
        {
            throw new ValidationException($"Choose between 1 and {MaxFillSources} sources.");
        }

        var savedIds = rawSavedIds.Distinct().ToList();
        var tripIds = rawTripIds.Distinct().ToList();

        if (tripIds.Contains(tripId))
        {
            throw new NotFoundException("Packing source not found.");
        }

        var orderedSources = new List<PackingSource>();

        if (tripIds.Count > 0)
        {
            var memberTripIds = await db.TripMembers
                .AsNoTracking()
                .Where(m => m.UserId == userId && tripIds.Contains(m.TripId))
                .Select(m => m.TripId)
                .ToListAsync(ct);

            if (memberTripIds.Count != tripIds.Count)
            {
                throw new NotFoundException("Packing source not found.");
            }

            var tripLists = await db.PackingLists
                .AsNoTracking()
                .Include(l => l.Categories)
                    .ThenInclude(c => c.Items)
                .Where(l => l.UserId == userId && l.TripId != null && tripIds.Contains(l.TripId.Value))
                .ToListAsync(ct);

            if (tripLists.Count != tripIds.Count ||
                tripLists.Any(l => l.Categories.Sum(c => c.Items.Count) == 0))
            {
                throw new NotFoundException("Packing source not found.");
            }

            var tripsById = await db.Trips
                .AsNoTracking()
                .Where(t => tripIds.Contains(t.Id))
                .Select(t => new { t.Id, t.StartDate, t.CreatedAt })
                .ToDictionaryAsync(t => t.Id, ct);

            var sortedTripLists = tripLists
                .OrderByDescending(l => tripsById[l.TripId!.Value].StartDate.HasValue)
                .ThenByDescending(l => tripsById[l.TripId!.Value].StartDate)
                .ThenByDescending(l => tripsById[l.TripId!.Value].CreatedAt)
                .ThenBy(l => l.TripId!.Value);

            foreach (var srcList in sortedTripLists)
            {
                orderedSources.Add(ToPackingSource(srcList));
            }
        }

        if (savedIds.Count > 0)
        {
            var savedLists = await db.PackingLists
                .AsNoTracking()
                .Include(l => l.Categories)
                    .ThenInclude(c => c.Items)
                .Where(l => l.UserId == userId && l.TripId == null && savedIds.Contains(l.Id))
                .ToListAsync(ct);

            if (savedLists.Count != savedIds.Count)
            {
                throw new NotFoundException("Packing source not found.");
            }

            var sortedSaved = savedLists
                .OrderBy(l => l.Name ?? string.Empty, StringComparer.OrdinalIgnoreCase)
                .ThenBy(l => l.Id);

            foreach (var savedList in sortedSaved)
            {
                orderedSources.Add(ToPackingSource(savedList));
            }
        }

        var current = await db.PackingLists
            .AsNoTracking()
            .Include(l => l.Categories)
                .ThenInclude(c => c.Items)
            .Include(l => l.Dismissals)
            .FirstOrDefaultAsync(l => l.TripId == tripId && l.UserId == userId, ct);

        IReadOnlyList<string> currentCategoryNames = current is null
            ? []
            : PackingListService.OrderCategories(current.Categories).Select(c => c.Name).ToList();

        IReadOnlyCollection<string> currentItemNames = current is null
            ? []
            : current.Categories.SelectMany(c => c.Items).Select(i => i.Name).ToList();

        IReadOnlyCollection<string> dismissedNormalizedNames = current is null
            ? []
            : current.Dismissals.Select(d => d.NormalizedName).ToList();

        var merged = PackingMergeRules.Merge(
            currentCategoryNames,
            currentItemNames,
            dismissedNormalizedNames,
            orderedSources);

        return merged
            .Select(c => new FillCategoryDto(
                c.Name,
                c.Items.Select(i => new FillCandidateDto(i.Name, i.State, i.SourceCount)).ToList()))
            .ToList();
    }

    public async Task<ImportPackingResponse> ImportAsync(
        Guid tripId,
        Guid userId,
        string defaultBagName,
        ImportPackingRequest request,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await lists.LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var requestedCategories = request.Categories ?? [];
        if (requestedCategories.Count == 0)
        {
            return new ImportPackingResponse(PackingListService.ToDto(list), [], []);
        }

        var validBagIds = new HashSet<Guid>(list.Bags.Select(b => b.Id));
        var existingCatByNorm = list.Categories.ToDictionary(c => c.NormalizedName, StringComparer.Ordinal);
        var existingItemNorms = new HashSet<string>(
            list.Categories.SelectMany(c => c.Items).Select(i => PackingNames.Normalize(i.Name)),
            StringComparer.Ordinal);
        var existingCatIds = new HashSet<Guid>(list.Categories.Select(c => c.Id));
        var existingItemIds = new HashSet<Guid>(list.Categories.SelectMany(c => c.Items).Select(i => i.Id));

        var plannedCatNorms = new HashSet<string>(existingCatByNorm.Keys, StringComparer.Ordinal);
        var plannedItemNorms = new HashSet<string>(existingItemNorms, StringComparer.Ordinal);
        var newCatIdsToCheck = new List<Guid>();
        var newItemIdsToCheck = new List<Guid>();
        var plannedGroups = new List<(Guid CatId, string CleanCatName, string NormCatName, int? InsertAtIndex, bool IsNewCat, List<(Guid ItemId, string CleanName, string NormName, Guid? BagId)> Items)>();

        foreach (var reqCat in requestedCategories)
        {
            var cleanCatName = PackingNames.Clean(reqCat.Name);
            var normCatName = PackingNames.Normalize(cleanCatName);
            var catId = reqCat.Id == Guid.Empty ? Guid.NewGuid() : reqCat.Id;
            var isNewCat = plannedCatNorms.Add(normCatName);

            if (isNewCat)
            {
                if (existingCatIds.Contains(catId))
                {
                    throw new NotFoundException("Category not found.");
                }
                newCatIdsToCheck.Add(catId);
            }

            var plannedItems = new List<(Guid ItemId, string CleanName, string NormName, Guid? BagId)>();
            foreach (var reqItem in reqCat.Items ?? [])
            {
                var cleanItemName = PackingNames.Clean(reqItem.Name);
                var normItemName = PackingNames.Normalize(cleanItemName);

                if (reqItem.BagId is { } bagId && !validBagIds.Contains(bagId))
                {
                    throw new NotFoundException("Bag not found.");
                }

                if (!plannedItemNorms.Add(normItemName))
                {
                    continue;
                }

                var itemId = reqItem.Id == Guid.Empty ? Guid.NewGuid() : reqItem.Id;
                if (existingItemIds.Contains(itemId))
                {
                    throw new NotFoundException("Item not found.");
                }

                newItemIdsToCheck.Add(itemId);
                plannedItems.Add((itemId, cleanItemName, normItemName, reqItem.BagId));
            }

            plannedGroups.Add((catId, cleanCatName, normCatName, reqCat.InsertAtIndex, isNewCat, plannedItems));
        }

        if (newCatIdsToCheck.Count > 0)
        {
            var distinctNewCatIds = newCatIdsToCheck.Distinct().ToList();
            if (distinctNewCatIds.Count != newCatIdsToCheck.Count ||
                await db.PackingCategories.AsNoTracking().AnyAsync(c => distinctNewCatIds.Contains(c.Id), ct))
            {
                throw new NotFoundException("Category not found.");
            }
        }

        if (newItemIdsToCheck.Count > 0)
        {
            var distinctNewItemIds = newItemIdsToCheck.Distinct().ToList();
            if (distinctNewItemIds.Count != newItemIdsToCheck.Count ||
                await db.PackingItems.AsNoTracking().AnyAsync(i => distinctNewItemIds.Contains(i.Id), ct))
            {
                throw new NotFoundException("Item not found.");
            }
        }

        var newCategoriesCount = plannedGroups.Count(g => g.IsNewCat);
        var newItemsCount = plannedGroups.Sum(g => g.Items.Count);
        var currentItemCount = list.Categories.Sum(c => c.Items.Count);

        if (list.Categories.Count + newCategoriesCount > PackingListService.MaxCategoriesPerList)
        {
            throw new ValidationException($"A packing list can have at most {PackingListService.MaxCategoriesPerList} categories.");
        }

        if (currentItemCount + newItemsCount > PackingListService.MaxItemsPerList)
        {
            throw new ValidationException($"A packing list can have at most {PackingListService.MaxItemsPerList} items.");
        }

        var now = DateTimeOffset.UtcNow;
        var orderedCategories = PackingListService.OrderCategories(list.Categories).ToList();
        var catByNorm = new Dictionary<string, PackingCategory>(existingCatByNorm, StringComparer.Ordinal);
        var dismissalsByNorm = list.Dismissals.ToDictionary(d => d.NormalizedName, StringComparer.Ordinal);
        var createdCategoryIds = new List<Guid>();
        var addedItemIds = new List<Guid>();

        foreach (var group in plannedGroups)
        {
            if (!catByNorm.TryGetValue(group.NormCatName, out var targetCat))
            {
                targetCat = new PackingCategory
                {
                    Id = group.CatId,
                    PackingListId = list.Id,
                    Name = group.CleanCatName,
                    NormalizedName = group.NormCatName,
                    CreatedAt = now
                };

                if (group.InsertAtIndex is { } rawIdx)
                {
                    var insertAt = Math.Clamp(rawIdx, 0, orderedCategories.Count);
                    orderedCategories.Insert(insertAt, targetCat);
                    for (var idx = 0; idx < orderedCategories.Count; idx++)
                    {
                        orderedCategories[idx].SortOrder = idx;
                    }
                }
                else
                {
                    targetCat.SortOrder = orderedCategories.Count == 0 ? 0 : orderedCategories[^1].SortOrder + 1;
                    orderedCategories.Add(targetCat);
                }

                db.PackingCategories.Add(targetCat);
                if (!list.Categories.Contains(targetCat))
                {
                    list.Categories.Add(targetCat);
                }
                catByNorm[group.NormCatName] = targetCat;
                createdCategoryIds.Add(targetCat.Id);
            }

            var nextItemSort = targetCat.Items.Count == 0
                ? 0
                : targetCat.Items.Max(i => i.SortOrder) + 1;

            foreach (var itemPlan in group.Items)
            {
                var item = new PackingItem
                {
                    Id = itemPlan.ItemId,
                    PackingCategoryId = targetCat.Id,
                    Name = itemPlan.CleanName,
                    BagId = itemPlan.BagId,
                    SortOrder = nextItemSort++,
                    CreatedAt = now,
                    UpdatedAt = now
                };

                db.PackingItems.Add(item);
                if (!targetCat.Items.Contains(item))
                {
                    targetCat.Items.Add(item);
                }
                addedItemIds.Add(item.Id);

                if (dismissalsByNorm.Remove(itemPlan.NormName, out var dismissal))
                {
                    db.PackingDismissals.Remove(dismissal);
                    list.Dismissals.Remove(dismissal);
                }
            }
        }

        await db.SaveChangesAsync(ct);
        return new ImportPackingResponse(PackingListService.ToDto(list), addedItemIds, createdCategoryIds);
    }

    public async Task<PackingListDto> UndoImportAsync(
        Guid tripId,
        Guid userId,
        string defaultBagName,
        UndoImportRequest request,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await lists.LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var itemIds = new HashSet<Guid>(request.ItemIds ?? []);
        var categoryIds = new HashSet<Guid>(request.CategoryIds ?? []);

        if (itemIds.Count > 0)
        {
            foreach (var category in list.Categories)
            {
                var toRemove = category.Items.Where(i => itemIds.Contains(i.Id)).ToList();
                foreach (var item in toRemove)
                {
                    db.PackingItems.Remove(item);
                    category.Items.Remove(item);
                }
            }
        }

        if (categoryIds.Count > 0)
        {
            var emptyCategoriesToRemove = list.Categories
                .Where(c => categoryIds.Contains(c.Id) && c.Items.Count == 0)
                .ToList();
            foreach (var category in emptyCategoriesToRemove)
            {
                db.PackingCategories.Remove(category);
                list.Categories.Remove(category);
            }
        }

        await db.SaveChangesAsync(ct);
        return PackingListService.ToDto(list);
    }

    public async Task<SavedListDto> SaveAsAsync(
        Guid tripId,
        Guid userId,
        string defaultBagName,
        SaveAsRequest request,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var cleanName = PackingNames.Clean(request.Name);
        var normName = PackingNames.Normalize(cleanName);

        var tripList = await lists.LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);
        var nonEmptyCategories = PackingListService.OrderCategories(tripList.Categories)
            .Where(c => c.Items.Count > 0)
            .ToList();

        if (nonEmptyCategories.Count == 0)
        {
            throw new ValidationException("Cannot save an empty packing list.");
        }

        var now = DateTimeOffset.UtcNow;

        if (request.ReplaceSavedListId is { } replaceId)
        {
            var existing = await db.PackingLists
                .Include(l => l.Categories)
                    .ThenInclude(c => c.Items)
                .FirstOrDefaultAsync(l => l.Id == replaceId && l.UserId == userId && l.TripId == null, ct)
                ?? throw new NotFoundException("Saved list not found.");

            var nameTaken = await db.PackingLists
                .AsNoTracking()
                .AnyAsync(
                    l => l.UserId == userId && l.TripId == null && l.Id != replaceId && l.NormalizedName == normName,
                    ct);
            if (nameTaken)
            {
                throw new ConflictException("A saved list with that name already exists.");
            }

            await using var tx = await db.Database.BeginTransactionAsync(ct);

            existing.Name = cleanName;
            existing.NormalizedName = normName;

            var oldCategories = existing.Categories.ToList();
            if (oldCategories.Count > 0)
            {
                db.PackingCategories.RemoveRange(oldCategories);
                existing.Categories.Clear();
                await db.SaveChangesAsync(ct);
            }

            var (catCount, itemCount) = CopyCategoriesToSavedList(existing, nonEmptyCategories, now);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            return new SavedListDto(existing.Id, existing.Name, catCount, itemCount);
        }

        var conflict = await db.PackingLists
            .AsNoTracking()
            .AnyAsync(l => l.UserId == userId && l.TripId == null && l.NormalizedName == normName, ct);
        if (conflict)
        {
            throw new ConflictException("A saved list with that name already exists.");
        }

        var savedCount = await db.PackingLists
            .AsNoTracking()
            .CountAsync(l => l.UserId == userId && l.TripId == null, ct);
        if (savedCount >= MaxSavedListsPerUser)
        {
            throw new ValidationException($"You can keep at most {MaxSavedListsPerUser} saved lists.");
        }

        var created = new PackingList
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            TripId = null,
            Name = cleanName,
            NormalizedName = normName,
            CreatedAt = now
        };

        db.PackingLists.Add(created);
        var (createdCatCount, createdItemCount) = CopyCategoriesToSavedList(created, nonEmptyCategories, now);
        await db.SaveChangesAsync(ct);

        return new SavedListDto(created.Id, created.Name, createdCatCount, createdItemCount);
    }

    public async Task<IReadOnlyList<SavedListDto>> GetSavedListsAsync(
        Guid userId,
        CancellationToken ct = default)
    {
        var saved = await db.PackingLists
            .AsNoTracking()
            .Where(l => l.UserId == userId && l.TripId == null)
            .Select(l => new
            {
                l.Id,
                Name = l.Name ?? string.Empty,
                CategoryCount = l.Categories.Count,
                ItemCount = l.Categories.SelectMany(c => c.Items).Count()
            })
            .ToListAsync(ct);

        return saved
            .OrderBy(l => l.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(l => l.Id)
            .Select(l => new SavedListDto(l.Id, l.Name, l.CategoryCount, l.ItemCount))
            .ToList();
    }

    public async Task<SavedListDto> RenameSavedListAsync(
        Guid userId,
        Guid listId,
        RenameSavedListRequest request,
        CancellationToken ct = default)
    {
        var cleanName = PackingNames.Clean(request.Name);
        var normName = PackingNames.Normalize(cleanName);

        var saved = await db.PackingLists
            .Include(l => l.Categories)
                .ThenInclude(c => c.Items)
            .FirstOrDefaultAsync(l => l.Id == listId && l.UserId == userId && l.TripId == null, ct)
            ?? throw new NotFoundException("Saved list not found.");

        var conflict = await db.PackingLists
            .AsNoTracking()
            .AnyAsync(
                l => l.UserId == userId && l.TripId == null && l.Id != listId && l.NormalizedName == normName,
                ct);
        if (conflict)
        {
            throw new ConflictException("A saved list with that name already exists.");
        }

        saved.Name = cleanName;
        saved.NormalizedName = normName;
        await db.SaveChangesAsync(ct);

        return new SavedListDto(
            saved.Id,
            saved.Name,
            saved.Categories.Count,
            saved.Categories.Sum(c => c.Items.Count));
    }

    public async Task DeleteSavedListAsync(
        Guid userId,
        Guid listId,
        CancellationToken ct = default)
    {
        var saved = await db.PackingLists
            .FirstOrDefaultAsync(l => l.Id == listId && l.TripId == null, ct);

        if (saved is null)
        {
            return;
        }

        if (saved.UserId != userId)
        {
            throw new NotFoundException("Saved list not found.");
        }

        db.PackingLists.Remove(saved);
        await db.SaveChangesAsync(ct);
    }

    private (int CategoryCount, int ItemCount) CopyCategoriesToSavedList(
        PackingList targetList,
        IReadOnlyList<PackingCategory> sourceCategories,
        DateTimeOffset now)
    {
        var itemCount = 0;

        for (var catIdx = 0; catIdx < sourceCategories.Count; catIdx++)
        {
            var srcCat = sourceCategories[catIdx];
            var newCat = new PackingCategory
            {
                Id = Guid.NewGuid(),
                PackingListId = targetList.Id,
                Name = srcCat.Name,
                NormalizedName = srcCat.NormalizedName,
                SortOrder = catIdx,
                CreatedAt = now
            };

            var orderedItems = PackingListService.OrderItems(srcCat.Items).ToList();
            for (var itemIdx = 0; itemIdx < orderedItems.Count; itemIdx++)
            {
                var srcItem = orderedItems[itemIdx];
                var newItem = new PackingItem
                {
                    Id = Guid.NewGuid(),
                    PackingCategoryId = newCat.Id,
                    Name = srcItem.Name,
                    BagId = null,
                    SortOrder = itemIdx,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                db.PackingItems.Add(newItem);
                if (!newCat.Items.Contains(newItem))
                {
                    newCat.Items.Add(newItem);
                }
                itemCount++;
            }

            db.PackingCategories.Add(newCat);
            if (!targetList.Categories.Contains(newCat))
            {
                targetList.Categories.Add(newCat);
            }
        }

        return (sourceCategories.Count, itemCount);
    }

    private static PackingSource ToPackingSource(PackingList list) =>
        new(
            PackingListService.OrderCategories(list.Categories)
                .Select(c => new PackingSourceCategory(
                    c.Name,
                    PackingListService.OrderItems(c.Items).Select(i => i.Name).ToList()))
                .ToList());
}
