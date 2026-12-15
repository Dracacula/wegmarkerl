using System.Text.Json.Serialization;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;

namespace Wegmarkerl.Entities.DTOs;

public sealed record PackingBagDto(Guid Id, string Name, int SortOrder);

public sealed record PackingItemDto(Guid Id, Guid CategoryId, string Name, Guid? BagId, int SortOrder);

public sealed record PackingCategoryDto(Guid Id, string Name, int SortOrder, IReadOnlyList<PackingItemDto> Items);

public sealed record PackingListDto(
    Guid Id,
    IReadOnlyList<PackingBagDto> Bags,
    IReadOnlyList<PackingCategoryDto> Categories,
    int PackedCount,
    int TotalCount);

public sealed record PutPackingCategoryRequest(string Name);

public sealed record PackCategoryRequest(Guid? BagId);

public sealed record PutPackingItemRequest(
    Guid CategoryId,
    string Name,
    int? InsertAtIndex = null,
    Guid? BagId = null);

public sealed record PatchPackingItemRequest(
    string? Name = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<Guid?> BagId = default);

public sealed record PutPackingBagRequest(string Name);

public sealed record PackingSourceDto(
    Guid Id,
    string Title,
    DateOnly? StartDate,
    DateOnly? EndDate,
    int ItemCount);

public sealed record PackingSourcesDto(
    IReadOnlyList<PackingSourceDto> SavedLists,
    IReadOnlyList<PackingSourceDto> Trips);

public sealed record FillPreviewRequest(
    IReadOnlyList<Guid> SavedListIds,
    IReadOnlyList<Guid> SourceTripIds);

public sealed record FillCandidateDto(
    string Name,
    PackingCandidateState State,
    int SourceCount);

public sealed record FillCategoryDto(
    string Name,
    IReadOnlyList<FillCandidateDto> Items);

public sealed record ImportItem(
    Guid Id,
    string Name,
    Guid? BagId = null);

public sealed record ImportCategory(
    Guid Id,
    string Name,
    IReadOnlyList<ImportItem> Items,
    int? InsertAtIndex = null);

public sealed record ImportPackingRequest(IReadOnlyList<ImportCategory> Categories);

public sealed record ImportPackingResponse(
    PackingListDto List,
    IReadOnlyList<Guid> AddedItemIds,
    IReadOnlyList<Guid> CreatedCategoryIds);

public sealed record UndoImportRequest(
    IReadOnlyList<Guid> ItemIds,
    IReadOnlyList<Guid> CategoryIds);

public sealed record SaveAsRequest(string Name, Guid? ReplaceSavedListId = null);

public sealed record SavedListDto(Guid Id, string Name, int CategoryCount, int ItemCount);

public sealed record RenameSavedListRequest(string Name);

public sealed record GroupPackingItemDto(
    Guid Id,
    Guid CategoryId,
    string Name,
    Guid? BroughtByUserId,
    string? BroughtByDisplayName,
    bool IsBroughtByMe,
    bool IsPacked,
    Guid? BagId,
    int SortOrder,
    bool CanDelete);

public sealed record GroupPackingCategoryDto(
    Guid Id,
    string Name,
    int SortOrder,
    int UnclaimedCount,
    bool CanDelete,
    IReadOnlyList<GroupPackingItemDto> Items);

public sealed record GroupPackingCardDto(
    IReadOnlyList<GroupPackingCategoryDto> Categories,
    int UnclaimedCount,
    int MemberCount);

public sealed record PutGroupPackingCategoryRequest(string Name);

public sealed record PutGroupPackingItemRequest(
    Guid CategoryId,
    string Name,
    int? InsertAtIndex = null);

public sealed record PatchGroupPackingItemRequest(
    string? Name = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<bool> BroughtByMe = default,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] Optional<Guid?> BagId = default);

public sealed record PackingShareToggleResponse(
    PackingListDto List,
    GroupPackingCardDto Group);
