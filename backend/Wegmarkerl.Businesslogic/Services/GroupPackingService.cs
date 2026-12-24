using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Wegmarkerl.Businesslogic.Helpers;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Services;

public sealed class GroupPackingService(IWegmarkerlDbContext db, ITripAuthorizationService auth)
{
    public const int MaxNameLength = PackingNames.MaxNameLength;
    public const int MaxCategoriesPerTrip = 40;
    public const int MaxItemsPerTrip = 400;
    private const int MaxConcurrencyAttempts = 3;
    private const int MaxShareRetryAttempts = 5;

    private sealed record GroupPackingCategoryRow(
        Guid Id,
        Guid TripId,
        string Name,
        string NormalizedName,
        int SortOrder,
        Guid? CreatedByUserId,
        DateTimeOffset CreatedAt);

    private sealed record GroupPackingItemRow(
        Guid Id,
        Guid TripId,
        Guid CategoryId,
        string Name,
        Guid? BroughtByUserId,
        string? BroughtByDisplayName,
        Guid? BagId,
        int SortOrder,
        Guid? CreatedByUserId,
        DateTimeOffset CreatedAt);

    public async Task<GroupPackingCardDto> GetAsync(
        Guid tripId,
        Guid userId,
        CancellationToken ct = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);

        var categories = await db.GroupPackingCategories
            .AsNoTracking()
            .Where(c => c.TripId == tripId)
            .OrderBy(c => c.SortOrder)
            .Select(c => new GroupPackingCategoryRow(
                c.Id,
                c.TripId,
                c.Name,
                c.NormalizedName,
                c.SortOrder,
                c.CreatedByUserId,
                c.CreatedAt))
            .ToListAsync(ct);

        var items = await db.GroupPackingItems
            .AsNoTracking()
            .Where(i => i.TripId == tripId)
            .OrderBy(i => i.SortOrder)
            .Select(i => new GroupPackingItemRow(
                i.Id,
                i.TripId,
                i.GroupPackingCategoryId,
                i.Name,
                i.BroughtByUserId,
                i.BroughtByUser != null ? i.BroughtByUser.DisplayName : null,
                i.BagId,
                i.SortOrder,
                i.CreatedByUserId,
                i.CreatedAt))
            .ToListAsync(ct);

        var memberCount = await db.TripMembers
            .AsNoTracking()
            .CountAsync(m => m.TripId == tripId, ct);

        var itemsByCategory = items
            .GroupBy(i => i.CategoryId)
            .ToDictionary(g => g.Key, g => OrderRows(g).ToList());

        var categoryDtos = OrderCategoryRows(categories)
            .Select(c =>
            {
                var catItems = itemsByCategory.TryGetValue(c.Id, out var list) ? list : [];
                return ToCategoryDto(c, catItems, userId, role);
            })
            .ToList();

        var unclaimedCount = categoryDtos.Sum(c => c.UnclaimedCount);
        return new GroupPackingCardDto(categoryDtos, unclaimedCount, memberCount);
    }

    public async Task<GroupPackingCategoryDto> PutCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid categoryId,
        PutGroupPackingCategoryRequest request,
        CancellationToken ct = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);
        if (categoryId == Guid.Empty)
        {
            throw new ValidationException("Invalid category id.");
        }

        var cleanName = CleanName(request.Name);
        var normName = PackingNames.Normalize(cleanName);

        for (var attempt = 0; attempt < MaxConcurrencyAttempts; attempt++)
        {
            var existing = await db.GroupPackingCategories
                .FirstOrDefaultAsync(c => c.Id == categoryId, ct);

            if (existing is not null)
            {
                if (existing.TripId != tripId)
                {
                    throw new NotFoundException("Category not found.");
                }

                if (!string.Equals(existing.Name, cleanName, StringComparison.Ordinal)
                    && !CanManage(existing.CreatedByUserId, null, userId, role))
                {
                    throw new ForbiddenException("You do not have permission to rename this shared category.");
                }

                var duplicateExists = await db.GroupPackingCategories
                    .AsNoTracking()
                    .AnyAsync(c => c.TripId == tripId && c.Id != categoryId && c.NormalizedName == normName, ct);
                if (duplicateExists)
                {
                    throw new ConflictException("A shared category with that name already exists.");
                }

                existing.Name = cleanName;
                existing.NormalizedName = normName;

                try
                {
                    await db.SaveChangesAsync(ct);
                    var existingItems = await FindCategoryItemRowsAsync(tripId, existing.Id, ct);
                    return ToCategoryDto(existing, existingItems, userId, role);
                }
                catch (DbUpdateConcurrencyException)
                {
                    db.Entry(existing).State = EntityState.Detached;
                    role = await auth.EnsureCanReadAsync(tripId, userId, ct);

                    if (!await db.GroupPackingCategories.AsNoTracking().AnyAsync(c => c.Id == categoryId && c.TripId == tripId, ct))
                    {
                        throw new NotFoundException("Category not found.");
                    }

                    if (attempt == MaxConcurrencyAttempts - 1)
                    {
                        throw new ConflictException("The category was modified concurrently. Please try again.");
                    }

                    continue;
                }
                catch (DbUpdateException)
                {
                    db.Entry(existing).State = EntityState.Detached;
                    role = await auth.EnsureCanReadAsync(tripId, userId, ct);

                    var racedConflict = await db.GroupPackingCategories
                        .AsNoTracking()
                        .AnyAsync(c => c.TripId == tripId && c.Id != categoryId && c.NormalizedName == normName, ct);
                    if (racedConflict)
                    {
                        throw new ConflictException("A shared category with that name already exists.");
                    }

                    if (attempt == MaxConcurrencyAttempts - 1)
                    {
                        throw;
                    }

                    continue;
                }
            }

            var existingByName = await FindCategoryRowByNameAsync(tripId, normName, ct);
            if (existingByName is not null)
            {
                var matchedItems = await FindCategoryItemRowsAsync(tripId, existingByName.Id, ct);
                return ToCategoryDto(existingByName, matchedItems, userId, role);
            }

            var sortOrders = await db.GroupPackingCategories
                .AsNoTracking()
                .Where(c => c.TripId == tripId)
                .Select(c => c.SortOrder)
                .ToListAsync(ct);

            if (sortOrders.Count >= MaxCategoriesPerTrip)
            {
                throw new ValidationException($"A trip can have at most {MaxCategoriesPerTrip} shared packing categories.");
            }

            var nextSortOrder = sortOrders.Count == 0 ? 0 : sortOrders.Max() + 1;
            var created = new GroupPackingCategory
            {
                Id = categoryId,
                TripId = tripId,
                Name = cleanName,
                NormalizedName = normName,
                SortOrder = nextSortOrder,
                CreatedByUserId = userId,
                CreatedAt = DateTimeOffset.UtcNow
            };

            db.GroupPackingCategories.Add(created);
            try
            {
                await db.SaveChangesAsync(ct);
                return ToCategoryDto(created, [], userId, role);
            }
            catch (DbUpdateException)
            {
                db.Entry(created).State = EntityState.Detached;
                role = await auth.EnsureCanReadAsync(tripId, userId, ct);

                var racedById = await FindCategoryRowByIdAsync(categoryId, ct);
                if (racedById is not null)
                {
                    if (racedById.TripId != tripId)
                    {
                        throw new NotFoundException("Category not found.");
                    }

                    var racedItems = await FindCategoryItemRowsAsync(tripId, racedById.Id, ct);
                    return ToCategoryDto(racedById, racedItems, userId, role);
                }

                var racedByName = await FindCategoryRowByNameAsync(tripId, normName, ct);
                if (racedByName is not null)
                {
                    var racedItems = await FindCategoryItemRowsAsync(tripId, racedByName.Id, ct);
                    return ToCategoryDto(racedByName, racedItems, userId, role);
                }

                if (attempt == MaxConcurrencyAttempts - 1)
                {
                    throw;
                }
            }
        }

        throw new ConflictException("The category could not be saved due to concurrent modifications.");
    }

    public async Task DeleteCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid categoryId,
        CancellationToken ct = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);

        var category = await db.GroupPackingCategories
            .FirstOrDefaultAsync(c => c.Id == categoryId && c.TripId == tripId, ct);
        if (category is null)
        {
            return;
        }

        var canDelete = category.CreatedByUserId == userId
            || role is TripRole.Owner or TripRole.Editor;
        if (!canDelete)
        {
            throw new ForbiddenException("You do not have permission to delete this shared category.");
        }

        db.GroupPackingCategories.Remove(category);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.Entry(category).State = EntityState.Detached;
        }
    }

    public async Task<GroupPackingItemDto> PutItemAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        PutGroupPackingItemRequest request,
        CancellationToken ct = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);
        if (itemId == Guid.Empty)
        {
            throw new ValidationException("Invalid item id.");
        }

        if (request.CategoryId == Guid.Empty)
        {
            throw new ValidationException("Invalid category id.");
        }

        var cleanName = CleanName(request.Name);

        for (var attempt = 0; attempt < MaxConcurrencyAttempts; attempt++)
        {
            var existing = await FindItemRowAsync(itemId, ct);
            if (existing is not null)
            {
                if (existing.TripId != tripId)
                {
                    throw new NotFoundException("Item not found.");
                }

                return ToDto(existing, userId, role);
            }

            var categoryExists = await db.GroupPackingCategories
                .AsNoTracking()
                .AnyAsync(c => c.Id == request.CategoryId && c.TripId == tripId, ct);
            if (!categoryExists)
            {
                throw new NotFoundException("Category not found.");
            }

            var totalTripItems = await db.GroupPackingItems
                .CountAsync(i => i.TripId == tripId, ct);
            if (totalTripItems >= MaxItemsPerTrip)
            {
                throw new ValidationException($"A trip can have at most {MaxItemsPerTrip} shared packing items.");
            }

            var categoryItems = await db.GroupPackingItems
                .Where(i => i.TripId == tripId && i.GroupPackingCategoryId == request.CategoryId)
                .OrderBy(i => i.SortOrder)
                .ToListAsync(ct);

            var ordered = OrderEntities(categoryItems).ToList();
            var now = DateTimeOffset.UtcNow;

            var created = new GroupPackingItem
            {
                Id = itemId,
                TripId = tripId,
                GroupPackingCategoryId = request.CategoryId,
                Name = cleanName,
                CreatedByUserId = userId,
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

            db.GroupPackingItems.Add(created);
            try
            {
                await db.SaveChangesAsync(ct);
                return ToDto(created, userId, role, null);
            }
            catch (DbUpdateException)
            {
                db.Entry(created).State = EntityState.Detached;
                foreach (var item in categoryItems)
                {
                    db.Entry(item).State = EntityState.Detached;
                }

                role = await auth.EnsureCanReadAsync(tripId, userId, ct);

                var raced = await FindItemRowAsync(itemId, ct);
                if (raced is not null)
                {
                    if (raced.TripId != tripId)
                    {
                        throw new NotFoundException("Item not found.");
                    }

                    return ToDto(raced, userId, role);
                }

                var stillHasCategory = await db.GroupPackingCategories
                    .AsNoTracking()
                    .AnyAsync(c => c.Id == request.CategoryId && c.TripId == tripId, ct);
                if (!stillHasCategory)
                {
                    throw new NotFoundException("Category not found.");
                }

                if (attempt == MaxConcurrencyAttempts - 1)
                {
                    throw;
                }
            }
        }

        throw new ConflictException("The item could not be created due to concurrent modifications.");
    }

    public async Task<GroupPackingItemDto> PatchItemAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        PatchGroupPackingItemRequest request,
        CancellationToken ct = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);
        var cleanName = request.Name is not null ? CleanName(request.Name) : null;

        var claim = request.BroughtByMe.IsSpecified && request.BroughtByMe.Value;
        var handBack = request.BroughtByMe.IsSpecified && !request.BroughtByMe.Value;
        var bagSpecified = request.BagId.IsSpecified;
        var requestedBagId = request.BagId.Value;

        if (handBack && bagSpecified && requestedBagId is not null)
        {
            var existing = await FindItemRowAsync(tripId, itemId, ct)
                ?? throw new NotFoundException("Item not found.");
            if (existing.BroughtByUserId is not null && existing.BroughtByUserId != userId)
            {
                throw new ForbiddenException("Only the member bringing this item can hand it back.");
            }

            throw new ForbiddenException("Only the member bringing this item can pack or unpack it.");
        }

        if (cleanName is not null)
        {
            var current = await FindItemRowAsync(tripId, itemId, ct)
                ?? throw new NotFoundException("Item not found.");
            if (string.Equals(current.Name, cleanName, StringComparison.Ordinal))
            {
                cleanName = null;
            }
            else if (!CanManage(current.CreatedByUserId, current.BroughtByUserId, userId, role))
            {
                throw new ForbiddenException("You do not have permission to rename this group item.");
            }
        }

        for (var attempt = 0; attempt < MaxConcurrencyAttempts; attempt++)
        {
            var now = DateTimeOffset.UtcNow;
            int updated;
            try
            {
                updated = await ExecutePatchUpdateAsync(
                    tripId,
                    userId,
                    role,
                    itemId,
                    cleanName,
                    claim,
                    handBack,
                    bagSpecified,
                    requestedBagId,
                    now,
                    ct);
            }
            catch (Exception ex) when (ex is DbUpdateException or DbException)
            {
                await auth.EnsureCanReadAsync(tripId, userId, ct);

                _ = await FindItemRowAsync(tripId, itemId, ct)
                    ?? throw new NotFoundException("Item not found.");

                if (bagSpecified && requestedBagId is { } targetBagId
                    && !await OwnsBagAsync(tripId, userId, targetBagId, ct))
                {
                    throw new NotFoundException("Bag not found.");
                }

                if (IsRetryableConcurrencyException(ex))
                {
                    if (attempt == MaxConcurrencyAttempts - 1)
                    {
                        throw new ConflictException("The item was modified concurrently. Please try again.");
                    }

                    await Task.Delay(Random.Shared.Next(10, 40), ct);
                    continue;
                }

                throw;
            }

            if (updated > 0)
            {
                var refreshed = await FindItemRowAsync(tripId, itemId, ct)
                    ?? throw new NotFoundException("Item not found.");
                return ToDto(refreshed, userId, role);
            }

            role = await DiagnosePatchZeroRowsAsync(
                tripId,
                userId,
                itemId,
                cleanName is not null,
                claim,
                handBack,
                bagSpecified,
                requestedBagId,
                ct);
        }

        throw new ConflictException("The item was modified concurrently. Please try again.");
    }

    public async Task DeleteItemAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        CancellationToken ct = default)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);

        var item = await db.GroupPackingItems
            .FirstOrDefaultAsync(i => i.Id == itemId && i.TripId == tripId, ct);
        if (item is null)
        {
            return;
        }

        var canDelete = item.CreatedByUserId == userId
            || item.BroughtByUserId == userId
            || role is TripRole.Owner or TripRole.Editor;
        if (!canDelete)
        {
            throw new ForbiddenException("You do not have permission to delete this group item.");
        }

        db.GroupPackingItems.Remove(item);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.Entry(item).State = EntityState.Detached;
        }
    }

    public async Task<PackingShareToggleResponse> SharePersonalCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid personalCategoryId,
        string defaultBagName,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);

        PackingList? list = null;
        for (var attempt = 0; attempt < MaxShareRetryAttempts; attempt++)
        {
            IDbContextTransaction? tx = null;
            try
            {
                tx = await db.BeginSerializableTransactionAsync(ct);

                await auth.EnsureCanReadAsync(tripId, userId, ct);

                list = await QueryTripPackingListAsync(tripId, userId, ct)
                    ?? throw new NotFoundException("Category not found.");

                var personalCategory = list.Categories.FirstOrDefault(c => c.Id == personalCategoryId)
                    ?? throw new NotFoundException("Category not found.");

                var existingGroupCategories = await db.GroupPackingCategories
                    .Where(c => c.TripId == tripId)
                    .ToListAsync(ct);

                var now = DateTimeOffset.UtcNow;
                var targetGroupCategory = existingGroupCategories
                    .FirstOrDefault(c => c.NormalizedName == personalCategory.NormalizedName);
                var targetExisted = targetGroupCategory is not null;

                if (targetGroupCategory is null)
                {
                    if (existingGroupCategories.Count >= MaxCategoriesPerTrip)
                    {
                        throw new ValidationException($"A trip can have at most {MaxCategoriesPerTrip} shared packing categories.");
                    }

                    var idCollides = await db.GroupPackingCategories
                        .AsNoTracking()
                        .AnyAsync(c => c.Id == personalCategory.Id, ct);
                    var groupCategoryId = idCollides ? Guid.NewGuid() : personalCategory.Id;
                    var nextCatSortOrder = existingGroupCategories.Count == 0
                        ? 0
                        : existingGroupCategories.Max(c => c.SortOrder) + 1;

                    targetGroupCategory = new GroupPackingCategory
                    {
                        Id = groupCategoryId,
                        TripId = tripId,
                        Name = personalCategory.Name,
                        NormalizedName = personalCategory.NormalizedName,
                        SortOrder = nextCatSortOrder,
                        CreatedByUserId = userId,
                        CreatedAt = now
                    };
                    db.GroupPackingCategories.Add(targetGroupCategory);
                }

                var currentSharedItemCount = await db.GroupPackingItems
                    .CountAsync(i => i.TripId == tripId, ct);
                if (currentSharedItemCount + personalCategory.Items.Count > MaxItemsPerTrip)
                {
                    throw new ValidationException($"A trip can have at most {MaxItemsPerTrip} shared packing items.");
                }

                var nextItemSortOrder = 0;
                if (targetExisted)
                {
                    var maxSort = await db.GroupPackingItems
                        .Where(i => i.GroupPackingCategoryId == targetGroupCategory.Id)
                        .Select(i => (int?)i.SortOrder)
                        .MaxAsync(ct);
                    nextItemSortOrder = maxSort.HasValue ? maxSort.Value + 1 : 0;
                }

                var validBagIds = list.Bags.Select(b => b.Id).ToHashSet();
                var orderedItems = PackingListService.OrderItems(personalCategory.Items).ToList();
                var candidateItemIds = orderedItems.Select(i => i.Id).ToList();
                var collidingItemIds = candidateItemIds.Count == 0
                    ? new HashSet<Guid>()
                    : (await db.GroupPackingItems
                        .AsNoTracking()
                        .Where(i => candidateItemIds.Contains(i.Id))
                        .Select(i => i.Id)
                        .ToListAsync(ct)).ToHashSet();

                foreach (var item in orderedItems)
                {
                    var bagId = item.BagId is { } bId && validBagIds.Contains(bId) ? (Guid?)bId : null;
                    var broughtByUserId = bagId.HasValue ? (Guid?)userId : null;

                    var groupItem = new GroupPackingItem
                    {
                        Id = collidingItemIds.Contains(item.Id) ? Guid.NewGuid() : item.Id,
                        TripId = tripId,
                        GroupPackingCategoryId = targetGroupCategory.Id,
                        Name = item.Name,
                        BroughtByUserId = broughtByUserId,
                        BagId = bagId,
                        SortOrder = nextItemSortOrder++,
                        CreatedByUserId = userId,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    db.GroupPackingItems.Add(groupItem);
                }

                // Remove the personal category without writing dismissals.
                db.PackingCategories.Remove(personalCategory);
                list.Categories.Remove(personalCategory);

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                break;
            }
            catch (Exception ex) when (IsRetryableConcurrencyException(ex))
            {
                await RollbackQuietlyAsync(tx);
                db.ClearChangeTracker();

                if (attempt == MaxShareRetryAttempts - 1)
                {
                    throw new ConflictException("The category could not be shared due to concurrent modifications. Please try again.");
                }

                await Task.Delay(Random.Shared.Next(10, 40), ct);
            }
            finally
            {
                if (tx is not null)
                {
                    await tx.DisposeAsync();
                }
            }
        }

        var updatedList = PackingListService.ToDto(list!);
        var updatedGroup = await GetAsync(tripId, userId, ct);
        return new PackingShareToggleResponse(updatedList, updatedGroup);
    }

    public async Task<PackingShareToggleResponse> UnshareGroupCategoryAsync(
        Guid tripId,
        Guid userId,
        Guid groupCategoryId,
        string defaultBagName,
        CancellationToken ct = default)
    {
        await auth.EnsureCanReadAsync(tripId, userId, ct);

        PackingList? list = null;
        for (var attempt = 0; attempt < MaxShareRetryAttempts; attempt++)
        {
            IDbContextTransaction? tx = null;
            try
            {
                tx = await db.BeginSerializableTransactionAsync(ct);

                var role = await auth.EnsureCanReadAsync(tripId, userId, ct);

                var groupCategory = await db.GroupPackingCategories
                    .Include(c => c.Items)
                    .FirstOrDefaultAsync(c => c.Id == groupCategoryId && c.TripId == tripId, ct)
                    ?? throw new NotFoundException("Category not found.");

                var canUnshare = groupCategory.CreatedByUserId == userId
                    || role is TripRole.Owner or TripRole.Editor;
                if (!canUnshare)
                {
                    throw new ForbiddenException("You do not have permission to make this shared category personal.");
                }

                if (groupCategory.Items.Any(i => i.BroughtByUserId is not null && i.BroughtByUserId != userId))
                {
                    throw new ConflictException("Another member is bringing items in this category. Ask them to hand them back first.");
                }

                var now = DateTimeOffset.UtcNow;
                list = await QueryTripPackingListAsync(tripId, userId, ct)
                    ?? CreateDefaultPersonalList(tripId, userId, defaultBagName, now);

                var targetPersonalCategory = list.Categories
                    .FirstOrDefault(c => c.NormalizedName == groupCategory.NormalizedName);

                if (targetPersonalCategory is null)
                {
                    if (list.Categories.Count >= PackingListService.MaxCategoriesPerList)
                    {
                        throw new ValidationException($"A packing list can have at most {PackingListService.MaxCategoriesPerList} categories.");
                    }

                    var idCollides = await db.PackingCategories
                        .AsNoTracking()
                        .AnyAsync(c => c.Id == groupCategory.Id, ct);
                    var personalCategoryId = idCollides ? Guid.NewGuid() : groupCategory.Id;
                    var nextCatSortOrder = list.Categories.Count == 0
                        ? 0
                        : list.Categories.Max(c => c.SortOrder) + 1;

                    targetPersonalCategory = new PackingCategory
                    {
                        Id = personalCategoryId,
                        PackingListId = list.Id,
                        Name = groupCategory.Name,
                        NormalizedName = groupCategory.NormalizedName,
                        SortOrder = nextCatSortOrder,
                        CreatedAt = now
                    };
                    db.PackingCategories.Add(targetPersonalCategory);
                    if (!list.Categories.Contains(targetPersonalCategory))
                    {
                        list.Categories.Add(targetPersonalCategory);
                    }
                }

                var currentPersonalItemCount = list.Categories.Sum(c => c.Items.Count);
                if (currentPersonalItemCount + groupCategory.Items.Count > PackingListService.MaxItemsPerList)
                {
                    throw new ValidationException($"A packing list can have at most {PackingListService.MaxItemsPerList} items.");
                }

                var validBagIds = list.Bags.Select(b => b.Id).ToHashSet();
                var orderedItems = OrderEntities(groupCategory.Items).ToList();
                var candidateItemIds = orderedItems.Select(i => i.Id).ToList();
                var collidingItemIds = candidateItemIds.Count == 0
                    ? new HashSet<Guid>()
                    : (await db.PackingItems
                        .AsNoTracking()
                        .Where(i => candidateItemIds.Contains(i.Id))
                        .Select(i => i.Id)
                        .ToListAsync(ct)).ToHashSet();

                var nextItemSortOrder = targetPersonalCategory.Items.Count == 0
                    ? 0
                    : targetPersonalCategory.Items.Max(i => i.SortOrder) + 1;

                var dismissalsByNorm = list.Dismissals
                    .ToDictionary(d => d.NormalizedName, StringComparer.Ordinal);

                foreach (var item in orderedItems)
                {
                    var bagId = item.BroughtByUserId == userId && item.BagId is { } bId && validBagIds.Contains(bId)
                        ? (Guid?)bId
                        : null;

                    var personalItem = new PackingItem
                    {
                        Id = collidingItemIds.Contains(item.Id) ? Guid.NewGuid() : item.Id,
                        PackingCategoryId = targetPersonalCategory.Id,
                        Name = item.Name,
                        BagId = bagId,
                        SortOrder = nextItemSortOrder++,
                        CreatedAt = now,
                        UpdatedAt = now
                    };

                    db.PackingItems.Add(personalItem);
                    if (!targetPersonalCategory.Items.Contains(personalItem))
                    {
                        targetPersonalCategory.Items.Add(personalItem);
                    }

                    var normName = PackingNames.Normalize(item.Name);
                    if (dismissalsByNorm.Remove(normName, out var dismissal))
                    {
                        db.PackingDismissals.Remove(dismissal);
                        list.Dismissals.Remove(dismissal);
                    }
                }

                db.GroupPackingItems.RemoveRange(groupCategory.Items);
                db.GroupPackingCategories.Remove(groupCategory);

                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                break;
            }
            catch (Exception ex) when (IsRetryableConcurrencyException(ex))
            {
                await RollbackQuietlyAsync(tx);
                db.ClearChangeTracker();

                if (attempt == MaxShareRetryAttempts - 1)
                {
                    throw new ConflictException("The category could not be made personal due to concurrent modifications. Please try again.");
                }

                await Task.Delay(Random.Shared.Next(10, 40), ct);
            }
            finally
            {
                if (tx is not null)
                {
                    await tx.DisposeAsync();
                }
            }
        }

        var updatedList = PackingListService.ToDto(list!);
        var updatedGroup = await GetAsync(tripId, userId, ct);
        return new PackingShareToggleResponse(updatedList, updatedGroup);
    }

    private static async Task RollbackQuietlyAsync(IDbContextTransaction? tx)
    {
        if (tx is null)
        {
            return;
        }

        try
        {
            await tx.RollbackAsync(CancellationToken.None);
        }
        catch (Exception ex) when (ex is DbException or InvalidOperationException)
        {
            // The transaction may already have been aborted or rolled back by the database.
        }
    }

    internal static bool IsRetryableConcurrencyException(Exception ex)
    {
        if (ex is DbUpdateConcurrencyException)
        {
            return true;
        }

        // Npgsql wraps transient failures of a query or save in an InvalidOperationException.
        if (ex is InvalidOperationException { InnerException: (DbUpdateException or DbException) and var cause })
        {
            ex = cause;
        }

        if (ex is not DbUpdateException and not DbException)
        {
            return false;
        }

        for (var current = ex; current is not null; current = current.InnerException)
        {
            if (current is DbUpdateConcurrencyException)
            {
                return true;
            }

            if (current is DbException dbEx)
            {
                // PostgreSQL SQLSTATE codes:
                // 40001 = serialization_failure, 40P01 = deadlock_detected,
                // 23505 = unique_violation, 23503 = foreign_key_violation.
                if (dbEx.SqlState is "40001" or "40P01" or "23505" or "23503")
                {
                    return true;
                }

                // Generic/SQLite busy (5) or locked (6) error codes.
                if (dbEx.ErrorCode is 5 or 6)
                {
                    return true;
                }

                var sqliteErrorCode = TryGetIntProperty(dbEx, "SqliteErrorCode");
                if (sqliteErrorCode is 5 or 6)
                {
                    return true;
                }

                if (sqliteErrorCode == 19)
                {
                    var extended = TryGetIntProperty(dbEx, "SqliteExtendedErrorCode");
                    // SQLITE_CONSTRAINT_UNIQUE (2067), PRIMARYKEY (1555), FOREIGNKEY (787), or unspecified (19/null).
                    if (extended is null or 19 or 2067 or 1555 or 787)
                    {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    private static int? TryGetIntProperty(object target, string propertyName) =>
        target.GetType().GetProperty(propertyName)?.GetValue(target) as int?;

    private PackingList CreateDefaultPersonalList(
        Guid tripId,
        Guid userId,
        string defaultBagName,
        DateTimeOffset now)
    {
        var listId = Guid.NewGuid();
        var bagName = string.IsNullOrWhiteSpace(defaultBagName) ? "Suitcase" : defaultBagName.Trim();

        var created = new PackingList
        {
            Id = listId,
            UserId = userId,
            TripId = tripId,
            CreatedAt = now
        };
        created.Bags.Add(new PackingBag
        {
            Id = Guid.NewGuid(),
            PackingListId = listId,
            Name = bagName,
            SortOrder = 0
        });

        db.PackingLists.Add(created);
        return created;
    }

    private Task<PackingList?> QueryTripPackingListAsync(Guid tripId, Guid userId, CancellationToken ct) =>
        db.PackingLists
            .Include(l => l.Bags)
            .Include(l => l.Categories)
                .ThenInclude(c => c.Items)
            .Include(l => l.Dismissals)
            .FirstOrDefaultAsync(l => l.TripId == tripId && l.UserId == userId, ct);

    private async Task<int> ExecutePatchUpdateAsync(
        Guid tripId,
        Guid userId,
        TripRole role,
        Guid itemId,
        string? cleanName,
        bool claim,
        bool handBack,
        bool bagSpecified,
        Guid? requestedBagId,
        DateTimeOffset now,
        CancellationToken ct)
    {
        var baseQuery = db.GroupPackingItems
            .Where(i => i.Id == itemId
                && i.TripId == tripId
                && db.TripMembers.Any(m => m.TripId == tripId && m.UserId == userId));

        if (cleanName is not null && role is not (TripRole.Owner or TripRole.Editor))
        {
            // Renaming follows the delete rule: only the creator or the current bringer
            // (or an Editor/Owner) may rename an item other members can see.
            baseQuery = baseQuery.Where(i => i.CreatedByUserId == userId || i.BroughtByUserId == userId);
        }

        if (handBack)
        {
            return await baseQuery
                .Where(i => i.BroughtByUserId == null || i.BroughtByUserId == userId)
                .ExecuteUpdateAsync(s =>
                {
                    s.SetProperty(i => i.BroughtByUserId, (Guid?)null);
                    s.SetProperty(i => i.BagId, (Guid?)null);
                    s.SetProperty(i => i.UpdatedAt, now);
                    if (cleanName is not null)
                    {
                        s.SetProperty(i => i.Name, cleanName);
                    }
                }, ct);
        }

        if (claim)
        {
            if (bagSpecified)
            {
                var claimBagQuery = baseQuery
                    .Where(i => i.BroughtByUserId == null || i.BroughtByUserId == userId);

                if (requestedBagId is { } targetBagId)
                {
                    claimBagQuery = claimBagQuery.Where(i =>
                        db.PackingBags.Any(b => b.Id == targetBagId
                            && b.List != null
                            && b.List.TripId == tripId
                            && b.List.UserId == userId));
                }

                return await claimBagQuery.ExecuteUpdateAsync(s =>
                {
                    s.SetProperty(i => i.BroughtByUserId, userId);
                    s.SetProperty(i => i.BagId, requestedBagId);
                    s.SetProperty(i => i.UpdatedAt, now);
                    if (cleanName is not null)
                    {
                        s.SetProperty(i => i.Name, cleanName);
                    }
                }, ct);
            }

            // Transitioning from unclaimed always clears any stale BagId.
            var claimedFromUnclaimed = await baseQuery
                .Where(i => i.BroughtByUserId == null)
                .ExecuteUpdateAsync(s =>
                {
                    s.SetProperty(i => i.BroughtByUserId, userId);
                    s.SetProperty(i => i.BagId, (Guid?)null);
                    s.SetProperty(i => i.UpdatedAt, now);
                    if (cleanName is not null)
                    {
                        s.SetProperty(i => i.Name, cleanName);
                    }
                }, ct);

            if (claimedFromUnclaimed > 0)
            {
                return claimedFromUnclaimed;
            }

            // Idempotent re-claim by the existing bringer preserves their current BagId.
            return await baseQuery
                .Where(i => i.BroughtByUserId == userId)
                .ExecuteUpdateAsync(s =>
                {
                    s.SetProperty(i => i.UpdatedAt, now);
                    if (cleanName is not null)
                    {
                        s.SetProperty(i => i.Name, cleanName);
                    }
                }, ct);
        }

        if (bagSpecified)
        {
            var packQuery = baseQuery.Where(i => i.BroughtByUserId == userId);
            if (requestedBagId is { } targetBagId)
            {
                packQuery = packQuery.Where(i =>
                    db.PackingBags.Any(b => b.Id == targetBagId
                        && b.List != null
                        && b.List.TripId == tripId
                        && b.List.UserId == userId));
            }

            return await packQuery.ExecuteUpdateAsync(s =>
            {
                s.SetProperty(i => i.BagId, requestedBagId);
                s.SetProperty(i => i.UpdatedAt, now);
                if (cleanName is not null)
                {
                    s.SetProperty(i => i.Name, cleanName);
                }
            }, ct);
        }

        return await baseQuery.ExecuteUpdateAsync(s =>
        {
            s.SetProperty(i => i.UpdatedAt, now);
            if (cleanName is not null)
            {
                s.SetProperty(i => i.Name, cleanName);
            }
        }, ct);
    }

    private async Task<TripRole> DiagnosePatchZeroRowsAsync(
        Guid tripId,
        Guid userId,
        Guid itemId,
        bool rename,
        bool claim,
        bool handBack,
        bool bagSpecified,
        Guid? requestedBagId,
        CancellationToken ct)
    {
        var role = await auth.EnsureCanReadAsync(tripId, userId, ct);

        var current = await FindItemRowAsync(tripId, itemId, ct)
            ?? throw new NotFoundException("Item not found.");

        if (rename && !CanManage(current.CreatedByUserId, current.BroughtByUserId, userId, role))
        {
            throw new ForbiddenException("You do not have permission to rename this group item.");
        }

        if (claim && current.BroughtByUserId is not null && current.BroughtByUserId != userId)
        {
            throw new ConflictException("This item is already being brought by another member.");
        }

        if (handBack && current.BroughtByUserId is not null && current.BroughtByUserId != userId)
        {
            throw new ForbiddenException("Only the member bringing this item can hand it back.");
        }

        if (!claim && !handBack && bagSpecified && current.BroughtByUserId != userId)
        {
            throw new ForbiddenException("Only the member bringing this item can pack or unpack it.");
        }

        if (bagSpecified && requestedBagId is { } targetBagId
            && !await OwnsBagAsync(tripId, userId, targetBagId, ct))
        {
            throw new NotFoundException("Bag not found.");
        }

        return role;
    }

    /// <summary>
    /// Shared rule for destructive or name-changing operations on group packing rows:
    /// the creator, the current bringer (items only), or an Editor/Owner.
    /// </summary>
    private static bool CanManage(Guid? createdByUserId, Guid? broughtByUserId, Guid userId, TripRole role) =>
        createdByUserId == userId
        || (broughtByUserId is not null && broughtByUserId == userId)
        || role is TripRole.Owner or TripRole.Editor;

    private Task<bool> OwnsBagAsync(Guid tripId, Guid userId, Guid bagId, CancellationToken ct) =>
        db.PackingBags
            .AsNoTracking()
            .AnyAsync(
                b => b.Id == bagId
                    && b.List != null
                    && b.List.TripId == tripId
                    && b.List.UserId == userId,
                ct);

    private Task<GroupPackingCategoryRow?> FindCategoryRowByIdAsync(Guid categoryId, CancellationToken ct) =>
        db.GroupPackingCategories
            .AsNoTracking()
            .Where(c => c.Id == categoryId)
            .Select(c => new GroupPackingCategoryRow(
                c.Id,
                c.TripId,
                c.Name,
                c.NormalizedName,
                c.SortOrder,
                c.CreatedByUserId,
                c.CreatedAt))
            .FirstOrDefaultAsync(ct);

    private Task<GroupPackingCategoryRow?> FindCategoryRowByNameAsync(Guid tripId, string normalizedName, CancellationToken ct) =>
        db.GroupPackingCategories
            .AsNoTracking()
            .Where(c => c.TripId == tripId && c.NormalizedName == normalizedName)
            .Select(c => new GroupPackingCategoryRow(
                c.Id,
                c.TripId,
                c.Name,
                c.NormalizedName,
                c.SortOrder,
                c.CreatedByUserId,
                c.CreatedAt))
            .FirstOrDefaultAsync(ct);

    private async Task<List<GroupPackingItemRow>> FindCategoryItemRowsAsync(
        Guid tripId,
        Guid categoryId,
        CancellationToken ct)
    {
        var items = await db.GroupPackingItems
            .AsNoTracking()
            .Where(i => i.TripId == tripId && i.GroupPackingCategoryId == categoryId)
            .OrderBy(i => i.SortOrder)
            .Select(i => new GroupPackingItemRow(
                i.Id,
                i.TripId,
                i.GroupPackingCategoryId,
                i.Name,
                i.BroughtByUserId,
                i.BroughtByUser != null ? i.BroughtByUser.DisplayName : null,
                i.BagId,
                i.SortOrder,
                i.CreatedByUserId,
                i.CreatedAt))
            .ToListAsync(ct);

        return OrderRows(items).ToList();
    }

    private Task<GroupPackingItemRow?> FindItemRowAsync(Guid itemId, CancellationToken ct) =>
        db.GroupPackingItems
            .AsNoTracking()
            .Where(i => i.Id == itemId)
            .Select(i => new GroupPackingItemRow(
                i.Id,
                i.TripId,
                i.GroupPackingCategoryId,
                i.Name,
                i.BroughtByUserId,
                i.BroughtByUser != null ? i.BroughtByUser.DisplayName : null,
                i.BagId,
                i.SortOrder,
                i.CreatedByUserId,
                i.CreatedAt))
            .FirstOrDefaultAsync(ct);

    private Task<GroupPackingItemRow?> FindItemRowAsync(Guid tripId, Guid itemId, CancellationToken ct) =>
        db.GroupPackingItems
            .AsNoTracking()
            .Where(i => i.Id == itemId && i.TripId == tripId)
            .Select(i => new GroupPackingItemRow(
                i.Id,
                i.TripId,
                i.GroupPackingCategoryId,
                i.Name,
                i.BroughtByUserId,
                i.BroughtByUser != null ? i.BroughtByUser.DisplayName : null,
                i.BagId,
                i.SortOrder,
                i.CreatedByUserId,
                i.CreatedAt))
            .FirstOrDefaultAsync(ct);

    private static string CleanName(string? name)
    {
        if (name is not null && name.Contains('\0'))
        {
            throw new ValidationException("Name contains invalid characters.");
        }

        return PackingNames.Clean(name);
    }

    private static IOrderedEnumerable<GroupPackingCategoryRow> OrderCategoryRows(
        IEnumerable<GroupPackingCategoryRow> categories) =>
        categories
            .OrderBy(c => c.SortOrder)
            .ThenBy(c => c.CreatedAt)
            .ThenBy(c => c.Id);

    private static IOrderedEnumerable<GroupPackingItem> OrderEntities(IEnumerable<GroupPackingItem> items) =>
        items
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.CreatedAt)
            .ThenBy(i => i.Id);

    private static IOrderedEnumerable<GroupPackingItemRow> OrderRows(IEnumerable<GroupPackingItemRow> items) =>
        items
            .OrderBy(i => i.SortOrder)
            .ThenBy(i => i.CreatedAt)
            .ThenBy(i => i.Id);

    private static GroupPackingCategoryDto ToCategoryDto(
        GroupPackingCategoryRow category,
        IReadOnlyList<GroupPackingItemRow> items,
        Guid callerUserId,
        TripRole callerRole) =>
        ToCategoryDto(
            category.Id,
            category.Name,
            category.SortOrder,
            category.CreatedByUserId,
            items,
            callerUserId,
            callerRole);

    private static GroupPackingCategoryDto ToCategoryDto(
        GroupPackingCategory category,
        IReadOnlyList<GroupPackingItemRow> items,
        Guid callerUserId,
        TripRole callerRole) =>
        ToCategoryDto(
            category.Id,
            category.Name,
            category.SortOrder,
            category.CreatedByUserId,
            items,
            callerUserId,
            callerRole);

    private static GroupPackingCategoryDto ToCategoryDto(
        Guid id,
        string name,
        int sortOrder,
        Guid? createdByUserId,
        IReadOnlyList<GroupPackingItemRow> items,
        Guid callerUserId,
        TripRole callerRole)
    {
        var itemDtos = OrderRows(items)
            .Select(i => ToDto(i, callerUserId, callerRole))
            .ToList();
        var unclaimedCount = itemDtos.Count(i => i.BroughtByUserId is null);
        var canDelete = createdByUserId == callerUserId
            || callerRole is TripRole.Owner or TripRole.Editor;

        return new GroupPackingCategoryDto(
            id,
            name,
            sortOrder,
            unclaimedCount,
            canDelete,
            itemDtos);
    }

    private static GroupPackingItemDto ToDto(
        GroupPackingItemRow item,
        Guid callerUserId,
        TripRole callerRole) =>
        ToDto(
            item.Id,
            item.CategoryId,
            item.Name,
            item.BroughtByUserId,
            item.BroughtByDisplayName,
            item.BagId,
            item.SortOrder,
            item.CreatedByUserId,
            callerUserId,
            callerRole);

    private static GroupPackingItemDto ToDto(
        GroupPackingItem item,
        Guid callerUserId,
        TripRole callerRole,
        string? broughtByDisplayName) =>
        ToDto(
            item.Id,
            item.GroupPackingCategoryId,
            item.Name,
            item.BroughtByUserId,
            broughtByDisplayName,
            item.BagId,
            item.SortOrder,
            item.CreatedByUserId,
            callerUserId,
            callerRole);

    private static GroupPackingItemDto ToDto(
        Guid id,
        Guid categoryId,
        string name,
        Guid? broughtByUserId,
        string? broughtByDisplayName,
        Guid? bagId,
        int sortOrder,
        Guid? createdByUserId,
        Guid callerUserId,
        TripRole callerRole)
    {
        var isBroughtByMe = broughtByUserId == callerUserId;
        var canDelete = createdByUserId == callerUserId
            || broughtByUserId == callerUserId
            || callerRole is TripRole.Owner or TripRole.Editor;

        return new GroupPackingItemDto(
            id,
            categoryId,
            name,
            broughtByUserId,
            broughtByUserId.HasValue ? broughtByDisplayName : null,
            isBroughtByMe,
            bagId.HasValue,
            isBroughtByMe ? bagId : null,
            sortOrder,
            canDelete);
    }
}
