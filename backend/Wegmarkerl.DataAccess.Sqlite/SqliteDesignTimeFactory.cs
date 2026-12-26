using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Wegmarkerl.DataAccess.Persistence;

namespace Wegmarkerl.DataAccess.Sqlite;

public sealed class SqliteDesignTimeFactory : IDesignTimeDbContextFactory<WegmarkerlDbContext>
{
    public WegmarkerlDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseSqlite("Data Source=design-time.db", o => o.MigrationsAssembly(DependencyInjection.SqliteMigrationsAssembly))
            .Options);
}
