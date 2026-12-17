using Wegmarkerl.Entities.Enums;

namespace Wegmarkerl.Entities;

/// <summary>What the weather was on a trip day, captured once so the journal can show it long after the forecast is gone.</summary>
public sealed class TripDayWeather
{
    public Guid TripDayId { get; set; }
    public DateOnly Date { get; set; }
    public WeatherCondition Condition { get; set; }
    public double TempMinC { get; set; }
    public double TempMaxC { get; set; }
    public int? PrecipitationProbability { get; set; }
    public double? WindSpeedKmh { get; set; }
    public string? LocationLabel { get; set; }
    public DateTimeOffset CapturedAt { get; set; }

    public TripDay? TripDay { get; set; }
}
