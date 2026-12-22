using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Wegmarkerl.Integration.Tests;

public sealed class MutableTimeProvider(DateTimeOffset initialUtc, TimeZoneInfo? localZone = null) : TimeProvider
{
    public DateTimeOffset CurrentUtc { get; set; } = initialUtc;
    public override DateTimeOffset GetUtcNow() => CurrentUtc;
    public override TimeZoneInfo LocalTimeZone => localZone ?? TimeZoneInfo.Utc;
}

public static class TestClock
{
    public static (WebApplicationFactory<Program> App, MutableTimeProvider Clock) CreateApp(
        WegmarkerlWebApplicationFactory baseFactory,
        DateTimeOffset initialUtc,
        TimeZoneInfo? localZone = null,
        Action<IServiceCollection>? configure = null)
    {
        var clock = new MutableTimeProvider(initialUtc, localZone);
        var app = baseFactory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<TimeProvider>();
                services.AddSingleton<TimeProvider>(clock);
                configure?.Invoke(services);
            }));
        return (app, clock);
    }
}
