using System.Net;
using System.Net.Http.Json;
using System.Security.Authentication;
using System.Text.Json;

namespace Wegmarkerl.Mobile;

public enum ProbeOutcome
{
    Found,
    InvalidAddress,
    /// <summary>An unencrypted address outside the home network.</summary>
    NotEncrypted,
    NotReachable,
    /// <summary>Reached, but its certificate is not one the phone trusts.</summary>
    CertificateNotTrusted,
    NotWegmarkerl
}

public sealed record ProbeResult(ProbeOutcome Outcome, string? Origin = null, string? Version = null)
{
    public bool Encrypted => Origin?.StartsWith("https://", StringComparison.Ordinal) == true;
}

/// <summary>Finds out whether a Wegmarkerl server answers at an address.</summary>
public sealed class ServerProbe(HttpClient http)
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(8);

    /// <summary>What a proxy answers for a server that is down.</summary>
    public static bool IsDown(int status) => status is 502 or 503 or 504 or 530;

    public async Task<ProbeResult> CheckAsync(string? typed, CancellationToken cancellationToken = default)
    {
        var candidates = ServerAddress.Candidates(typed);
        if (candidates.Count == 0) return new ProbeResult(ProbeOutcome.InvalidAddress);
        if (!candidates.All(ServerAddress.IsAllowed)) return new ProbeResult(ProbeOutcome.NotEncrypted);

        var best = new ProbeResult(ProbeOutcome.NotReachable);
        foreach (var candidate in candidates)
        {
            var result = await CheckOriginAsync(candidate, cancellationToken);
            if (result.Outcome == ProbeOutcome.Found) return result;
            if (result.Outcome > best.Outcome) best = result;
        }
        return best;
    }

    private async Task<ProbeResult> CheckOriginAsync(Uri origin, CancellationToken cancellationToken)
    {
        using var patience = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        patience.CancelAfter(Patience);
        try
        {
            using var health = await http.GetAsync(new Uri(origin, "/healthz"), patience.Token);
            // A server that moves http to https answers from its final address.
            var final = ServerAddress.OriginOf(health.RequestMessage?.RequestUri ?? origin);
            if (!ServerAddress.IsAllowed(final)) return new ProbeResult(ProbeOutcome.NotEncrypted);
            if (!health.IsSuccessStatusCode) return Refused(health.StatusCode);

            var answer = await health.Content.ReadFromJsonAsync<JsonElement>(patience.Token);
            var status = await http.GetFromJsonAsync<JsonElement>(new Uri(final, "/api/auth/status"), patience.Token);
            return Text(answer, "status") == "ok" && Text(answer, "version") is { } version && Has(status, "oidcEnabled")
                ? new ProbeResult(ProbeOutcome.Found, final.GetLeftPart(UriPartial.Authority), version)
                : new ProbeResult(ProbeOutcome.NotWegmarkerl);
        }
        catch (Exception e) when (e is JsonException or NotSupportedException or InvalidOperationException)
        {
            return new ProbeResult(ProbeOutcome.NotWegmarkerl);
        }
        catch (HttpRequestException e) when (e.StatusCode is { } status)
        {
            return Refused(status);
        }
        catch (HttpRequestException e)
        {
            var certificate = e.HttpRequestError == HttpRequestError.SecureConnectionError && e.InnerException is AuthenticationException;
            return new ProbeResult(certificate ? ProbeOutcome.CertificateNotTrusted : ProbeOutcome.NotReachable);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return new ProbeResult(ProbeOutcome.NotReachable);
        }
    }

    private static ProbeResult Refused(HttpStatusCode status) =>
        new(IsDown((int)status) ? ProbeOutcome.NotReachable : ProbeOutcome.NotWegmarkerl);

    private static bool Has(JsonElement json, string name) => json.ValueKind == JsonValueKind.Object && json.TryGetProperty(name, out _);

    private static string? Text(JsonElement json, string name) =>
        Has(json, name) && json.GetProperty(name).ValueKind == JsonValueKind.String ? json.GetProperty(name).GetString() : null;
}
