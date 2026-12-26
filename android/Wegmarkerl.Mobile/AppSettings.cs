using System.Text.Json;
using System.Text.Json.Serialization;

namespace Wegmarkerl.Mobile;

public enum AppMode
{
    /// <summary>Nothing chosen yet: the first start.</summary>
    New,
    Phone,
    Server
}

/// <summary>What the app remembers outside of the trips: where they are kept, and what was copied to which server.</summary>
public sealed class AppSettings
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    private string _file = string.Empty;

    public AppMode Mode { get; set; } = AppMode.New;
    /// <summary>Kept after going back to the phone, so connecting again needs no typing.</summary>
    public string? ServerOrigin { get; set; }
    public int? PhonePort { get; set; }
    /// <summary>Servers the copy offer was shown for or turned down.</summary>
    public HashSet<string> CopyOfferedFor { get; init; } = [];
    public Dictionary<string, HashSet<Guid>> CopiedTrips { get; init; } = [];

    public static AppSettings Load(string file)
    {
        AppSettings? settings = null;
        try
        {
            settings = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(file), Json);
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException or JsonException)
        {
            // First start, or a damaged file: the trips are stored elsewhere, so asking again loses nothing.
        }

        settings ??= new AppSettings();
        if (settings.Mode == AppMode.Server && settings.ServerOrigin is null) settings.Mode = AppMode.New;
        settings._file = file;
        return settings;
    }

    public void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
        var next = _file + ".new";
        File.WriteAllText(next, JsonSerializer.Serialize(this, Json));
        File.Move(next, _file, overwrite: true);
    }

    public bool WasCopied(string server, Guid trip) => CopiedTrips.TryGetValue(server, out var trips) && trips.Contains(trip);

    public void RememberCopy(string server, Guid trip)
    {
        if (!CopiedTrips.TryGetValue(server, out var trips)) CopiedTrips[server] = trips = [];
        trips.Add(trip);
    }
}
