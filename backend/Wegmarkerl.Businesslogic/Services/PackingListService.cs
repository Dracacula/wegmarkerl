using Microsoft.EntityFrameworkCore;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class PackingListService(IWegmarkerlDbContext db, ITripAuthorizationService auth)
{
    public const int MaxCategoriesPerList = 40;
    public const int MaxItemsPerList = 400;
    public const int MaxBagsPerList = 8;

    public async Task<PackingListDto> GetAsync(
        Guid tripId,
        Guid userId,
        string defaultBagName,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);
        return ToDto(list);
    }

    public async Task<PackingCategoryDto> PutCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid categoryId,
        PutPackingCategoryRequest request,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var cleanName = PackingNames.Clean(request.Name);
        var normName = PackingNames.Normalize(cleanName);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var existing = list.Categories.FirstOrDefault(c => c.Id == categoryId);
        if (existing is not null)
        {
            if (list.Categories.Any(c => c.Id != categoryId && c.NormalizedName == normName))
            {
                throw new ConflictException("A category with that name already exists.");
            }

            existing.Name = cleanName;
            existing.NormalizedName = normName;
            await db.SaveChangesAsync(ct);
            return ToCategoryDto(existing);
        }

        if (await db.PackingCategories.AsNoTracking().AnyAsync(c => c.Id == categoryId, ct))
        {
            throw new NotFoundException("Category not found.");
        }

        var existingByName = list.Categories.FirstOrDefault(c => c.NormalizedName == normName);
        if (existingByName is not null)
        {
            return ToCategoryDto(existingByName);
        }

        if (list.Categories.Count >= MaxCategoriesPerList)
        {
            throw new ValidationException($"A packing list can have at most {MaxCategoriesPerList} categories.");
        }

        var nextSortOrder = list.Categories.Count == 0
            ? 0
            : list.Categories.Max(c => c.SortOrder) + 1;

        var created = new PackingCategory
        {
            Id = categoryId,
            PackingListId = list.Id,
            Name = cleanName,
            NormalizedName = normName,
            SortOrder = nextSortOrder,
            CreatedAt = DateTimeOffset.UtcNow
        };

        db.PackingCategories.Add(created);
        if (!list.Categories.Contains(created))
        {
            list.Categories.Add(created);
        }
        await db.SaveChangesAsync(ct);
        return ToCategoryDto(created);
    }

    public async Task<PackingCategoryDto> PackCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid categoryId,
        PackCategoryRequest request,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var category = list.Categories.FirstOrDefault(c => c.Id == categoryId)
            ?? throw new NotFoundException("Category not found.");

        var now = DateTimeOffset.UtcNow;

        if (request.BagId is { } bagId)
        {
            if (list.Bags.All(b => b.Id != bagId))
            {
                throw new NotFoundException("Bag not found.");
            }

            foreach (var item in category.Items)
            {
                if (item.BagId is null)
                {
                    item.BagId = bagId;
                    item.UpdatedAt = now;
                }
            }
        }
        else
        {
            foreach (var item in category.Items)
            {
                if (item.BagId is not null)
                {
                    item.BagId = null;
                    item.UpdatedAt = now;
                }
            }
        }

        await db.SaveChangesAsync(ct);
        return ToCategoryDto(category);
    }

    public async Task DeleteCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid categoryId,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var category = list.Categories.FirstOrDefault(c => c.Id == categoryId);
        if (category is null)
        {
            return;
        }

        var existingDismissals = new HashSet<string>(
            list.Dismissals.Select(d => d.NormalizedName),
            StringComparer.Ordinal);

        foreach (var item in category.Items)
        {
            var norm = PackingNames.Normalize(item.Name);
            if (norm.Length > 0 && existingDismissals.Add(norm))
            {
                var dismissal = new PackingDismissal
                {
                    PackingListId = list.Id,
                    NormalizedName = norm
                };
                db.PackingDismissals.Add(dismissal);
                if (!list.Dismissals.Contains(dismissal))
                {
                    list.Dismissals.Add(dismissal);
                }
            }
        }

        db.PackingCategories.Remove(category);
        list.Categories.Remove(category);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PackingItemDto> PutItemAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        PutPackingItemRequest request,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var existing = list.Categories
            .SelectMany(c => c.Items)
            .FirstOrDefault(i => i.Id == itemId);
        if (existing is not null)
        {
            return ToItemDto(existing);
        }

        if (await db.PackingItems.AsNoTracking().AnyAsync(i => i.Id == itemId, ct))
        {
            throw new NotFoundException("Item not found.");
        }

        var cleanName = PackingNames.Clean(request.Name);

        var category = list.Categories.FirstOrDefault(c => c.Id == request.CategoryId)
            ?? throw new NotFoundException("Category not found.");

        if (request.BagId is { } bagId && list.Bags.All(b => b.Id != bagId))
        {
            throw new NotFoundException("Bag not found.");
        }

        var totalItems = list.Categories.Sum(c => c.Items.Count);
        if (totalItems >= MaxItemsPerList)
        {
            throw new ValidationException($"A packing list can have at most {MaxItemsPerList} items.");
        }

        var now = DateTimeOffset.UtcNow;
        var ordered = OrderItems(category.Items).ToList();

        var created = new PackingItem
        {
            Id = itemId,
            PackingCategoryId = category.Id,
            Name = cleanName,
            BagId = request.BagId,
            CreatedAt = now,
            UpdatedAt = now
        };

        if (request.InsertAtIndex is { } rawIndex)
        {
            var insertAt = Math.Clamp(rawIndex, 0, ordered.Count);
            ordered.Insert(insertAt, created);
            for (var idx = 0; idx < ordered.Count; idx++)
            {
                ordered[idx].SortOrder = idx;
            }
        }
        else
        {
            created.SortOrder = ordered.Count == 0 ? 0 : ordered[^1].SortOrder + 1;
        }

        db.PackingItems.Add(created);
        if (!category.Items.Contains(created))
        {
            category.Items.Add(created);
        }

        var normName = PackingNames.Normalize(cleanName);
        var dismissal = list.Dismissals.FirstOrDefault(d => d.NormalizedName == normName);
        if (dismissal is not null)
        {
            db.PackingDismissals.Remove(dismissal);
            list.Dismissals.Remove(dismissal);
        }

        await db.SaveChangesAsync(ct);
        return ToItemDto(created);
    }

    public async Task<PackingItemDto> PatchItemAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        PatchPackingItemRequest request,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var item = list.Categories
            .SelectMany(c => c.Items)
            .FirstOrDefault(i => i.Id == itemId)
            ?? throw new NotFoundException("Item not found.");

        if (request.Name is not null)
        {
            item.Name = PackingNames.Clean(request.Name);
        }

        if (request.BagId.IsSpecified)
        {
            if (request.BagId.Value is { } bagId)
            {
                if (list.Bags.All(b => b.Id != bagId))
                {
                    throw new NotFoundException("Bag not found.");
                }

                item.BagId = bagId;
            }
            else
            {
                item.BagId = null;
            }
        }

        item.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        return ToItemDto(item);
    }

    public async Task DeleteItemAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var category = list.Categories.FirstOrDefault(c => c.Items.Any(i => i.Id == itemId));
        var item = category?.Items.FirstOrDefault(i => i.Id == itemId);
        if (category is null || item is null)
        {
            return;
        }

        var norm = PackingNames.Normalize(item.Name);
        if (norm.Length > 0 && list.Dismissals.All(d => d.NormalizedName != norm))
        {
            var dismissal = new PackingDismissal
            {
                PackingListId = list.Id,
                NormalizedName = norm
            };
            db.PackingDismissals.Add(dismissal);
            if (!list.Dismissals.Contains(dismissal))
            {
                list.Dismissals.Add(dismissal);
            }
        }

        db.PackingItems.Remove(item);
        category.Items.Remove(item);
        await db.SaveChangesAsync(ct);
    }

    public async Task<PackingBagDto> PutBagAsync(
        Guid tripId,
        Guid userId,
        Guid bagId,
        PutPackingBagRequest request,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var cleanName = PackingNames.Clean(request.Name);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var existing = list.Bags.FirstOrDefault(b => b.Id == bagId);
        if (existing is not null)
        {
            existing.Name = cleanName;
            await db.SaveChangesAsync(ct);
            return ToBagDto(existing);
        }

        if (await db.PackingBags.AsNoTracking().AnyAsync(b => b.Id == bagId, ct))
        {
            throw new NotFoundException("Bag not found.");
        }

        if (list.Bags.Count >= MaxBagsPerList)
        {
            throw new ValidationException($"A packing list can have at most {MaxBagsPerList} bags.");
        }

        var nextSortOrder = list.Bags.Count == 0
            ? 0
            : list.Bags.Max(b => b.SortOrder) + 1;

        var created = new PackingBag
        {
            Id = bagId,
            PackingListId = list.Id,
            Name = cleanName,
            SortOrder = nextSortOrder
        };

        db.PackingBags.Add(created);
        if (!list.Bags.Contains(created))
        {
            list.Bags.Add(created);
        }
        await db.SaveChangesAsync(ct);
        return ToBagDto(created);
    }

    public async Task DeleteBagAsync(
        Guid tripId,
        Guid userId,
        Guid bagId,
        string defaultBagName = "Suitcase",
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);
        var list = await LoadOrCreateListAsync(tripId, userId, defaultBagName, ct);

        var bag = list.Bags.FirstOrDefault(b => b.Id == bagId);
        if (bag is null)
        {
            return;
        }

        if (list.Bags.Count <= 1)
        {
            throw new ValidationException("A list keeps at least one bag.");
        }

        foreach (var item in list.Categories.SelectMany(c => c.Items))
        {
            if (item.BagId == bagId)
            {
                item.BagId = null;
            }
        }

        var now = DateTimeOffset.UtcNow;
        await db.GroupPackingItems
            .Where(g => g.TripId == tripId && g.BagId == bagId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(g => g.BagId, (Guid?)null)
                .SetProperty(g => g.UpdatedAt, now),
                ct);

        db.PackingBags.Remove(bag);
        list.Bags.Remove(bag);
        await db.SaveChangesAsync(ct);
    }

    internal async Task<PackingList> LoadOrCreateListAsync(
        Guid tripId,
        Guid userId,
        string defaultBagName,
        CancellationToken ct)
    {
        var existing = await QueryTripListAsync(tripId, userId, ct);
        if (existing is not null)
        {
            return existing;
        }

        var now = DateTimeOffset.UtcNow;
        var listId = Guid.NewGuid();
        var bagName = string.IsNullOrWhiteSpace(defaultBagName) ? "Suitcase" : defaultBagName.Trim();

        var created = new PackingList
        {
            Id = listId,
            UserId = userId,
            TripId = tripId,
            CreatedAt = now
        };
        var defaultBag = new PackingBag
        {
            Id = Guid.NewGuid(),
            PackingListId = listId,
            Name = bagName,
            SortOrder = 0
        };
        created.Bags.Add(defaultBag);

        db.PackingLists.Add(created);
        try
        {
            await db.SaveChangesAsync(ct);
            return created;
        }
        catch (DbUpdateException)
        {
            if (db is DbContext efContext)
            {
                efContext.Entry(defaultBag).State = EntityState.Detached;
                efContext.Entry(created).State = EntityState.Detached;
            }

            var raced = await QueryTripListAsync(tripId, userId, ct);
            if (raced is not null)
            {
                return raced;
            }

            throw;
        }
    }

    private Task<PackingList?> QueryTripListAsync(Guid tripId, Guid userId, CancellationToken ct) =>
        db.PackingLists
            .Include(l => l.Bags)
            .Include(l => l.Categories)
                .ThenInclude(c => c.Items)
            .Include(l => l.Dismissals)
            .FirstOrDefaultAsync(l => l.TripId == tripId && l.UserId == userId, ct);

    internal static PackingListDto ToDto(PackingList list)
    {
        var bags = list.Bags
            .OrderBy(b => b.SortOrder)
            .ThenBy(b => b.Id)
            .Select(ToBagDto)
            .ToList();

        var categories = OrderCategories(list.Categories)
            .Select(ToCategoryDto)
            .ToList();

        var totalCount = categories.Sum(c => c.Items.Count);
        var packedCount = categories.Sum(c => c.Items.Count(i => i.BagId is not null));

        return new PackingListDto(list.Id, bags, categories, packedCount, totalCount);
    }

    internal static IOrderedEnumerable<PackingCategory> OrderCategories(IEnumerable<PackingCategory> categories) =>
        categories
            .OrderBy(c => c.SortOrder)
            .ThenBy(c => c.CreatedAt)
            .ThenBy(c => c.Id);

    internal static IOrderedEnumerable<PackingItem> OrderItems(IEnumerable<PackingItem> items) =>
        items
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.CreatedAt)
            .ThenBy(i => i.Id);

    private static PackingBagDto ToBagDto(PackingBag bag) =>
        new(bag.Id, bag.Name, bag.SortOrder);

    private static PackingItemDto ToItemDto(PackingItem item) =>
        new(item.Id, item.PackingCategoryId, item.Name, item.BagId, item.SortOrder);

    private static PackingCategoryDto ToCategoryDto(PackingCategory category) =>
        new(
            category.Id,
            category.Name,
            category.SortOrder,
            OrderItems(category.Items).Select(ToItemDto).ToList());
}
