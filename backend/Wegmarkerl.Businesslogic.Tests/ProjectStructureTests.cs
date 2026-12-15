using System.Reflection;
using Wegmarkerl.Businesslogic.Rules;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.Entities;
using Wegmarkerl.Entities.DTOs;
using Wegmarkerl.Entities.Enums;
using Wegmarkerl.Entities.Helpers;
using Xunit;

namespace Wegmarkerl.Businesslogic.Tests;

/// <summary>
/// Guards the strict backend hierarchy API -> Businesslogic -> DataAccess -> Entities: Entities stays
/// framework-free, entity CLR names match the "Wegmarkerl.Entities.&lt;T&gt;" strings baked into the
/// EF migration snapshots, and no layer references a layer above it.
/// </summary>
public sealed class ProjectStructureTests
{
    private static readonly Assembly EntitiesAssembly = typeof(Trip).Assembly;
    private static readonly Assembly DataAccessAssembly = typeof(IWegmarkerlDbContext).Assembly;
    private static readonly Assembly BusinesslogicAssembly = typeof(RippleTimeCalculator).Assembly;

    private static readonly string[] AllowedEntitiesNamespaces =
    [
        "Wegmarkerl.Entities",
        "Wegmarkerl.Entities.Enums",
        "Wegmarkerl.Entities.DTOs",
        "Wegmarkerl.Entities.Helpers",
    ];

    private static List<string> ReferencedNames(Assembly assembly) =>
        assembly.GetReferencedAssemblies().Select(a => a.Name ?? string.Empty).ToList();

    [Fact]
    public void LayerAssemblies_HaveExpectedNames()
    {
        Assert.Equal("Wegmarkerl.Entities", EntitiesAssembly.GetName().Name);
        Assert.Equal("Wegmarkerl.DataAccess", DataAccessAssembly.GetName().Name);
        Assert.Equal("Wegmarkerl.Businesslogic", BusinesslogicAssembly.GetName().Name);
    }

    [Fact]
    public void EntitiesAssembly_ReferencesOnlyBaseClassLibrary()
    {
        var nonBcl = ReferencedNames(EntitiesAssembly)
            .Where(n => !(n.StartsWith("System", StringComparison.Ordinal) || n is "netstandard" or "mscorlib"))
            .ToList();

        Assert.Empty(nonBcl);
    }

    [Theory]
    [InlineData(typeof(AppSetting))]
    [InlineData(typeof(Attachment))]
    [InlineData(typeof(Category))]
    [InlineData(typeof(CountryScratch))]
    [InlineData(typeof(ExternalLogin))]
    [InlineData(typeof(GroupPackingCategory))]
    [InlineData(typeof(GroupPackingItem))]
    [InlineData(typeof(JournalNote))]
    [InlineData(typeof(PackingBag))]
    [InlineData(typeof(PackingCategory))]
    [InlineData(typeof(PackingDismissal))]
    [InlineData(typeof(PackingItem))]
    [InlineData(typeof(PackingList))]
    [InlineData(typeof(PasswordResetToken))]
    [InlineData(typeof(ShareLink))]
    [InlineData(typeof(TravelLeg))]
    [InlineData(typeof(Trip))]
    [InlineData(typeof(TripDay))]
    [InlineData(typeof(TripInvite))]
    [InlineData(typeof(TripMember))]
    [InlineData(typeof(TripStop))]
    [InlineData(typeof(User))]
    public void EntityTypes_LiveInFlatEntitiesNamespace_MatchingMigrationSnapshotStrings(Type entityType)
    {
        Assert.Equal($"Wegmarkerl.Entities.{entityType.Name}", entityType.FullName);
    }

    [Fact]
    public void EntitiesAssembly_ExposesOnlyEntitiesEnumsDtosAndHelpersNamespaces()
    {
        var unexpected = EntitiesAssembly.GetExportedTypes()
            .Where(t => !AllowedEntitiesNamespaces.Contains(t.Namespace))
            .Select(t => t.FullName)
            .ToList();

        Assert.Empty(unexpected);
    }

    [Theory]
    [InlineData(typeof(ShareScopeType), "Wegmarkerl.Entities.Enums")]
    [InlineData(typeof(PackingCandidateState), "Wegmarkerl.Entities.Enums")]
    [InlineData(typeof(AtlasCountryState), "Wegmarkerl.Entities.Enums")]
    [InlineData(typeof(RuntimeSettings), "Wegmarkerl.Entities.DTOs")]
    [InlineData(typeof(GoogleKeyProblem), "Wegmarkerl.Entities.DTOs")]
    [InlineData(typeof(DtoMapper), "Wegmarkerl.Entities.Helpers")]
    [InlineData(typeof(DefaultCategories), "Wegmarkerl.Entities.Helpers")]
    public void SharedTypes_LiveInEntitiesAssembly(Type type, string expectedNamespace)
    {
        Assert.Same(EntitiesAssembly, type.Assembly);
        Assert.Equal(expectedNamespace, type.Namespace);
    }

    [Fact]
    public void DataAccessAssembly_ReferencesEntities_AndNeverBusinesslogicOrApi()
    {
        var referenced = ReferencedNames(DataAccessAssembly);

        Assert.Contains("Wegmarkerl.Entities", referenced);
        Assert.DoesNotContain("Wegmarkerl.Businesslogic", referenced);
        Assert.DoesNotContain("Wegmarkerl.API", referenced);
    }

    [Fact]
    public void BusinesslogicAssembly_ReferencesDataAccess_AndNeverApi()
    {
        var referenced = ReferencedNames(BusinesslogicAssembly);

        Assert.Contains("Wegmarkerl.DataAccess", referenced);
        Assert.DoesNotContain("Wegmarkerl.API", referenced);
    }
}
