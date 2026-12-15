namespace Wegmarkerl.Entities.Helpers;

public static class DefaultCategories
{
    public static readonly IReadOnlyList<Category> GlobalDefaults =
    [
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000001"), TranslationKey = "cat.sightseeing", Name = "Sightseeing", Icon = "landmark", ColorHex = "#1B5E4B", SortOrder = 1 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000002"), TranslationKey = "cat.hotel", Name = "Accommodation", Icon = "bed", ColorHex = "#2563EB", SortOrder = 2 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000003"), TranslationKey = "cat.food", Name = "Food & Drink", Icon = "utensils", ColorHex = "#D97706", SortOrder = 3 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000004"), TranslationKey = "cat.transit", Name = "Transit", Icon = "train", ColorHex = "#7C3AED", SortOrder = 4 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000005"), TranslationKey = "cat.event", Name = "Event", Icon = "ticket", ColorHex = "#DB2777", SortOrder = 5 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000006"), TranslationKey = "cat.nature", Name = "Nature", Icon = "trees", ColorHex = "#15803D", SortOrder = 6 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000007"), TranslationKey = "cat.shopping", Name = "Shopping", Icon = "shopping-bag", ColorHex = "#EA580C", SortOrder = 7 },
        new Category { Id = Guid.Parse("10000000-0000-0000-0000-000000000008"), TranslationKey = "cat.note", Name = "Note", Icon = "sticky-note", ColorHex = "#64748B", SortOrder = 8 }
    ];
}
