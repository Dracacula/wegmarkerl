using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Businesslogic.Interfaces;

public sealed record RouteCalculationJob(
    Guid LegId,
    int ExpectedRouteVersion,
    long ExpectedSettingsVersion,
    TravelMode Mode,
    double FromLat,
    double FromLon,
    double ToLat,
    double ToLon,
    bool BypassCache = false,
    DateTimeOffset? DepartureTimeUtc = null);

public interface IRouteCalculationQueue
{
    void Enqueue(RouteCalculationJob job);
    void Cancel(Guid legId);
    void CancelMany(IEnumerable<Guid> legIds);
    Task WaitForIdleAsync(CancellationToken cancellationToken = default);
}
