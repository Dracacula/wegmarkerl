using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Wegmarkerl.API.Auth;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.DataAccess.Interfaces;

namespace Wegmarkerl.Mobile;

public sealed record PhoneTrip(Guid Id, string Title, DateOnly? StartDate, DateOnly? EndDate);

public enum CopyOutcome
{
    Copied,
    NotReachable,
    /// <summary>The session on the server has ended.</summary>
    SignedOut,
    /// <summary>More photos and tickets than the server takes in one trip.</summary>
    TooLarge,
    Refused
}

/// <summary>Copies trips from the phone to the connected server, as an export here and an import there. The phone keeps them.</summary>
public sealed class TripCopier(IServiceProvider phone, HttpClient http, string serverOrigin, Func<string?> serverCookies)
{
    public async Task<IReadOnlyList<PhoneTrip>> ListAsync(CancellationToken cancellationToken = default)
    {
        await using var scope = phone.CreateAsyncScope();
        var trips = await scope.ServiceProvider.GetRequiredService<IWegmarkerlDbContext>().Trips
            .AsNoTracking()
            .Select(t => new PhoneTrip(t.Id, t.Title, t.StartDate, t.EndDate))
            .ToListAsync(cancellationToken);
        return [.. trips.OrderByDescending(t => t.StartDate ?? t.EndDate ?? DateOnly.MaxValue).ThenBy(t => t.Title, StringComparer.CurrentCulture)];
    }

    public async Task<CopyOutcome> CopyAsync(Guid tripId, CancellationToken cancellationToken = default)
    {
        try
        {
            using var meRequest = Request(HttpMethod.Get, "/api/auth/me");
            using var me = await http.SendAsync(meRequest, cancellationToken);
            if (me.StatusCode == HttpStatusCode.Unauthorized) return CopyOutcome.SignedOut;
            if (!me.IsSuccessStatusCode) return CopyOutcome.Refused;
            var csrf = (await me.Content.ReadFromJsonAsync<JsonElement>(cancellationToken)).GetProperty("csrfToken").GetString();

            await using var scope = phone.CreateAsyncScope();
            var owner = await scope.ServiceProvider.GetRequiredService<SingleUserOwner>().EnsureAsync(cancellationToken);
            var (zip, fileName) = await scope.ServiceProvider.GetRequiredService<BackupService>()
                .ExportTripZipAsync(tripId, owner.Id, cancellationToken);
            await using (zip)
            {
                if (zip.Length > BackupService.MaxImportBytes) return CopyOutcome.TooLarge;

                using var import = Request(HttpMethod.Post, "/api/trips/import");
                import.Headers.Add(SessionAuthHelper.CsrfHeaderName, csrf);
                var file = new StreamContent(zip);
                file.Headers.ContentType = new MediaTypeHeaderValue("application/zip");
                import.Content = new MultipartFormDataContent { { file, "file", fileName } };
                using var response = await http.SendAsync(import, cancellationToken);
                return response.StatusCode switch
                {
                    _ when response.IsSuccessStatusCode => CopyOutcome.Copied,
                    HttpStatusCode.Unauthorized => CopyOutcome.SignedOut,
                    HttpStatusCode.RequestEntityTooLarge => CopyOutcome.TooLarge,
                    _ => CopyOutcome.Refused
                };
            }
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return CopyOutcome.Refused;
        }
        catch (Exception e) when (e is HttpRequestException or IOException ||
                                  (e is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            return CopyOutcome.NotReachable;
        }
    }

    private HttpRequestMessage Request(HttpMethod method, string path)
    {
        var request = new HttpRequestMessage(method, new Uri(new Uri(serverOrigin), path));
        if (serverCookies() is { Length: > 0 } cookies) request.Headers.Add("Cookie", cookies);
        return request;
    }
}
