using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;

namespace Wegmarkerl.DataAccess.Persistence;

public sealed class WegmarkerlDbContext(DbContextOptions<WegmarkerlDbContext> options)
    : DbContext(options), IWegmarkerlDbContext
{
    public DbSet<User> Users => Set<User>();
    public DbSet<ExternalLogin> ExternalLogins => Set<ExternalLogin>();
    public DbSet<PasswordResetToken> PasswordResetTokens => Set<PasswordResetToken>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();
    public DbSet<Trip> Trips => Set<Trip>();
    public DbSet<TripMember> TripMembers => Set<TripMember>();
    public DbSet<TripInvite> TripInvites => Set<TripInvite>();
    public DbSet<TripEmailInvitation> TripEmailInvitations => Set<TripEmailInvitation>();
    public DbSet<TripDay> TripDays => Set<TripDay>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<TripStop> TripStops => Set<TripStop>();
    public DbSet<TravelLeg> TravelLegs => Set<TravelLeg>();
    public DbSet<Attachment> Attachments => Set<Attachment>();
    public DbSet<ShareLink> ShareLinks => Set<ShareLink>();
    public DbSet<PackingList> PackingLists => Set<PackingList>();
    public DbSet<PackingBag> PackingBags => Set<PackingBag>();
    public DbSet<PackingCategory> PackingCategories => Set<PackingCategory>();
    public DbSet<PackingItem> PackingItems => Set<PackingItem>();
    public DbSet<PackingDismissal> PackingDismissals => Set<PackingDismissal>();
    public DbSet<GroupPackingCategory> GroupPackingCategories => Set<GroupPackingCategory>();
    public DbSet<GroupPackingItem> GroupPackingItems => Set<GroupPackingItem>();
    public DbSet<CountryScratch> CountryScratches => Set<CountryScratch>();
    public DbSet<JournalNote> JournalNotes => Set<JournalNote>();
    public DbSet<JournalChapter> JournalChapters => Set<JournalChapter>();
    public DbSet<JournalBook> JournalBooks => Set<JournalBook>();
    public DbSet<TripDayWeather> TripDayWeather => Set<TripDayWeather>();

    public void ClearChangeTracker() => ChangeTracker.Clear();

    public Task<IDbContextTransaction> BeginSerializableTransactionAsync(CancellationToken cancellationToken = default) =>
        Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(WegmarkerlDbContext).Assembly);

        modelBuilder.Entity<User>(builder =>
        {
            builder.Property(x => x.SecurityStamp).HasMaxLength(64).IsRequired();
            builder.HasIndex(x => x.RegisteredViaInviteId).IsUnique();
        });

        modelBuilder.Entity<ExternalLogin>(builder =>
        {
            builder.Property(x => x.Issuer).HasMaxLength(500).IsRequired();
            var legacyIndex = builder.Metadata.GetIndexes()
                .FirstOrDefault(i => i.Properties.Count == 2 &&
                                     i.Properties[0].Name == nameof(ExternalLogin.Provider) &&
                                     i.Properties[1].Name == nameof(ExternalLogin.Subject));
            if (legacyIndex is not null)
            {
                builder.Metadata.RemoveIndex(legacyIndex);
            }
            builder.HasIndex(x => new { x.Provider, x.Issuer, x.Subject }).IsUnique();
        });

        if (Database.ProviderName?.Contains("Sqlite", StringComparison.OrdinalIgnoreCase) == true)
        {
            var dateTimeOffsetConverter = new DateTimeOffsetToBinaryConverter();
            foreach (var entityType in modelBuilder.Model.GetEntityTypes())
            {
                foreach (var property in entityType.GetProperties())
                {
                    if (property.ClrType == typeof(DateTimeOffset) || property.ClrType == typeof(DateTimeOffset?))
                    {
                        property.SetValueConverter(dateTimeOffsetConverter);
                    }
                }
            }
        }
    }
}
