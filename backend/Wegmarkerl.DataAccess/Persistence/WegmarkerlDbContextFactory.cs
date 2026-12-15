using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Wegmarkerl.DataAccess.Persistence;

public sealed class WegmarkerlDbContextFactory : IDesignTimeDbContextFactory<WegmarkerlDbContext>
{
    public WegmarkerlDbContext CreateDbContext(string[] args)
    {
        var connectionString = Environment.GetEnvironmentVariable("WEGMARKERL_DESIGN_CONNECTION_STRING")
            ?? "Host=localhost;Database=wegmarkerl;Username=wegmarkerl;Password=wegmarkerl";

        var optionsBuilder = new DbContextOptionsBuilder<WegmarkerlDbContext>()
            .UseNpgsql(connectionString);

        return new WegmarkerlDbContext(optionsBuilder.Options);
    }
}
