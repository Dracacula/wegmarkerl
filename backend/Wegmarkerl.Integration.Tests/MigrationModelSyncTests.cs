using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Wegmarkerl.API.Json;
using Wegmarkerl.Businesslogic.Interfaces;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.DataAccess.Persistence;
using Xunit;

namespace Wegmarkerl.Integration.Tests;

public sealed class MigrationModelSyncTests
{
    private const string InitialCreateMigrationId = "20261214000000_InitialCreate";
    private const string P1SecurityHardeningMigrationId = "20261214140000_P1SecurityHardening";
    private const string PackingListsMigrationId = "20261214190703_PackingLists";
    private const string AtlasCountriesMigrationId = "20261214210525_AtlasCountries";
    private const string JournalNotesMigrationId = "20261214231800_JournalNotes";
    private const string GroupPackingItemsMigrationId = "20261215000348_GroupPackingItems";
    private const string GroupPackingCategoriesMigrationId = "20261215005832_GroupPackingCategories";
    private const string TravelLegRoutingStatusMigrationId = "20261215105000_TravelLegRoutingStatus";
    private const string TripEmailInvitationsMigrationId = "20261215110000_TripEmailInvitations";
    private const string AddStopIsTimeFixedMigrationId = "20261216120000_AddStopIsTimeFixed";
    private const string JournalScrapbookChaptersMigrationId = "20261216180000_JournalScrapbookChapters";
    private const string JournalBookCoverMigrationId = "20261216220000_JournalBookCover";
    private const string JournalBookMigrationId = "20261217120000_JournalBook";
    private const string DayWeatherMigrationId = "20261217130000_DayWeather";
    private const string JournalMembershipMigrationId = "20261223143036_JournalMembership";
    private const string JournalOldNoteMarkMigrationId = "20261224030000_JournalOldNoteMark";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(), new TimeOnlyJsonConverter() }
    };

    private static WegmarkerlDbContext CreateDesignTimePostgresContext()
    {
        var factory = new WegmarkerlDbContextFactory();
        return factory.CreateDbContext([]);
    }

    [Fact]
    public void PostgresModelSnapshot_MatchesCurrentDbContextModel_WithZeroPendingChanges()
    {
        using var context = CreateDesignTimePostgresContext();

        var migrationsAssembly = context.GetService<IMigrationsAssembly>();
        var modelDiffer = context.GetService<IMigrationsModelDiffer>();
        var runtimeInitializer = context.GetService<IModelRuntimeInitializer>();
        var designTimeModel = context.GetService<IDesignTimeModel>().Model;

        Assert.Contains(InitialCreateMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(P1SecurityHardeningMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(PackingListsMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(AtlasCountriesMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(JournalNotesMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(GroupPackingItemsMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(GroupPackingCategoriesMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(TripEmailInvitationsMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(AddStopIsTimeFixedMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(JournalScrapbookChaptersMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(JournalBookCoverMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(JournalBookMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(DayWeatherMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(JournalMembershipMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.Contains(JournalOldNoteMarkMigrationId, migrationsAssembly.Migrations.Keys);
        Assert.NotNull(migrationsAssembly.ModelSnapshot);

        var snapshotModel = runtimeInitializer.Initialize(migrationsAssembly.ModelSnapshot!.Model);
        var snapshotRelationalModel = snapshotModel.GetRelationalModel();
        var currentRelationalModel = designTimeModel.GetRelationalModel();

        var diffs = modelDiffer.GetDifferences(snapshotRelationalModel, currentRelationalModel);
        Assert.True(
            diffs.Count == 0 && !modelDiffer.HasDifferences(snapshotRelationalModel, currentRelationalModel),
            "ModelSnapshot is out of sync with WegmarkerlDbContext. Pending operations:\n" +
            string.Join("\n", diffs.Select(op => $"- {op.GetType().Name}: {op}")));

        var latestMigrationId = migrationsAssembly.Migrations.Keys.OrderBy(k => k, StringComparer.Ordinal).Last();
        Assert.Equal(JournalOldNoteMarkMigrationId, latestMigrationId);
        var latestMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[latestMigrationId],
            context.Database.ProviderName!);
        var latestTargetModel = runtimeInitializer.Initialize(latestMigration.TargetModel).GetRelationalModel();
        var migrationDiffs = modelDiffer.GetDifferences(latestTargetModel, currentRelationalModel);
        Assert.True(
            migrationDiffs.Count == 0 && !modelDiffer.HasDifferences(latestTargetModel, currentRelationalModel),
            $"{latestMigrationId}.Designer.cs TargetModel is out of sync with WegmarkerlDbContext. Pending operations:\n" +
            string.Join("\n", migrationDiffs.Select(op => $"- {op.GetType().Name}: {op}")));

        var initialMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[InitialCreateMigrationId],
            context.Database.ProviderName!);
        var initialTargetModel = runtimeInitializer.Initialize(initialMigration.TargetModel).GetRelationalModel();
        var p1Migration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[P1SecurityHardeningMigrationId],
            context.Database.ProviderName!);
        var p1TargetModel = runtimeInitializer.Initialize(p1Migration.TargetModel).GetRelationalModel();

        var packingMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[PackingListsMigrationId],
            context.Database.ProviderName!);
        var packingTargetModel = runtimeInitializer.Initialize(packingMigration.TargetModel).GetRelationalModel();

        var atlasMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[AtlasCountriesMigrationId],
            context.Database.ProviderName!);
        var atlasTargetModel = runtimeInitializer.Initialize(atlasMigration.TargetModel).GetRelationalModel();

        var journalMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalNotesMigrationId],
            context.Database.ProviderName!);
        var journalTargetModel = runtimeInitializer.Initialize(journalMigration.TargetModel).GetRelationalModel();

        var groupPackingMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[GroupPackingItemsMigrationId],
            context.Database.ProviderName!);
        var groupPackingTargetModel = runtimeInitializer.Initialize(groupPackingMigration.TargetModel).GetRelationalModel();

        var p1Diffs = modelDiffer.GetDifferences(initialTargetModel, p1TargetModel);
        Assert.Equal(p1Diffs.Count, p1Migration.UpOperations.Count);
        Assert.Equal(
            p1Diffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            p1Migration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var packingDiffs = modelDiffer.GetDifferences(p1TargetModel, packingTargetModel);
        Assert.Equal(packingDiffs.Count, packingMigration.UpOperations.Count);
        Assert.Equal(
            packingDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            packingMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var atlasDiffs = modelDiffer.GetDifferences(packingTargetModel, atlasTargetModel);
        Assert.Equal(atlasDiffs.Count, atlasMigration.UpOperations.Count);
        Assert.Equal(
            atlasDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            atlasMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var journalDiffs = modelDiffer.GetDifferences(atlasTargetModel, journalTargetModel);
        Assert.Equal(journalDiffs.Count, journalMigration.UpOperations.Count);
        Assert.Equal(
            journalDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            journalMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var groupPackingDiffs = modelDiffer.GetDifferences(journalTargetModel, groupPackingTargetModel);
        Assert.Equal(groupPackingDiffs.Count, groupPackingMigration.UpOperations.Count);
        Assert.Equal(
            groupPackingDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            groupPackingMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var groupPackingCategoriesMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[GroupPackingCategoriesMigrationId],
            context.Database.ProviderName!);
        var groupPackingCategoriesTargetModel = runtimeInitializer.Initialize(groupPackingCategoriesMigration.TargetModel).GetRelationalModel();

        var groupPackingCategoriesDiffs = modelDiffer.GetDifferences(groupPackingTargetModel, groupPackingCategoriesTargetModel);
        // GroupPackingCategories includes a SQL backfill + AlterColumn NOT NULL step on top of the schema diff.
        foreach (var diffOpType in groupPackingCategoriesDiffs.Select(op => op.GetType()).Distinct())
        {
            Assert.Contains(groupPackingCategoriesMigration.UpOperations, op => op.GetType() == diffOpType);
        }
        Assert.Contains(groupPackingCategoriesMigration.UpOperations, op => op.GetType().Name == "SqlOperation");
        Assert.Contains(groupPackingCategoriesMigration.UpOperations, op => op.GetType().Name == "AlterColumnOperation");

        var routingStatusMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[TravelLegRoutingStatusMigrationId],
            context.Database.ProviderName!);
        var routingStatusTargetModel = runtimeInitializer.Initialize(routingStatusMigration.TargetModel).GetRelationalModel();
        var routingStatusDiffs = modelDiffer.GetDifferences(groupPackingCategoriesTargetModel, routingStatusTargetModel);
        foreach (var diffOpType in routingStatusDiffs.Select(op => op.GetType()).Distinct())
        {
            Assert.Contains(routingStatusMigration.UpOperations, op => op.GetType() == diffOpType);
        }
        Assert.Contains(routingStatusMigration.UpOperations, op => op.GetType().Name == "SqlOperation");

        var emailInvitationsMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[TripEmailInvitationsMigrationId],
            context.Database.ProviderName!);
        var emailInvitationsTargetModel = runtimeInitializer.Initialize(emailInvitationsMigration.TargetModel).GetRelationalModel();
        var emailInvitationDiffs = modelDiffer.GetDifferences(routingStatusTargetModel, emailInvitationsTargetModel);
        Assert.Equal(emailInvitationDiffs.Count, emailInvitationsMigration.UpOperations.Count);
        Assert.Equal(
            emailInvitationDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            emailInvitationsMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var stopIsTimeFixedMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[AddStopIsTimeFixedMigrationId],
            context.Database.ProviderName!);
        var stopIsTimeFixedTargetModel = runtimeInitializer.Initialize(stopIsTimeFixedMigration.TargetModel).GetRelationalModel();
        var stopIsTimeFixedDiffs = modelDiffer.GetDifferences(emailInvitationsTargetModel, stopIsTimeFixedTargetModel);
        Assert.Equal(stopIsTimeFixedDiffs.Count, stopIsTimeFixedMigration.UpOperations.Count);
        Assert.Equal(
            stopIsTimeFixedDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            stopIsTimeFixedMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var journalChaptersMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalScrapbookChaptersMigrationId],
            context.Database.ProviderName!);
        var journalChaptersTargetModel = runtimeInitializer.Initialize(journalChaptersMigration.TargetModel).GetRelationalModel();
        var journalChaptersDiffs = modelDiffer.GetDifferences(stopIsTimeFixedTargetModel, journalChaptersTargetModel);
        Assert.Equal(journalChaptersDiffs.Count, journalChaptersMigration.UpOperations.Count);
        Assert.Equal(
            journalChaptersDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            journalChaptersMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var journalCoverMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalBookCoverMigrationId],
            context.Database.ProviderName!);
        var journalCoverTargetModel = runtimeInitializer.Initialize(journalCoverMigration.TargetModel).GetRelationalModel();
        var journalCoverDiffs = modelDiffer.GetDifferences(journalChaptersTargetModel, journalCoverTargetModel);
        Assert.Equal(journalCoverDiffs.Count, journalCoverMigration.UpOperations.Count);
        Assert.Equal(
            journalCoverDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            journalCoverMigration.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var journalBookMigrationForDiff = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalBookMigrationId],
            context.Database.ProviderName!);
        var journalBookTargetModel = runtimeInitializer.Initialize(journalBookMigrationForDiff.TargetModel).GetRelationalModel();
        var journalBookDiffs = modelDiffer.GetDifferences(journalCoverTargetModel, journalBookTargetModel);
        Assert.Equal(journalBookDiffs.Count, journalBookMigrationForDiff.UpOperations.Count);
        Assert.Equal(
            journalBookDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            journalBookMigrationForDiff.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var dayWeatherMigrationForDiff = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[DayWeatherMigrationId],
            context.Database.ProviderName!);
        var dayWeatherTargetModel = runtimeInitializer.Initialize(dayWeatherMigrationForDiff.TargetModel).GetRelationalModel();
        var dayWeatherDiffs = modelDiffer.GetDifferences(journalBookTargetModel, dayWeatherTargetModel);
        Assert.Equal(dayWeatherDiffs.Count, dayWeatherMigrationForDiff.UpOperations.Count);
        Assert.Equal(
            dayWeatherDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            dayWeatherMigrationForDiff.UpOperations.Select(op => op.GetType()).OrderBy(t => t.Name));

        var membershipMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalMembershipMigrationId],
            context.Database.ProviderName!);
        var membershipTargetModel = runtimeInitializer.Initialize(membershipMigration.TargetModel).GetRelationalModel();
        var membershipDiffs = modelDiffer.GetDifferences(dayWeatherTargetModel, membershipTargetModel);
        Assert.Equal(
            membershipDiffs.Select(op => op.GetType()).OrderBy(t => t.Name),
            membershipMigration.UpOperations.Where(op => op is not SqlOperation).Select(op => op.GetType()).OrderBy(t => t.Name));

        Assert.Empty(modelDiffer.GetDifferences(membershipTargetModel, latestTargetModel));
        Assert.All(latestMigration.UpOperations, op => Assert.IsType<SqlOperation>(op));
    }

    [Fact]
    public void PostgresModel_PreservesNativeDateTimeOffset_WithoutSqliteConverter()
    {
        using var context = CreateDesignTimePostgresContext();
        var designTimeModel = context.GetService<IDesignTimeModel>().Model;

        var dateTimeOffsetProperties = designTimeModel.GetEntityTypes()
            .SelectMany(e => e.GetProperties())
            .Where(p => p.ClrType == typeof(DateTimeOffset) || p.ClrType == typeof(DateTimeOffset?))
            .ToList();

        Assert.NotEmpty(dateTimeOffsetProperties);

        foreach (var property in dateTimeOffsetProperties)
        {
            Assert.DoesNotContain(
                "DateTimeOffsetToBinaryConverter",
                property.GetValueConverter()?.GetType().Name ?? string.Empty);
            Assert.Equal("timestamp with time zone", property.GetColumnType());
        }
    }

    [Fact]
    public void InitialCreateMigration_GeneratesValidPostgresSql()
    {
        using var context = CreateDesignTimePostgresContext();

        var migrationsAssembly = context.GetService<IMigrationsAssembly>();
        var sqlGenerator = context.GetService<IMigrationsSqlGenerator>();
        var designTimeModel = context.GetService<IDesignTimeModel>().Model;

        var migrationType = migrationsAssembly.Migrations[InitialCreateMigrationId];
        var migration = migrationsAssembly.CreateMigration(migrationType, context.Database.ProviderName!);

        var upCommands = sqlGenerator.Generate(migration.UpOperations, designTimeModel);
        Assert.NotEmpty(upCommands);

        var fullSql = string.Join("\n", upCommands.Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE users", fullSql);
        Assert.Contains("\"SecurityStamp\"", fullSql);
        Assert.Contains("\"RegisteredViaInviteId\"", fullSql);
        Assert.Contains("timestamp with time zone", fullSql);
        Assert.Contains("CREATE TABLE trips", fullSql);
        Assert.Contains("CREATE TABLE trip_stops", fullSql);
        Assert.Contains("CREATE TABLE share_links", fullSql);

        var downCommands = sqlGenerator.Generate(migration.DownOperations, designTimeModel);
        Assert.NotEmpty(downCommands);

        var p1Type = migrationsAssembly.Migrations[P1SecurityHardeningMigrationId];
        var p1Migration = migrationsAssembly.CreateMigration(p1Type, context.Database.ProviderName!);
        var p1UpCommands = sqlGenerator.Generate(p1Migration.UpOperations, designTimeModel);
        Assert.NotEmpty(p1UpCommands);

        var p1UpSql = string.Join("\n", p1UpCommands.Select(c => c.CommandText));
        Assert.Contains("DROP INDEX \"IX_external_logins_Provider_Subject\"", p1UpSql);
        Assert.Contains("ADD \"Issuer\" character varying(500) NOT NULL DEFAULT ''", p1UpSql);
        Assert.Contains("ADD \"RouteComputedAt\" timestamp with time zone", p1UpSql);
        Assert.Contains("CREATE UNIQUE INDEX \"IX_external_logins_Provider_Issuer_Subject\"", p1UpSql);

        var p1DownCommands = sqlGenerator.Generate(p1Migration.DownOperations, designTimeModel);
        Assert.NotEmpty(p1DownCommands);

        var packingType = migrationsAssembly.Migrations[PackingListsMigrationId];
        var packingMigration = migrationsAssembly.CreateMigration(packingType, context.Database.ProviderName!);
        var packingUpCommands = sqlGenerator.Generate(packingMigration.UpOperations, designTimeModel);
        Assert.NotEmpty(packingUpCommands);

        var packingUpSql = string.Join("\n", packingUpCommands.Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE packing_lists", packingUpSql);
        Assert.Contains("CREATE TABLE packing_bags", packingUpSql);
        Assert.Contains("CREATE TABLE packing_categories", packingUpSql);
        Assert.Contains("CREATE TABLE packing_items", packingUpSql);
        Assert.Contains("CREATE TABLE packing_dismissals", packingUpSql);

        var packingDownCommands = sqlGenerator.Generate(packingMigration.DownOperations, designTimeModel);
        Assert.NotEmpty(packingDownCommands);

        var atlasType = migrationsAssembly.Migrations[AtlasCountriesMigrationId];
        var atlasMigration = migrationsAssembly.CreateMigration(atlasType, context.Database.ProviderName!);
        var atlasUpCommands = sqlGenerator.Generate(atlasMigration.UpOperations, designTimeModel);
        Assert.NotEmpty(atlasUpCommands);

        var atlasUpSql = string.Join("\n", atlasUpCommands.Select(c => c.CommandText));
        Assert.Contains("ADD \"CountryCode\" character varying(2)", atlasUpSql);
        Assert.Contains("CREATE TABLE country_scratches", atlasUpSql);

        var atlasDownCommands = sqlGenerator.Generate(atlasMigration.DownOperations, designTimeModel);
        Assert.NotEmpty(atlasDownCommands);

        var journalType = migrationsAssembly.Migrations[JournalNotesMigrationId];
        var journalMigration = migrationsAssembly.CreateMigration(journalType, context.Database.ProviderName!);
        var journalUpCommands = sqlGenerator.Generate(journalMigration.UpOperations, designTimeModel);
        Assert.NotEmpty(journalUpCommands);

        var journalUpSql = string.Join("\n", journalUpCommands.Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE journal_notes", journalUpSql);

        var journalDownCommands = sqlGenerator.Generate(journalMigration.DownOperations, designTimeModel);
        Assert.NotEmpty(journalDownCommands);

        var groupPackingType = migrationsAssembly.Migrations[GroupPackingItemsMigrationId];
        var groupPackingMigration = migrationsAssembly.CreateMigration(groupPackingType, context.Database.ProviderName!);
        var groupPackingUpCommands = sqlGenerator.Generate(groupPackingMigration.UpOperations, designTimeModel);
        Assert.NotEmpty(groupPackingUpCommands);

        var groupPackingUpSql = string.Join("\n", groupPackingUpCommands.Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE group_packing_items", groupPackingUpSql);

        var groupPackingDownCommands = sqlGenerator.Generate(groupPackingMigration.DownOperations, designTimeModel);
        Assert.NotEmpty(groupPackingDownCommands);

        var groupPackingCategoriesType = migrationsAssembly.Migrations[GroupPackingCategoriesMigrationId];
        var groupPackingCategoriesMigration = migrationsAssembly.CreateMigration(groupPackingCategoriesType, context.Database.ProviderName!);
        var groupPackingCategoriesUpCommands = sqlGenerator.Generate(groupPackingCategoriesMigration.UpOperations, designTimeModel);
        Assert.NotEmpty(groupPackingCategoriesUpCommands);

        var groupPackingCategoriesUpSql = string.Join("\n", groupPackingCategoriesUpCommands.Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE group_packing_categories", groupPackingCategoriesUpSql);
        Assert.Contains("FOR THE GROUP", groupPackingCategoriesUpSql);
        Assert.Contains("SET NOT NULL", groupPackingCategoriesUpSql);
        Assert.Contains("FK_group_packing_items_group_packing_categories_GroupPackingCa~", groupPackingCategoriesUpSql);

        var groupPackingCategoriesDownCommands = sqlGenerator.Generate(groupPackingCategoriesMigration.DownOperations, designTimeModel);
        Assert.NotEmpty(groupPackingCategoriesDownCommands);

        var emailInvitationsType = migrationsAssembly.Migrations[TripEmailInvitationsMigrationId];
        var emailInvitationsMigration = migrationsAssembly.CreateMigration(emailInvitationsType, context.Database.ProviderName!);
        var emailInvitationsUpSql = string.Join(
            "\n",
            sqlGenerator.Generate(emailInvitationsMigration.UpOperations, designTimeModel).Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE trip_email_invitations", emailInvitationsUpSql);
        Assert.Contains("CREATE UNIQUE INDEX \"IX_trip_email_invitations_TripId_Email\"", emailInvitationsUpSql);
        Assert.NotEmpty(sqlGenerator.Generate(emailInvitationsMigration.DownOperations, designTimeModel));

        var stopIsTimeFixedType = migrationsAssembly.Migrations[AddStopIsTimeFixedMigrationId];
        var stopIsTimeFixedMigration = migrationsAssembly.CreateMigration(stopIsTimeFixedType, context.Database.ProviderName!);
        var stopIsTimeFixedUpSql = string.Join(
            "\n",
            sqlGenerator.Generate(stopIsTimeFixedMigration.UpOperations, designTimeModel).Select(c => c.CommandText));
        Assert.Contains("ALTER TABLE trip_stops ADD \"IsTimeFixed\" boolean NOT NULL DEFAULT FALSE", stopIsTimeFixedUpSql);
        Assert.NotEmpty(sqlGenerator.Generate(stopIsTimeFixedMigration.DownOperations, designTimeModel));

        var journalChaptersType = migrationsAssembly.Migrations[JournalScrapbookChaptersMigrationId];
        var journalChaptersMigration = migrationsAssembly.CreateMigration(journalChaptersType, context.Database.ProviderName!);
        var journalChaptersUpSql = string.Join(
            "\n",
            sqlGenerator.Generate(journalChaptersMigration.UpOperations, designTimeModel).Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE journal_chapters", journalChaptersUpSql);
        Assert.Contains("CREATE UNIQUE INDEX \"IX_journal_chapters_TripId_Shared\"", journalChaptersUpSql);
        Assert.Contains("WHERE \"OwnerUserId\" IS NULL", journalChaptersUpSql);
        Assert.Contains("CREATE UNIQUE INDEX \"IX_journal_chapters_TripId_OwnerUserId\"", journalChaptersUpSql);
        Assert.Contains("WHERE \"OwnerUserId\" IS NOT NULL", journalChaptersUpSql);
        Assert.Contains("ADD \"SharedJournalEnabled\" boolean NOT NULL DEFAULT FALSE", journalChaptersUpSql);
        Assert.Contains("ADD \"UseSharedJournal\" boolean", journalChaptersUpSql);
        Assert.Contains("ADD \"IncludeJournal\" boolean NOT NULL DEFAULT FALSE", journalChaptersUpSql);
        Assert.Contains("ADD \"JournalChapterId\" uuid", journalChaptersUpSql);
        Assert.NotEmpty(sqlGenerator.Generate(journalChaptersMigration.DownOperations, designTimeModel));

        var journalCoverMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalBookCoverMigrationId],
            context.Database.ProviderName!);
        var journalCoverUpSql = string.Join(
            "\n",
            sqlGenerator.Generate(journalCoverMigration.UpOperations, designTimeModel).Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE journal_book_covers", journalCoverUpSql);
        Assert.Contains("IX_journal_book_covers_CoverPhotoAttachmentId", journalCoverUpSql);
        Assert.NotEmpty(sqlGenerator.Generate(journalCoverMigration.DownOperations, designTimeModel));

        var journalBookMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[JournalBookMigrationId],
            context.Database.ProviderName!);
        var journalBookUpSql = string.Join(
            "\n",
            sqlGenerator.Generate(journalBookMigration.UpOperations, designTimeModel).Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE journal_books", journalBookUpSql);
        Assert.Contains("DROP TABLE journal_book_covers", journalBookUpSql);
        Assert.NotEmpty(sqlGenerator.Generate(journalBookMigration.DownOperations, designTimeModel));

        var dayWeatherMigration = migrationsAssembly.CreateMigration(
            migrationsAssembly.Migrations[DayWeatherMigrationId],
            context.Database.ProviderName!);
        var dayWeatherUpSql = string.Join(
            "\n",
            sqlGenerator.Generate(dayWeatherMigration.UpOperations, designTimeModel).Select(c => c.CommandText));
        Assert.Contains("CREATE TABLE trip_day_weather", dayWeatherUpSql);
        Assert.Contains("ON DELETE CASCADE", dayWeatherUpSql);
        Assert.NotEmpty(sqlGenerator.Generate(dayWeatherMigration.DownOperations, designTimeModel));
    }

    [Fact]
    public async Task SqliteDateTimeOffsetOrderBy_WorksForAdminUsersTripsAndBackup()
    {
        using var factory = new WegmarkerlWebApplicationFactory();
        using var adminClient = factory.CreateCookieClient();
        using var userClient = factory.CreateCookieClient();

        var adminReg = await adminClient.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest("admin-sec22@wegmarkerl.test", "Admin User", "Password123!", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, adminReg.StatusCode);
        var admin = await adminReg.Content.ReadFromJsonAsync<UserMeDto>(JsonOptions);
        Assert.NotNull(admin);
        adminClient.DefaultRequestHeaders.Add("X-CSRF-Token", admin!.CsrfToken);

        var secondReg = await userClient.PostAsJsonAsync(
            "/api/auth/register",
            new RegisterRequest("user-sec22@wegmarkerl.test", "Second User", "Password123!", SetupToken: TestSetup.Token));
        Assert.Equal(HttpStatusCode.Created, secondReg.StatusCode);

        var trip1Resp = await adminClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("First Trip", null, null, null, false));
        Assert.Equal(HttpStatusCode.Created, trip1Resp.StatusCode);

        await Task.Delay(25);

        var trip2Resp = await adminClient.PostAsJsonAsync(
            "/api/trips",
            new CreateTripRequest("Second Trip", null, null, null, false));
        Assert.Equal(HttpStatusCode.Created, trip2Resp.StatusCode);

        // All three endpoints execute ORDER BY on DateTimeOffset columns under SQLite
        var usersResp = await adminClient.GetAsync("/api/admin/users");
        Assert.Equal(HttpStatusCode.OK, usersResp.StatusCode);

        var tripsResp = await adminClient.GetAsync("/api/trips");
        Assert.Equal(HttpStatusCode.OK, tripsResp.StatusCode);
        var trips = await tripsResp.Content.ReadFromJsonAsync<List<TripSummaryDto>>(JsonOptions);
        Assert.NotNull(trips);
        Assert.Equal(2, trips!.Count);
        Assert.Equal("Second Trip", trips[0].Title);
        Assert.Equal("First Trip", trips[1].Title);

        var backupResp = await adminClient.GetAsync("/api/admin/backup");
        Assert.Equal(HttpStatusCode.OK, backupResp.StatusCode);
    }

    private static string BuildIsolatedPostgresConnectionString(string baseConnectionString, string suffix)
    {
        var builder = new NpgsqlConnectionStringBuilder(baseConnectionString);
        var baseDb = string.IsNullOrWhiteSpace(builder.Database) ? "wegmarkerl_test" : builder.Database;
        builder.Database = $"{baseDb}_{suffix}_{Guid.NewGuid():N}"[..Math.Min(63, baseDb.Length + suffix.Length + 34)];
        return builder.ConnectionString;
    }

    [Fact]
    public async Task LivePostgres_MigrateAsync_AppliesInitialCreateAndSeedsDefaults()
    {
        var baseConnectionString = Environment.GetEnvironmentVariable("WEGMARKERL_TEST_POSTGRES");
        if (string.IsNullOrWhiteSpace(baseConnectionString))
        {
            return;
        }

        var connectionString = BuildIsolatedPostgresConnectionString(baseConnectionString, "init");
        var options = new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseNpgsql(connectionString)
            .Options;

        await using var db = new WegmarkerlDbContext(options);
        try
        {
            await db.Database.EnsureDeletedAsync();

            var services = new ServiceCollection();
            services.AddDataProtection();
            services.AddSingleton(options);
            services.AddScoped<WegmarkerlDbContext>(_ => new WegmarkerlDbContext(options));
            services.AddScoped<IWegmarkerlDbContext>(sp => sp.GetRequiredService<WegmarkerlDbContext>());
            services.AddSingleton<ISettingsStore, Wegmarkerl.DataAccess.Settings.DataProtectionSettingsStore>();
            services.AddScoped<DatabaseInitializer>();

            await using var provider = services.BuildServiceProvider();

            using (var scope = provider.CreateScope())
            {
                var initializer = scope.ServiceProvider.GetRequiredService<DatabaseInitializer>();
                await initializer.InitializeAsync();
            }

            using (var scope = provider.CreateScope())
            {
                var initializer = scope.ServiceProvider.GetRequiredService<DatabaseInitializer>();
                await initializer.InitializeAsync();
            }

            var applied = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            var pending = (await db.Database.GetPendingMigrationsAsync()).ToList();

            Assert.Contains(InitialCreateMigrationId, applied);
            Assert.Contains(P1SecurityHardeningMigrationId, applied);
            Assert.Contains(PackingListsMigrationId, applied);
            Assert.Contains(AtlasCountriesMigrationId, applied);
            Assert.Contains(JournalNotesMigrationId, applied);
            Assert.Contains(GroupPackingItemsMigrationId, applied);
            Assert.Contains(GroupPackingCategoriesMigrationId, applied);
            Assert.Contains(TripEmailInvitationsMigrationId, applied);
            Assert.Empty(pending);
            Assert.True(await db.Categories.CountAsync(c => c.TripId == null) > 0);
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await db.Database.EnsureDeletedAsync();
        }
    }

    [Fact]
    public async Task LivePostgres_UpgradeFromGroupPackingItems_BackfillsGroupPackingCategories()
    {
        var baseConnectionString = Environment.GetEnvironmentVariable("WEGMARKERL_TEST_POSTGRES");
        if (string.IsNullOrWhiteSpace(baseConnectionString))
        {
            return;
        }

        var connectionString = BuildIsolatedPostgresConnectionString(baseConnectionString, "upgrade");
        var options = new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseNpgsql(connectionString)
            .Options;

        await using var db = new WegmarkerlDbContext(options);
        try
        {
            await db.Database.EnsureDeletedAsync();

            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(GroupPackingItemsMigrationId);

            var userId = Guid.NewGuid();
            var tripId = Guid.NewGuid();
            var packingListId = Guid.NewGuid();
            var bagId = Guid.NewGuid();
            var unclaimedItemId = Guid.NewGuid();
            var claimedUnpackedItemId = Guid.NewGuid();
            var claimedPackedItemId = Guid.NewGuid();
            var now = new DateTimeOffset(2026, 8, 1, 10, 0, 0, TimeSpan.Zero);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO users ("Id", "Email", "DisplayName", "PasswordHash", "Role", "Locale", "IsActive", "IsBootstrapAdmin", "SecurityStamp", "RegisteredViaInviteId", "CreatedAt")
                VALUES ({userId}, {"upgrade-test@wegmarkerl.test"}, {"Upgrade User"}, NULL, {"User"}, {"en"}, {true}, {false}, {"upgrade-stamp-1"}, NULL, {now})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO trips ("Id", "Title", "Description", "StartDate", "EndDate", "CoverAttachmentId", "GeneralNotes", "CreatedByUserId", "RowVersion", "CreatedAt", "UpdatedAt")
                VALUES ({tripId}, {"Upgrade Trip"}, NULL, NULL, NULL, NULL, NULL, {userId}, {1}, {now}, {now})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO trip_members ("TripId", "UserId", "Role", "AddedAt")
                VALUES ({tripId}, {userId}, {"Owner"}, {now})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO packing_lists ("Id", "UserId", "TripId", "Name", "NormalizedName", "CreatedAt")
                VALUES ({packingListId}, {userId}, {tripId}, NULL, NULL, {now})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO packing_bags ("Id", "PackingListId", "Name", "SortOrder")
                VALUES ({bagId}, {packingListId}, {"Suitcase"}, {0})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO group_packing_items ("Id", "TripId", "Name", "BroughtByUserId", "BagId", "SortOrder", "CreatedByUserId", "CreatedAt", "UpdatedAt")
                VALUES ({unclaimedItemId}, {tripId}, {"Camp Stove"}, NULL, NULL, {0}, {userId}, {now}, {now})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO group_packing_items ("Id", "TripId", "Name", "BroughtByUserId", "BagId", "SortOrder", "CreatedByUserId", "CreatedAt", "UpdatedAt")
                VALUES ({claimedUnpackedItemId}, {tripId}, {"First Aid Kit"}, {userId}, NULL, {1}, {userId}, {now.AddMinutes(1)}, {now.AddMinutes(1)})
                """);

            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO group_packing_items ("Id", "TripId", "Name", "BroughtByUserId", "BagId", "SortOrder", "CreatedByUserId", "CreatedAt", "UpdatedAt")
                VALUES ({claimedPackedItemId}, {tripId}, {"Tent"}, {userId}, {bagId}, {2}, {userId}, {now.AddMinutes(2)}, {now.AddMinutes(2)})
                """);

            await migrator.MigrateAsync();

            var categories = await db.GroupPackingCategories
                .AsNoTracking()
                .Where(c => c.TripId == tripId)
                .ToListAsync();
            var category = Assert.Single(categories);
            Assert.Equal("For the group", category.Name);
            Assert.Equal("FOR THE GROUP", category.NormalizedName);
            Assert.Equal(0, category.SortOrder);

            var items = await db.GroupPackingItems
                .AsNoTracking()
                .Where(i => i.TripId == tripId)
                .OrderBy(i => i.SortOrder)
                .ToListAsync();
            Assert.Equal(3, items.Count);
            Assert.All(items, i => Assert.Equal(category.Id, i.GroupPackingCategoryId));

            Assert.Equal(unclaimedItemId, items[0].Id);
            Assert.Equal("Camp Stove", items[0].Name);
            Assert.Null(items[0].BroughtByUserId);
            Assert.Null(items[0].BagId);

            Assert.Equal(claimedUnpackedItemId, items[1].Id);
            Assert.Equal("First Aid Kit", items[1].Name);
            Assert.Equal(userId, items[1].BroughtByUserId);
            Assert.Null(items[1].BagId);

            Assert.Equal(claimedPackedItemId, items[2].Id);
            Assert.Equal("Tent", items[2].Name);
            Assert.Equal(userId, items[2].BroughtByUserId);
            Assert.Equal(bagId, items[2].BagId);

            var pending = (await db.Database.GetPendingMigrationsAsync()).ToList();
            Assert.Empty(pending);
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await db.Database.EnsureDeletedAsync();
        }
    }

    [Fact]
    public async Task LivePostgres_UpgradeToJournalMembership_ConvertsBothSharingStatesAndDeletesNothing()
    {
        var baseConnectionString = Environment.GetEnvironmentVariable("WEGMARKERL_TEST_POSTGRES");
        if (string.IsNullOrWhiteSpace(baseConnectionString))
        {
            return;
        }

        var options = new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseNpgsql(BuildIsolatedPostgresConnectionString(baseConnectionString, "membership"))
            .Options;
        await using var db = new WegmarkerlDbContext(options);
        try
        {
            await db.Database.EnsureDeletedAsync();
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(DayWeatherMigrationId);

            var now = new DateTimeOffset(2026, 8, 1, 10, 0, 0, TimeSpan.Zero);
            var (owner, joined, kept, undecided, viewer, secondOwner) =
                (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
            foreach (var user in new[] { owner, joined, kept, undecided, viewer, secondOwner })
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO users ("Id", "Email", "DisplayName", "PasswordHash", "Role", "Locale", "IsActive", "IsBootstrapAdmin", "SecurityStamp", "RegisteredViaInviteId", "CreatedAt")
                    VALUES ({user}, {$"{user:N}@wegmarkerl.test"}, {"Someone"}, NULL, {"User"}, {"en"}, {true}, {false}, {"stamp"}, NULL, {now})
                    """);
            }

            var chapterIds = new Dictionary<(Guid Trip, Guid? Owner), Guid>();
            async Task<Guid> SeedTripAsync(bool sharing)
            {
                var tripId = Guid.NewGuid();
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO trips ("Id", "Title", "CreatedByUserId", "SharedJournalEnabled", "RowVersion", "CreatedAt", "UpdatedAt")
                    VALUES ({tripId}, {"Trip"}, {owner}, {sharing}, {1}, {now}, {now})
                    """);
                (Guid User, string Role, bool? UseShared, int AddedAfterDays)[] members =
                [
                    (secondOwner, "Owner", null, 5),
                    (owner, "Owner", sharing ? true : null, 0),
                    (joined, "Editor", sharing ? true : null, 1),
                    (kept, "Editor", sharing ? false : null, 2),
                    (undecided, "Editor", null, 3),
                    (viewer, "Viewer", null, 4)
                ];
                foreach (var m in members)
                {
                    await db.Database.ExecuteSqlInterpolatedAsync($"""
                        INSERT INTO trip_members ("TripId", "UserId", "Role", "UseSharedJournal", "AddedAt")
                        VALUES ({tripId}, {m.User}, {m.Role}, {m.UseShared}, {now.AddDays(m.AddedAfterDays)})
                        """);
                }

                foreach (var chapterOwner in members.Select(m => (Guid?)m.User).Append(null))
                {
                    var id = Guid.NewGuid();
                    chapterIds[(tripId, chapterOwner)] = id;
                    await db.Database.ExecuteSqlInterpolatedAsync($"""
                        INSERT INTO journal_chapters ("Id", "TripId", "OwnerUserId", "SchemaVersion", "DocumentJson", "Revision", "CreatedAt", "UpdatedAt")
                        VALUES ({id}, {tripId}, {chapterOwner}, {1}, {$"doc-{id}"}, {7}, {now}, {now})
                        """);
                }

                return tripId;
            }

            var on = await SeedTripAsync(sharing: true);
            var off = await SeedTripAsync(sharing: false);

            await migrator.MigrateAsync();

            var chapters = await db.JournalChapters.AsNoTracking().ToDictionaryAsync(c => c.Id);
            Assert.Equal(chapterIds.Count, chapters.Count);
            Assert.All(chapters.Values, c => Assert.Equal((7, $"doc-{c.Id}"), (c.Revision, c.DocumentJson)));

            var states = (await db.TripMembers.AsNoTracking().ToListAsync()).ToDictionary(m => (m.TripId, m.UserId), m => m.JournalState);
            Assert.Equal(JournalMemberState.Joined, states[(on, joined)]);
            Assert.Equal(JournalMemberState.Left, states[(on, kept)]);
            Assert.Equal(JournalMemberState.Invited, states[(on, undecided)]);
            Assert.Equal(JournalMemberState.None, states[(on, viewer)]);
            Assert.Equal(JournalMemberState.None, states[(on, owner)]);
            Assert.All(states.Where(s => s.Key.TripId == off), s => Assert.Equal(JournalMemberState.None, s.Value));

            var archivedWhileOn = new Guid?[] { owner, secondOwner, joined };
            foreach (var ((trip, chapterOwner), id) in chapterIds)
            {
                var isLeftoverShared = trip == off && chapterOwner is null;
                var archived = isLeftoverShared || (trip == on && archivedWhileOn.Contains(chapterOwner));
                Assert.Equal(archived ? JournalChapterState.Archived : JournalChapterState.Active, chapters[id].State);
                Assert.Equal(archived, chapters[id].ArchivedAt is not null);
                Assert.Equal(isLeftoverShared ? owner : chapterOwner, chapters[id].OwnerUserId);
            }

            await migrator.MigrateAsync(DayWeatherMigrationId);
            await migrator.MigrateAsync();
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await db.Database.EnsureDeletedAsync();
        }
    }

    [Fact]
    public async Task LivePostgres_UpgradeToJournalOldNoteMark_RewritesBothMarksAndNoText()
    {
        var baseConnectionString = Environment.GetEnvironmentVariable("WEGMARKERL_TEST_POSTGRES");
        if (string.IsNullOrWhiteSpace(baseConnectionString))
        {
            return;
        }

        var options = new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseNpgsql(BuildIsolatedPostgresConnectionString(baseConnectionString, "oldnote"))
            .Options;
        await using var db = new WegmarkerlDbContext(options);
        try
        {
            await db.Database.EnsureDeletedAsync();
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(JournalMembershipMigrationId);

            const string typed = "typed: \"legacyNote\":true, \"legacyNoteEdited\":true";
            string Chapter(string first, string second) => JournalDocumentJson.Serialize(new JournalDocument
            {
                Pages = [new JournalPageDoc { Id = "p", Kind = JournalPageKinds.Opener, Elements = [Element("first"), Element("second"), Element("own")] }]
            }).Replace("\"id\":\"first\"", $"\"id\":\"first\",{first}", StringComparison.Ordinal)
              .Replace("\"id\":\"second\"", $"\"id\":\"second\",{second}", StringComparison.Ordinal);
            JournalElementDoc Element(string id) => new() { Id = id, Type = "note", Text = typed };

            var now = new DateTimeOffset(2026, 8, 1, 10, 0, 0, TimeSpan.Zero);
            var (owner, tripId, chapterId) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
            var before = Chapter("\"legacyNote\":true", "\"legacyNoteEdited\":true");
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO users ("Id", "Email", "DisplayName", "PasswordHash", "Role", "Locale", "IsActive", "IsBootstrapAdmin", "SecurityStamp", "RegisteredViaInviteId", "CreatedAt")
                VALUES ({owner}, {"oldnote@wegmarkerl.test"}, {"Someone"}, NULL, {"User"}, {"en"}, {true}, {false}, {"stamp"}, NULL, {now})
                """);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO trips ("Id", "Title", "CreatedByUserId", "SharedJournalEnabled", "RowVersion", "CreatedAt", "UpdatedAt")
                VALUES ({tripId}, {"Trip"}, {owner}, {false}, {1}, {now}, {now})
                """);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT INTO journal_chapters ("Id", "TripId", "OwnerUserId", "State", "SchemaVersion", "DocumentJson", "Revision", "CreatedAt", "UpdatedAt")
                VALUES ({chapterId}, {tripId}, {owner}, {"Active"}, {2}, {before}, {7}, {now}, {now})
                """);

            await migrator.MigrateAsync();

            var after = await db.JournalChapters.AsNoTracking().SingleAsync();
            Assert.Equal((7, now), (after.Revision, after.UpdatedAt));
            Assert.Equal(Chapter("\"legacyNote\":\"private\"", "\"legacyNote\":\"edited\""), after.DocumentJson);
            Assert.All(JournalDocumentJson.TryDeserialize(after.DocumentJson)!.Pages[0].Elements, e => Assert.Equal(typed, e.Text));

            await migrator.MigrateAsync(JournalMembershipMigrationId);
            Assert.Equal(before, (await db.JournalChapters.AsNoTracking().SingleAsync()).DocumentJson);
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await db.Database.EnsureDeletedAsync();
        }
    }
}
