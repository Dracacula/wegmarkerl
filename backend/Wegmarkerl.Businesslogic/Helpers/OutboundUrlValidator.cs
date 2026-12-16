using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace Wegmarkerl.Businesslogic.Helpers;

public sealed class OutboundUrlOptions
{
    public bool AllowPrivateProviderUrls { get; init; }

    /// <summary>
    /// Exact hostnames (e.g. Docker Compose service names like <c>valhalla</c>) permitted to use
    /// plain HTTP and private/Docker IPs without loosening SSRF rules globally.
    /// Cloud metadata and link-local addresses stay blocked even for trusted hosts.
    /// </summary>
    public IReadOnlySet<string> TrustedProviderHosts { get; init; } =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public static IReadOnlySet<string> ParseTrustedHosts(string? raw)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(raw))
        {
            return set;
        }

        foreach (var entry in raw.Split([',', ';', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var host = entry.TrimEnd('.');
            if (!string.IsNullOrEmpty(host) && !OutboundUrlValidator.IsMetadataHostname(host))
            {
                set.Add(host);
            }
        }

        return set;
    }

    public bool IsTrustedHostUrl(string? rawUrl)
    {
        if (TrustedProviderHosts.Count == 0 || string.IsNullOrWhiteSpace(rawUrl))
        {
            return false;
        }

        if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var uri))
        {
            return false;
        }

        var host = uri.IdnHost.TrimEnd('.');
        return !OutboundUrlValidator.IsMetadataHostname(host) && TrustedProviderHosts.Contains(host);
    }
}

public static partial class OutboundUrlValidator
{
    private static readonly TimeSpan DnsTimeout = TimeSpan.FromSeconds(1);

    public const string SelfHostedTilesPrefix = "/api/map/selfhosted/";

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.pmtiles$", RegexOptions.CultureInvariant)]
    private static partial Regex SafePmTilesFileNameRegex();

    public static bool IsSafePmTilesFileName(string? fileName) =>
        !string.IsNullOrWhiteSpace(fileName) &&
        !fileName.Contains("..", StringComparison.Ordinal) &&
        SafePmTilesFileNameRegex().IsMatch(fileName);

    /// <summary>
    /// Returns true for a safe same-origin self-hosted PMTiles path such as
    /// <c>/api/map/selfhosted/region.pmtiles</c> or <c>pmtiles:///api/map/selfhosted/region.pmtiles</c>.
    /// </summary>
    public static bool IsSafeSameOriginSelfHostedTilePath(string? rawUrl)
    {
        var trimmed = rawUrl?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return false;
        }

        if (trimmed.StartsWith("pmtiles://", StringComparison.OrdinalIgnoreCase))
        {
            trimmed = trimmed["pmtiles://".Length..];
        }

        if (!trimmed.StartsWith(SelfHostedTilesPrefix, StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        var fileName = trimmed[SelfHostedTilesPrefix.Length..];
        return IsSafePmTilesFileName(fileName);
    }

    public static async Task ValidateAsync(
        string? rawUrl,
        string fieldName,
        bool allowPrivateProviderUrls,
        CancellationToken cancellationToken = default,
        IReadOnlySet<string>? trustedProviderHosts = null)
    {
        var trimmed = rawUrl?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return;
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            throw new ValidationException($"{fieldName} must be a valid absolute URL.");
        }

        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            throw new ValidationException($"{fieldName} must not contain embedded credentials.");
        }

        if (string.IsNullOrWhiteSpace(uri.Host))
        {
            throw new ValidationException($"{fieldName} must include a valid host.");
        }

        var host = uri.IdnHost.TrimEnd('.');
        var isTrustedHost = trustedProviderHosts is not null &&
            !IsMetadataHostname(host) &&
            trustedProviderHosts.Contains(host);
        var allowPrivateForTarget = allowPrivateProviderUrls || isTrustedHost;

        var isHttps = uri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase);
        var isHttp = uri.Scheme.Equals(Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase);

        if (!isHttps && !(allowPrivateForTarget && isHttp))
        {
            throw new ValidationException(allowPrivateForTarget
                ? $"{fieldName} must use http or https."
                : $"{fieldName} must use https.");
        }

        // Private/LAN targets may be allowed for self-hosted providers or trusted hosts, but cloud
        // metadata endpoints and link-local addresses are never legitimate provider URLs.
        if (allowPrivateForTarget ? IsMetadataHostname(host) : IsBlockedHostname(host))
        {
            throw new ValidationException($"{fieldName} cannot target localhost or internal metadata hosts.");
        }

        Func<IPAddress, bool> isBlocked = allowPrivateForTarget ? IsAlwaysBlockedAddress : IsDisallowedAddress;

        var ipCandidate = uri.DnsSafeHost;
        if (IPAddress.TryParse(ipCandidate, out var literalIp))
        {
            if (isBlocked(literalIp))
            {
                throw new ValidationException(allowPrivateForTarget
                    ? $"{fieldName} cannot target link-local or cloud metadata IP addresses."
                    : $"{fieldName} cannot target private, loopback, or link-local IP addresses.");
            }
            return;
        }

        using var dnsCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        dnsCts.CancelAfter(DnsTimeout);

        try
        {
            var addresses = await Dns.GetHostAddressesAsync(host, dnsCts.Token);
            foreach (var addr in addresses)
            {
                if (isBlocked(addr))
                {
                    throw new ValidationException(allowPrivateForTarget
                        ? $"{fieldName} resolves to a link-local or cloud metadata IP address."
                        : $"{fieldName} resolves to a private, loopback, or link-local IP address.");
                }
            }
        }
        catch (SocketException)
        {
            // Offline or unresolvable host (e.g., synthetic domains in offline tests);
            // scheme, userinfo, hostname, and IP-literal checks above already passed.
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // DNS lookup timed out in offline/firewalled environment.
        }
    }

    public static bool IsBlockedHostname(string host)
    {
        if (string.IsNullOrWhiteSpace(host))
        {
            return true;
        }

        return host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || host.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase)
            || host.Equals("ip6-localhost", StringComparison.OrdinalIgnoreCase)
            || host.Equals("ip6-loopback", StringComparison.OrdinalIgnoreCase)
            || IsMetadataHostname(host);
    }

    public static bool IsMetadataHostname(string host)
    {
        if (string.IsNullOrWhiteSpace(host))
        {
            return true;
        }

        return host.Equals("metadata.google.internal", StringComparison.OrdinalIgnoreCase)
            || host.Equals("metadata.goog", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// Addresses that stay blocked even when private provider URLs are allowed:
    /// unspecified, link-local (169.254.0.0/16 hosts the AWS/GCP/Azure/OCI metadata services),
    /// the AWS IPv6 metadata address, multicast and reserved ranges.
    /// </summary>
    public static bool IsAlwaysBlockedAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            var bytes = address.GetAddressBytes();
            return bytes[0] == 0
                || (bytes[0] == 169 && bytes[1] == 254)
                || bytes[0] >= 224;
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            return address.Equals(IPAddress.IPv6Any)
                || address.Equals(IPAddress.IPv6None)
                || address.IsIPv6LinkLocal
                || address.IsIPv6Multicast
                || address.Equals(AwsIpv6Metadata);
        }

        return true;
    }

    private static readonly IPAddress AwsIpv6Metadata = IPAddress.Parse("fd00:ec2::254");

    public static bool IsDisallowedAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            var bytes = address.GetAddressBytes();
            var b0 = bytes[0];
            var b1 = bytes[1];
            var b2 = bytes[2];

            return b0 == 0                                          // 0.0.0.0/8 (unspecified / current network)
                || b0 == 10                                         // 10.0.0.0/8 (RFC 1918 private)
                || (b0 == 100 && b1 is >= 64 and <= 127)            // 100.64.0.0/10 (RFC 6598 CGNAT / cloud metadata)
                || b0 == 127                                        // 127.0.0.0/8 (loopback)
                || (b0 == 169 && b1 == 254)                         // 169.254.0.0/16 (link-local & AWS/GCP/Azure metadata)
                || (b0 == 172 && b1 is >= 16 and <= 31)             // 172.16.0.0/12 (RFC 1918 private)
                || (b0 == 192 && b1 == 0 && b2 == 0)                // 192.0.0.0/24 (IETF protocol assignments)
                || (b0 == 192 && b1 == 168)                         // 192.168.0.0/16 (RFC 1918 private)
                || (b0 == 198 && b1 is 18 or 19)                    // 198.18.0.0/15 (benchmarking)
                || b0 >= 224;                                       // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (IPAddress.IsLoopback(address)
                || address.Equals(IPAddress.IPv6Any)
                || address.Equals(IPAddress.IPv6None)
                || address.IsIPv6LinkLocal
                || address.IsIPv6SiteLocal
                || address.IsIPv6Multicast)
            {
                return true;
            }

            var bytes = address.GetAddressBytes();

            // fc00::/7 (unique local IPv6)
            if ((bytes[0] & 0xFE) == 0xFC)
            {
                return true;
            }

            // Deprecated IPv4-compatible IPv6 ::a.b.c.d (first 12 bytes zero)
            var allFirst12Zero = true;
            for (var i = 0; i < 12; i++)
            {
                if (bytes[i] != 0)
                {
                    allFirst12Zero = false;
                    break;
                }
            }
            if (allFirst12Zero)
            {
                return IsDisallowedAddress(new IPAddress(bytes[12..16]));
            }
        }

        return false;
    }
}
