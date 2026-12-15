namespace Wegmarkerl.Entities;

public sealed class PackingList
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public Guid? TripId { get; set; }
    public string? Name { get; set; }
    public string? NormalizedName { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public User? User { get; set; }
    public ICollection<PackingBag> Bags { get; set; } = new List<PackingBag>();
    public ICollection<PackingCategory> Categories { get; set; } = new List<PackingCategory>();
    public ICollection<PackingDismissal> Dismissals { get; set; } = new List<PackingDismissal>();
}

public sealed class PackingBag
{
    public Guid Id { get; set; }
    public Guid PackingListId { get; set; }
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }

    public PackingList? List { get; set; }
}

public sealed class PackingCategory
{
    public Guid Id { get; set; }
    public Guid PackingListId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NormalizedName { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public PackingList? List { get; set; }
    public ICollection<PackingItem> Items { get; set; } = new List<PackingItem>();
}

public sealed class PackingItem
{
    public Guid Id { get; set; }
    public Guid PackingCategoryId { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid? BagId { get; set; }
    public int SortOrder { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public PackingCategory? Category { get; set; }
    public PackingBag? Bag { get; set; }
}

public sealed class PackingDismissal
{
    public Guid PackingListId { get; set; }
    public string NormalizedName { get; set; } = string.Empty;
}

public sealed class GroupPackingCategory
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string NormalizedName { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }

    public Trip? Trip { get; set; }
    public User? CreatedByUser { get; set; }
    public ICollection<GroupPackingItem> Items { get; set; } = new List<GroupPackingItem>();
}

public sealed class GroupPackingItem
{
    public Guid Id { get; set; }
    public Guid TripId { get; set; }
    public Guid GroupPackingCategoryId { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid? BroughtByUserId { get; set; }
    public Guid? BagId { get; set; }
    public int SortOrder { get; set; }
    public Guid? CreatedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }

    public Trip? Trip { get; set; }
    public GroupPackingCategory? Category { get; set; }
    public User? BroughtByUser { get; set; }
    public PackingBag? Bag { get; set; }
    public User? CreatedByUser { get; set; }
}
