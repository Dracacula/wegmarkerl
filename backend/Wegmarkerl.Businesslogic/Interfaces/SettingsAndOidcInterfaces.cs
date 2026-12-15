using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.Businesslogic.Interfaces;

public interface IOidcClient
{
    Task<OidcLoginChallenge> BuildLoginChallengeAsync(
        string redirectUri,
        string returnUrl,
        CancellationToken cancellationToken = default);

    Task<OidcUserInfo> ExchangeCodeAsync(
        string code,
        string codeVerifier,
        string expectedNonce,
        string redirectUri,
        CancellationToken cancellationToken = default);
}
