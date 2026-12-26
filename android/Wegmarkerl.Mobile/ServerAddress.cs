using System.Net;
using System.Net.Sockets;

namespace Wegmarkerl.Mobile;

/// <summary>Turns what a person types into the addresses to try. Unencrypted ones only inside the home network.</summary>
public static class ServerAddress
{
    private static readonly string[] HomeSuffixes = [".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain", ".fritz.box"];

    /// <summary>Empty when the text is no address at all.</summary>
    public static IReadOnlyList<Uri> Candidates(string? typed)
    {
        var text = typed?.Trim() ?? string.Empty;
        var hasScheme = text.Contains("://", StringComparison.Ordinal);
        if (!Uri.TryCreate(hasScheme ? text : $"https://{text}", UriKind.Absolute, out var uri) ||
            uri.Scheme is not ("https" or "http") ||
            uri.UserInfo.Length > 0 ||
            uri.HostNameType is UriHostNameType.Unknown or UriHostNameType.Basic)
        {
            return [];
        }

        var origin = OriginOf(uri);
        if (hasScheme || !IsHomeNetwork(origin)) return [origin];
        // Typed without a port, "https://nas" means 443 and "http://nas" means 80; a typed port is the same for both.
        return [origin, new UriBuilder(origin) { Scheme = "http", Port = uri.IsDefaultPort ? -1 : uri.Port }.Uri];
    }

    /// <summary>Names with umlauts in the form browsers use for an origin, so that both can be compared.</summary>
    public static Uri OriginOf(Uri address) => new UriBuilder(address.Scheme, address.IdnHost, address.IsDefaultPort ? -1 : address.Port).Uri;

    public static bool IsAllowed(Uri address) => address.Scheme == "https" || (address.Scheme == "http" && IsHomeNetwork(address));

    public static bool IsHomeNetwork(Uri address)
    {
        if (address.HostNameType == UriHostNameType.Dns)
        {
            var host = address.Host;
            return !host.Contains('.') || HomeSuffixes.Any(s => host.EndsWith(s, StringComparison.OrdinalIgnoreCase));
        }

        return IPAddress.TryParse(address.Host.Trim('[', ']'), out var ip) && IsPrivate(ip);
    }

    private static bool IsPrivate(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip)) return true;
        if (ip.AddressFamily == AddressFamily.InterNetworkV6) return ip.IsIPv6LinkLocal || ip.IsIPv6UniqueLocal;

        var b = ip.GetAddressBytes();
        return b[0] == 10 ||
               (b[0] == 172 && b[1] is >= 16 and <= 31) ||
               (b[0] == 192 && b[1] == 168) ||
               (b[0] == 169 && b[1] == 254) ||
               (b[0] == 100 && b[1] is >= 64 and <= 127);
    }
}
