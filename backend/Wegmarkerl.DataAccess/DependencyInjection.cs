using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.DataAccess.Interfaces;
using Wegmarkerl.DataAccess.Persistence;
using Wegmarkerl.DataAccess.Settings;

namespace Wegmarkerl.DataAccess;

public static class DependencyInjection
{
    public const string SqliteMigrationsAssembly = "Wegmarkerl.DataAccess.Sqlite";

    public static IServiceCollection AddWegmarkerlDataAccess(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var dbProvider = configuration["Database:Provider"] ?? "PostgreSql";
        var connectionString = configuration.GetConnectionString("Default")
            ?? configuration["Database:ConnectionString"]
            ?? "Host=localhost;Database=wegmarkerl;Username=wegmarkerl;Password=wegmarkerl";

        services.AddDbContext<WegmarkerlDbContext>(options =>
        {
            if (string.Equals(dbProvider, "Sqlite", StringComparison.OrdinalIgnoreCase))
            {
                options.UseSqlite(connectionString, o => o
                    .UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery)
                    .MigrationsAssembly(SqliteMigrationsAssembly));
            }
            else
            {
                options.UseNpgsql(connectionString, o => o.UseQuerySplittingBehavior(QuerySplittingBehavior.SplitQuery));
            }
        });

        services.AddScoped<IWegmarkerlDbContext>(sp => sp.GetRequiredService<WegmarkerlDbContext>());
        services.AddScoped<DatabaseInitializer>();

        var keysPath = configuration["Storage:DataProtectionKeysPath"];
        var dpAppName = configuration["Storage:DataProtectionApplicationName"]?.Trim();
        if (string.IsNullOrWhiteSpace(dpAppName))
        {
            dpAppName = "Wegmarkerl";
        }
        var dp = services.AddDataProtection().SetApplicationName(dpAppName);
        if (!string.IsNullOrWhiteSpace(keysPath))
        {
            Directory.CreateDirectory(keysPath);
            dp.PersistKeysToFileSystem(new DirectoryInfo(keysPath));
        }

        services.AddSingleton<ISettingsStore, DataProtectionSettingsStore>();

        return services;
    }
}
