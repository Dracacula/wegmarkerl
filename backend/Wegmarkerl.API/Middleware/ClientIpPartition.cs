using System.Net;

namespace Wegmarkerl.API.Middleware;

/// <summary>
/// Rate-limit partition key for the client address. IPv6 clients usually control a whole /64
/// (and can rotate addresses within it freely), so they share one partition per /64 prefix.
/// IPv4 and IPv4-mapped IPv6 addresses stay keyed per address.
/// </summary>
public static class ClientIpPartition
{
    public static string KeyFor(IPAddress? address)
    {
        if (address is null)
        {
            return "unknown";
        }

        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily != System.Net.Sockets.AddressFamily.InterNetworkV6)
        {
            return address.ToString();
        }

        Span<byte> bytes = stackalloc byte[16];
        address.TryWriteBytes(bytes, out _);
        bytes[8..].Clear();
        return $"{new IPAddress(bytes)}/64";
    }

    public static string KeyFor(HttpContext context) => KeyFor(context.Connection.RemoteIpAddress);
}
