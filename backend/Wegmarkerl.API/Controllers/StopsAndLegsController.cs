using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Wegmarkerl.API.Auth;
using Wegmarkerl.Businesslogic.Services;
using Wegmarkerl.Entities.DTOs;

namespace Wegmarkerl.API.Controllers;

[ApiController]
[Route("api/trips/{tripId:guid}")]
[Authorize]
public sealed class StopsAndLegsController(StopReorderService stops, RoutingService routing) : ControllerBase
{
    [HttpPost("days/{dayId:guid}/stops")]
    public async Task<IActionResult> CreateStop(Guid tripId, Guid dayId, CreateStopRequest request, CancellationToken ct)
    {
        var res = await stops.CreateStopAsync(tripId, dayId, SessionAuthHelper.GetRequiredUserId(User), request, ct);
        return Created($"/api/trips/{tripId}/stops/{res.Stop.Id}", res);
    }

    [HttpPatch("stops/{stopId:guid}")]
    public async Task<IActionResult> UpdateStop(Guid tripId, Guid stopId, UpdateStopRequest request, CancellationToken ct) =>
        Ok(await stops.UpdateStopAsync(tripId, stopId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpPost("stops/reorder")]
    public async Task<IActionResult> ReorderStop(Guid tripId, ReorderStopRequest request, CancellationToken ct) =>
        Ok(await stops.ReorderOrMoveStopAsync(tripId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [HttpDelete("stops/{stopId:guid}")]
    public async Task<IActionResult> DeleteStop(Guid tripId, Guid stopId, CancellationToken ct) =>
        Ok(await stops.DeleteStopAsync(tripId, stopId, SessionAuthHelper.GetRequiredUserId(User), ct));

    [HttpPost("days/{dayId:guid}/times")]
    public async Task<IActionResult> BatchUpdateDayTimes(Guid tripId, Guid dayId, BatchUpdateDayTimesRequest request, CancellationToken ct) =>
        Ok(await stops.BatchUpdateDayTimesAsync(tripId, dayId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [EnableRateLimiting("routing")]
    [HttpPut("legs/{legId:guid}")]
    public async Task<IActionResult> UpdateLeg(Guid tripId, Guid legId, UpdateLegRequest request, CancellationToken ct) =>
        Ok(await routing.UpdateLegAsync(tripId, legId, SessionAuthHelper.GetRequiredUserId(User), request, ct));

    [EnableRateLimiting("routing")]
    [HttpPost("days/{dayId:guid}/recalculate-legs")]
    public async Task<IActionResult> RecalculateLegs(Guid tripId, Guid dayId, string? onlyProvider, CancellationToken ct) =>
        Ok(await routing.RecalculateDayLegsAsync(tripId, dayId, SessionAuthHelper.GetRequiredUserId(User), ct, onlyProvider));
}
