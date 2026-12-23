using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.DataAccess.Persistence.Configurations;

internal static class JsonListConversions
{
    public static readonly ValueConverter<List<Guid>, string> GuidListConverter = new(
        v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
        v => string.IsNullOrWhiteSpace(v)
            ? new List<Guid>()
            : JsonSerializer.Deserialize<List<Guid>>(v, (JsonSerializerOptions?)null) ?? new List<Guid>());

    public static readonly ValueComparer<List<Guid>> GuidListComparer = new(
        (c1, c2) => c1 != null && c2 != null && c1.SequenceEqual(c2),
        c => c.Aggregate(0, (a, v) => HashCode.Combine(a, v.GetHashCode())),
        c => c.ToList());
}

public sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.ToTable("users");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Email).HasMaxLength(320).IsRequired();
        builder.HasIndex(x => x.Email).IsUnique();
        builder.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Locale).HasMaxLength(10).IsRequired();
        builder.Property(x => x.Role).HasConversion<string>().HasMaxLength(20);
    }
}

public sealed class ExternalLoginConfiguration : IEntityTypeConfiguration<ExternalLogin>
{
    public void Configure(EntityTypeBuilder<ExternalLogin> builder)
    {
        builder.ToTable("external_logins");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Provider).HasMaxLength(64).IsRequired();
        builder.Property(x => x.Subject).HasMaxLength(256).IsRequired();
        builder.Property(x => x.Email).HasMaxLength(320).IsRequired();
        builder.HasIndex(x => new { x.Provider, x.Subject }).IsUnique();
        builder.HasOne(x => x.User)
            .WithMany(u => u.ExternalLogins)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PasswordResetTokenConfiguration : IEntityTypeConfiguration<PasswordResetToken>
{
    public void Configure(EntityTypeBuilder<PasswordResetToken> builder)
    {
        builder.ToTable("password_reset_tokens");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
        builder.HasIndex(x => x.TokenHash).IsUnique();
        builder.HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class AppSettingConfiguration : IEntityTypeConfiguration<AppSetting>
{
    public void Configure(EntityTypeBuilder<AppSetting> builder)
    {
        builder.ToTable("app_settings");
        builder.HasKey(x => x.Key);
        builder.Property(x => x.Key).HasMaxLength(128);
        builder.Property(x => x.Value).IsRequired();
    }
}

public sealed class TripConfiguration : IEntityTypeConfiguration<Trip>
{
    public void Configure(EntityTypeBuilder<Trip> builder)
    {
        builder.ToTable("trips");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Title).HasMaxLength(200).IsRequired();
        builder.Property(x => x.Description).HasMaxLength(2000);
    }
}

public sealed class TripMemberConfiguration : IEntityTypeConfiguration<TripMember>
{
    public void Configure(EntityTypeBuilder<TripMember> builder)
    {
        builder.ToTable("trip_members");
        builder.HasKey(x => new { x.TripId, x.UserId });
        builder.Property(x => x.Role).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.JournalState).HasConversion<string>().HasMaxLength(20);
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.Members)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.User)
            .WithMany(u => u.TripMemberships)
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class TripInviteConfiguration : IEntityTypeConfiguration<TripInvite>
{
    public void Configure(EntityTypeBuilder<TripInvite> builder)
    {
        builder.ToTable("trip_invites");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Token).HasMaxLength(128).IsRequired();
        builder.HasIndex(x => x.Token).IsUnique();
        builder.Property(x => x.Role).HasConversion<string>().HasMaxLength(20);
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.Invites)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class TripEmailInvitationConfiguration : IEntityTypeConfiguration<TripEmailInvitation>
{
    public void Configure(EntityTypeBuilder<TripEmailInvitation> builder)
    {
        builder.ToTable("trip_email_invitations");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Email).HasMaxLength(320).IsRequired();
        builder.Property(x => x.Role).HasConversion<string>().HasMaxLength(20);
        builder.HasIndex(x => new { x.TripId, x.Email }).IsUnique();
        builder.HasIndex(x => x.Email);
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.EmailInvitations)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class TripDayConfiguration : IEntityTypeConfiguration<TripDay>
{
    public void Configure(EntityTypeBuilder<TripDay> builder)
    {
        builder.ToTable("trip_days");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.Title).HasMaxLength(200).IsRequired();
        builder.HasIndex(x => new { x.TripId, x.SortOrder });
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.Days)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class TripDayWeatherConfiguration : IEntityTypeConfiguration<TripDayWeather>
{
    public void Configure(EntityTypeBuilder<TripDayWeather> builder)
    {
        builder.ToTable("trip_day_weather");
        builder.HasKey(x => x.TripDayId);
        builder.Property(x => x.Condition).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.LocationLabel).HasMaxLength(60);
        builder.HasOne(x => x.TripDay)
            .WithOne(d => d.Weather)
            .HasForeignKey<TripDayWeather>(x => x.TripDayId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class CategoryConfiguration : IEntityTypeConfiguration<Category>
{
    public void Configure(EntityTypeBuilder<Category> builder)
    {
        builder.ToTable("categories");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.TranslationKey).HasMaxLength(64);
        builder.Property(x => x.Name).HasMaxLength(100).IsRequired();
        builder.Property(x => x.Icon).HasMaxLength(64).IsRequired();
        builder.Property(x => x.ColorHex).HasMaxLength(16).IsRequired();
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.Categories)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class TripStopConfiguration : IEntityTypeConfiguration<TripStop>
{
    public void Configure(EntityTypeBuilder<TripStop> builder)
    {
        builder.ToTable("trip_stops");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Title).HasMaxLength(200).IsRequired();
        builder.Property(x => x.CountryCode).HasMaxLength(2);
        builder.Property(x => x.Address).HasMaxLength(500);
        builder.Property(x => x.WebsiteUrl).HasMaxLength(1000);
        builder.Property(x => x.BookingRef).HasMaxLength(120);
        builder.HasIndex(x => new { x.TripDayId, x.SortOrder });
        builder.HasIndex(x => x.CountryCode);
        builder.HasOne(x => x.TripDay)
            .WithMany(d => d.Stops)
            .HasForeignKey(x => x.TripDayId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Category)
            .WithMany()
            .HasForeignKey(x => x.CategoryId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class TravelLegConfiguration : IEntityTypeConfiguration<TravelLeg>
{
    public void Configure(EntityTypeBuilder<TravelLeg> builder)
    {
        builder.ToTable("travel_legs");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Mode).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.RoutingStatus).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.Carrier).HasMaxLength(120);
        builder.Property(x => x.LineOrFlightNumber).HasMaxLength(64);
        builder.Property(x => x.BookingRef).HasMaxLength(120);
        builder.HasIndex(x => new { x.TripDayId, x.FromStopId, x.ToStopId });
        builder.HasIndex(x => x.RoutingStatus);
        builder.HasOne(x => x.TripDay)
            .WithMany(d => d.Legs)
            .HasForeignKey(x => x.TripDayId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class AttachmentConfiguration : IEntityTypeConfiguration<Attachment>
{
    public void Configure(EntityTypeBuilder<Attachment> builder)
    {
        builder.ToTable("attachments");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.OwnerType).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.Label).HasMaxLength(200).IsRequired();
        builder.Property(x => x.FileName).HasMaxLength(260);
        builder.Property(x => x.StorageKey).HasMaxLength(128);
        builder.Property(x => x.ContentType).HasMaxLength(128);
        builder.Property(x => x.ExternalUrl).HasMaxLength(1000);
        builder.Property(x => x.BookingCode).HasMaxLength(120);
        builder.HasIndex(x => new { x.TripId, x.OwnerType, x.OwnerId });
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.Attachments)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class ShareLinkConfiguration : IEntityTypeConfiguration<ShareLink>
{
    public void Configure(EntityTypeBuilder<ShareLink> builder)
    {
        builder.ToTable("share_links");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Token).HasMaxLength(128).IsRequired();
        builder.HasIndex(x => x.Token).IsUnique();
        builder.Property(x => x.Label).HasMaxLength(200).IsRequired();
        builder.Property(x => x.ScopeType).HasConversion<string>().HasMaxLength(20);

        builder.Property(x => x.ScopedDayIds)
            .HasConversion(JsonListConversions.GuidListConverter)
            .Metadata.SetValueComparer(JsonListConversions.GuidListComparer);

        builder.Property(x => x.ScopedStopIds)
            .HasConversion(JsonListConversions.GuidListConverter)
            .Metadata.SetValueComparer(JsonListConversions.GuidListComparer);

        builder.HasOne(x => x.Trip)
            .WithMany(t => t.ShareLinks)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.JournalChapter)
            .WithMany()
            .HasForeignKey(x => x.JournalChapterId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class PackingListConfiguration : IEntityTypeConfiguration<PackingList>
{
    public void Configure(EntityTypeBuilder<PackingList> builder)
    {
        builder.ToTable("packing_lists");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80);
        builder.Property(x => x.NormalizedName).HasMaxLength(80);
        builder.HasIndex(x => new { x.TripId, x.UserId }).IsUnique();
        builder.HasIndex(x => new { x.UserId, x.NormalizedName }).IsUnique();
        builder.HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<TripMember>()
            .WithMany()
            .HasForeignKey(x => new { x.TripId, x.UserId })
            .IsRequired(false)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PackingBagConfiguration : IEntityTypeConfiguration<PackingBag>
{
    public void Configure(EntityTypeBuilder<PackingBag> builder)
    {
        builder.ToTable("packing_bags");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80).IsRequired();
        builder.HasIndex(x => new { x.PackingListId, x.SortOrder });
        builder.HasOne(x => x.List)
            .WithMany(l => l.Bags)
            .HasForeignKey(x => x.PackingListId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PackingCategoryConfiguration : IEntityTypeConfiguration<PackingCategory>
{
    public void Configure(EntityTypeBuilder<PackingCategory> builder)
    {
        builder.ToTable("packing_categories");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80).IsRequired();
        builder.Property(x => x.NormalizedName).HasMaxLength(80).IsRequired();
        builder.HasIndex(x => new { x.PackingListId, x.NormalizedName }).IsUnique();
        builder.HasOne(x => x.List)
            .WithMany(l => l.Categories)
            .HasForeignKey(x => x.PackingListId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PackingItemConfiguration : IEntityTypeConfiguration<PackingItem>
{
    public void Configure(EntityTypeBuilder<PackingItem> builder)
    {
        builder.ToTable("packing_items");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80).IsRequired();
        builder.HasIndex(x => new { x.PackingCategoryId, x.SortOrder });
        builder.HasOne(x => x.Category)
            .WithMany(c => c.Items)
            .HasForeignKey(x => x.PackingCategoryId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Bag)
            .WithMany()
            .HasForeignKey(x => x.BagId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class PackingDismissalConfiguration : IEntityTypeConfiguration<PackingDismissal>
{
    public void Configure(EntityTypeBuilder<PackingDismissal> builder)
    {
        builder.ToTable("packing_dismissals");
        builder.HasKey(x => new { x.PackingListId, x.NormalizedName });
        builder.Property(x => x.NormalizedName).HasMaxLength(80).IsRequired();
        builder.HasOne<PackingList>()
            .WithMany(l => l.Dismissals)
            .HasForeignKey(x => x.PackingListId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class GroupPackingCategoryConfiguration : IEntityTypeConfiguration<GroupPackingCategory>
{
    public void Configure(EntityTypeBuilder<GroupPackingCategory> builder)
    {
        builder.ToTable("group_packing_categories");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80).IsRequired();
        builder.Property(x => x.NormalizedName).HasMaxLength(80).IsRequired();
        builder.HasIndex(x => new { x.TripId, x.NormalizedName }).IsUnique();
        builder.HasIndex(x => new { x.TripId, x.SortOrder });
        builder.HasOne(x => x.Trip)
            .WithMany()
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.CreatedByUser)
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class GroupPackingItemConfiguration : IEntityTypeConfiguration<GroupPackingItem>
{
    public void Configure(EntityTypeBuilder<GroupPackingItem> builder)
    {
        builder.ToTable("group_packing_items");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Name).HasMaxLength(80).IsRequired();
        builder.HasIndex(x => new { x.TripId, x.SortOrder });
        builder.HasIndex(x => new { x.GroupPackingCategoryId, x.SortOrder });
        builder.HasIndex(x => x.BroughtByUserId);
        builder.HasOne(x => x.Trip)
            .WithMany()
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.Category)
            .WithMany(c => c.Items)
            .HasForeignKey(x => x.GroupPackingCategoryId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.BroughtByUser)
            .WithMany()
            .HasForeignKey(x => x.BroughtByUserId)
            .OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(x => x.CreatedByUser)
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(x => x.Bag)
            .WithMany()
            .HasForeignKey(x => x.BagId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}

public sealed class CountryScratchConfiguration : IEntityTypeConfiguration<CountryScratch>
{
    public void Configure(EntityTypeBuilder<CountryScratch> builder)
    {
        builder.ToTable("country_scratches");
        builder.HasKey(x => new { x.UserId, x.CountryCode });
        builder.Property(x => x.CountryCode).HasMaxLength(2).IsRequired();
        builder.Property(x => x.Strokes);
        builder.HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class JournalNoteConfiguration : IEntityTypeConfiguration<JournalNote>
{
    public void Configure(EntityTypeBuilder<JournalNote> builder)
    {
        builder.ToTable("journal_notes");
        builder.HasKey(x => new { x.TripId, x.UserId });
        builder.Property(x => x.Text).HasMaxLength(2000).IsRequired();
        builder.HasOne<TripMember>()
            .WithMany()
            .HasForeignKey(x => new { x.TripId, x.UserId })
            .IsRequired()
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class JournalChapterConfiguration : IEntityTypeConfiguration<JournalChapter>
{
    public void Configure(EntityTypeBuilder<JournalChapter> builder)
    {
        builder.ToTable("journal_chapters");
        builder.HasKey(x => x.Id);
        builder.Property(x => x.State).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.CopyReason).HasConversion<string>().HasMaxLength(20);
        builder.Property(x => x.DocumentJson).IsRequired();
        builder.Property(x => x.Revision).IsConcurrencyToken();
        builder.HasIndex(x => x.TripId)
            .IsUnique()
            .HasFilter("\"OwnerUserId\" IS NULL")
            .HasDatabaseName("IX_journal_chapters_TripId_Shared");
        builder.HasIndex(x => new { x.TripId, x.OwnerUserId })
            .IsUnique()
            .HasFilter("\"OwnerUserId\" IS NOT NULL AND \"State\" = 'Active'")
            .HasDatabaseName("IX_journal_chapters_TripId_OwnerUserId");
        builder.HasIndex(x => new { x.TripId, x.OwnerUserId }, "IX_journal_chapters_TripId_OwnerUserId_Waiting")
            .IsUnique()
            .HasFilter("\"State\" = 'Waiting'");
        builder.HasIndex(x => x.OwnerUserId);
        builder.HasOne(x => x.Trip)
            .WithMany(t => t.JournalChapters)
            .HasForeignKey(x => x.TripId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(x => x.OwnerUser)
            .WithMany()
            .HasForeignKey(x => x.OwnerUserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class JournalBookConfiguration : IEntityTypeConfiguration<JournalBook>
{
    public void Configure(EntityTypeBuilder<JournalBook> builder)
    {
        builder.ToTable("journal_books");
        builder.HasKey(x => x.UserId);
        builder.Property(x => x.DocumentJson).IsRequired();
        builder.Property(x => x.Revision).IsConcurrencyToken();
        builder.HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
