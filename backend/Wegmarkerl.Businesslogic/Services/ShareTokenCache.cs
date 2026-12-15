using Microsoft.Extensions.Caching.Memory;

namespace Wegmarkerl.Businesslogic.Services;

/// <summary>
/// Short-lived memory of which share tokens are active, so map tiles (one request per tile) don't
/// each query the database. "Invalid" always wins over "active", so revoking or deleting a link is
/// never undone by a lookup that was still in flight.
/// </summary>
public sealed class ShareTokenCache(IMemoryCache cache)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(30);

    private static string ActiveKey(string token) => $"share-active:{token}";

    private static string InvalidKey(string token) => $"share-invalid:{token}";

    /// <returns>true/false when known, null when the database must be asked.</returns>
    public bool? Lookup(string token)
    {
        if (cache.TryGetValue(InvalidKey(token), out bool _)) return false;
        if (cache.TryGetValue(ActiveKey(token), out bool _)) return true;
        return null;
    }

    public void RememberActive(string token, TimeSpan lifetime)
    {
        if (lifetime > TimeSpan.Zero)
        {
            cache.Set(ActiveKey(token), true, new MemoryCacheEntryOptions
            {
                AbsoluteExpirationRelativeToNow = lifetime < Lifetime ? lifetime : Lifetime,
                Size = 1
            });
        }
    }

    public void RememberInvalid(string token)
    {
        cache.Remove(ActiveKey(token));
        cache.Set(InvalidKey(token), true, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = Lifetime,
            Size = 1
        });
    }
}
