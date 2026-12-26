using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Connections;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Wegmarkerl.API;
using Wegmarkerl.API.Auth;

namespace Wegmarkerl.Mobile;

public sealed record PhoneServerOptions(
    PhoneData Data,
    string WebRoot,
    string Version,
    string Locale,
    string OwnerName,
    int? PreferredPort = null,
    ILoggerProvider? Log = null);

/// <summary>The complete Wegmarkerl server inside the app, reachable only with the key of this run.</summary>
public sealed class PhoneServer : IAsyncDisposable
{
    // Below the range the system hands out for outgoing connections, so the port is still free at the next start.
    private const int FirstPort = 20_000;
    private const int LastPort = 29_999;
    private const int PortAttempts = 20;

    private readonly WebApplication _app;

    private PhoneServer(WebApplication app, int port, string accessKey)
    {
        _app = app;
        Port = port;
        AccessKey = accessKey;
    }

    /// <summary>Kept between starts: the web view stores settings such as the theme per address.</summary>
    public int Port { get; }
    public string AccessKey { get; }
    public string Origin => OriginFor(Port).GetLeftPart(UriPartial.Authority);
    public string AccessCookie => $"{SingleUserMode.AccessCookieName}={AccessKey}; Path=/; HttpOnly; SameSite=Strict";
    public IServiceProvider Services => _app.Services;
    /// <summary>The app could not start with a restored backup, so the trips from before are back.</summary>
    public bool RestoreUndone { get; private init; }

    /// <summary>
    /// Every port has a loopback address of its own. The web view sends cookies to all ports of a host, so on a shared
    /// address another app listening on an earlier port would be sent the key.
    /// </summary>
    public static Uri OriginFor(int port) => new($"http://{AddressFor(port)}:{port}");

    private static IPAddress AddressFor(int port) => new([127, (byte)(port >> 8), (byte)port, 1]);

    public static async Task<PhoneServer> StartAsync(PhoneServerOptions options, CancellationToken cancellationToken = default)
    {
        options.Data.Prepare();
        PhoneServer server;
        try
        {
            server = await ListenAsync(options, restoreUndone: false, cancellationToken);
        }
        catch (Exception e) when (e is not OperationCanceledException && options.Data.IsRestoreUnproven)
        {
            options.Data.UndoRestore();
            return await ListenAsync(options, restoreUndone: true, cancellationToken);
        }
        options.Data.KeepRestored();
        return server;
    }

    private static async Task<PhoneServer> ListenAsync(PhoneServerOptions options, bool restoreUndone, CancellationToken cancellationToken)
    {
        var accessKey = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));

        for (var attempt = 0; ; attempt++)
        {
            var port = attempt == 0 && options.PreferredPort is { } preferred
                ? preferred
                : RandomNumberGenerator.GetInt32(FirstPort, LastPort + 1);
            var app = Build(options, port, accessKey);
            try
            {
                await app.InitializeWegmarkerlAsync();
                app.UseWegmarkerlServer();
                await app.StartAsync(cancellationToken);
                return new PhoneServer(app, port, accessKey) { RestoreUndone = restoreUndone };
            }
            catch (IOException e) when (IsPortTaken(e) && attempt < PortAttempts)
            {
                await app.DisposeAsync();
            }
            catch
            {
                await app.DisposeAsync();
                SqliteConnection.ClearAllPools();
                throw;
            }
        }
    }

    private static bool IsPortTaken(IOException error) =>
        error.InnerException is AddressInUseException or
            SocketException { SocketErrorCode: SocketError.AddressAlreadyInUse or SocketError.AccessDenied };

    private static WebApplication Build(PhoneServerOptions options, int port, string accessKey)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = typeof(WegmarkerlServer).Assembly.GetName().Name,
            EnvironmentName = "Production",
            ContentRootPath = options.Data.Live,
            WebRootPath = options.WebRoot,
            Args = ["--hostBuilder:reloadConfigOnChange=false"]
        });
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Database:Provider"] = "Sqlite",
            ["ConnectionStrings:Default"] = $"Data Source={options.Data.Database}",
            ["Storage:UploadsPath"] = options.Data.Uploads,
            ["Storage:DataProtectionKeysPath"] = options.Data.Keys,
            ["Wegmarkerl:Version"] = options.Version,
            ["Wegmarkerl:SingleUser:Enabled"] = "true",
            ["Wegmarkerl:SingleUser:AccessKey"] = accessKey,
            ["Wegmarkerl:SingleUser:DisplayName"] = options.OwnerName,
            ["Wegmarkerl:SingleUser:Locale"] = options.Locale,
            ["Logging:LogLevel:Default"] = "Warning"
        });
        builder.Logging.ClearProviders();
        if (options.Log is not null) builder.Logging.AddProvider(options.Log);
        builder.WebHost.ConfigureKestrel(kestrel => kestrel.Listen(AddressFor(port), port));
        builder.AddWegmarkerlServer();
        return builder.Build();
    }

    public async ValueTask DisposeAsync()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            await _app.StopAsync(timeout.Token);
        }
        catch (OperationCanceledException)
        {
            // Open requests are cut off; the process or a restart follows.
        }
        await _app.DisposeAsync();
        // Pooled connections keep the old file open, which a restore is about to replace.
        SqliteConnection.ClearAllPools();
    }
}
