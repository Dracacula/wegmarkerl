using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Wegmarkerl.Entities;

namespace Wegmarkerl.DataAccess.Interfaces;

public interface IWegmarkerlDbContext
{
    DbSet<User> Users { get; }
    DbSet<ExternalLogin> ExternalLogins { get; }
    DbSet<PasswordResetToken> PasswordResetTokens { get; }
    DbSet<AppSetting> AppSettings { get; }
    DbSet<Trip> Trips { get; }
    DbSet<TripMember> TripMembers { get; }
    DbSet<TripInvite> TripInvites { get; }
    DbSet<TripEmailInvitation> TripEmailInvitations { get; }
    DbSet<TripDay> TripDays { get; }
    DbSet<Category> Categories { get; }
    DbSet<TripStop> TripStops { get; }
    DbSet<TravelLeg> TravelLegs { get; }
    DbSet<Attachment> Attachments { get; }
    DbSet<ShareLink> ShareLinks { get; }
    DbSet<PackingList> PackingLists { get; }
    DbSet<PackingBag> PackingBags { get; }
    DbSet<PackingCategory> PackingCategories { get; }
    DbSet<PackingItem> PackingItems { get; }
    DbSet<PackingDismissal> PackingDismissals { get; }
    DbSet<GroupPackingCategory> GroupPackingCategories { get; }
    DbSet<GroupPackingItem> GroupPackingItems { get; }
    DbSet<CountryScratch> CountryScratches { get; }
    DbSet<JournalNote> JournalNotes { get; }
    DbSet<JournalChapter> JournalChapters { get; }
    DbSet<JournalBook> JournalBooks { get; }
    DbSet<TripDayWeather> TripDayWeather { get; }

    DatabaseFacade Database { get; }
    EntityEntry<TEntity> Entry<TEntity>(TEntity entity) where TEntity : class;
    void ClearChangeTracker();
    Task<IDbContextTransaction> BeginSerializableTransactionAsync(CancellationToken cancellationToken = default);
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
