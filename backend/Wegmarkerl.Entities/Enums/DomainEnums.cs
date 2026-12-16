namespace Wegmarkerl.Entities.Enums;

public enum UserRole
{
    User = 0,
    Admin = 1
}

public enum TripRole
{
    Viewer = 0,
    Editor = 1,
    Owner = 2
}

public enum TripDayKind
{
    Outbound = 0,
    Day = 1,
    Transit = 2,
    Return = 3
}

public enum TravelMode
{
    Walk = 0,
    Bike = 1,
    Car = 2,
    Transit = 3,
    Train = 4,
    Flight = 5,
    Custom = 6
}

public enum RouteCalculationStatus
{
    None = 0,
    Pending = 1,
    Calculated = 2,
    Fallback = 3,
    Manual = 4
}

public enum AttachmentOwnerType
{
    Trip = 0,
    Day = 1,
    Stop = 2,
    Leg = 3
}

public enum AttachmentKind
{
    Image = 0,
    TicketPdf = 1,
    TicketImage = 2,
    Link = 3
}

public enum ShareScopeType
{
    FullTrip = 0,
    Days = 1,
    Stops = 2,
    Journal = 3
}

public enum WeatherCondition
{
    Clear = 0,
    PartlyCloudy = 1,
    Cloudy = 2,
    Fog = 3,
    Drizzle = 4,
    Rain = 5,
    HeavyRain = 6,
    Snow = 7,
    Thunderstorm = 8
}
