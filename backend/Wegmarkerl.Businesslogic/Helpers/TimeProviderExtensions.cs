namespace Wegmarkerl.Businesslogic.Helpers;

public static class TimeProviderExtensions
{
    public static DateOnly LocalToday(this TimeProvider timeProvider) =>
        DateOnly.FromDateTime(timeProvider.GetLocalNow().DateTime);
}
