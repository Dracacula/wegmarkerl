using Android.App;
using Android.Content;
using Android.Content.PM;
using Wegmarkerl.Mobile;

namespace Wegmarkerl.Android.Updates;

/// <summary>Hands a downloaded APK to Android, which checks the signature and asks the person itself.</summary>
internal sealed class ApkInstaller(Context context) : IApkInstaller
{
    public bool IsAllowed => context.PackageManager!.CanRequestPackageInstalls();

    public async Task StartAsync(string apk)
    {
        var installer = context.PackageManager!.PackageInstaller;
        var options = new PackageInstaller.SessionParams(PackageInstallMode.FullInstall);
        options.SetAppPackageName(context.PackageName);
        var sessionId = installer.CreateSession(options);
        try
        {
            using var session = installer.OpenSession(sessionId);
            await using (var source = File.OpenRead(apk))
            await using (var target = session.OpenWrite("wegmarkerl.apk", 0, source.Length))
            {
                await source.CopyToAsync(target);
                session.Fsync(target);
            }
            // The installer adds its answer to the intent, so it must be changeable, and explicit because of that.
            var flags = PendingIntentFlags.UpdateCurrent | (OperatingSystem.IsAndroidVersionAtLeast(31) ? PendingIntentFlags.Mutable : 0);
            var answer = PendingIntent.GetBroadcast(context, sessionId, new Intent(context, typeof(InstallAnswer)), flags)!;
            session.Commit(answer.IntentSender);
        }
        catch (Exception e) when (e is not IOException)
        {
            installer.AbandonSession(sessionId);
            throw new IOException("Android did not take the update.", e);
        }
    }
}

[BroadcastReceiver(Exported = false)]
internal sealed class InstallAnswer : BroadcastReceiver
{
    public override void OnReceive(Context? context, Intent? intent)
    {
        if (context is null || intent is null) return;
        var status = (PackageInstallStatus)intent.GetIntExtra(PackageInstaller.ExtraStatus, (int)PackageInstallStatus.Failure);
        switch (status)
        {
            case PackageInstallStatus.PendingUserAction:
                var question = OperatingSystem.IsAndroidVersionAtLeast(33)
                    ? (Intent?)intent.GetParcelableExtra(Intent.ExtraIntent, Java.Lang.Class.FromType(typeof(Intent)))
#pragma warning disable CA1422 // The typed overload exists only from Android 13.
                    : (Intent?)intent.GetParcelableExtra(Intent.ExtraIntent);
#pragma warning restore CA1422
                if (question is null) break;
                question.AddFlags(ActivityFlags.NewTask);
                context.StartActivity(question);
                break;
            case PackageInstallStatus.Success:
                break;
            default:
                global::Android.Util.Log.Warn(LogcatLogs.Tag, $"Update not installed: {status} {intent.GetStringExtra(PackageInstaller.ExtraStatusMessage)}");
                AppHost.Current?.Updates.InstallEnded(declined: status == PackageInstallStatus.FailureAborted);
                break;
        }
    }
}
