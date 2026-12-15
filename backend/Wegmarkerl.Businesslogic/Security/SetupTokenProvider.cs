using System.Security.Cryptography;
using System.Text;

namespace Wegmarkerl.Businesslogic.Security;

/// <summary>
/// One-time secret that must accompany the very first registration on an empty instance,
/// so a stranger who reaches a fresh deployment first cannot claim the admin account.
/// Taken from configuration (<c>Wegmarkerl:SetupToken</c>) when set, otherwise generated
/// once per process and written to the server log at startup.
/// </summary>
public sealed class SetupTokenProvider
{
    private readonly byte[] _tokenHash;

    public SetupTokenProvider(string? configuredToken)
    {
        var trimmed = configuredToken?.Trim();
        IsConfigured = !string.IsNullOrEmpty(trimmed);
        Token = IsConfigured
            ? trimmed!
            : Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        _tokenHash = Hash(Token);
    }

    public string Token { get; }

    public bool IsConfigured { get; }

    public bool Matches(string? candidate)
    {
        var trimmed = candidate?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return false;
        }

        return CryptographicOperations.FixedTimeEquals(Hash(trimmed), _tokenHash);
    }

    private static byte[] Hash(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
}
