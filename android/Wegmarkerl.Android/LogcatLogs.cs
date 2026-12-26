using Android.Util;
using Microsoft.Extensions.Logging;

namespace Wegmarkerl.Android;

/// <summary>Sends the server's warnings and errors to the phone's log.</summary>
internal sealed class LogcatLogs : ILoggerProvider
{
    public const string Tag = "Wegmarkerl";

    public ILogger CreateLogger(string categoryName) => new Logcat(categoryName);
    public void Dispose() { }

    private sealed class Logcat(string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level is >= LogLevel.Warning and < LogLevel.None;

        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error, Func<TState, Exception?, string> format)
        {
            if (!IsEnabled(level)) return;
            var text = $"{category}: {format(state, error)}{(error is null ? "" : $"\n{error}")}";
            if (level == LogLevel.Warning) global::Android.Util.Log.Warn(Tag, text);
            else global::Android.Util.Log.Error(Tag, text);
        }
    }
}
