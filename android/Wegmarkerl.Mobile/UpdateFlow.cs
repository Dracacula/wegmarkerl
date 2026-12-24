namespace Wegmarkerl.Mobile;

public enum UpdateStep
{
    None,
    Checking,
    UpToDate,
    Available,
    Downloading,
    /// <summary>Android shows its own question now.</summary>
    Installing,
    /// <summary>The person must allow installing from Wegmarkerl first.</summary>
    NeedsPermission,
    CheckFailed,
    DownloadFailed,
    DownloadDamaged,
    InstallFailed
}

public sealed record UpdateState(UpdateStep Step, string? Version = null, long Received = 0, long Total = 0);

public interface IApkInstaller
{
    bool IsAllowed { get; }
    /// <summary>The person has agreed and Android is at work. Its answer still comes, however long that takes.</summary>
    bool IsInstalling { get; }
    /// <summary>Hands the file to Android. The answer comes later through <see cref="UpdateFlow.InstallEnded"/>.</summary>
    Task StartAsync(string apk);
}

/// <summary>One update from the check to Android's own question. Never runs two things at once.</summary>
public sealed class UpdateFlow(AppUpdate update, IApkInstaller installer, string downloadFolder, Action<UpdateState> changed)
{
    private const int ProgressSteps = 100;
    private readonly Lock _gate = new();
    private readonly string _apk = Path.Combine(downloadFolder, "update.apk");
    private AppRelease? _release;
    private AppRelease? _downloaded;
    private CancellationTokenSource? _download;

    public UpdateState State { get; private set; } = new(UpdateStep.None);

    /// <param name="asked">The person asked for it: also say when there is nothing new or no connection.</param>
    public async Task CheckAsync(bool asked)
    {
        lock (_gate)
        {
            if (State.Step is UpdateStep.Checking or UpdateStep.Downloading or UpdateStep.Installing) return;
            if (asked) Move(new UpdateState(UpdateStep.Checking));
        }

        try
        {
            var release = await update.FindAsync();
            lock (_gate)
            {
                if (State.Step is UpdateStep.Downloading or UpdateStep.Installing) return;
                _release = release;
                if (release is not null) Move(new UpdateState(UpdateStep.Available, release.VersionName, 0, release.Size));
                else if (asked) Move(new UpdateState(UpdateStep.UpToDate));
            }
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or IOException)
        {
            lock (_gate)
            {
                if (asked) Move(new UpdateState(UpdateStep.CheckFailed));
            }
        }
    }

    public async Task InstallAsync()
    {
        AppRelease release;
        CancellationTokenSource cancel;
        lock (_gate)
        {
            if (_release is null || State.Step is UpdateStep.Downloading or UpdateStep.Installing or UpdateStep.Checking) return;
            release = _release;
            if (!installer.IsAllowed)
            {
                Move(new UpdateState(UpdateStep.NeedsPermission, release.VersionName));
                return;
            }
            _download = cancel = new CancellationTokenSource();
            if (_downloaded != release || !File.Exists(_apk)) Move(new UpdateState(UpdateStep.Downloading, release.VersionName, 0, release.Size));
        }

        try
        {
            if (State.Step == UpdateStep.Downloading)
            {
                Directory.CreateDirectory(downloadFolder);
                await update.DownloadAsync(release, _apk, new Progress(this, release), cancel.Token);
                _downloaded = release;
            }
            Set(new UpdateState(UpdateStep.Installing, release.VersionName));
            await installer.StartAsync(_apk);
        }
        catch (OperationCanceledException)
        {
            Set(new UpdateState(UpdateStep.Available, release.VersionName, 0, release.Size));
        }
        catch (DownloadException e)
        {
            Set(new UpdateState(e.Problem == DownloadProblem.Damaged ? UpdateStep.DownloadDamaged : UpdateStep.DownloadFailed, release.VersionName));
        }
        catch (IOException)
        {
            Set(new UpdateState(UpdateStep.InstallFailed, release.VersionName));
        }
        finally
        {
            lock (_gate) _download = null;
            cancel.Dispose();
        }
    }

    public void Cancel()
    {
        lock (_gate) _download?.Cancel();
    }

    /// <summary>Goes on by itself when the person comes back from Android's settings with the permission.</summary>
    public Task ContinueAfterSettingsAsync() =>
        State.Step == UpdateStep.NeedsPermission && installer.IsAllowed ? InstallAsync() : Task.CompletedTask;

    /// <summary>Android's answer. After a success the app is replaced and this process ends.</summary>
    public void InstallEnded(bool declined)
    {
        lock (_gate)
        {
            if (State.Step != UpdateStep.Installing || _release is null) return;
            Move(declined
                ? new UpdateState(UpdateStep.Available, _release.VersionName, 0, _release.Size)
                : new UpdateState(UpdateStep.InstallFailed, _release.VersionName));
        }
    }

    /// <summary>Leaving Android's question with the home button sends no answer, so the update is offered again.</summary>
    public void StopWaitingForAnswer()
    {
        if (!installer.IsInstalling) InstallEnded(declined: true);
    }

    private void Set(UpdateState state)
    {
        lock (_gate) Move(state);
    }

    private void Move(UpdateState state)
    {
        State = state;
        changed(state);
    }

    /// <summary>One message per percent, not one per network packet.</summary>
    private sealed class Progress(UpdateFlow flow, AppRelease release) : IProgress<long>
    {
        private long _lastStep;

        public void Report(long received)
        {
            var step = received * ProgressSteps / release.Size;
            if (step == _lastStep) return;
            _lastStep = step;
            flow.Set(new UpdateState(UpdateStep.Downloading, release.VersionName, received, release.Size));
        }
    }
}
